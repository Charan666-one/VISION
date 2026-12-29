# PROJECT VISION — System Architecture

> **Status:** ✅ Approved · v1.0 · 2026-12-28 (decision D16 in the Phase 0 Plan). Later changes go through a new decision record.
> **Phase 0 deliverable:** P0-9 (VISION's own blueprint), Part III Architecture (§13–§21), plus §24 Alternatives, §25 Future enhancements and the build order behind §26.
> **Builds on:** [`PRODUCT_DEFINITION.md`](./PRODUCT_DEFINITION.md) and the decisions D1–D15 in [`PHASE_0_PLAN.md`](./PHASE_0_PLAN.md).
> **Scope:** design only. This document is the reference for Phase 1 implementation.

---

## 0. Summary

**No architecture is "perfect".** This one is the best fit for VISION's constraints: a small founding team, price-sensitive student users (D7), a thin-and-wide MVP (D13), and the requirement that every engine stays independent and replaceable (D2). Every major choice has a decision record (Section 11) with the alternatives it was weighed against.

**The shape in one paragraph:** a **web app** (D9) talks to an **API service**. Long-running engine work runs in **background workers**. The workers are coordinated by **VISION CORE**, a persisted workflow state machine that runs the four checkpoints (D14). Every engine writes **proposals** into one versioned **Project Model** (D1, D2) stored in **PostgreSQL**. Every proposal passes a validation pipeline (schema, ownership, evidence, boundary, consistency) before it is committed. Three platform gateways sit under the engines: a **Model Gateway** (capability tiers, Groq default, D10), a **Research Gateway** (sources, citation checks, budget, D11) and a **Render Service** (deterministic diagrams and four exports, D12). It is built as a **modular monolith**: one codebase with strict module boundaries, deployable as a few processes, and splittable later without a redesign.

**Two principles that shape everything below:**
1. **The LLM proposes; deterministic code decides.** Language models produce candidate entities. Validation, consistency checks, traceability, diagrams and export layout are ordinary deterministic code. This is what makes the blueprint trustworthy.
2. **Extension points are built in from day one.** Engines, domains, model providers, research sources and export formats are all plugins behind stable interfaces. That is where the future enhancements in Section 12 plug in.

---

## 1. Architecture Drivers

| Driver | Source | Architectural consequence |
|---|---|---|
| Consistency across 28 sections | D1 | One Project Model; sections are projections of it; deterministic rendering |
| Independent, replaceable engines | D2 | Engines share one interface, read model slices, write proposals only |
| No invented research | D3, D11 | Research Gateway with citation resolver, excerpt store and Guard screening |
| Human decisions at 4 checkpoints | D4, D14 | Persisted workflow with *wait* states; no compute held while waiting |
| Show the impact of changes | D5 | Versioned model, typed relations, stale marking, minimal re-runs |
| Planning, never implementation | D6 | No code-execution environment, no repository-write integration, a boundary check on every proposal |
| Students and solo builders, price-sensitive | D7 | Few moving parts, cheap to host, cost metering and budgets per blueprint |
| Software + ML domains, more later | D8 | **Domain packs** as the unit of domain knowledge |
| Web app, long-running jobs | D9 | Background workers plus live progress streamed to the browser |
| Provider-agnostic LLMs, Groq default | D10 | Model Gateway with tiers, strict structured output where available, fallbacks |
| Four export formats from one source | D12 | One document model with four renderers |
| Thin and wide MVP | D13 | Every module exists from Phase 1 at minimum depth; depth added behind the same interfaces |
| Single user now, teams later | D15 | Ownership and authorship fields from day one |

**Quality attribute targets (initial, to be validated during evaluation)**

| Attribute | Target |
|---|---|
| Correctness | 0 invented citations; 0 boundary violations; all core consistency gates pass |
| Responsiveness | UI actions < 300 ms; progress updates visible within 2 s of an engine event |
| Time to blueprint | ≤ 15 min machine time median across all stages; per-stage targets in D18 |
| Availability | Single-region; a provider outage degrades to the fallback model, never to lost work |
| Cost | A metered per-blueprint budget, enforced: aim ≤ $0.50, hard ceiling $1.00 (D18) |
| Recoverability | Any committed version can be restored; every job is idempotent and can be retried |

---

## 2. System Context (C4 Level 1)

```mermaid
flowchart LR
    U[Student or builder<br/>project owner] -->|plans projects| V[PROJECT VISION]
    R[Reviewer, supervisor<br/>or teammate] -->|reads share links| V
    V -->|LLM inference| L[LLM providers<br/>Groq default]
    V -->|embeddings| E[Embedding provider<br/>open item]
    V -->|papers and metadata| S[Scholarly APIs<br/>OpenAlex, Semantic Scholar,<br/>arXiv, Crossref]
    V -->|projects and packages| C[Code hosting search<br/>and package registries]
    V -->|models and datasets| M[Model and dataset hubs]
    V -->|products and docs| W[Paid web-search API]
    V -->|sign-in| A[Auth provider]
```

**What is deliberately missing (D6):** there is no connection that writes to code repositories, deploys software or executes user-project code. All research connections are read-only.

---

## 3. Containers (C4 Level 2)

```mermaid
flowchart TB
    subgraph Client
        WEB[Web App<br/>TypeScript + React]
    end
    subgraph Backend[Backend: one codebase, modular monolith]
        API[API Service<br/>REST + live progress stream]
        WRK[Engine Workers<br/>background jobs]
        REN[Render Workers<br/>diagrams and exports]
    end
    subgraph Data
        PG[(PostgreSQL<br/>Project Model, workflow,<br/>jobs, vectors)]
        OBJ[(Object storage<br/>exports and diagram images)]
    end
    WEB -->|HTTPS| API
    API --> PG
    WRK --> PG
    REN --> PG
    REN --> OBJ
    API -->|signed download links| OBJ
    WRK -->|Model and Research Gateways| EXT[External APIs]
```

| Container | Responsibility | Scales by |
|---|---|---|
| **Web App** | All screens (D9), the blueprint reader, checkpoint UI, live progress | Static hosting / CDN |
| **API Service** | Auth, project CRUD, checkpoint decisions, share links, export requests, progress stream; **never calls an LLM itself** | Stateless; more instances |
| **Engine Workers** | Run CORE workflow steps and engine jobs; call the Model and Research Gateways | More workers; limited by provider rate limits |
| **Render Workers** | Deterministic diagram rendering; PDF, DOCX and Markdown exports | More workers |
| **PostgreSQL** | Single system of record: Project Model, versions, workflow state, job queue, research cache, vectors | Vertical first; read replicas later |
| **Object storage** | Export files and rendered diagram images | Managed service |

All three backend containers are the **same codebase** started in different modes. This keeps the MVP cheap to host and simple to operate.

---

## 4. Internal Module Architecture (C4 Level 3)

```mermaid
flowchart TB
    subgraph CORE[VISION CORE]
        WF[Workflow Orchestrator<br/>state machine]
        PP[Proposal Pipeline<br/>validate and commit]
        IMP[Impact Engine<br/>stale marking and re-runs]
        ASM[Blueprint Assembler<br/>document model]
    end
    subgraph ENG[Engines: plugins, one interface]
        GEN[GENESIS]
        COG[COGNITO]
        ORA[ORACLE]
        VER[VERITAS]
        ATL[ATLAS]
        NEX[NEXUS]
        QUA[QUANTUM]
        EVO[EVOLVE]
    end
    subgraph PLAT[Platform services]
        MG[Model Gateway]
        RG[Research Gateway]
        HOLO[HOLO Render Service]
        PR[Prompt Registry]
        DP[Domain Packs]
    end
    PM[(Project Model Store)]
    WF -->|schedules| ENG
    ENG -->|read slices| PM
    ENG -->|proposals| PP
    PP -->|commit changeset| PM
    PP --> IMP
    IMP --> WF
    ENG --> MG
    ORA --> RG
    ENG --> PR
    ENG --> DP
    ASM --> PM
    HOLO --> ASM
```

Note: HOLO is modelled as a **render service, not an LLM engine**. It turns the Project Model into diagrams deterministically, which makes its rule "never draws what isn't in the model" true by construction (ADR-005).

### 4.1 The Engine interface (the extension point for engines)

Every engine is a plugin that declares a **manifest** and implements one operation. Described conceptually:

| Manifest field | Meaning |
|---|---|
| `name`, `version` | For example `ATLAS 1.0` |
| `reads` | Entity types and relations it may read (its model slice) |
| `writes` | Entity types it may create or modify (its contract, Section 4 of the plan) |
| `owns_sections` | Blueprint sections it owns |
| `tiers` | Model capability tiers it uses (D10) |
| `triggers` | Workflow stages that run it, plus the entity types whose change makes its output stale |

**Operation:** `run(task, model_slice) → proposal`. A **proposal** is a set of entity creates, updates and deletes plus relations, with provenance, confidence and any OpenQuestions. The engine **never writes to the database directly**. CORE rejects any proposal that touches a type outside the manifest's `writes`.

### 4.2 Proposal Pipeline (how D2, D3 and D6 are enforced)

```mermaid
sequenceDiagram
    participant E as Engine
    participant P as Proposal Pipeline
    participant G as Guard tier
    participant M as Project Model
    participant W as Workflow
    E->>P: proposal
    P->>P: 1 schema validation
    P->>P: 2 ownership check against manifest
    P->>P: 3 evidence-or-label check
    P->>G: 4 boundary check
    G-->>P: verdict
    P->>P: 5 consistency gates
    alt all pass
        P->>M: commit changeset, new version
        P->>W: event: entities changed
    else any fail
        P-->>E: rejection with reasons, bounded retries
    end
```

| Step | Check | On failure |
|---|---|---|
| 1 Schema | Each entity matches its JSON Schema for its type | Repair retry, then reject |
| 2 Ownership | Only types in the engine's `writes` | Reject (this is a bug, not a retry case) |
| 3 Evidence | Every factual claim links to a stored Source excerpt or carries a label (D3); every citation was resolved (D11) | Reject the claim, keep the rest |
| 4 Boundary | Rules plus the Guard-tier classifier flag implementation output (complete files, build configuration, executable migrations, long blocks of language-specific code) | Return to the engine to reduce it to design level (Section 7 of the plan) |
| 5 Consistency | References resolve; no orphan components; dependency cycles flagged; roadmap respects dependencies | Reject, or commit with a recorded OpenQuestion for gates that are allowed to be acknowledged |

### 4.3 Workflow Orchestrator (D4, D14)

The workflow is a **persisted state machine** for each project, stored in PostgreSQL:

```mermaid
stateDiagram-v2
    [*] --> Intake
    Intake --> Clarify
    Clarify --> CP1_IdeaBaseline
    CP1_IdeaBaseline --> Clarify: revise
    CP1_IdeaBaseline --> Research: confirmed
    Research --> Validate
    Validate --> CP2_Feasibility
    CP2_Feasibility --> Clarify: reshape
    CP2_Feasibility --> FeasibilityReport: stop
    CP2_Feasibility --> Architect: proceed
    Architect --> MapAndQuantify
    MapAndQuantify --> CP3_KeyDecisions
    CP3_KeyDecisions --> Architect: change
    CP3_KeyDecisions --> Evolve: decided
    Evolve --> CP4_Proposals
    CP4_Proposals --> Architect: adopt
    CP4_Proposals --> Finalize: done
    Finalize --> Render
    Render --> Ready
    FeasibilityReport --> Ready
    Ready --> CP1_IdeaBaseline: reopen any checkpoint
```

- **Checkpoints are wait states.** Nothing runs and nothing is held in memory while the user thinks, even for days.
- **Stages fan out into jobs.** For example, Research runs COGNITO and ORACLE in parallel, and Validate starts once both finish.
- **Jobs are idempotent.** Each has a key (project, stage, engine, input version), so retries never duplicate work.
- **Finalize** runs VERITAS (risks, test strategy), NEXUS (roadmap ordering) and the full CORE audit (quality gates, Section 8 of the plan).

### 4.4 Impact Engine (D5)

1. Each committed changeset lists the entities that changed.
2. The Impact Engine follows typed relations (for example Requirement → Component → Interface → TestStrategyItem) and engine `triggers` to find **affected entities**, and marks them **Stale**.
3. It produces the **minimal set of engine jobs** needed to refresh the stale entities. Only the engines that own them run again.
4. For EVOLVE "what if" proposals (Checkpoint 4), the same computation runs **on a draft branch of the model** to produce an ImpactReport *before* the user adopts anything.

### 4.5 Blueprint Assembler

Turns one model version into a **document model**: Parts I–V, sections 1–28, blocks such as tables, narratives, diagrams, citations and labels.
- **Structured content is deterministic.** Requirement tables, component lists and traceability matrices are rendered straight from entities.
- **Narrative text is generated, and it is still an entity.** Each section's prose is a `SectionNarrative` entity written by the owning engine. It references the entity IDs it talks about, and the consistency gates check that every reference exists.
- The document model is the **single input to all renderers** (D12), which is how the four formats stay identical in content.

---

## 5. Platform Services

### 5.1 Model Gateway (D10)

```mermaid
flowchart LR
    ENG[Engine] -->|tier + schema + prompt id| GW[Model Gateway]
    GW --> RT[Tier router<br/>config: tier to model]
    RT --> SO[Structured output<br/>strict if supported,<br/>else best effort + validate + repair]
    SO --> AD1[Groq adapter<br/>default]
    SO --> AD2[Fallback provider adapter]
    GW --> MET[Metering<br/>tokens, cost, latency<br/>per project and per blueprint]
    GW --> BUD[Budget guard]
```

- **Tier routing** comes from configuration: Reasoning, Fast, Guard, Embedding (D10).
- **Structured output strategy (checked against Groq's documentation, 2026-12-28):** Groq offers a *strict* JSON-schema mode with constrained decoding, which guarantees schema-valid output, but only on some models. Other models offer *best-effort* mode, where valid JSON is likely but adherence to the schema is not guaranteed. Therefore:
  - **All entity schemas are written to be strict-compatible:** every field required (optional values expressed as nullable), and `additionalProperties: false` on every object.
  - The gateway uses **strict mode where the tier's model supports it**. Elsewhere it uses best-effort mode plus validation plus up to N repair retries.
  - Whether a model supports strict mode becomes **one of the criteria for choosing tier models** in the benchmark.
- **Fallbacks** cover rate limits, timeouts and outages: a retry with backoff, then the tier's fallback model.
- **Metering:** tokens, cost and latency are recorded for every call, linked to project, engine and stage. This produces a cost ledger per blueprint and drives the **budget guard**, which stops before the ceiling is exceeded and tells the user (Q10).
- **The Prompt Registry** holds versioned prompt templates for each engine and domain pack. The prompt version is recorded in provenance (D10).
- **Response caching** applies only to repeatable calls (for example, Guard classification of the same public page).

### 5.2 Research Gateway (D11)

```mermaid
flowchart LR
    ORA[ORACLE] --> QB[Query builder<br/>abstracted keywords only]
    QB --> PLN[Source planner<br/>free sources first]
    PLN --> AD[Source adapters<br/>scholarly, code, ML hubs, web]
    AD --> RL[Rate limits<br/>and paid-search budget]
    AD --> CA[(Public metadata cache)]
    AD --> GU[Guard screening<br/>prompt injection]
    GU --> CR[Citation resolver<br/>DOI and arXiv ID checks]
    CR --> EX[(Source and excerpt store)]
    EX --> ORA
```

- **Adapters** share one interface (`search`, `fetch`, `resolve`), so adding a source (for example, patent search later) means adding a plugin.
- **The query builder** turns Project Model concepts into keyword queries. The user's raw idea text never leaves the system.
- **The coverage tracker** records which categories (academic, open source, commercial) were searched and what each returned. §9 cannot complete without all three.
- **The citation resolver** removes any scholarly citation that does not resolve.
- **The excerpt store** keeps, for each source, the quoted passage that supports each claim, with URL and retrieval date. VERITAS checks claims against these excerpts.
- **The cache holds public metadata only,** shared across projects, never user content (D15).

### 5.3 HOLO Render Service (D12, D13)

| Stage | What happens | Deterministic? |
|---|---|---|
| Diagram spec | Project Model entities become a graph specification (nodes, edges, groups, labels) | Yes |
| Diagram render | MVP: Mermaid, rendered to SVG on the server for exports and shown in the browser. Phase 4: an interactive graph view in the browser using the same spec | Yes |
| Text equivalent | A table version of every diagram, for accessibility (D9) | Yes |
| Document render | Document model → HTML (web), PDF, DOCX and Markdown (with Mermaid blocks) | Yes |
| Citations | Citation Style Language (CSL) styles: IEEE by default, APA as an option | Yes |

One diagram specification feeds every format. Using Mermaid in the MVP also matches the Markdown export decision (D12).

### 5.4 Domain Packs (D8, and the main extension point for new domains)

A **domain pack** bundles everything domain-specific:

| Contents | Example from the ML pack |
|---|---|
| Project-type tags it applies to | Classical ML, deep learning, LLM-based app |
| Additional entity types and schemas | Dataset, ModelOption, Metric, Baseline, ExperimentPlan |
| Prompt fragments for each engine | VERITAS: "check data feasibility first" |
| Additional validation and consistency rules | Every Metric has a target; every ModelOption has a Baseline |
| Research source preferences | Model and dataset hubs |
| Section template extensions | §19 data design, §27 ML evaluation |

v1 ships the **Software pack** (always on) and the **ML/Data pack** (switched on by GENESIS tags). IoT, embedded and hardware, which are out of v1 (D8), later become new packs, **without changing the core**.

---

## 6. Data Architecture (Project Model Store)

### 6.1 Approach

- **PostgreSQL is the single system of record.** Entities live in typed tables with a **JSONB payload**, whose structure is checked by the JSON Schema for each type. Relations live in their own table.
- **Versioning is append-only.** Each committed proposal is a **changeset**. A project version is the result of all changesets up to that point. Exports and share links point to a version (D12, D15).
- **Graph queries** (traceability, impact) are short, so recursive SQL queries over the relations table are enough. No separate graph database is needed (ADR-003).
- **Vectors** for the Embedding tier are stored in PostgreSQL through a vector extension (pgvector), so there is no second database to run.

### 6.2 Conceptual data model

```mermaid
erDiagram
    USER ||--o{ PROJECT : owns
    PROJECT ||--o{ CHANGESET : "is built from"
    PROJECT ||--o{ ENTITY : contains
    ENTITY ||--o{ ENTITY_VERSION : "has history"
    ENTITY ||--o{ RELATION : "from / to"
    CHANGESET ||--o{ ENTITY_VERSION : produces
    PROJECT ||--|| WORKFLOW_STATE : has
    PROJECT ||--o{ CHECKPOINT_DECISION : records
    PROJECT ||--o{ JOB : schedules
    ENTITY }o--o{ SOURCE_EXCERPT : "evidenced by"
    SOURCE ||--o{ SOURCE_EXCERPT : contains
    PROJECT ||--o{ EXPORT : produces
    PROJECT ||--o{ SHARE_LINK : "shared via"
    PROJECT ||--o{ COST_LEDGER : meters
```

| Table (conceptual) | Holds |
|---|---|
| `user` | Account, linked to the auth provider; no passwords stored by VISION |
| `project` | **Explicit owner**, title, domain tags, team context (D15), current version |
| `entity` | Common envelope (Section 3.1 of the plan): type, status, confidence, produced_by (person, engine, prompt version, model), plus a JSONB payload |
| `entity_version` | Every past state, linked to the changeset that produced it |
| `relation` | Typed edges: implements, depends_on, flows_to, evidenced_by, mitigates and others |
| `changeset` | Who or what committed it, when, and from which proposal or checkpoint decision |
| `workflow_state` | Current stage, waiting checkpoint, stale set |
| `checkpoint_decision` | The decision log (D14): options shown, the recommendation, the user's choice, any override |
| `job` | Queue and job history: idempotency key, status, attempts, timings |
| `source`, `source_excerpt` | Retrieved evidence (D11), with retrieval date and credibility type |
| `research_cache` | Public metadata only, shared across projects |
| `cost_ledger` | Per-call tokens, cost and latency |
| `export`, `share_link` | Version snapshots, file locations, link tokens, expiry, revocation |

**Deletion (D15):** deleting a project removes its entities, versions, sources specific to it, exports and links. The shared research cache holds no user content, so nothing in it needs deleting.

---

## 7. Interfaces (API Outline: Design Level)

> Contracts only, to show responsibilities. Exact paths and payloads are settled during implementation.

| Area | Operations (conceptual) | Notes |
|---|---|---|
| Projects | create, list, get, delete | Owner-scoped |
| Intake | submit idea + context (deadline, team, skill level) | Starts the workflow |
| Workflow | get state; **live progress stream** | Server-Sent Events: one-way, works through proxies, enough for progress |
| Checkpoints | get the pending checkpoint (summary, decisions, recommendations); submit decisions; reopen a checkpoint | The only way users change the model's direction |
| Blueprint | get the document model for a version; get one entity with its traceability and sources | Powers the blueprint reader |
| Versions | list versions; diff two versions | Used for share links and "what changed" |
| Exports | request (format, full or summary, citation style); get status; download | Rendered in the background; signed download link |
| Share links | create (version or latest, expiry), revoke, open (public, read-only) | The token is the only credential for viewers |
| Account | profile, usage and cost status, delete account | Shows budget usage (Q10) |

**Internal contracts:** the Engine interface (4.1), the proposal format (4.2), the Model Gateway call (tier, schema, prompt id, model slice), and Research adapters (search, fetch, resolve).

---

## 8. Technology Evaluation

Criteria weighted for VISION: **fit with LLM and research work** · **maturity and documentation** (D7: well-known, widely taught) · **hosting cost and number of moving parts** · **hiring and contributor pool**.

| Layer | Recommended | Main alternative | Why the recommendation |
|---|---|---|---|
| Frontend | **TypeScript + React** (a mainstream React framework) | Vue, Svelte | Largest ecosystem for diagrams, documents and UI components; most contributors know it |
| Backend language | **Python** | TypeScript (one language end to end) | Strongest ecosystem for LLM SDKs, research APIs and numerical analysis (QUANTUM's Monte Carlo); typed data models generate JSON Schema directly (ADR-002) |
| API framework | **A typed, async Python web framework** with OpenAPI generation | — | Async suits the many I/O-bound external calls |
| Database | **PostgreSQL + JSONB + pgvector** | Graph DB + separate vector DB | One datastore covers the model, versions, queue, cache and vectors (ADR-003) |
| Job queue | **PostgreSQL-backed queue** behind a queue interface | Redis-based queue; a durable workflow engine | No extra service in the MVP; can be swapped later (ADR-007) |
| Live progress | **Server-Sent Events** | WebSockets | One-way updates are all that's needed; simpler |
| Object storage | **Any S3-compatible service** | Database blobs | Cheap and standard |
| Diagrams | **Mermaid (MVP)**, then an interactive graph library | Graphviz | Matches the Markdown export; renders on GitHub (ADR-006) |
| Documents | **HTML → PDF; a document converter for DOCX and Markdown; CSL for citations** | Separate templates per format | One document model, four renderers (ADR-005) |
| Auth | **An established auth provider** | Self-built auth | Never store passwords ourselves; fewer security risks |
| Observability | **OpenTelemetry traces + the cost ledger** | Vendor-specific tracing | Vendor-neutral; one trace per engine job |
| Deployment | **Containers on a managed platform**, single region | Kubernetes | Kubernetes is too much to operate for an MVP; containers keep that option open |

Exact libraries and versions are chosen at the start of Phase 1, each checked against current documentation.

---

## 9. Infrastructure & Deployment

```mermaid
flowchart LR
    CDN[CDN + static web app] --> API[API service x2]
    API --> DB[(Managed PostgreSQL)]
    W1[Engine workers xN] --> DB
    R1[Render workers x1-2] --> DB
    R1 --> S3[(Object storage)]
    W1 --> X[LLM and research APIs]
```

- **MVP footprint:** static web app on a CDN; 2 small API instances; a few engine workers (sized by provider rate limits, not CPU); 1–2 render workers; managed PostgreSQL; object storage.
- **Environments:** development, staging (where the benchmark runs), production.
- **Secrets** (provider keys, search keys) live in the platform's secret manager and are never stored in the database or the repository.
- **Backups:** daily database backups plus point-in-time recovery; export files can be regenerated from versions.
- **Scaling path:** add workers → add API instances → read replica for blueprint reads → split engine workers per tier → split modules into services (Section 10, "Evolution path").

---

## 10. Cross-Cutting Concerns

| Concern | Design |
|---|---|
| **Security** | Every project read and write checks the owner; share links use unguessable, revocable, expiring tokens; rate limits per user and per IP; data encrypted in transit and at rest; audit trail of changesets |
| **Prompt injection** | All fetched content passes through Guard screening and is put into prompts only as quoted data; engines cannot call tools that write anywhere except proposals |
| **Boundary (D6)** | No code-execution environment exists; no repository or deployment connections exist; the boundary check in the proposal pipeline; boundary test cases in the benchmark |
| **Privacy** | Research queries are abstracted; project content is never used elsewhere without consent; full deletion; check each provider's data-handling policy before it is enabled |
| **Reliability** | Idempotent jobs, bounded retries, model fallbacks, checkpoints as durable wait states, and the guarantee that work is never lost on a crash |
| **Cost control** | Metering every call; a per-blueprint budget guard; stale-only re-runs; caching of public research data; using the Fast tier wherever its benchmark score is good enough |
| **Observability** | One trace per job; dashboards for tokens, cost, latency, rejections by pipeline step and boundary flags |
| **Evaluation as infrastructure** | A benchmark runner in staging, run on every change to prompts, models or engines; regressions block release |
| **Accessibility** | Text equivalents for diagrams; keyboard navigation; readable contrast |

**Evolution path (how the architecture grows without a rewrite)**
1. **MVP:** modular monolith, PostgreSQL only.
2. **Growth:** dedicated worker pools per tier; a Redis-based queue if the PostgreSQL queue becomes a bottleneck.
3. **Scale:** move the Research Gateway and the Render Service into separate services (they already have clean interfaces); a durable workflow engine if workflows become complex.
4. **Institutions:** self-hosted open-weight models for universities that need on-premise privacy (D10 makes this possible).

---

## 11. Architecture Decision Records (Summary)

| ADR | Decision | Alternatives considered | Why |
|---|---|---|---|
| **001** | **Modular monolith** with workers | Microservices per engine | A small team and a cheap MVP; strict module boundaries keep later splitting possible |
| **002** | **Python backend**, TypeScript frontend | TypeScript end to end | Python's ecosystem for LLMs, research and numerical work outweighs having one language |
| **003** | **PostgreSQL as the single store** (JSONB, relations, pgvector) | Graph database; separate vector database | Traceability queries are shallow; one database is cheaper and simpler and gives transactional changesets |
| **004** | **Our own workflow state machine** | General-purpose agent frameworks; a durable workflow engine | The workflow is a fixed, known set of stages and checkpoints; our own small orchestrator keeps strict control over D2/D6 and avoids fast-changing dependencies. A durable engine stays an upgrade option |
| **005** | **Deterministic rendering** from a single document model | LLM-generated diagrams and documents | Guarantees HOLO's rule and the consistency of all four exports |
| **006** | **Mermaid in the MVP**, interactive graph view in Phase 4 | Interactive from day one | Matches D13's minimum depth and the Markdown format |
| **007** | **PostgreSQL-backed job queue** behind an interface | Redis; a message broker | One fewer service to run; the interface allows swapping |
| **008** | **Domain packs** for domain knowledge | Domain logic built into engines | New domains (IoT, hardware) are added without touching the core |
| **009** | **Strict-compatible schemas;** strict mode where the model supports it | Free-form output parsed afterwards | Schema-valid proposals are the base of D2; based on checked Groq capabilities |
| **010** | **HOLO as a service, not an LLM engine** | HOLO as an LLM engine | Diagrams must be views of the model, never new content |

---

## 12. Future Enhancements: Scope and Where Each One Plugs In

Each enhancement lists the **extension point** it uses, to show that the v1 architecture already makes room for it. **Boundary review** marks items that must be checked against D6 before they are approved.

### Near term (v1.x): deepening the MVP (follows D13's deepening order)
| Enhancement | Extension point |
|---|---|
| Credibility scoring and extraction of published baselines | ORACLE + Research Gateway |
| Deeper originality analysis; risk scoring | VERITAS engine version |
| Learning paths with resources for each prerequisite | COGNITO engine version |
| Adaptive clarification (up to 3 rounds) | GENESIS + workflow configuration |
| Monte Carlo estimates, sensitivity analysis | QUANTUM engine version |
| Critical path, parallel work streams, academic-calendar roadmaps | NEXUS engine version |
| Interactive diagrams (zoom, highlight connected items, click to see the entity) | HOLO renderer (same diagram spec) |
| Comparison of several alternative variants with full impact reports | EVOLVE + Impact Engine draft branches |
| Visual diff between two blueprint versions | Versioned store + Versions API |

### Mid term (v2): new capabilities
| Enhancement | Extension point |
|---|---|
| **Team workspaces:** roles (owner, editor, reviewer, viewer), comments attached to entities | Ownership field + authorship + entity IDs (D15) |
| **Class workspaces:** supervisors follow several student projects | Team workspaces + a project-group entity |
| **LaTeX export;** Google Docs and Notion export; slide-deck summary | New renderers for the document model |
| **Patent search** for the differentiation analysis | New Research Gateway adapter |
| **Voice intake** (describe the idea by speaking) | Speech-to-text model tier (the Groq model list includes speech-to-text models) |
| **Live what-if sliders** (team size, deadline, budget → estimates update) | QUANTUM + Impact Engine |
| **Estimate calibration** from anonymised past blueprints, opt-in only | Cost ledger + consented project data |
| **Multi-language interface and blueprints** | Prompt Registry variants + renderer localisation |
| **Mobile editing** | Web app (the API is already sufficient) |

### Long term (v3+): new domains and deployment models
| Enhancement | Extension point |
|---|---|
| **IoT, embedded and hardware domain packs** (currently "external components", D8) | Domain packs |
| **Self-hosted / on-premise VISION for universities and companies** | Model Gateway adapters for self-hosted open-weight models; containers |
| **Public API** for integrations | API Service |
| **Hand-off export to project trackers** (roadmap items as tasks) | New renderer · **boundary review**: allowed only as a one-way planning hand-off, never as automation of development |
| **Architecture conformance check:** compare an existing codebase's structure (read-only) with the blueprint | New read-only analysis adapter · **boundary review**: reading and reporting only, no code changes, no generation |

### Permanently out of scope (D6, the product's identity)
Code generation, repository creation or writes, executing user-project code, deployment and autonomous development agents. **No enhancement may add these.**

---

## 13. Build Order (input to P0-10, following D13)

| Phase | Build | Done when |
|---|---|---|
| **1 — Walking skeleton** | Project Model store, proposal pipeline (all 5 steps, basic rules), workflow with 4 checkpoints, Model Gateway (Groq, strict-compatible schemas), Research Gateway with 1 adapter per category, all engines at minimum depth, Software + ML domain packs (basic), Mermaid diagrams, web reader, PDF export, benchmark runner | The MVP criteria of D13 are met |
| **2 — Trust** | All research adapters, citation resolver, excerpt checks, Guard screening, full consistency gates, VERITAS depth | Zero invented citations at full benchmark scale |
| **3 — Architecture and analysis depth** | ATLAS interfaces and infrastructure detail, NEXUS critical path, QUANTUM ranges and sensitivity | Rubric improvement on Part III and IV |
| **4 — Exploration and presentation** | Impact Engine draft branches, EVOLVE variants, interactive HOLO, DOCX + Markdown + web share, executive summary | Cross-format consistency check passes |
| **5 — Hardening** | Budget guard against the Q10 ceiling, fallbacks, load tests, accessibility, security review | Targets in Section 1 met |

---

## 14. Open Items Raised by This Architecture

| # | Open item | Decided in |
|---|---|---|
| ~~A1~~ | ~~**Q10:** business model → the cost ceiling per blueprint~~ | ✅ Closed by D18: free tier plus paid; aim ≤ $0.50, ceiling $1.00 per full blueprint; machine time ≤ 15 min median. New item A7 |
| A7 | **Shared rate limits (D18):** Groq limits are per organisation (≈14 full blueprints per hour on the listed developer plan). Fair queue, prompt caching, a second provider and a higher tier | P0-9 and Phase 1 |
| ~~A2~~ | ~~Embedding provider~~ | ✅ D20: a small local open-weight model; the specific model is chosen by benchmark at the start of Phase 1 |
| A3 | The model for each tier, including which support strict structured output | Start of Phase 1, by benchmark |
| A4 | The specific paid web-search API (D20: not in the first milestones) | Before the research-depth phase |
| A5 | Auth provider and hosting platform. D20 settled TypeScript and Next.js, local-only development and one built-in user for now | Before a second person uses VISION |
| A6 | Each provider's data-handling and retention terms | Before each provider is enabled |
