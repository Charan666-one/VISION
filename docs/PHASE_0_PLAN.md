# PROJECT VISION — Phase 0 Plan (Plan Before We Build)

> **Status:** Draft for review · v0.27 · 2027-01-01 (Q1–Q10 decided; architecture, visual direction, Project Model, engine contracts, blueprint template and workflow approved)
> **Scope:** Planning only. **No code is written in Phase 0.**
> **Companion document:** [`PRODUCT_DEFINITION.md`](./PRODUCT_DEFINITION.md), which defines *what* VISION is. This document defines *how we will design it* before implementation starts.

---

## 0. Summary

Phase 0 produces the **design of VISION itself**. It rests on six foundational decisions (Section 2), a conceptual **Project Model** (Section 3), contracts for each engine (Section 4), the workflow (Section 6), concrete boundary enforcement (Section 7) and a way to measure blueprint quality (Sections 8–9). It ends with a list of decisions that only you can make (Section 13).

**Method: VISION's first blueprint is VISION itself.** We will write VISION's own design in VISION's 28-section blueprint template. This puts the template under real pressure early, and it gives us a hand-written reference ("golden") blueprint to judge the generated ones against later.

---

## 1. What Phase 0 Must Answer

1. What is the single source of truth that keeps 28 sections consistent with each other?
2. What exactly does each engine read, write and own, and where does its responsibility stop?
3. In what order do the engines run, and where does the user step in to confirm or decide?
4. How is the planning-vs-implementation boundary *enforced*, not just stated?
5. How do we know a blueprint is good?
6. What is the smallest version of VISION that proves the concept (the MVP)?

---

## 2. Foundational Design Decisions

These are the structural choices everything else depends on. We should agree on them before detailing anything further.

### D1 — One Project Model; the blueprint is a projection of it
VISION does not *write* 28 separate documents. It maintains **one structured, versioned Project Model**: a typed graph of requirements, components, assumptions, risks, decisions and so on. Each blueprint section is a **rendered view** of that model.
*Why:* if the architecture (§13) and the dependency graph (§16) both come from the same component entities, they cannot contradict each other. Consistency comes from the structure, not from proofreading.

### D2 — Engines communicate only through the Project Model ("blackboard" pattern)
Engines never call each other directly. Each one reads a slice of the model and **proposes** changes. VISION CORE validates each proposal and commits it.
*Why:* engines stay independent and replaceable, every change has a known author, and CORE can enforce consistency and boundary rules in one place.

### D3 — Evidence or label
Every factual claim is either **linked to retrieved evidence** (a URL, DOI, repository or dataset, with the date it was retrieved) or **explicitly labelled** as an *assumption*, an *inference* or an *estimate*.
*Why:* the biggest threat to VISION's credibility is invented research (non-existent papers, wrong benchmarks). ORACLE may cite only sources it actually fetched, never sources recalled from model memory.

### D4 — Human checkpoints at decision points
VISION is a decision-*support* platform, so the user confirms the problem understanding, the feasibility verdict and the key architecture and technology decisions. VISION recommends; the user decides.
*Why:* a blueprint built on a misread idea is worse than no blueprint.

### D5 — Every change shows its consequences (impact propagation)
Because the model is a graph, a change such as "drop real-time sync" or "switch to on-device inference" can be traced to every requirement, component, estimate and risk it affects. The affected items are marked stale and only the engines responsible for them run again.
*Why:* this is how VISION delivers "show the consequences of design changes" and "compare alternative project configurations" (Activity F).

### D6 — The boundary is enforced by design, not by request
VISION has **no code execution environment for user projects, no repository write access and no deployment integrations**. Integrations are read-only research sources. Output passes a boundary check before it is committed (Section 7).
*Why:* if a capability does not exist, the product cannot drift into it.

---

## 3. The Project Model (Conceptual)

> This is a conceptual model, not a database schema. The formal specification is Phase 0 deliverable **P0-2**.

### 3.1 Common envelope (carried by every entity)
| Field | Meaning |
|---|---|
| `id`, `type`, `version` | Identity and history |
| `produced_by` | Which engine or the user created or last changed it |
| `provenance` | Evidence links, or the label *assumption* / *inference* / *estimate* |
| `confidence` | Low / Medium / High, with a short justification |
| `status` | Draft · Proposed · Confirmed by user · Stale · Rejected |
| `links` | Typed relations to other entities |

### 3.2 Entity types
| Group | Entities | Mainly produced by |
|---|---|---|
| Intent | Idea (raw input), Problem, Objective, Outcome, UserPersona | GENESIS |
| Requirements | FunctionalRequirement, NonFunctionalRequirement (with measurable target), Constraint | GENESIS, QUANTUM |
| Knowledge | Concept, Prerequisite, GlossaryTerm | COGNITO |
| Evidence | Source, ExistingSolution, Approach, Limitation | ORACLE |
| Validation | Assumption (unverified / validated / invalidated), FeasibilityFinding, DifferentiationPoint, Risk | VERITAS |
| Architecture | Component, Responsibility, Interface, DataEntity, DataStore, InfrastructureElement | ATLAS |
| Relations | Dependency, DataFlow | NEXUS |
| Analysis | Estimate (value + range + method + assumptions), TechnologyOption, Criterion, Score | QUANTUM |
| Decisions | Decision (options, criteria, choice, rationale; ADR-style) | ATLAS / QUANTUM / user |
| Exploration | ArchitectureVariant, Enhancement, ImpactReport | EVOLVE |
| Plan | Milestone, WorkPackage, TestStrategyItem | NEXUS, QUANTUM, VERITAS |
| Meta | OpenQuestion (raised by any engine) | all engines → CORE |

### 3.3 Traceability chains (checked by CORE)
- **Problem → Objective → Requirement → Component → Interface → Test strategy item**
- **Claim → Source** (or an explicit label)
- **Decision → Options → Criteria → Evidence / Estimates**
- **Risk → affected Components / Assumptions → Mitigation**
- **Milestone → Components → Dependencies** (the roadmap order must respect the dependency graph)

---

## 4. Engine Contracts

Each engine is defined by what it **reads**, what it **writes**, the blueprint sections it **owns**, and what it must **never** do.

### GENESIS — Understanding & Reconstruction
- **Reads:** the raw Idea and the user's answers.
- **Writes:** Problem, Objectives, Outcomes, UserPersonas, Functional and Non-Functional Requirements (draft), Constraints, OpenQuestions (missing information).
- **Owns:** §1–§6.
- **Techniques:** structured interviewing (asks the fewest questions that resolve the most ambiguity), separating the problem from the proposed solution, extracting requirements and assigning priorities (MoSCoW).
- **Never:** silently fills gaps. Anything inferred is marked as an *assumption*.

### COGNITO — Knowledge & Concepts
- **Reads:** Requirements, the candidate domain, the user's stated skill level.
- **Writes:** Concepts, Prerequisites, GlossaryTerms, each linked to the components or requirements that need them.
- **Owns:** §7–§8.
- **Never:** turns explanations into step-by-step implementation tutorials.

### ORACLE — Research
- **Reads:** Problem, Requirements, Concepts.
- **Writes:** Sources, ExistingSolutions, Approaches, Limitations, each with a retrieval record.
- **Owns:** §9.
- **Sources (to be confirmed, see Q5):** scholarly indexes (for example arXiv, Semantic Scholar, OpenAlex), public code hosting search, package registries, general web search.
- **Never:** cites anything it did not retrieve during the session. It reports "no evidence found" rather than fabricating.

### VERITAS — Validation
- **Reads:** everything GENESIS and ORACLE produced; later, ATLAS and QUANTUM outputs.
- **Writes:** Assumption statuses, FeasibilityFindings, a feasibility verdict (*Proceed* / *Proceed with changes* / *Reconsider*), DifferentiationPoints, Risks, TestStrategyItems.
- **Owns:** §10–§12, §23, §27.
- **Never:** gives a verdict without its reasoning, the evidence behind it and a confidence level.

### ATLAS — Architecture
- **Reads:** Requirements, Constraints, Feasibility findings, Approaches.
- **Writes:** Components, Responsibilities, Interfaces, DataEntities, DataStores, InfrastructureElements, TechnologyOptions, architecture Decisions.
- **Owns:** §13–§15, §18–§21.
- **Never:** produces runnable source code, executable migrations or deployable infrastructure configuration. Interface contracts and schemas are design-level only.

### NEXUS — Relationships & Dependencies
- **Reads:** the Architecture entities.
- **Writes:** Dependencies, DataFlows, Milestones and WorkPackages ordered by dependency (critical path).
- **Owns:** §16–§17, §26 (roadmap ordering).
- **Never:** changes the architecture itself. It flags cycles and orphaned components to ATLAS.

### QUANTUM — Quantitative Analysis
- **Reads:** Components, Infrastructure, NFR targets, TechnologyOptions.
- **Writes:** Estimates (effort, infrastructure, cost, performance) as **ranges with method and assumptions**, Scores against weighted Criteria, sensitivity analysis showing which assumptions move the result most.
- **Owns:** §22; co-owns §12, §18, §21, §26.
- **Techniques:** three-point (PERT) estimation, Monte Carlo ranges where useful, back-of-envelope capacity models, weighted decision matrices.
- **Never:** gives single-point estimates without uncertainty. Note: QUANTUM's internal calculations are VISION's own analysis. They do not implement the user's project.

### HOLO — Visual Representation
- **Reads:** the whole Project Model.
- **Writes:** nothing to the model. It renders architecture diagrams, dependency graphs, DFDs, ER diagrams, roadmap timelines and risk matrices.
- **Owns:** the visual layer of every section.
- **Never:** draws something that is not in the model. Diagrams are views, never a second source of truth.

### EVOLVE — Improvement & Exploration
- **Reads:** the whole model.
- **Writes:** ArchitectureVariants, Enhancements, ImpactReports (what changes if a variant or enhancement is adopted).
- **Owns:** §24–§25.
- **Never:** applies a change itself. The user adopts or rejects it, and CORE propagates the change.

### VISION CORE — Orchestration & Consistency
- **Responsibilities:** runs the workflow, validates and commits engine proposals, enforces traceability (Section 3.3) and boundary rules (Section 7), propagates changes, gathers OpenQuestions (§28), assembles and exports the blueprint.
- **Never:** lets an engine write outside its contract.

---

## 5. Blueprint Section Ownership Matrix

| § | Section | Owner | Contributors | Built mainly from |
|---|---|---|---|---|
| 1 | Project overview | GENESIS | CORE (final synthesis) | Problem, Objectives |
| 2 | Problem statement | GENESIS | — | Problem |
| 3 | Objectives & outcomes | GENESIS | — | Objective, Outcome |
| 4 | Target users | GENESIS | ORACLE | UserPersona |
| 5 | Functional requirements | GENESIS | VERITAS | FunctionalRequirement |
| 6 | Non-functional requirements | GENESIS | QUANTUM (measurable targets) | NonFunctionalRequirement |
| 7 | Technical domain explanation | COGNITO | ORACLE | Concept |
| 8 | Knowledge prerequisites | COGNITO | — | Prerequisite |
| 9 | Existing solution research | ORACLE | — | Source, ExistingSolution |
| 10 | Differentiation analysis | VERITAS | ORACLE | DifferentiationPoint |
| 11 | Assumptions & constraints | VERITAS | GENESIS | Assumption, Constraint |
| 12 | Technical feasibility | VERITAS | QUANTUM | FeasibilityFinding |
| 13 | System architecture | ATLAS | HOLO | Component, InfrastructureElement |
| 14 | Component decomposition | ATLAS | — | Component |
| 15 | Component responsibilities | ATLAS | — | Responsibility |
| 16 | Dependency graph | NEXUS | HOLO | Dependency |
| 17 | Data-flow diagrams | NEXUS | HOLO | DataFlow |
| 18 | Technology evaluation | ATLAS | QUANTUM, ORACLE | TechnologyOption, Score, Decision |
| 19 | Database design | ATLAS | HOLO | DataEntity, DataStore |
| 20 | API & interface specs | ATLAS | — | Interface |
| 21 | Infrastructure requirements | ATLAS | QUANTUM | InfrastructureElement, Estimate |
| 22 | Resource & cost estimates | QUANTUM | — | Estimate |
| 23 | Risk analysis | VERITAS | QUANTUM | Risk |
| 24 | Alternative architectures | EVOLVE | ATLAS, QUANTUM | ArchitectureVariant, ImpactReport |
| 25 | Recommended features | EVOLVE | VERITAS | Enhancement |
| 26 | Implementation roadmap | NEXUS | QUANTUM | Milestone, WorkPackage |
| 27 | Testing & evaluation strategy | VERITAS | ATLAS | TestStrategyItem |
| 28 | Open questions | CORE | all engines | OpenQuestion |

**"Not applicable" policy:** a section can be marked N/A only with a one-line justification. For example, §19 for a stateless tool: "No persistent data; all state is transient." An empty section with no explanation counts as an incomplete blueprint.

---

## 6. Workflow

```mermaid
flowchart TD
    A[Raw idea] --> G[GENESIS: understand and rebuild]
    G --> Q1{Checkpoint 1<br/>User confirms the<br/>idea baseline}
    Q1 -- revise --> G
    Q1 -- confirmed --> P1[COGNITO: concepts]
    Q1 -- confirmed --> P2[ORACLE: research]
    P1 --> V[VERITAS: validate assumptions,<br/>feasibility and differentiation]
    P2 --> V
    V --> Q2{Checkpoint 2<br/>Feasibility verdict}
    Q2 -- reconsider --> G
    Q2 -- proceed --> AT[ATLAS: architecture]
    AT --> NX[NEXUS: dependencies and data flows]
    NX --> QU[QUANTUM: estimates and scoring]
    QU --> Q3{Checkpoint 3<br/>Key architecture and<br/>technology decisions}
    Q3 -- change --> AT
    Q3 -- decided --> EV[EVOLVE: alternatives and enhancements]
    EV --> Q4{Checkpoint 4<br/>Adopt or reject<br/>proposals}
    Q4 -- adopt --> AT
    Q4 -- done --> C[CORE: consistency audit,<br/>VERITAS risks and test strategy,<br/>NEXUS roadmap]
    C --> H[HOLO: render]
    H --> B[Engineering Blueprint export]
```

**Workflow rules**
- **Checkpoints are the points where the user decides.** Between checkpoints, engines work on their own.
- **Iteration is normal.** Any change after a checkpoint goes through impact propagation (D5): affected entities are marked stale and only the engines that own them run again.
- **A "Reconsider" verdict is a valid outcome, not a failure.** Showing early that an idea is not feasible, or already exists, is valuable on its own.
- **Exit rule:** the blueprint can be exported only when the quality gates in Section 8 pass, or when each failing gate is acknowledged and listed under §28.

---

## 7. Enforcing the Boundary

| Mechanism | What it does |
|---|---|
| **No capability** | No sandbox runs user-project code; no repository write or deployment integrations. Research integrations are read-only. |
| **Artefact allowlist** | Allowed output types: prose, tables, diagrams, conceptual and logical schemas, interface contracts, pseudocode, formulas, decision records. |
| **Design-artefact labelling** | Every code-shaped artefact is marked *"Design artefact, not for direct execution"*. |
| **Pseudocode first** | Algorithms are explained in pseudocode or formulas. Language-specific snippets are allowed only where they clarify an interface, and are kept short. |
| **Boundary check in CORE** | Before committing, CORE flags output that looks like implementation (complete files, build configuration, executable migrations, long blocks of language-specific code) and sends it back to the engine to be reduced to design level. |
| **Refusal with a hand-off** | If the user asks VISION to "now write the code", VISION explains its scope and offers the blueprint export as the hand-off to the implementation team. |

---

## 8. Blueprint Quality Model

A blueprint is judged on six dimensions. The automated gates run in CORE; the rest are rubric-based.

| Dimension | Gate / measure |
|---|---|
| **Completeness** | All 28 sections are present; N/A is justified; every Component has responsibilities and interfaces. |
| **Consistency** | Every traceability chain in Section 3.3 resolves. There are no orphan components, no requirement left unaddressed, no dependency cycles left unexplained, and the roadmap order respects the dependencies. |
| **Evidence** | Share of factual claims backed by retrieved sources; zero unlabelled unsupported claims. |
| **Decision traceability** | Every technology or architecture choice has a Decision record with options, criteria and rationale. |
| **Honest uncertainty** | Every estimate is a range with its assumptions; key unknowns appear in §28. |
| **Specificity** | The content is specific to *this* project. Generic text that would fit any project is penalised (rubric item plus a "swap test"). |

**The independent team test (main acceptance test):** give the blueprint to engineers who were not part of the session. Without contacting the author, they must be able to explain the system, list what they would build first, and identify what is still undecided.

---

## 9. Evaluation Plan (designed now, run once VISION exists)

1. **Benchmark set of ideas** (about 20–30), covering:
   - vague one-liners;
   - well-specified ideas;
   - technically unrealistic ideas (VISION should say "Reconsider");
   - ideas that already exist (VISION should find the existing solutions);
   - ideas across the v1 domains: web, mobile, backend, data, classical ML, deep learning and LLM-based apps (see D8);
   - at least one hybrid idea with a hardware part, to test the out-of-scope handling.
2. **Golden blueprints:** hand-written expert blueprints for a subset of the set, with VISION's own blueprint as the first.
3. **Scoring:** the Section 8 rubric, scored by human reviewers plus automated gate checks.
4. **Regression:** the benchmark is re-run whenever prompts, models or engines change.

---

## 10. Risks to VISION Itself

| Risk | Impact | Mitigation |
|---|---|---|
| Invented research or citations | Destroys trust | D3 evidence-or-label; ORACLE cites only what it retrieved; links are checked |
| Generic blueprints that read the same for every project | No real value | Specificity rubric, swap test, GENESIS clarification loop |
| Contradictions between sections | Blueprint is unusable | D1 single Project Model plus CORE consistency gates |
| Overconfident estimates | Bad decisions | Ranges, sensitivity analysis, assumptions stated |
| Drift back into code generation | Wrong product | D6 no capability plus boundary check plus positioning |
| High LLM cost or latency per blueprint (28 sections, many engine calls) | Product too expensive or slow | Section-level caching, stale-only recomputation, using smaller models where they suffice |
| Ideas too vague to plan | Blueprint built on guesses | Clarification checkpoint; a "minimum viable idea" threshold before going further |
| Confidentiality of user ideas | Users won't trust it with real projects | Clear data policy; research queries never include more of the idea than needed |
| Quality is hard to measure | No way to improve | Section 9 evaluation plan, defined before building |

---

## 11. MVP Scope Options

| Option | Description | Advantages | Disadvantages |
|---|---|---|---|
| **A — Thin and wide** *(recommended)* | All 10 engines at basic depth; all 28 sections generated, some shallow | Proves the Project Model and consistency across the whole blueprint; the core promise is visible on day one | Some sections are shallow at first |
| **B — Deep and narrow** | Only Understanding, Research and Validation (§1–§12) done to a high standard | Highest quality on the most differentiating part | No architecture yet, so the "blueprint" promise is unmet; the Project Model is not tested end to end |
| **C — Conversational first** | A chat-style planning assistant that builds the model as you talk; export comes later | Fastest to show | Risks becoming "just a chatbot"; consistency guarantees come late |

**✅ Decided: A — thin and wide** (see Section 14, D13). VISION's distinguishing value is a *complete, consistent, traceable* blueprint, and only Option A tests that early. Depth is then added engine by engine.

---

## 12. Phase 0 Deliverables & Sequence

| ID | Deliverable | Depends on | Done when |
|---|---|---|---|
| P0-1 | Product Definition | — | ✅ `PRODUCT_DEFINITION.md` agreed |
| P0-2 | Project Model specification: entities, fields, relations, versioning, provenance | P0-1 | Every one of the 28 sections can be traced to entities. ✅ *Approved: [`PROJECT_MODEL_SPEC.md`](./PROJECT_MODEL_SPEC.md) v1.0 (D19)* |
| P0-3 | Engine contract specification: inputs, outputs, failure modes, prompting and retrieval strategy | P0-2 | Each engine fits on one page; no ownership overlaps ✅ *Approved: [`ENGINE_CONTRACTS.md`](./ENGINE_CONTRACTS.md) v1.0 (D22)* |
| P0-4 | Blueprint template specification: per-section required content, rendering rules, N/A policy, export formats | P0-2 | Template reviewed against two sample ideas ✅ *Approved: [`BLUEPRINT_TEMPLATE.md`](./BLUEPRINT_TEMPLATE.md) v1.0 (D24)* |
| P0-5 | Workflow & checkpoint specification, including impact propagation | P0-3 | All of Section 6 specified, including failure and retry paths ✅ *Approved: [`WORKFLOW_SPEC.md`](./WORKFLOW_SPEC.md) v1.0 (D25)* |
| P0-6 | Evidence & research policy: allowed sources, citation format, credibility scoring | P0-3 | Approved source list (see Q5) |
| P0-7 | Boundary policy: allowlist, checks, refusal and hand-off behaviour | P0-1 | Test cases written for the boundary check |
| P0-8 | Quality & evaluation plan: rubric, benchmark ideas, golden-blueprint protocol | P0-4 | Benchmark list and rubric frozen |
| P0-9 | **VISION's own blueprint** (dogfooding): VISION's architecture, technology stack, LLM strategy, storage, UI, cost | P0-2 to P0-8 | All 28 sections complete; passes the independent team test. 🟡 *In progress: architecture part ✅ approved in [`ARCHITECTURE.md`](./ARCHITECTURE.md) (D16); other sections pending* |
| P0-10 | Build roadmap for Phase 1+ | P0-9 | Milestones, ordered by dependency, with effort ranges |

**After Phase 0, at a high level (to be refined in P0-10).** Following D13 (thin and wide), the build starts with an end-to-end walking skeleton, then adds depth:
- **Phase 1 — Walking skeleton:** the Project Model, CORE and all nine other engines at basic depth (D13). One idea goes in; all 28 sections, the web reader and one export come out. The benchmark (Section 9) runs from this phase onward.
- **Phase 2 — Trust:** ORACLE citation integrity (D11), VERITAS validation depth, CORE consistency gates.
- **Phase 3 — Architecture and analysis depth:** ATLAS, NEXUS and QUANTUM.
- **Phase 4 — Exploration and presentation:** EVOLVE impact analysis, interactive HOLO diagrams, all four export formats (D12).
- **Phase 5 — Hardening:** cost and latency targets (Q10), reliability and fallbacks (D10), accessibility.

Implementation starts only after P0-9 is approved.

---

## 13. Open Decisions for You

Each has a suggested default so planning can continue, but each changes the design.

| # | Decision | Suggested default |
|---|---|---|
| ~~Q1~~ | ~~**Primary target users for v1**~~ | ✅ **Decided:** students and independent builders. See Section 14, D7 |
| ~~Q2~~ | ~~**Domain scope**~~ | ✅ **Decided:** software + ML/data systems. See Section 14, D8 |
| ~~Q3~~ | ~~**Product form**~~ | ✅ **Decided:** web app. See Section 14, D9 |
| ~~Q4~~ | ~~**LLM provider strategy**~~ | ✅ **Decided:** provider-agnostic, Groq as default. See Section 14, D10 |
| ~~Q5~~ | ~~**Research sources and budget**~~ | ✅ **Decided:** free scholarly and code APIs plus one paid web-search API. See Section 14, D11 |
| ~~Q6~~ | ~~**Blueprint export formats**~~ | ✅ **Decided:** interactive web, PDF, DOCX and Markdown. See Section 14, D12 |
| ~~Q7~~ | ~~**MVP shape**~~ | ✅ **Decided:** A — thin and wide. See Section 14, D13 |
| ~~Q8~~ | ~~**Interaction depth**~~ | ✅ **Decided:** four checkpoints; at most 7 questions per clarification round. See Section 14, D14 |
| ~~Q9~~ | ~~**Collaboration**~~ | ✅ **Decided:** single user in v1, with read-only share links. See Section 14, D15 |
| ~~Q10~~ | ~~**Targets per blueprint:** acceptable time and cost to generate one full blueprint~~ | ✅ **Decided: D18** (free tier plus paid plans; targets below, validated by benchmark in P0-9) |

---

## 14. Decision Log

### D7 — Primary v1 users: students and independent builders *(decided 2026-12-28, answers Q1)*

**Who this means**
- Students: final-year, capstone and thesis projects, hackathons, coursework.
- Independent builders: solo developers, indie hackers, early founders, small teams of one to five people.

**Why this group**
- Their need is high. They often start from a vague idea, have no senior engineer to review it, and can't afford to build the wrong thing.
- They tolerate a v1 that is still maturing.
- Their projects are small enough that a full 28-section blueprint stays readable.

**How this changes the design**

| Area | Consequence |
|---|---|
| **COGNITO** becomes central | Asks for the user's skill level and explains concepts at that level. Every skill gap is listed as a **Prerequisite** with suggested learning resources (§8). |
| **GENESIS** | Expects very vague ideas ("an app that helps students study"). The clarification loop is more guided: it offers example answers and choices rather than open-ended questions. |
| **ORACLE** | Gives academic sources equal weight with existing products and repositories, because students need related work for reports and project reviews. Citations come in a standard academic format. |
| **VERITAS** | Treats **originality** as a first-class check: "Has this been done already? What would make it novel enough?" This is a frequent question in academic project reviews. It flags scope that is unrealistic for the time available, such as a semester, as a risk. |
| **QUANTUM** | Estimates in the units this group plans in: **person-hours per week, weeks or semesters, team of one to five, part-time**. Costs prioritise free tiers, student credits and a monthly personal budget, not enterprise pricing. |
| **ATLAS** | Prefers well-documented, widely taught technologies that the team can actually use, and states the learning cost of each technology choice (linked to COGNITO prerequisites). |
| **NEXUS / roadmap (§26)** | Plans milestones around academic calendars and demo dates, and suggests a minimum demonstrable version early. |
| **EVOLVE** | Separates the "must-have for the deadline" scope from "stretch goals" and "future work". The last of these is a standard section of academic reports. |
| **Export (Q6)** | A report-friendly export (PDF/DOCX with numbered sections, figures and a reference list) becomes higher priority. |
| **Boundary** | More important for this group, because students will ask VISION to "just write it". The refusal-with-hand-off behaviour (Section 7) must stay helpful: it should point to the roadmap and prerequisites, not just say no. |
| **Academic integrity** | VISION is positioned as a *planning and learning aid*. The blueprint records which decisions the user made at each checkpoint, which helps show who did the work. |
| **Cost per blueprint (Q10)** | This group is price-sensitive, so cost per blueprint becomes a hard design constraint, not a later optimisation. |
| **Evaluation (Section 9)** | About 70% of the benchmark ideas will be student or indie-scale projects. Golden blueprints should include at least one capstone project and one solo-builder product. |

**Not in v1 because of this decision:** team workspaces with roles and permissions, enterprise compliance requirements, and integration with corporate tools. These stay possible later because of D1 (Project Model) and Q9.

### D8 — v1 domain scope: software and ML/data systems *(decided 2026-12-28, answers Q2)*

**In scope: project types GENESIS will recognise**

| Project type | Examples |
|---|---|
| Web applications | Platforms, dashboards, marketplaces |
| Mobile applications | Native or cross-platform apps |
| Backend services & APIs | REST/GraphQL services, integrations, automation |
| Desktop & CLI tools | Developer tools, utilities |
| Data systems | Pipelines, analytics, data warehouses, visualisation |
| Classical ML | Prediction, classification, recommendation, forecasting |
| Deep learning | Computer vision, speech, NLP models |
| LLM-based applications | Chatbots, retrieval-augmented generation (RAG), agents, AI features inside apps |

GENESIS tags each project with one or more of these types. The tags decide which ML-specific content is turned on below.

**Out of scope for v1:** IoT, embedded systems, electronics, robotics and mechanical design.

**Hybrid ideas** (for example, an app that reads from a camera on a Raspberry Pi): VISION plans the software and ML parts in full. Each hardware part becomes an **external component** with a defined interface (what data it sends, how often, in what format). Its internal design is listed under §28 as outside VISION's scope. VISION neither refuses the idea nor pretends to design the hardware.

**What ML adds to the design**

| Area | Additions for ML / LLM projects |
|---|---|
| **Project Model** | New entities: **Dataset** (source, size, licence, labelling needs, bias notes), **ModelOption** (approach, size, pretrained or trained from scratch), **Metric** (what "good" means, with a target), **Baseline** (the published or simple result to beat), **ExperimentPlan** (what to compare, which ablations, kept at design level). |
| **GENESIS** | Asks whether ML is actually needed. Many student ideas can be solved by rules or plain software, and saying so is valuable. |
| **COGNITO** | Explains ML concepts at the user's level, such as overfitting, train/test splits, embeddings and fine-tuning versus RAG. |
| **ORACLE** | Also searches dataset repositories, model hubs and benchmark results. It records the reported metrics of comparable published work as Baselines. |
| **VERITAS** | **Data feasibility comes first:** does a suitable dataset exist, can it legally be used, and is it big and clean enough? It checks that the claimed accuracy is realistic against published baselines and flags ethics, bias and privacy risks. |
| **ATLAS** | Designs the data pipeline, the training and inference split, model serving, and the monitoring needed for model quality drift. For LLM apps, it compares the options: prompting, RAG, fine-tuning, or a combination. |
| **QUANTUM** | Estimates GPU and compute time for training, cost per inference or per token for LLM APIs, and labelling effort, with free compute options for students. |
| **§19 Database design** | Extended to **data design**: dataset structure, feature definitions, vector stores where used. |
| **§20 Interfaces** | Includes model input/output contracts and prompt and response contracts for LLM components (design level). |
| **§27 Testing & evaluation** | Includes **ML evaluation**: offline metrics, comparison with baselines, error analysis, and evaluation of LLM output quality. |
| **Boundary** | VISION **designs** experiments and training plans. It does **not** train models, run experiments, download datasets for the user or write training code. |

### D9 — v1 product form: web app *(decided 2026-12-28, answers Q3)*

**Why a web app:** HOLO's diagrams need to be interactive, the checkpoints need a proper user interface, and students and solo builders can use it without installing anything. It also suits Option A (thin and wide), because the whole blueprint can be browsed in one place.

**Main screens (conceptual; the detailed design is part of P0-9)**

| # | Screen | Purpose | Engines behind it |
|---|---|---|---|
| 1 | **Projects** | List of the user's projects with their stage and blueprint completeness | CORE |
| 2 | **Idea intake** | Free-text idea plus optional context: deadline, team size, skill level | GENESIS |
| 3 | **Clarification** | Guided questions with example answers; ends at Checkpoint 1 (idea baseline) | GENESIS, COGNITO |
| 4 | **Research & validation** | Existing solutions, sources, assumptions, and the feasibility verdict at Checkpoint 2 | ORACLE, VERITAS |
| 5 | **Architecture workspace** | Interactive architecture, dependency and data-flow diagrams, plus decision records at Checkpoint 3 | ATLAS, NEXUS, QUANTUM, HOLO |
| 6 | **Explore alternatives** | Side-by-side comparison of variants and enhancements with their impact; adopt or reject at Checkpoint 4 | EVOLVE, QUANTUM |
| 7 | **Blueprint reader** | All 28 sections, navigable. Traceability links can be clicked (requirement → component → test) and every claim shows its source or label | CORE, HOLO |
| 8 | **Export** | Report-ready PDF/DOCX, Markdown and a read-only share link | CORE |

**What this decision brings with it**
- **Long-running work must happen in the background.** A full blueprint takes many engine calls, so the UI shows live progress for each engine and section, and the user can leave and come back.
- **Accounts and saved projects** are needed from v1, because blueprints build up over several sessions.
- **A read-only share link** lets students send the blueprint to a supervisor, reviewer or teammate. It is not editing collaboration (Q9 remains open).
- **Desktop browsers first,** because the diagrams and the blueprint need space. On phones, v1 aims for comfortable reading, not editing.
- **Accessibility:** every diagram has a text or table equivalent. The Project Model already holds that content (D1).

**Not in v1:** a command-line tool, a desktop app, native mobile apps and IDE plugins. An IDE plugin would also pull VISION towards the coding workflow that the boundary rules out.

**Still open and decided in P0-9:** the technology stack for the web app itself.

### D10 — LLM strategy: provider-agnostic, Groq as the default *(decided 2026-12-28, answers Q4)*

**The rule:** engines never name a model or a provider. They ask for a **capability tier**, and a single **model gateway** maps each tier to a concrete model through configuration. Switching provider or model is then a configuration change plus a benchmark run, not a redesign.

**Capability tiers**

| Tier | Used for | Engines |
|---|---|---|
| **Reasoning (large)** | Rebuilding ideas, architecture design, feasibility judgements, alternatives, tradeoffs | GENESIS, ATLAS, VERITAS, EVOLVE, QUANTUM (interpretation) |
| **Fast (small)** | Summarising sources, extracting entities, formatting, writing diagram descriptions, simple classification | ORACLE, COGNITO, HOLO, CORE |
| **Guard (classifier)** | Screening retrieved web content for prompt injection; the boundary check on outputs | ORACLE intake, CORE |
| **Embedding** | Semantic search over sources and the Project Model; finding duplicate requirements and claims | ORACLE, CORE |

**What any provider or model must support** (a model that falls short cannot fill a tier):
- **Structured output** (JSON matching a schema, or tool calling). Engines write *proposals* to the Project Model, and CORE rejects any that don't match the schema.
- **A context window large enough** for the Project Model slice that the engine reads.
- **Settings that give repeatable results** (for example, low temperature) for validation and scoring.
- **A data-handling policy we can accept** for user ideas (checked in P0-6 and P0-9).

**Groq as the default — what was checked (2026-12-28)**
- API access from this environment works; the model list was retrieved successfully.
- The models listed include large and small open-weight language models, safety and prompt-guard classifiers, and speech-to-text models. This covers the **Reasoning**, **Fast** and **Guard** tiers.
- **Gap: no embedding model is listed.** The Embedding tier needs a second source: another provider, or a small open-weight embedding model hosted by VISION. This is a new open item for P0-9.
- Models offered by any provider change over time. The concrete model for each tier is chosen in P0-9 by running the Section 9 benchmark, not taken from this snapshot.

**Design consequences**
- **Provenance includes the model:** `produced_by` records the engine, prompt version and model ID. Any blueprint content can be traced to what produced it, and benchmark regressions can be explained.
- **Prompts are versioned design assets,** one set per engine, kept separate from the gateway.
- **Fallback:** each tier can have a second model, used on rate limits or outages. Groq's real rate limits and per-token prices are measured in P0-9 against the cost-per-blueprint target (Q10), which matters for price-sensitive users (D7).
- **Model changes go through the benchmark:** a new model is adopted only if the benchmark scores don't drop.
- **Self-hosting later stays possible,** because the default models are open-weight. It is not part of v1.

**Not decided here:** the specific model for each tier, the embedding solution, and the fallback provider. All three are chosen in P0-9.

### D11 — Research sources: free scholarly and code APIs plus one paid web-search API *(decided 2026-12-28, answers Q5)*

**The rule:** free structured APIs come first. The paid web-search API fills the gaps they leave, mainly **commercial products, documentation and recent work** that scholarly and code indexes don't cover. It is the only research source with a per-query cost, so it is used deliberately, never by default.

**Source families**

| Family | Candidate sources (final list in P0-6) | What ORACLE gets from them | Credibility signals recorded |
|---|---|---|---|
| **Scholarly** | OpenAlex, Semantic Scholar, arXiv, Crossref (for DOI checks) | Papers, approaches, reported results (Baselines, D8), citation counts | Peer reviewed or preprint, venue, year, citation count |
| **Code & open source** | Public code-hosting search, package registries (for example npm, PyPI) | Existing open-source projects, libraries, how mature they are | Stars, last activity, licence, maintainers, release history |
| **ML artefacts** | Model and dataset hubs | Pretrained models, datasets (D8) | Licence, size, downloads, documentation quality (model or dataset cards) |
| **Web (paid)** | One web-search API, chosen in P0-6 from the current options | Commercial competitors, product pages, official docs, recent posts | Domain type (official, vendor, blog, forum), publication date |

**Credibility ranking:** peer-reviewed work and official documentation rank above preprints and maintained open-source projects, which rank above vendor marketing, blogs and forums. VERITAS weighs evidence by this ranking, and the blueprint shows the type of every source, so a claim backed only by a blog post looks different from one backed by a paper.

**Citation integrity (makes D3 concrete)**
- **Every scholarly citation must resolve** to a DOI or arXiv ID through an API lookup. A citation that does not resolve is removed.
- **Every source keeps the quoted excerpt that supports the claim,** with its URL and retrieval date. VERITAS checks that the excerpt actually supports the claim, not just that the source exists.
- **Open-access content only:** abstracts, metadata, and full text where it is openly licensed. No paywalled full text.
- **"No evidence found" is a valid result.** ORACLE reports it explicitly; it never fills the gap.

**Search strategy**
- ORACLE builds its queries from the Project Model (Problem, Concepts, Requirements), not from the user's raw text.
- **Coverage check:** before §9 is marked complete, ORACLE must have searched all three categories (academic, open source and commercial) and recorded what each search found.
- **Freshness:** §9 states *"Research current as of [date]"*. The user can re-run the research later, and the change propagation in D5 shows what the new results affect.

**Safety, privacy and terms**
- **Fetched content is untrusted data, never instructions.** It passes through the Guard tier (D10) before any engine reads it.
- **Minimal queries:** search queries use abstracted keywords, never the user's full idea text, because they go to third parties. This protects users' unpublished ideas (D7).
- **Respect each source's terms:** use official APIs with keys where required, honour rate limits, and do not scrape sites whose terms forbid it.
- Terms, free-tier limits and prices for each source are **checked in P0-6** (they change), not assumed here.

**Budget controls for the paid search**
- A **cap on web-search queries per blueprint**, set from the cost-per-blueprint target (Q10).
- **Caching of public search results** (paper and project metadata) across projects. Cached entries hold public data only, never anything from a user's project.
- Free sources are queried first; web search runs only for categories they left uncovered.

**Not in v1:** patent search, paywalled databases, social media, and scraping sources without an official API. Patent search is a candidate for later, because it would strengthen the differentiation analysis (§10).

### D12 — Export formats: interactive web, PDF, DOCX and Markdown *(decided 2026-12-28, answers Q6)*

**The rule:** all four formats are rendered from the **same Project Model snapshot** (D1) through one rendering pipeline. No format is written separately, so their content cannot drift apart.

| Format | Main reader | What it is for | How diagrams appear |
|---|---|---|---|
| **Interactive web** (read-only share link) | Supervisors, reviewers, teammates | Full detail: traceability links can be clicked, and every claim shows its source | Interactive (zoom, highlight connected items) |
| **PDF** | Project reviews, submissions, printing | A finished report that is ready to hand in | Static vector images with numbered captions |
| **DOCX** | Students adapting it to a university report template | Editable: proper Word heading styles (so the table of contents updates) and captioned figures | Images with captions |
| **Markdown** | Developers, the team's own repository or wiki | Plain text that fits into the team's own docs | Mermaid text blocks (render on GitHub and similar sites) with image fallbacks |

**Report structure (PDF and DOCX)**
1. **Cover page:** project title, author(s), date, blueprint version, and "Prepared with PROJECT VISION".
2. **Contents,** list of figures and list of tables.
3. **Parts I–V with sections 1–28,** numbered exactly as in the Product Definition.
4. **References** in a selectable citation style: IEEE by default (common in engineering), with APA as an option. Built from ORACLE's verified sources (D11).
5. **Appendices:** the traceability matrix (requirement → component → interface → test), decision records, glossary (from COGNITO), and the checkpoint decision log, which records which decisions the user made and supports academic integrity (D7).

**What every export carries**
- Blueprint version, generation date, and "research current as of [date]" (D11).
- The **design-artefact label** on every code-shaped artefact (Section 7).
- Any **quality gates that failed** and were acknowledged (Section 8), listed openly in §28 and not hidden.
- A text or table version of every diagram (accessibility, D9).

**Export options in v1**
- **Full blueprint** (all 28 sections plus appendices).
- **Executive summary** (2–3 pages: problem, verdict, architecture overview, key decisions, estimates, top risks), for supervisors and quick reviews.

**Snapshots and versions:** each export is a fixed snapshot of one blueprint version. A share link can point either to that version or to "always latest".

**Boundary note:** exporting Markdown is the user's action, done by downloading a file. VISION never pushes files into repositories (D6).

**Checking it works:** the evaluation (Section 9) includes a **cross-format consistency check**. For the same blueprint, all four exports must contain the same sections and the same number of requirements, components, risks and references.

**Not in v1:** LaTeX export, direct export to Google Docs or Notion, and slide decks. LaTeX is the strongest candidate for later, because many theses use it; until then, Markdown can be converted.

**Still open (P0-9):** the rendering technology for each format.

### D13 — MVP shape: thin and wide *(decided 2026-12-28, answers Q7)*

**The rule:** the first working version runs **every engine end to end and produces all 28 sections**, each at a defined **minimum depth**. Depth is then added engine by engine, without changing the structure.

**Minimum depth per engine (the MVP floor)**

| Engine | Must do in the MVP | Deepened later |
|---|---|---|
| **GENESIS** | One clarification round; Problem, Objectives, Personas, prioritised Requirements; assumptions labelled | Several adaptive rounds; smarter choice of questions |
| **COGNITO** | Key Concepts and Prerequisites at the user's stated skill level | Learning paths with resources; finer adaptation to skill level |
| **ORACLE** | All three categories searched (academic, open source, commercial); only verified citations (D11 integrity rules apply from day one) | Wider coverage, credibility scoring, extraction of published results as Baselines |
| **VERITAS** | Feasibility verdict with reasoning; assumption statuses; top risks; simple originality check | Deeper originality analysis, detailed ML data-feasibility checks (D8), risk scoring |
| **ATLAS** | Components, responsibilities, main interfaces, conceptual data model, technology choices with brief decision records | Detailed interface contracts, infrastructure detail, technology comparisons |
| **NEXUS** | Dependency graph and main data flows; roadmap order that respects dependencies | Critical path, parallel work streams, academic-calendar planning |
| **QUANTUM** | Three-point estimates (effort and monthly cost) with assumptions | Monte Carlo ranges, sensitivity analysis, capacity and performance models |
| **HOLO** | Static architecture, dependency and data-flow diagrams | Interactive diagrams; ER, timeline and risk-matrix views |
| **EVOLVE** | One alternative architecture and a short enhancement list | Comparison of several variants; full impact reports (D5) |
| **CORE** | Workflow with all 4 checkpoints, schema validation, the boundary check, core traceability gates | Stale-only recomputation, full gate suite, caching |

**What is always required, even in the MVP** (these are the product's identity and cannot be postponed):
- The **evidence-or-label rule** (D3) and **citation integrity** (D11).
- The **boundary** (D6, Section 7): no code generation, at any depth.
- The **single Project Model** (D1): no section is written outside it.
- **Honest N/A and gaps:** a shallow section says it is shallow, and lists what is missing under §28.

**MVP is done when**
1. A benchmark idea (Section 9) goes through all 4 checkpoints and comes out as a complete 28-section blueprint in the web reader, plus at least one file export (PDF first, D12).
2. The core consistency gates pass: no orphan components, every requirement mapped to a component, every roadmap item respecting its dependencies.
3. Zero unresolved or invented citations across the benchmark run.
4. Zero boundary violations across the benchmark run.
5. A first baseline score on the Section 8 rubric is recorded, to measure deepening against.

**Deepening order after the MVP** (driven by D7, what students and solo builders value most): **trust first** (ORACLE, VERITAS) → **understanding** (COGNITO, GENESIS) → **estimates students plan with** (QUANTUM, NEXUS roadmap) → **architecture detail** (ATLAS) → **exploration and visuals** (EVOLVE, HOLO). This matches the Phase 1–5 outline in Section 12.

### D14 — Interaction: four checkpoints, a bounded question budget *(decided 2026-12-28, answers Q8)*

**The rule:** the user is asked to decide at exactly **four checkpoints** (Section 6). **Between checkpoints, engines never interrupt.** A question that comes up mid-run is recorded as an **assumption** plus an **OpenQuestion**, and is shown at the next checkpoint.

**How every checkpoint works**
- It shows a **short summary**, never the full 28 sections.
- Each decision comes with **VISION's recommendation pre-selected** and a one-line reason.
- **"Accept all recommendations"** is always available. A user who wants speed gets through a checkpoint in one click; a user who wants control can change anything.
- **A user override is respected and recorded.** If an override conflicts with a constraint (for example a deadline or budget), VERITAS flags the conflict as a risk instead of blocking it.
- **Every decision goes into the checkpoint decision log** (exported as an appendix, D12; supports academic integrity, D7).
- Because work runs in the background (D9), the user can **leave at a checkpoint and come back later**.

**The four checkpoints**

| # | Checkpoint | VISION shows | The user decides | Possible outcomes |
|---|---|---|---|---|
| 1 | **Idea baseline** | Rebuilt problem, objectives, personas, top requirements (MoSCoW), constraints (deadline, team size, skill level), assumptions made so far | Confirm or edit; answer the remaining questions or let VISION assume | Confirmed → research starts · Revise → GENESIS runs again |
| 2 | **Feasibility verdict** | Verdict (*Proceed* / *Proceed with changes* / *Reconsider*), key evidence, overlap with existing solutions and originality, top risks | Proceed, accept the proposed scope changes, reshape the idea, or stop | Proceed → architecture · Reshape → back to GENESIS · **Stop → feasibility report** (see below) |
| 3 | **Key decisions** | Architecture style, main technology choices (each with a decision record and a recommended option), summary estimates | Accept, choose another listed option, or enter their own choice | Decided → EVOLVE · Change → ATLAS runs again for the affected parts |
| 4 | **Proposals** | Alternative architectures and enhancements, each with its impact on effort, cost and risk | Adopt, reject, or **defer to "future work"** | Adopt → change propagates (D5) · Done → final assembly and export |

**Stopping at Checkpoint 2 is a valid ending.** The user can export a **feasibility report**: sections 1–12 plus §28, with §13–§27 marked N/A and the verdict as the justification. For a student, learning early that an idea already exists or isn't feasible is a useful result in its own right.

**Question budget (GENESIS at Checkpoint 1)**
- **At most 7 questions per round,** ordered by how much ambiguity each one resolves.
- Questions are **multiple choice with example answers** where possible, always with a free-text option.
- **"Let VISION assume"** is available for every question. The answer becomes a labelled assumption (D3), visible in §11 and revisitable later.
- **One round in the MVP** (D13); later, up to three adaptive rounds, and only if the first round leaves critical gaps.

**After export:** any checkpoint can be reopened later. Changes then propagate through D5, and only the affected sections are regenerated.

**Hypothesis to test (not a commitment):** a full blueprint should take **under 30 minutes of the user's active time** across all four checkpoints. This is measured during the evaluation (Section 9) and revised against Q10.

### D15 — Collaboration: single user in v1, designed for teams later *(decided 2026-12-28, answers Q9)*

**The rule:** each project has **one owner account**, and only the owner can edit it or answer checkpoints. Other people see the work through **read-only share links** (D9, D12).

**Covering student teams without accounts for each member** (D7: teams of one to five)
- The owner enters **team members as part of the project's context** (name or role, skills, hours per week), with no accounts needed. QUANTUM uses this for estimates, COGNITO for skill gaps, and NEXUS for splitting the roadmap into parallel work streams.
- Feedback from teammates or a supervisor happens **outside VISION** in v1. The owner brings it in by reopening a checkpoint (D14), and the change propagates (D5).
- **The decision log records the account owner** as the decision-maker. For a team project, the exported log names the owner as the person responsible for recording the team's decisions.

**Share links**
- Each link is **unguessable, revocable** and can be given an **expiry date**.
- A link shows the **blueprint and the decision log**, at a fixed version or "always latest" (D12). It never shows the clarification transcript, engine traces or unpublished drafts.
- Viewers need no account and cannot edit or comment.

**Privacy and ownership**
- The owner can **delete a project and all its data,** including cached content that belongs to it (shared caches hold public data only, D11).
- Project content is never visible to other users. It is used outside the project only with the owner's explicit consent, for example as a benchmark example.

**Designing now so teams can be added later without a redesign**
- **Every change records the person who made it**, in the envelope's `produced_by` (Section 3.1), alongside the engine, prompt version and model (D10). In v1 that person is always the owner.
- **Ownership is an explicit field** on the project, not something assumed, so roles (owner, editor, reviewer, viewer) can be added later.
- **Checkpoints are the unit of change.** A future multi-user version can resolve conflicting edits per checkpoint decision, instead of merging free text.
- **Any future comments attach to Project Model entities** (a requirement, a component, a risk), not to page positions, so they survive re-rendering.

**Not in v1:** shared editing, roles and permissions, comments, notifications, and organisation or class workspaces. Class workspaces, where a supervisor follows several student projects, are a strong candidate for later given D7.

### D16 — System architecture approved *(decided 2026-12-28)*

[`ARCHITECTURE.md`](./ARCHITECTURE.md) v1.0 is approved as VISION's reference architecture. That covers:
- the modular monolith with API, engine workers and render workers;
- PostgreSQL as the single store;
- the five-step proposal pipeline;
- the persisted workflow with four checkpoint wait states;
- the Model and Research Gateways;
- HOLO as a deterministic render service;
- domain packs;
- the future-enhancement scope and the boundary exclusions.

**Change control:** any later change to the architecture needs a new decision record here, plus an update to the ADR table (Section 11 of the architecture).

**Still open and not blocked by this approval:** A1 (Q10 cost ceiling) to A6 in Section 14 of the architecture.

### D17 — Visual direction approved *(decided 2026-12-28)*

The visual direction shown in the coded prototype ([`prototype/`](../prototype/README.md)) and specified in [`UX_DESIGN_SPEC.md`](./UX_DESIGN_SPEC.md) v1.0 is approved. That covers:
- the colour system, including the accessible muted text `#7A889C` (U3) and engine colours paired with two-letter codes (U2);
- typography (Geist, Manrope, Geist Mono) and the restrained, card-light layout;
- the provenance marks (user-provided, AI-inferred, user-confirmed, uncertain);
- the workspace shell: project-scoped navigation, section lists nested in the left region, a collapsible contextual inspector;
- progressive disclosure (L0/L1/L2) and a table alternative for every diagram;
- the motion approach: scroll-driven only on wide screens, no pinning on phones or with reduced motion.

U1 (engine divisions) and U4 (text and links only at idea input in v1) are adopted as proposed.

**What this does not approve:** the prototype's code is not production code. It uses illustrative data and simulated timing, and is rebuilt properly in Phase 1 from the design tokens. The landing sections 03–05 and the remaining engine workspaces are designed later against this direction.

### D18 — Business model: free tier plus paid plans; time and cost targets per blueprint *(decided 2026-12-28, answers Q10)*

**Business model.** VISION has a free tier and paid plans. **Plans differ in volume and depth, never in trust.** Every plan gets verified citations, the evidence-or-label rule, the no-code boundary, the decision log, all four export formats (D12), share links, deletion and accessibility. Students must never get a less honest blueprint because they pay less.

| | Free | Paid (shape only; prices not set) |
|---|---|---|
| Full blueprints per month | 2 (a stop at Checkpoint 2 counts as one) | Higher allowance |
| Research budget per blueprint | Standard (web-search cap, source count) | Larger |
| Exploration | One alternative architecture (MVP depth, D13) | More alternatives and what-if re-runs |
| Queue | Standard | Priority |
| Later features (v1.x) | — | Version comparison, deeper engine modes |

Prices are **not** set here. They must cover the allowance × the cost ceiling below, plus infrastructure, with a margin, and are tested with students before launch. Free-tier abuse is limited by account verification, per-account rate limits and the per-run budget guard.

**Cost estimate (first pass, to be replaced by measurement).** Assumptions:
- About 135 model calls per full blueprint, including 25% for repairs and retries.
- About 0.9M input and 0.16M output tokens.
- Groq's listed prices on 2026-12-28: $0.33 / $0.71 per million input / output tokens for the Reasoning-tier candidate, and $0.17 / $0.36 for the Fast-tier candidate.
- 15 web searches at $5–$15 per 1,000 (the API is not chosen yet, A4).

| Item | Estimate per full blueprint |
|---|---|
| Model calls | ≈ $0.29–$0.36 (lower figure with prompt caching) |
| Web search | ≈ $0.08–$0.23 |
| Embeddings, rendering, storage | ≈ $0.02–$0.05 (assumption) |
| **Total variable cost** | **≈ $0.40–$0.65** |

**Targets.** The Model Gateway's budget guard (ARCHITECTURE §7) enforces the ceilings.

| Target | Value |
|---|---|
| Cost per full blueprint | **Aim ≤ $0.50, hard ceiling $1.00** (all variable costs) |
| Cost of a feasibility report (stop at Checkpoint 2) | ≤ $0.25 |
| Re-run after a change at a checkpoint | ≤ 30% of a full run, by regenerating only what is stale (D5) |
| Idea → Checkpoint 1 | ≤ 60 s |
| Checkpoint 1 → 2 (research and validation) | ≤ 5 min |
| Checkpoint 2 → 3 (architecture and analysis) | ≤ 4 min |
| Checkpoint 3 → 4 (alternatives) | ≤ 3 min |
| Final assembly and one export | ≤ 60 s |
| Total machine time | ≤ 15 min median, ≤ 25 min at the 90th percentile |
| User's active time | Under 30 min (hypothesis from D14) |

The estimate puts sequential generation at about 5 minutes. Most of the remaining time budget goes to fetching research sources, which runs in parallel.

**Risk found while estimating: shared rate limits.** Groq applies rate limits per organisation, not per end user. At the listed developer-plan limit of 250K tokens per minute, about 1.06M tokens per blueprint means roughly **14 full blueprints per hour across all users**. That suits a pilot but not a public free tier. Mitigations, decided in P0-9 and Phase 1:
1. A fair queue in the workflow engine. Free and paid runs share capacity, with paid runs prioritised. Users see their place in the queue and can leave and come back (D9).
2. Prompt caching. Groq states that cached tokens don't count toward rate limits, so prompts are structured with stable shared prefixes.
3. A second provider for each tier (D10), adding capacity as well as resilience.
4. A higher Groq tier before public launch. Its limits and terms aren't listed and need direct contact.

**What changes elsewhere:**
- ARCHITECTURE open item A1 is closed by this decision.
- P0-8 measures these targets on the benchmark set.
- P0-9 replaces the estimate with measured figures and sets the web-search cap.
- Phase 5 verifies the targets under load.

### D19 — Project Model specification approved *(decided 2026-12-28)*

[`PROJECT_MODEL_SPEC.md`](./PROJECT_MODEL_SPEC.md) v1.0 is approved as the logical model that every engine, the proposal pipeline, the renderers and the Phase 1 database are built from. That covers:
- the entity envelope with provenance kinds;
- the lifecycle, and the protection of user-confirmed content;
- changesets, versions and draft branches;
- the entity catalogue, including the ML pack and the GENESIS reconstruction entities;
- link types;
- the proposal format;
- gates G1–G22;
- the 28-section coverage matrix, staleness rules, engine write permissions and limits.

P0-2 is complete. P0-3 (engine contracts) and P0-4 (blueprint template) can now start; both depend only on P0-2.

**Change control:** any later change to entities, fields, link types or gates needs a new decision record here. Physical tables, indexes and code are Phase 1 work and must follow this specification.

### D20 — Implementation choices and order of work *(decided 2026-12-29)*

| Topic | Decision | Closes |
|---|---|---|
| Backend language | **TypeScript** for the API service and engine workers, matching the Next.js frontend. One set of schemas validates engine output, the API and the UI | Part of A5 |
| Hosting during development | **Local only**: Docker PostgreSQL on the developer's machine and in cloud sessions. Hosting is chosen before the first public pilot, from measured costs (D18) | Part of A5 (hosting deferred) |
| Accounts | **One built-in development user** until sign-in is added. Ownership fields are real from the start (D15), so adding sign-in is a contained change. The provider is chosen before any second person uses VISION | Part of A5 (auth deferred) |
| Web search | **Not in the first milestones.** ORACLE starts with GitHub and the free scholarly APIs. The paid API is chosen before the research-depth phase, by comparing candidates on real queries | A4 deferred |
| Embeddings | **A small open-weight model running locally** in the workers. No key, no per-call cost, and ideas stay on the server | A2 |
| Order of work | **Finish all remaining Phase 0 documents (P0-3 to P0-10) before product code**, as originally planned | — |
| First milestone | **Idea → Checkpoint 1 for real:** the foundations (database, Project Model, proposal pipeline, Model Gateway, workflow) plus GENESIS end to end. It is the first slice of the Phase 1 walking skeleton. The skeleton still ends with every engine at minimum depth and all 28 sections (D13) | — |
| Testers | **The owner only**, running locally with their own Groq key, until hosting and sign-in exist | — |

**Network note:** this cloud environment currently blocks the scholarly APIs and the model hub. They are requested when work first needs them: verifying source terms in P0-6, and building ORACLE and the embedding setup in Phase 1.

### D21 — Language: English only in v1 *(decided 2026-12-29)*

Ideas are accepted, and blueprints written, in **English only** in v1. Prompts, the benchmark set, the quality checks, the research queries and the citation styles are built and measured in one language. GENESIS detects input in another language and asks the user to restate the idea in English, without trying to translate it. Other languages are a later enhancement, added only once each one can be evaluated properly.

### D22 — Engine contracts approved; Project Model spec v1.1 *(decided 2026-12-29)*

[`ENGINE_CONTRACTS.md`](./ENGINE_CONTRACTS.md) v1.0 is approved. That covers the shared run, context, prompt, output and failure contract; the cross-engine feedback rule; the ten engine pages; and the ownership rules R1–R4.

Corrections E1–E12 are applied to [`PROJECT_MODEL_SPEC.md`](./PROJECT_MODEL_SPEC.md), which is now **v1.1**. Every field of every one of the 55 entity types has exactly one writer. QUANTUM gains a short Validate-stage task (overall effort range and risk scores before Checkpoint 2).

P0-3 is complete. Next: P0-4 (blueprint template).

### D23 — The AI-use statement and provenance marks are always included *(decided 2026-12-29)*

Every export (all variants, all four formats) carries:
- **Appendix E, the method and provenance statement:** the engines, model tiers and prompt versions used, the research dates, and the counts of user-provided, AI-inferred, user-confirmed and evidence-backed items;
- **a provenance mark on every item.**

**Neither can be removed by the user.** Students hand these blueprints in, so a supervisor must always be able to see what the student decided and what VISION inferred (D7, D14). Editing an exported DOCX afterwards is outside VISION's control. The web share link always shows the original.

### D24 — Blueprint template approved *(decided 2026-12-29)*

[`BLUEPRINT_TEMPLATE.md`](./BLUEPRINT_TEMPLATE.md) v1.0 is approved. That covers:
- the document model and fixed callouts;
- the global rendering rules: numbering, provenance marks, ranges and money, length and tone;
- the N/A policy;
- the content of all 28 sections;
- front matter, references and appendices A–E;
- the three variants and the format rules;
- renderer checks C1–C9;
- template changes T1–T10 from the review against StudyMate and LeafCheck.

P0-4 is complete. P0-8 (evaluation plan) can now start, and P0-5 (workflow) can start from P0-3.

### D25 — Workflow specification approved; Project Model spec v1.2 *(decided 2026-12-29)*

[`WORKFLOW_SPEC.md`](./WORKFLOW_SPEC.md) v1.0 is approved. That covers:
- the full state machine, including the ScopeChange, Merge, Refresh and Reopen states;
- stage tasks and exit gates;
- the Validate order (VERITAS → QUANTUM → VERITAS);
- the CP1 clarification round and own options at CP3;
- jobs, leases, fair queueing and concurrency;
- checkpoint shown sets and rules, with gate acknowledgement at export so that exactly four checkpoints remain;
- refresh planning and the stop rule;
- branch merge conflicts (resolving M3);
- failure and retry paths;
- per-stage time and budget with "degrade depth, don't fail".

Correction E13 is applied: ResearchCoverage gains `status` and `failure_note`, and the Project Model spec is now **v1.2**.

P0-5 is complete. Next: P0-6 (research policy).

### D26 — Start building now, beginning with VISION CORE *(decided 2026-12-29, changes D20's order of work)*

At the owner's request, product code starts now instead of after all Phase 0 documents. D20's other choices stand.
- **First:** VISION CORE, the Milestone 1 foundations. That means the Project Model package (entity registry, envelope, ownership, links, proposal schema), the PostgreSQL store with append-only versions, the five-step proposal pipeline, the workflow state machine and the job queue.
- **Then:** GENESIS end to end to Checkpoint 1, completing Milestone 1.
- **The remaining documents** (P0-6 research policy, P0-7 boundary policy, P0-8 evaluation plan, P0-9 VISION's own blueprint, P0-10 roadmap) are written alongside, each before the code that depends on it. P0-7's detection rules start as the simple rule set in the pipeline's boundary step and are replaced when P0-7 is approved.
- **Code follows the approved specifications.** Where code needs a detail they don't fix, the detail is recorded in code comments and in this log, not invented silently.

### D27 — Implementation details of the Project Model store and proposal pipeline *(recorded 2026-12-29, under D26; item 10 accepted by the owner)*

The specifications leave these details open. The code settles them as follows, and none of them changes an approved rule.
1. **References inside payloads are stored as keys** (e.g. `FR-012`), not internal UUIDs. Keys never change and are never reused (Spec 1.3). CORE still materialises every reference as an edge with real ids (Spec 7.1), recorded as `ref:<field>`, `evidenced_by` and `ref:assumption_refs`.
2. **Fields owned by another writer start empty.** Where a creator can't fill a field that another writer owns (R2), the field is nullable or starts empty: ProjectContext `name` and `one_line` (null until GENESIS names the project), `project_types` (empty until GENESIS classifies it). The spec's "at least one project type" rule is checked when Intake exits.
3. **The whole pipeline runs under a per-project lock,** in one transaction. Commits to one project are therefore serial, and what was validated is exactly what is committed. Rejections commit nothing but are logged with their step.
4. **Step 3 also drops dependants:** when a claim is dropped, any operation in the same proposal that refers to it is dropped too, and an OpenQuestion records it. The same applies to step 4 after one regeneration, and to creates beyond the Spec 13 limits.
5. **An engine may not retire a user-confirmed entity**, by the same protection rule as updates (Spec 3.3). It must suggest instead.
6. **Step 4 skips the user's own text.** The boundary governs VISION's output.
7. **The step 4 rule set is an initial one**, covering migrations, build and deployment config, scripts, long code blocks, and source-file-shaped text. P0-7 replaces it. The Guard-tier classifier plugs in later, behind the same interface.
8. **Only the main branch is implemented.** EVOLVE's draft branches arrive with EVOLVE; the `branch` column is already in place.
9. **Proposal-time gates:** step 5 checks reference resolution (including G15), reference types, base versions, cardinality and limits. Whole-model gates (G1, G14, G20, G21 and others) run at stage exits and Finalize, in the workflow.
10. **Field owners on confirmed entities (clarifies Spec 3.3).** Two approved rules conflicted. The ownership matrix gives GENESIS `name`, `one_line`, `project_types` and `enabled_packs` on the user's ProjectContext, but Spec 3.3 blocks engines from changing confirmed entities, and the user's own entities are confirmed from the start. Resolution:
    - a confirmed entity blocks every change except one: the **field's own owner (R2) may fill a field the user did not write**;
    - anything the user wrote or edited can still only be suggested.

    The same applies to Decision `recommended` (QUANTUM) beside the user's `chosen`.

### D28 — Implementation details of the workflow and job queue *(recorded 2026-12-29, under D26)*

1. **The whole state machine and every stage's task plan are data.** Tests compare them with the approved diagram and the stage table in [`WORKFLOW_SPEC.md`](./WORKFLOW_SPEC.md).
2. **A stage whose engine is not built yet waits.** Its jobs stay queued until a worker with that engine runs, so nothing is faked. A stage that needs a gate not built yet stops as `incomplete` and names the gate.
3. **The status `waiting_input`** is added for Intake waiting for a restated idea (D21). Workflow Spec 3 describes the wait but lists no status for it.
4. **Tolerated failures** follow Workflow Spec 7.1: COGNITO in Research, QUANTUM's Validate task and EVOLVE's tasks let the stage go on. Every other failed task makes the stage `incomplete`.
5. **Not built yet:**
   - Refresh planning and the Impact Engine (Spec 11): the Refresh stage stops as `incomplete`;
   - draft-branch Merge;
   - the budget guard and cost ledger, which arrive with the Model Gateway (built: D29).

   Each lands with the first engine that needs it.

### D29 — Implementation details of the Model Gateway and GENESIS *(recorded 2026-12-29, under D26)*

1. **Initial tiers** (Architecture 5.1). Reasoning tier: `openai/gpt-oss-120b`, falling back to `openai/gpt-oss-20b`. Fast tier: the reverse. Guard tier: `gpt-oss-20b`. All calls use Groq's strict JSON-schema output. These are starting values; the benchmark (P0-8) decides the final ones.
2. **Every answer is checked twice.** Groq checks the schema after generation and refuses an answer that breaks a limit (such as a length). The same schema is then checked again in VISION. Either failure is repaired at most twice with the exact problem named (Engine Contracts 1.5).
3. **The budget guard runs before each call.** It refuses a call whose worst-case cost would cross the project's ceiling ($1.00, D18), and the stage pauses as `paused_budget` (Workflow Spec 8) rather than failing. Every call, including failed ones, is written to the cost ledger with tokens, cost and latency.
4. **Free-plan limits are respected, not fought.** On Groq's free plan this account allows 8,000 tokens per minute and 100 requests per day per model. The gateway reads the rate-limit headers and waits for the token window. A call too large for the window is refused as `too_large`. Time spent waiting for the provider extends the task's timeout, up to 10 minutes in all, because waiting is not a hung worker.
5. **GENESIS reconstructs in three small calls:** intent (problem, objectives, outcomes, users, constraints, assumptions), then requirements grouped by feature, then the outside-in sketch. Each call reads what the previous one committed and fits within the free-plan window. Checkpoint 1 questions and the narratives read a brief one-line-per-item view of the model.
6. **The model never handles keys.** It uses local ids ("O1", "F2"); code maps them to temp refs and keys. A reference to an unknown key is dropped, never guessed, and keys written with typographic hyphens are normalised.
7. **No invented figures, enforced in code.** A number in an objective, outcome or NFR that does not appear in the user's own text makes the item rest on an Assumption saying the figure is VISION's estimate (Engine Contracts 1.4).
8. **Question ranking is deterministic** (Engine Contracts 3, step 3). Score = impact if wrong (1–3) × (1 + entities linked to or resting on the items asked about). Questions about unknown items, and duplicates, are dropped, and at most 7 are kept (D14). Each question stores what VISION would assume, so "Let VISION assume" needs no model call.
9. **Checkpoint 1 confirm makes the approved reconstruction the confirmed baseline.** Every still-proposed entity in CP1's shown set (Workflow Spec 5.1) is confirmed after the answers are applied. Items outside the shown set, such as NFRs, outcomes and `could`/`wont` requirements, stay `proposed`.
10. **Re-running a task replaces only its own unconfirmed output.** On a revise or a retry, GENESIS retires what the same prompt produced earlier and is still unconfirmed. Confirmed items and the user's answers are kept and given to the model as fixed.
11. **Prompts are versioned** (`genesis.intent@3` and so on), and every entity records the prompt version and model that produced it (D10).

### D30 — Implementation details of the web app for Checkpoint 1 *(recorded 2026-12-30, under D26)*

1. **The web app never calls the model.** Next.js server actions and route handlers read and write through VISION CORE only: every change a user makes is a proposal from the user through the five-step pipeline. A separate worker process (`packages/worker`) runs the engine jobs from the queue. `npm run dev` starts both.
2. **Live progress is a Server-Sent Events stream** per project, read from the workflow events table once a second. The page reloads its server data when an event arrives. There are no progress percentages: each understanding step is done when its real job or progress event says so, and shows its real result (UX spec 9).
3. **The screen follows the workflow state.** Intake and Clarify show Understanding; Checkpoint 1 waiting shows the perception view with the decision bar; after approval the Project Overview is the default and the approved reconstruction stays readable, and editable by the user, under Understanding without a decision bar.
4. **User actions at Checkpoint 1:** answer a question, let VISION assume (its stored assumption), or skip; confirm, edit, add or remove an element. An edit is refused if the item changed since it was shown. Removing retires the item as rejected by the user, kept in history. A refused change is explained in plain words with the check that refused it. Clarify (a question about one element) is not shown until it works.
5. **Only built areas are clickable.** Research, Architecture, Analysis, Evolution, Blueprint and Exports appear in the navigation muted and not clickable until their engines exist. A project waits at Research with its jobs queued and says so; nothing is simulated.
6. **Single local user** (D20): one built-in developer user owns every project, and each action and stream checks ownership, so sign-in can be added without changing them.
7. **The browser test** (`apps/web/e2e/checkpoint1.ts`) runs the real web app, worker and database with the scripted test model shared with the GENESIS tests, so it spends no model requests.

### D31 — Implementation details of COGNITO, ORACLE and the Research Gateway *(recorded 2026-12-30, under D26)*

1. **The Research Gateway** (`packages/research`) is a separate package that only fetches and cleans text. Sources in this version: GitHub (search plus README) for open source; OpenAlex, Semantic Scholar and arXiv for academic work. Every paper is resolved before it is kept: a DOI through Crossref, an arXiv id through arXiv, with a title-similarity check. A paper that cannot be resolved is left out and logged, never kept unverified (D11). Results are de-duplicated by DOI, arXiv id, URL and title.
2. **Privacy:** ORACLE sends only keyword queries, written from the confirmed problem, features and must/should requirements, then cleaned in code (lower case, no quotes or operators, at most six words). The idea text is never sent to a research source. Requests carry a generic user agent.
3. **Untrusted text is screened twice** before any engine reads it: a deterministic pre-screen for instruction-like text, then the Guard model in batches of five. A page with no verdict is dropped (fail-safe). Each screened page is shown to the reading model fenced and labelled as untrusted.
4. **Quotes are checked in code.** The reading model returns claims with quotes; a quote is kept only if it occurs in the fetched text (at least 20 characters, whitespace-normalised). Identical passages are stored once. The fetched text of every kept source is stored in the research log, so any excerpt can be checked again later.
5. **Synthesis rests on stored excerpts only.** Existing solutions, approaches and limitations must cite excerpt keys from this run; an entry citing nothing retrieved is dropped. The kind and URL of an existing solution come from its first cited source, not from the model.
6. **Coverage for all three categories** is always written (G12). A category whose sources all failed is "failed"; one with some failures, or with papers that could not be verified, is "partial", with the reason. Commercial products are recorded as "failed: not searched" until a web-search provider is chosen (D11, open item A4): their absence is stated, never implied to be "nothing found".
7. **CORE derives the credibility tier** of a Source from its type (peer-reviewed and official docs tier 1; preprints, repositories, packages and model cards tier 2; the rest tier 3). Engines cannot set it.
8. **COGNITO** lists domain concepts (each needed by at least one requirement, linked by `requires_knowledge`), a glossary, and prerequisites. A prerequisite is marked as the team's only when a team member lists the skill; otherwise its status is "unknown", and one Checkpoint 2 question asks about those skills. Learning effort is stored as a range in hours, marked as VISION's estimate.
9. **Re-runs** withdraw the engine's earlier unconfirmed output before writing new output; confirmed items are kept.
10. **Gaps left in the specification, handled for now:**
    - Learning resources for prerequisites (E11) are not retrieved yet. ORACLE runs in parallel with COGNITO, so the prerequisites do not exist when ORACLE searches; this is left to `COGNITO.link_resources` in Validate.
    - Baselines (BSL) are not written, because they need ATLAS's metrics.
    - Embedding-based de-duplication (D20) is deferred; de-duplication uses identifiers and titles.
    - Datasets are not searched yet, even for ML projects.
    - Semantic Scholar rate-limits requests without a key (HTTP 429). That is recorded as a partial gap; an API key can be added later.
11. **Network:** research needs api.github.com, raw.githubusercontent.com, api.openalex.org, api.semanticscholar.org, export.arxiv.org and api.crossref.org. The cloud development environment was given exactly these hosts, plus Groq.
12. **Measured on two live runs** (a revision-planner idea), each from the idea through Checkpoint 1 and Research:
    - each took about 6½ minutes and cost about $0.02 on Groq's free plan; ORACLE made 8 to 10 model calls and COGNITO 2 to 3.
    - The first run showed three faults: duplicate quotes, queries that missed the established term (spaced repetition), and a health-care review listed as an existing solution. They were fixed with quote de-duplication and prompt versions `oracle.queries@2`, `oracle.solutions@2` and `cognito.concepts@2`. The second run found on-topic papers and repositories only.
    - Still open: a narrative can cite a valid key for the wrong item (§9 once cited APR-004 for an idea that APR-004 does not cover). Mentions are checked to exist, not to match. VERITAS's claim checks (Validate) are where this belongs.

### D32 — Implementation details of VERITAS, QUANTUM and Checkpoint 2 *(recorded 2026-12-30, under D26)*

1. **Validate runs as the workflow spec orders it:** VERITAS checks ORACLE's claims (in parallel with `COGNITO.link_resources`), then validation pass 1, then QUANTUM's estimate and risk scores, then VERITAS's verdict and sections 10 to 12. The stage exits through gates G9, G12, G13 and G19 into Checkpoint 2.
2. **Claim checks:** every existing solution, approach and limitation ORACLE wrote is checked against the excerpts it cites, in batches of eight. An unsupported claim becomes an open question for Checkpoint 2 ("Unsupported claim: …"); a later run withdraws it if the claim now holds. The owner-engine repair round trip (Engine Contracts 6) is not built yet: these questions go to the user.
3. **Validation pass 1 is two model calls** (assumptions and findings; then differentiation and risks), so that each fits the free plan's 8,000 tokens per minute. One call was about 9,800 tokens and could never run.
   - A dimension the model leaves out is recorded by code as "Not assessed" with low confidence.
   - Evidence is kept only for excerpt keys that exist.
   - A differentiation point is dropped unless it compares against a real existing solution.
   - A risk category outside the spec's list becomes "other".
   - Key lists in the model's answer are generous on purpose; code keeps the known keys and trims each list to the stored cap. Strict caps cost a repair call each time the model cited one key too many (8 of 12 calls on the first live run).
4. **The model proposes inputs; code computes results (QUANTUM):**
   - The three effort points are sorted.
   - Learning hours come from COGNITO's prerequisite estimates: an unknown or missing skill counts in full, a partial one counts half.
   - The expected value is PERT, (low + 4 × likely + high) / 6.
   - Available hours are the stated hours per week × team size × weeks to the deadline. They are unknown, and said to be, when there is no deadline or no hours.
   - A risk's score is likelihood × impact, derived by CORE (G11: a score of 15 or more needs a mitigation).
5. **Deterministic verdict rules:**
   - The time finding is floored by code: a blocker when even the lowest effort exceeds the highest available hours; a concern when the expected effort exceeds the likely hours.
   - With any blocker, "proceed" is not offered to the model (the response schema leaves it out) and is re-checked after the call.
   - The verdict maps to VISION's recommendation at Checkpoint 2: proceed → Proceed; proceed with changes → Accept changes; reconsider → Reshape.
6. **Checkpoint 2 in the web app:**
   - The screen shows the verdict, required changes, effort against available hours, findings by dimension with their quotes, risks by score, differentiation, assumption statuses and the open questions.
   - Proceed and Reshape work, each confirmed in a dialog. A choice that differs from the recommendation is said in the dialog and logged.
   - Accept changes (ScopeChange, `GENESIS.apply_required_changes`) and Stop (the feasibility report) are shown disabled, with the reason, until those stages exist.
   - After Proceed the project waits at Architect for ATLAS.
7. **Not built yet:** learning-resource retrieval (`COGNITO.link_resources` records that none were retrieved); ScopeChange; the feasibility report; VERITAS Finalize (test strategy, ML evaluation); answering Checkpoint 2 questions in the web app.
8. **Daily limits:** Groq's free plan also limits each model to **200,000 tokens per day** (besides 8,000 per minute and 100 requests per day). One project from idea to Checkpoint 2 used about 100,000 tokens, most of them on the larger model, so the free plan allows about two projects a day.
   - On a daily limit the gateway now moves to the fallback model at once instead of waiting.
   - When every model of the tier is out, the stage stops with a plain reason ("the model service's daily allowance is used up; it frees up in about N minutes") and the user retries. It is not re-queued automatically.
   - This makes the Groq plan decision (open since D18) more pressing before any pilot.
9. **Measured on a live run** (the revision-planner idea, deadline 2027-03-01, 6–10 hours a week, one person), from idea to Checkpoint 2:
   - About 15 minutes and $0.04 in all, including a resume after pass 1 had failed for being too large.
   - **Verdict "reconsider", high confidence.** QUANTUM's inputs gave 245–560 hours (expected 391), including 165–350 hours of learning. Available time was 52–87 hours over 8.7 weeks, so code marked time a blocker. The required changes were sensible: cut to a minimal version, extend the deadline, plan the learning first.
   - Risks were scored 4 to 20, with the skill and schedule risks at 20.
   - **The claim check caught four unsupported ORACLE claims**, including the wrong APR citation noted in D31.
   - Two faults were fixed after the run: the reasoning named a response field ("time_finding effect = blocker"), fixed in `veritas.verdict@2`; and a risk cited a temporary label ("F4") from the prompt. A fresh run to confirm the fixes was stopped by the daily token limit and is still to do.

### D33 — Implementation details of ATLAS, NEXUS, QUANTUM's analysis and Checkpoint 3 *(recorded 2026-12-31, under D26)*

1. **Architect runs as four ATLAS tasks in order:** decompose; interfaces and data; technology and decisions; infrastructure and sections 13 to 15 and 18 to 21. Each task makes one or two model calls sized for the free plan's 8,000 tokens per minute. The stage exits through gates G1, G2, G3 (acknowledgeable) and G22.
   - Decompose drops a component the team builds that implements no requirement. A follow-up call assigns any must or should requirement left uncovered (G1).
   - A technology option named in two decisions is stored once.
   - ATLAS never recommends: `recommended` is QUANTUM's field. The first decision is always the overall architecture style.
   - References can now be dotted paths into lists of objects (a data entity's `associations.target`), so nested references are checked and stored like any other.
2. **MapAndQuantify:** NEXUS, then QUANTUM. Gates G4, G6, G7 and G8. G5 waits for the roadmap (Finalize).
   - NEXUS maps dependencies (component to component or infrastructure) and data flows, and writes sections 16 and 17.
   - A deterministic check finds cycles among hard runtime dependencies. A cycle becomes an open question for Checkpoint 3. NEXUS never changes the design; the ATLAS repair task is not built.
   - NEXUS proposes no dependency on a technology option, because none is decided before Checkpoint 3 (`uses_technology` comes after the decisions).
3. **The model proposes inputs; code computes results (QUANTUM):**
   - Three-point build hours per component, and monthly cost per infrastructure element, each labelled as evidence or assumption.
   - The whole-project effort is the sum of the component ranges plus learning hours. It updates the Validate estimate in place unless the user edited it.
   - Monthly cost is the sum of the element ranges.
   - Criterion weights come from 1–5 importance values, normalised to sum to 1 (G7).
   - Scores are 0–10. Weighted totals and the recommendation (the highest total) are computed in code. A tie is reported, not broken silently.
   - Decisions are scored in batches of at most about 24 cells per call.
4. **Robust answers on the fallback model:** model-facing enums in ATLAS and NEXUS are plain strings with the allowed values as a hint. Code maps them onto the list (`loose()` in engine-kit, and technology categories by meaning), so a close variant no longer fails at the provider. The single-option reason moved into the rationale. List caps stay generous and code trims (as in D32).
5. **The gateway remembers a model that is out for the day** until its allowance frees up, instead of asking it again on every retry.
6. **Checkpoint 3 in the web app** (Workflow Spec 5.1):
   - Key decisions: each decision with its options, criteria and weights, the scores (justifications one click away), computed totals and the recommended option pre-selected.
   - The user can choose another option. Overrides are named in the confirm dialog and recorded (`decided_by` = accepted_recommendation, user_override or user_choice), then Checkpoint 3 is decided.
   - "Add your own option" is shown disabled with the reason: it needs ATLAS to describe the option and a Refresh, neither of which is built.
   - The architecture view lists components, interfaces, data entities and stores, infrastructure with costs, dependencies and data flows, summary first.
   - After Checkpoint 3 the project waits at Evolve for EVOLVE.
7. **Narratives must not misstate computed results.** The §22 call gets a "Capacity" line computed in code (effort against available time, with the ratio) and is told that every decision is still open. All narrative prompts now forbid naming VISION's engines or checkpoints.
8. **Not built yet:**
   - adding the user's own option and the Refresh path;
   - the ATLAS cycle-repair task;
   - `uses_technology` links after decisions;
   - the ML pack (model options, metrics);
   - work packages, the roadmap and G5 (Finalize);
   - answering Checkpoint 3 questions in the web app.
9. **Measured on a live run** (the revision-planner idea, deadline 2027-03-01, 6–10 hours a week, one person), from idea to Checkpoint 3:
   - About 28 minutes of model time over two runs, 125,600 tokens and $0.044. 40 of 70 calls succeeded; most failures came before the fixes in points 4 and 5.
   - **Validate ran cleanly this time, confirming the D32 fixes.** Verdict "reconsider".
   - **The larger model ran out of its daily allowance partway through Architect**, so everything after that ran on the smaller model. The smaller model broke the strict ATLAS schemas (a cardinality variant, technology categories, a missing field), and the stage failed. That led to points 4 and 5. After the fixes the resumed run reached Checkpoint 3 in about 5 minutes, all on the smaller model.
   - The design: 8 components (2 external), 25 responsibilities, 8 interfaces, 8 data entities in 3 stores, 6 key decisions with computed recommendations (for example React Native 7.29 against Flutter 7.0), 19 dependencies, 12 data flows (6 sensitive), and effort 267–506 hours against 52–87 available.
   - **Faults found:**
     - §22 said the available time "comfortably" covered the effort, and that an option "is chosen";
     - §18 described VISION's own process;
     - NEXUS made components depend on undecided technology options;
     - infrastructure was split into a "compute" element for each on-device component;
     - the architecture-style decision had only one option.
   - The first four are fixed in prompts and code (`quantum.narrative@2`, `atlas.narratives_a@2`, `atlas.narratives_b@2`, `nexus.relations@2`, `atlas.infra@2`), but are not yet confirmed on a live run.
   - One project to Checkpoint 3 needs about 125,000 tokens, which is more than half the larger model's daily allowance. Choosing a paid Groq plan (open since D18) is now the main blocker for anyone else trying VISION.

### D34 — Implementation details of EVOLVE, CORE's impact reports, HOLO's diagrams and Checkpoint 4 *(recorded 2026-12-31, under D26; E15 approved by D35)*

1. **HOLO's diagrams are deterministic code** (`packages/holo`, Engine Contracts 11). From the Project Model it builds four diagram specifications: system architecture, dependency graph, data flows and data model.
   - Every node and edge maps to an entity key. The same specification gives the Mermaid text and a table with the same rows (D9), so the diagram and its accessible version cannot disagree.
   - Edges between the same two parts merge. More than two personas are drawn as one "Users" node. A diagram over 40 nodes splits by group, with an overview.
   - Labels are escaped, and the browser renders Mermaid in strict mode. Mermaid loads only when a diagram is shown.
   - The Render stage (HTML, PDF, DOCX, Markdown documents) is not built; it follows Finalize.
2. **Correction E15 (Project Model Spec 14.5, approved by D35):** draft branches are not stored yet, so a variant keeps its changes as a structured list.
   - The list holds `choose` (one of the decision's own options), `remove`, `change` and `add` (with EVOLVE's effort estimate). Nothing touches the main design until Merge.
   - An enhancement names the parts it `touches` and carries EVOLVE's `effort_hours`.
   - An impact report keeps its `score_changes` and a `basis_note`.
   - The user owns `decision_state`.
   - Recorded in the spec, so the spec-agreement test keeps code and spec together.
3. **EVOLVE in the Evolve stage** (Engine Contracts 10):
   - **The alternative architecture is one R-tier call.** Code keeps only valid changes and requires at least one decision to choose a different option. Without one, the task fails, because it would not be an alternative architecture.
   - **Enhancements are one R-tier call, three to six of them.** Duplicates and unknown keys are dropped. When the effort already exceeds the time available, must-for-deadline is demoted to stretch. QUANTUM's per-component estimates are given for scale.
   - **Summaries and sections 24–25 are one F-tier call.** The current choice of each decision and the enhancement scope groups are computed lines the sections must state exactly.
4. **CORE.impact_reports is deterministic** (no model call):
   - **Affected parts:** the decisions and components the proposal changes, and their neighbours (dependencies, interfaces, flows). Only types a report may name are kept.
   - **Effort change:** EVOLVE's estimate for added parts, minus QUANTUM's estimates of removed parts. Changed parts are stated as not estimated.
   - **Score changes:** the weighted totals of the options a variant chooses, from QUANTUM's scores.
   - **Risks to re-check:** risks linked to affected parts, schedule risks when effort moves, and skill and technical risks when technology choices change.
   - **Monthly cost changes** are stated as not computed.
   - **A caution flag** is added when an enhancement's estimate exceeds the combined estimates of the components it touches.
5. **Checkpoint 4 in the web app (Evolution area):**
   - The alternative architecture with what it changes and its tradeoffs, and the enhancements by scope, each beside its impact.
   - A score change is flagged when the option scores lower on the user's criteria.
   - Keep open, defer or reject each proposal. **Adopt is shown disabled with the reason** (Merge and Refresh are not built), and the server refuses it too. Finish leads to Finalize.
6. **A queued job now waits per task, not per engine.** Finalize's jobs belong to built engines whose tasks are not built. Before this change they would have shown as running forever. The worker exports `BUILT_TASKS`.
7. **Live run** (Study Scheduler, from the real Checkpoint 3 design, about $0.007 for the stage):
   - **The variant was sound:** switch to Flutter and SQLite, chosen from ATLAS's own options, with real score changes (Flutter 7.0 against React Native 7.29; SQLite 6.93 against Realm 8.21).
   - **The enhancements were sound,** and all of them were correctly kept out of must-for-deadline, since the project is over capacity.
   - **CORE failed on old data:** the project's dependencies predated the D33 fix and pointed at technology options. Fixed by filtering affected types.
   - **Faults in the model's text, fixed in prompts and code:** §24 named a database that was never chosen; §25 put stretch items under "for the deadline"; a summary called a listed score change "not available"; and on the fallback model, enhancement estimates were larger than the components they change (dark mode at 80–160 h).
   - **What was verified live:** the §24 and §25 fixes. The summary wording and the estimate calibration were not confirmed, because the larger model's daily allowance was used up.
8. **Not built yet:** Merge and Refresh (adopting a proposal); draft-branch storage; cost deltas; Finalize (roadmap, final gates, §26–§28); HOLO's documents.

### D35 — Correction E15 approved *(decided 2026-12-31)*

The user approved correction E15 (D34 item 2). The Project Model spec moves to v1.3:
- an architecture variant keeps its changes as a structured list until Merge;
- an enhancement names the parts it touches and carries EVOLVE's effort estimate;
- an impact report keeps its score changes and how they were computed;
- the user owns each proposal's decision state.

Nothing in the code changes; it already follows E15. When draft branches are stored, the list can move onto the branch without changing what the user sees.


### D36 — Finalize built and tested live *(recorded 2026-12-31)*

Finalize runs after Checkpoint 4 and stops at Render, whose job (HOLO's documents) waits because Render is not built.

1. **Steps.** Finalize has three steps:
   - VERITAS writes the test strategy and sections 23 and 27; NEXUS plans the roadmap and section 26; COGNITO checks the knowledge prerequisites. These three run in parallel.
   - GENESIS rewrites section 1.
   - CORE runs the audit.

   The Workflow Spec's step 2 ("every owner refreshes its stale narratives") is §1 only, because staleness is not built. The step is GENESIS's own task, since a CORE job may not write GENESIS's section.
2. **Computed, not written.** Some facts are worked out in code, never by a model:
   - the roadmap's coverage, cycles, order, target dates and deadline fit;
   - the test coverage of the must-have requirements;
   - section 28.

   The deadline fit and the coverage are the first line of §26 and §27, so prose cannot reword them. An overrun becomes an open question.
3. **Scope.**
   - VERITAS adds no new risks (QUANTUM owns their scores); it adds a mitigation only to a risk scoring 15 or more that has none.
   - The ML pack (metrics and experiment plans) is not built; G17 checks dataset licences only.
   - COGNITO adds a prerequisite only for a chosen technology that no recorded skill covers, and then adds a paragraph to §8 without rewriting it. It says in an open question that the new learning time is not in QUANTUM's estimate.
4. **Audit.** CORE runs every gate and records the findings to acknowledge before the stage ends, so §28 lists them and they are not recorded twice. The template checks C1–C9 belong to Render.
5. **Live test.** Three runs on the Study Scheduler project, each started from the same Checkpoint 4 backup, about $0.005 each.
   - **Run 1** reached Render, and its output had these faults, each fixed:
     - COGNITO added four prerequisites that duplicate existing ones. Its coverage check now also matches distinctive words ("Realm", "Firebase") and skips architecture styles.
     - COGNITO's §8 rewrite dropped the earlier skills. §8 is now added to, never replaced.
     - §23 quoted a stale "120 hours" from a risk written before the estimate. The prompt now gives the current figures (385 h; 51–86 h available).
     - §26 inverted one build-order dependency. Each package's order is now stated as "starts only after".
     - Sections repeated their title on the first line. Code now drops it.
   - **Run 2** stopped at G5, which is correct behaviour for the order the planner produced: the planner and G5 could not handle a component built over several packages. Correction E16 (Project Model spec 14.6) proposes the rule both now use. A regression test from this case fails on the old code.
   - **Run 3** reached Render with every blocking gate passing and four findings to acknowledge (G3 once, G16 three times). Its §23, §26 and §8 were correct.
6. **Web app.** A new "Roadmap & tests" area shows the milestones and their work packages with effort, the deadline fit, the test strategy with coverage, the risks with mitigations and §28. The overview shows Parts IV and V.

E16 changes the wording of gate G5 in the approved Project Model spec, so it needed the user's approval (given in D37).

### D37 — Correction E16 approved *(decided 2027-01-01)*

The user approved correction E16 (D36 item 5). The Project Model spec moves to v1.4. Gate G5 now reads: if Component A has a hard Dependency on B, every WorkPackage covering A has B covered by itself or by a WorkPackage not ordered after it. A component can be built first and extended later. What it needs must be started no later than any work on it.

Nothing in the code changes; NEXUS's planner and the gate already follow E16.

### D38 — How HOLO renders and exports the blueprint *(recorded 2027-01-01)*

Implementation choices for the Render stage (the blueprint template's open item B3). None of them changes an approved spec.

1. **One document model, many outputs.** HOLO.render assembles a document model (Parts I–V, sections 1–28, front matter, references, Appendices A–E) from one Project Model version. It runs template checks C1–C9 and stores the result in a new `renders` table; the project then reaches Ready. Rendering never writes to the Project Model. The web Blueprint view and every file are made from the same render, so they show the same headings and counts.
2. **Files on request.** PDF, DOCX and Markdown are made only when the user asks, by the worker between engine jobs, and stored in an `exports` table (bytes in Postgres while VISION runs locally for one user; object storage once it is hosted). A failed file can be made again; a second request for a file that exists or is being made returns the same one.
3. **Tools.** Chromium, driven by Playwright on the worker, draws each Mermaid diagram (SVG for PDF, PNG for DOCX and Markdown) and prints the PDF: A4, a running header, "Page X of Y", tagged, with an outline. The `docx` library writes Word with Heading 1–3 styles, a contents field, numbered captions and image alt text. A small ZIP writer packs the Markdown with its images. The web app does not load Chromium; only the worker does.
4. **Diagrams that print readably.** HOLO picks the direction (left-right or top-down) and page orientation that print each diagram largest. A diagram too wide for a portrait page gets its own landscape page, and no diagram runs past one page. Each diagram is still followed by its table.
5. **What is rendered.** Only the full blueprint. The feasibility report and the executive summary variants are not built yet, which check C9 notes. Sharing a read-only link stays disabled until VISION is hosted with accounts (D20).
6. **Provenance in every file.** Every file carries the provenance marks and Appendix E, and neither can be turned off (D23).

Live check: the Study Scheduler project rendered with all nine template checks passing (20 gates passed, 2 acknowledged). The three files were made in about 6 seconds: a 64-page PDF, a DOCX that opens at 60 pages, and a Markdown ZIP with 7 diagrams. The first PDF printed the architecture diagram too small and let a tall flowchart run past its page; item 4 fixed both.
