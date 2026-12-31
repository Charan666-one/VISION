# PROJECT VISION — Project Model Specification

> **Status:** ✅ Approved · v1.3 · 2026-12-31. v1.0 was approved by D19; v1.1 applies ownership corrections E1–E12 from [`ENGINE_CONTRACTS.md`](./ENGINE_CONTRACTS.md) Section 2 (D22); v1.2 adds correction E13 from [`WORKFLOW_SPEC.md`](./WORKFLOW_SPEC.md) (D25); v1.3 adds correction E15 for EVOLVE's proposals (D34, approved by D35).
> **Change control:** any change to entities, fields, link types or gates needs a new decision record in the Phase 0 Plan.
> **Phase 0 deliverable:** P0-2. Exit criterion: *every one of the 28 blueprint sections traces to entities* (Section 10).
> **Builds on:** D1–D16 in [`PHASE_0_PLAN.md`](./PHASE_0_PLAN.md) and the approved [`ARCHITECTURE.md`](./ARCHITECTURE.md) (Sections 4 and 6).
> **Scope:** a logical specification. It defines *what* is stored and the rules it obeys. Physical table layout, indexes and code come in Phase 1.

---

## 0. Purpose and Reading Guide

The Project Model is VISION's **single source of truth** (D1). Engines propose changes to it (D2), the proposal pipeline validates them, and every blueprint section is rendered from it.

| Section | Defines |
|---|---|
| 1 | Conventions: notation, IDs, schema rules (strict-compatible, ADR-009) |
| 2 | The common envelope carried by every entity |
| 3 | Lifecycle: statuses and transitions, including protection of user-confirmed content |
| 4 | Versioning: changesets, versions, branches, snapshots |
| 5 | The entity catalogue (core) |
| 6 | The ML/Data domain pack entities |
| 7 | Relations: reference fields and links |
| 8 | Proposals: what engines send to CORE |
| 9 | Consistency gates (invariants) |
| 10 | Blueprint section coverage (the exit criterion) |
| 11 | Staleness propagation (D5) |
| 12 | Engine read slices and write permissions |
| 13 | Limits |
| 14 | Changes from the Phase 0 Plan, and open items |

---

## 1. Conventions

### 1.1 Type notation used in this document

| Notation | Meaning |
|---|---|
| `string(n)` | Short text, at most *n* characters |
| `text(n)` | Long text, at most *n* characters; a limited Markdown subset (paragraphs, lists, emphasis) |
| `int`, `number`, `bool`, `date`, `datetime` | Usual meanings; dates in ISO 8601 |
| `enum{a, b}` | Closed set of values; nothing outside the set is valid |
| `ref<T>` | Reference to an entity of type T (or `ref<T1\|T2>` for several types) |
| `list<X>` | Ordered list; may be empty unless stated as `list<X>[1..]` |
| `X?` | **Nullable:** the field is always present, but its value may be `null` |
| `Range<unit>` | `{low: number, likely: number, high: number, unit: string}` with low ≤ likely ≤ high |

### 1.2 Strict-compatible schema rules (ADR-009)

Every entity payload and every proposal is defined as a JSON Schema that works with **strict structured-output mode** (checked against Groq's documentation, 2026-12-28):
1. **Every field is required.** "Optional" means *nullable* (`X?`), never "may be missing".
2. **`additionalProperties: false` on every object.**
3. **Closed enums** for every categorical field.
4. **No free-form maps** (objects with arbitrary keys). Repeated structures are lists of fixed-shape objects.
5. **String length limits** on every string. The validator enforces them even where the model's decoder can't.

The same schema is used for generation, for validation in the proposal pipeline (step 1) and for storage, so there is exactly **one schema per entity type**, versioned with the domain pack that defines it.

### 1.3 Identifiers

| Identifier | Form | Purpose |
|---|---|---|
| `id` | UUID | Internal; never shown to users |
| `key` | Type prefix + number within the project, e.g. `FR-012`, `CMP-004` | Human-readable; appears in the blueprint, traceability matrices and student reports |

- A key is assigned at first commit, **never changes and is never reused**, even after deletion.
- Prefixes are listed with each entity type in Sections 5 and 6.

---

## 2. The Common Envelope

Every entity has these fields. Engines **never** set envelope fields directly; CORE fills them in when committing (Section 8).

| Field | Type | Meaning |
|---|---|---|
| `id` | UUID | Internal identity |
| `key` | string | Human-readable key (1.3) |
| `project_id` | UUID | Owning project |
| `type` | enum (entity types) | One of the types in Sections 5–6 |
| `schema_version` | string | Version of the entity schema it was validated against |
| `version` | int | Entity version, +1 on every committed change |
| `branch` | enum{main, draft:<id>} | `main`, or an EVOLVE draft branch (4.3) |
| `status` | enum{proposed, confirmed, stale, rejected, superseded} | Lifecycle state (Section 3) |
| `provenance` | object, see below | Where the content came from (D3) |
| `confidence` | `{level: enum{low, medium, high}, justification: string(300)}` | How sure the producer is |
| `produced_by` | object, see below | Who or what made the latest change (D10, D15) |
| `created_at`, `updated_at` | datetime | Timestamps |
| `changeset_id` | UUID | The changeset that produced this version |
| `payload` | object | Type-specific fields (Sections 5–6) |

**`provenance`**

| Field | Type | Meaning |
|---|---|---|
| `kind` | enum{evidence, user_stated, assumption, inference, estimate, derived} | The basis of the content |
| `excerpt_refs` | list<ref<SourceExcerpt>> | Required (at least 1) when `kind = evidence` |
| `assumption_refs` | list<ref<Assumption>> | The assumptions this content depends on |
| `basis_note` | string(500)? | Short explanation, e.g. the reasoning behind an inference |

- `user_stated`: the user said it (intake, clarification answers, checkpoint edits).
- `derived`: computed deterministically from other entities, e.g. a risk score.

**`produced_by`**

| Field | Type | Meaning |
|---|---|---|
| `actor_type` | enum{engine, user, system} | `system` covers CORE's deterministic changes |
| `actor` | string(80) | Engine name and version (e.g. `ATLAS 1.0`), or the user's ID |
| `prompt_version` | string(40)? | For engine output (D10) |
| `model_id` | string(120)? | For engine output (D10) |

---

## 3. Lifecycle

### 3.1 Statuses

| Status | Meaning | Shown in the blueprint? |
|---|---|---|
| `proposed` | Committed by an engine, not yet confirmed by the user | Yes, marked as VISION's proposal where relevant |
| `confirmed` | Accepted or edited by the user at a checkpoint | Yes |
| `stale` | An upstream change may have made it wrong (Section 11); waiting to be refreshed | Yes, with a visible "needs refresh" marker |
| `rejected` | The user rejected it, or an engine withdrew it | No (kept in history) |
| `superseded` | Replaced by a newer entity, e.g. a requirement split into two | No (kept in history, linked to its replacement) |

### 3.2 Transitions

| From | To | Triggered by |
|---|---|---|
| (new) | proposed | Engine proposal committed |
| (new) | confirmed | User adds the entity at a checkpoint |
| proposed | confirmed | User accepts it at a checkpoint, individually or through "Accept all" (D14) |
| proposed / confirmed | stale | Impact Engine (Section 11) |
| stale | proposed | The owning engine refreshes it |
| stale | confirmed | The user re-confirms it unchanged |
| proposed / confirmed / stale | rejected | User decision or engine withdrawal |
| any active status | superseded | Replaced through a proposal that names the replacement |

### 3.3 Protection of user-confirmed content (a hard rule)

An engine **cannot directly change** a `confirmed` entity, or any field the user edited. Instead, it proposes a **suggested change**: a draft revision plus a reason, which appears at the next checkpoint for the user to accept or decline. This guarantees VISION never silently overrides the user's decisions (D4). Marking a confirmed entity `stale` is still allowed, because it changes no content.

---

## 4. Versioning

### 4.1 Changesets

A **changeset** is the atomic unit of change. Every committed proposal or checkpoint submission becomes exactly one changeset.

| Field | Meaning |
|---|---|
| `id`, `project_id`, `branch` | Identity |
| `project_version` | The project version this changeset creates (main branch: +1 each time) |
| `origin` | enum{engine_proposal, checkpoint_decision, user_edit, system} plus a reference to the proposal or decision |
| `actor` | As in `produced_by` |
| `operations` | The operations applied (create, update, delete, link, unlink) |
| `committed_at` | Timestamp |

A changeset is **all or nothing:** if any operation fails validation, nothing in it is committed.

### 4.2 Versions and snapshots

- **Project version** *N* = the result of every main-branch changeset with `project_version ≤ N`.
- An **entity at version N** = its latest version produced by a changeset ≤ N.
- **Exports and fixed share links** point to a project version (D12, D15). Because history is append-only, a version can always be rebuilt.
- **Version diff** = the changesets between two versions. It powers "what changed" and the visual diff later on.

### 4.3 Branches (for EVOLVE "what if")

- EVOLVE proposals are committed to a **draft branch** that starts at a main version. The Impact Engine computes an ImpactReport on that branch (Architecture 4.4).
- **Adopt** (Checkpoint 4): the draft branch's changes are re-applied to main as one changeset. If main moved on in the meantime, conflicts become OpenQuestions.
- **Reject or defer:** the branch is closed. It stays in history; a deferred branch can be reopened as future work.

### 4.4 Concurrency

Every update operation carries the **base version** of the entity it changes. If the entity has changed since, the operation fails and the engine job is re-run with fresh input (optimistic concurrency). Within one project, the workflow normally runs engines that write different types in parallel, so conflicts should be rare.

---

## 5. Entity Catalogue (Core: the Software pack, always enabled)

Columns: **Key** = key prefix · **Writer** = the engine(s) or actor allowed to create and update it · **Card.** = how many per project.

### 5.1 Intent and context

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Idea** | IDEA | user | many (one per submission, immutable) | `raw_text: text(8000)`, `submitted_at: datetime` |
| **ProjectContext** | CTX | user, GENESIS (tags, name, one-line) | exactly 1 | `name: string(80)`, `one_line: string(200)`, `purpose: enum{academic, personal, startup, hackathon, other}`, `deadline: date?`, `team_size: int`, `skill_level: enum{beginner, intermediate, advanced}`, `hours_per_week: Range<hours>?`, `monthly_budget: Range<currency>?`, `project_types: list<enum{web_app, mobile_app, backend_api, desktop_cli, data_system, classical_ml, deep_learning, llm_app}>[1..]`, `enabled_packs: list<enum{software, ml_data}>` |
| **TeamMember** | TM | user | 0..n | `name_or_role: string(80)`, `skills: list<string(60)>`, `hours_per_week: number?` (no account, D15) |
| **Problem** | PRB | GENESIS | exactly 1 active | `statement: text(1500)`, `affected_users: string(300)`, `current_workarounds: text(1000)?`, `impact: text(800)` |
| **Objective** | OBJ | GENESIS | 1..n | `statement: string(300)`, `priority: enum{must, should, could}` |
| **Outcome** | OUT | GENESIS | 0..n | `description: string(300)`, `indicator: string(200)`, `target: string(120)?`, `timeframe: string(80)?` |
| **UserPersona** | PER | GENESIS | 1..n | `name: string(60)`, `description: text(800)`, `goals: list<string(200)>`, `pain_points: list<string(200)>`, `technical_proficiency: enum{low, medium, high}`, `is_primary: bool` |

### 5.2 Requirements

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **FunctionalRequirement** | FR | GENESIS | 1..n | `statement: string(400)` ("The system shall…"), `rationale: string(400)?`, `priority: enum{must, should, could, wont}`, `acceptance_criteria: list<string(300)>` |
| **NonFunctionalRequirement** | NFR | GENESIS; QUANTUM (sets `target`) | 0..n | `category: enum{performance, scalability, availability, security, privacy, usability, accessibility, maintainability, portability, cost, compliance}`, `statement: string(400)`, `metric: string(200)?`, `target: string(120)?`, `priority: enum{must, should, could, wont}` |
| **Constraint** | CON | GENESIS, user | 0..n | `category: enum{time, budget, team, skill, technology, platform, legal, data, other}`, `statement: string(400)`, `hard: bool` |

### 5.3 Knowledge (COGNITO)

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Concept** | CPT | COGNITO | 0..n | `name: string(100)`, `explanation: text(2000)` (at the project's `skill_level`), `why_it_matters: string(400)`, `difficulty: enum{basic, intermediate, advanced}` |
| **Prerequisite** | PRQ | COGNITO | 0..n | `skill: string(120)`, `required_level: enum{basic, working, advanced}`, `team_has_it: enum{yes, partly, no, unknown}`, `learning_effort: Range<hours>?`, `resources: list<{title: string(200), url: string(500)?, excerpt_ref: ref<SourceExcerpt>?}>` |

*E11:* a `resources` item with a `url` **must** have an `excerpt_ref` to a stored SourceExcerpt (D3). ORACLE retrieves learning resources; COGNITO links them.
| **GlossaryTerm** | GLO | COGNITO | 0..n | `term: string(80)`, `definition: string(500)` |

### 5.4 Evidence (ORACLE)

> Source and SourceExcerpt are Project Model entities with the full envelope. They are stored in dedicated tables (Architecture 6.2) for indexing; this is invisible to engines.

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Source** | SRC | ORACLE (via the Research Gateway) | 0..n | `source_type: enum{peer_reviewed, preprint, official_docs, open_source_repo, package, model_card, dataset_card, vendor_page, blog, forum, other}`, `title: string(400)`, `authors: list<string(120)>`, `year: int?`, `venue: string(200)?`, `url: string(500)`, `doi: string(100)?`, `arxiv_id: string(40)?`, `retrieved_at: datetime`, `resolution: enum{resolved, not_applicable}`, `credibility_tier: enum{1, 2, 3}`, `signals: {citations: int?, stars: int?, last_activity: date?, license: string(80)?, downloads: int?}` |
| **SourceExcerpt** | EXC | ORACLE | 0..n | `source: ref<Source>`, `quote: text(1200)` (verbatim), `location: string(120)?` (section or page) |
| **ResearchCoverage** | COV | ORACLE | one per category per research run | `category: enum{academic, open_source, commercial}`, `queries: list<string(200)>`, `result_count: int`, `searched_at: datetime`, `no_evidence_found: bool`, `status: enum{complete, partial, failed}`, `failure_note: string(300)?` (E13: a source outage is distinguishable from an empty result) |
| **ExistingSolution** | EXS | ORACLE | 0..n | `name: string(120)`, `kind: enum{academic, open_source, commercial}`, `description: text(1000)`, `strengths: list<string(200)>`, `weaknesses: list<string(200)>`, `overlap: enum{none, partial, high}`, `url: string(500)?` |
| **Approach** | APR | ORACLE | 0..n | `name: string(120)`, `description: text(1000)`, `typical_use: string(300)`, `pros: list<string(200)>`, `cons: list<string(200)>` |
| **Limitation** | LIM | ORACLE or VERITAS; only the creator may update it (E7) | 0..n | `statement: string(400)`, `applies_to: ref<Approach\|ExistingSolution\|TechnologyOption>` |

`resolution = resolved` is **required** for `peer_reviewed` and `preprint` sources (D11). `credibility_tier` is derived deterministically from `source_type`: 1 = peer_reviewed, official_docs; 2 = preprint, open_source_repo, package, model_card, dataset_card; 3 = vendor_page, blog, forum, other.

### 5.5 Validation (VERITAS)

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Assumption** | ASM | any engine creates; the creator owns it, except VERITAS owns `status` and `validation_note` (E9) | 0..n | `statement: string(400)`, `origin: enum{inferred_by_genesis, user_let_vision_assume, inferred_by_engine}`, `status: enum{unverified, validated, invalidated}`, `validation_note: string(600)?`, `impact_if_wrong: enum{low, medium, high}` |
| **FeasibilityFinding** | FEA | VERITAS | 0..n | `dimension: enum{technical, data, skill, time, cost, legal_ethical}`, `finding: text(1000)`, `effect: enum{supports, concern, blocker}` |
| **FeasibilityVerdict** | VRD | VERITAS | exactly 1 active after Validate | `verdict: enum{proceed, proceed_with_changes, reconsider}`, `reasoning: text(2000)`, `required_changes: list<string(300)>` |
| **DifferentiationPoint** | DIF | VERITAS | 0..n | `statement: string(400)`, `compared_to: list<ref<ExistingSolution>>[1..]`, `strength: enum{weak, moderate, strong}` |
| **Risk** | RSK | VERITAS; QUANTUM owns `likelihood` and `impact`; CORE owns `score` (E6) | 0..n | `statement: string(400)`, `category: enum{technical, schedule, cost, skill, data, legal_ethical, dependency, security, other}`, `likelihood: int (1–5)`, `impact: int (1–5)`, `score: int` (**derived:** likelihood × impact, set by CORE), `mitigation: string(600)?`, `contingency: string(600)?` |
| **TestStrategyItem** | TST | VERITAS (E5) | 0..n | `level: enum{unit, integration, system, acceptance, performance, security, usability, ml_evaluation}`, `description: string(500)`, `method: string(300)`, `exit_criterion: string(300)` |

### 5.6 Architecture (ATLAS)

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Component** | CMP | ATLAS | 1..n | `name: string(80)`, `kind: enum{frontend, backend_service, worker, ml_model, integration, library_module, external_component}`, `purpose: string(400)`, `is_external: bool` (external components such as hardware, D8, are interface-only) |
| **Responsibility** | RSP | ATLAS | 1..n per non-external Component | `component: ref<Component>`, `statement: string(300)` |
| **Interface** | IFC | ATLAS | 0..n | `name: string(100)`, `style: enum{rest, graphql, rpc, event, queue, file, library_call, ui, hardware_link, other}`, `provider: ref<Component>`, `consumers: list<ref<Component\|UserPersona>>`, `operations: list<{name: string(80), purpose: string(300), inputs: string(400), outputs: string(400), errors: string(300)?}>[1..]` — always rendered with the design-artefact label |
| **DataEntity** | DEN | ATLAS | 0..n | `name: string(80)`, `description: string(400)`, `attributes: list<{name: string(60), type: string(40), required: bool, description: string(200)?}>[1..]`, `identifier: list<string(60)>[1..]`, `associations: list<{target: ref<DataEntity>, cardinality: enum{one_to_one, one_to_many, many_to_many}, description: string(200)?}>` |
| **DataStore** | DST | ATLAS | 0..n | `name: string(80)`, `kind: enum{relational, document, key_value, vector, object, search, cache, file, other}`, `holds: list<ref<DataEntity>>`, `rationale: string(400)` |
| **InfrastructureElement** | INF | ATLAS | 0..n | `name: string(80)`, `kind: enum{compute, hosting, network, storage, queue, cdn, monitoring, ci_cd, gpu, third_party_service}`, `description: string(400)`, `sizing: string(300)?` |
| **TechnologyOption** | TEC | ATLAS; ORACLE (evidence) | 0..n | `name: string(80)`, `category: enum{language, framework, library, database, model, hosting, service, tool, other}`, `description: string(400)`, `maturity: enum{emerging, established, mature}`, `learning_cost: enum{low, medium, high}`, `license: string(80)?` |
| **Decision** | DEC | ATLAS (`question`, `options`, `rationale`); QUANTUM (`recommended`, status → recommended); user (`chosen`, `decided_by`); CORE (status → decided) (E1) | 0..n | `question: string(300)`, `options: list<ref<TechnologyOption\|ArchitectureVariant>>[1..]`, `recommended: ref<TechnologyOption\|ArchitectureVariant>?`, `chosen: ref<TechnologyOption\|ArchitectureVariant>?`, `rationale: text(1500)?`, `status: enum{open, recommended, decided}`, `decided_by: enum{user_choice, accepted_recommendation, user_override}?` |
| **Criterion** | CRT | ATLAS; QUANTUM owns `weight` (E2) | 0..n | `decision: ref<Decision>`, `name: string(80)`, `description: string(300)`, `weight: number` (0–1; the weights of one decision add up to 1) |
| **Score** | SCR | QUANTUM | 0..n | `decision: ref<Decision>`, `option: ref<TechnologyOption\|ArchitectureVariant>`, `criterion: ref<Criterion>`, `value: number` (0–10), `justification: string(400)` |

### 5.7 Relations as entities (NEXUS)

These are edges that need their own attributes and provenance, so they are full entities (see 7.1).

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Dependency** | DEP | NEXUS | 0..n | `from: ref<Component>`, `to: ref<Component\|InfrastructureElement\|TechnologyOption>`, `kind: enum{runtime, build, data, deployment, knowledge}`, `strength: enum{hard, soft}`, `rationale: string(300)` |
| **DataFlow** | DFL | NEXUS | 0..n | `from: ref<Component\|DataStore\|UserPersona>`, `to: ref<Component\|DataStore\|UserPersona>`, `carries: list<ref<DataEntity>>`, `description: string(300)`, `trigger: string(200)?`, `frequency: string(80)?`, `sensitive: bool` |

### 5.8 Analysis (QUANTUM)

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Estimate** | EST | QUANTUM | 0..n | `subject: ref<Component\|WorkPackage\|InfrastructureElement\|Milestone\|ProjectContext>` (ProjectContext = the whole project), `quantity: enum{effort_hours, duration_weeks, monthly_cost, one_time_cost, compute_hours, latency, throughput, storage}`, `range: Range<unit>`, `method: enum{three_point, analogy, parametric, monte_carlo, vendor_pricing}`, `notes: string(600)?` (its assumptions go in `provenance.assumption_refs`, at least 1 required) |

### 5.9 Exploration (EVOLVE)

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **ArchitectureVariant** | VAR | EVOLVE (designed with ATLAS) | 0..n | `name: string(100)`, `description: text(1500)`, `draft_branch: string(60)`, `tradeoffs: list<string(300)>`, `decision_state: enum{proposed, adopted, rejected, deferred}`, `changes: list<{kind: enum{choose, remove, change, add}, …}>[1..12]` (E15) |
| **Enhancement** | ENH | EVOLVE | 0..n | `title: string(120)`, `description: text(1000)`, `category: enum{feature, scalability, ux, reliability, security, learning}`, `scope: enum{must_for_deadline, stretch, future_work}`, `decision_state: enum{proposed, adopted, rejected, deferred}`, `draft_branch: string(60)?`, `touches: list<ref<any>>`, `effort_hours: Range<hours>` (E15) |
| **ImpactReport** | IMR | system (Impact Engine) + EVOLVE (summary text) | one per Variant or Enhancement evaluated | `subject: ref<ArchitectureVariant\|Enhancement>`, `affected: list<ref<any>>`, `effort_delta: Range<hours>?`, `cost_delta: Range<currency>?`, `risk_changes: list<{risk: ref<Risk>?, change: string(300)}>`, `summary: text(1000)`, `score_changes: list<{decision, from, to, from_total, to_total}>`, `basis_note: string(600)` (E15) |

### 5.10 Plan (NEXUS, QUANTUM)

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Milestone** | MLS | NEXUS | 1..n | `name: string(100)`, `goal: string(400)`, `sequence: int`, `target_date: date?`, `demonstrable: bool` (the minimum demonstrable version early, D7) |
| **WorkPackage** | WP | NEXUS | 1..n | `name: string(100)`, `description: string(500)`, `milestone: ref<Milestone>`, `covers: list<ref<Component>>[1..]`, `assignee: ref<TeamMember>?` |

### 5.12 GENESIS reconstruction (added in v0.2)

These entities hold GENESIS's first understanding of the system, shown in the perception view (UX spec Section 9). They describe the system from the **outside** (what goes in, what happens, what comes out), so GENESIS can sketch it without designing the architecture that ATLAS owns.

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **SystemInput** | SIN | GENESIS | 1..n | `name: string(100)`, `kind: enum{user_action, file, data_feed, sensor_or_device, external_api, schedule, other}`, `description: string(300)`, `example: string(200)?` |
| **ProcessingStep** | PRC | GENESIS | 1..n | `name: string(100)`, `description: string(400)`, `consumes: list<ref<SystemInput\|SystemOutput>>[1..]` (an output can feed a later step), `produces: list<ref<SystemOutput>>[1..]`, `uses_ml: bool` |
| **SystemOutput** | SOUT | GENESIS | 1..n | `name: string(100)`, `kind: enum{ui_view, file, notification, data_record, api_response, report, other}`, `description: string(300)`, `delivered_to: list<ref<UserPersona>>` |
| **Feature** | FEAT | GENESIS | 1..n | `name: string(100)`, `description: string(400)`, `priority: enum{must, should, could, wont}` |
| **ConceptualBlock** | BLK | GENESIS | 1..n | `name: string(80)`, `role: string(300)`, `connects_to: list<ref<ConceptualBlock>>` — a rough sketch, **not** a Component |

New links (added to 7.2): `part_of` FR → Feature (GENESIS) · `refined_into` ConceptualBlock → Component (ATLAS) · `performs` ConceptualBlock → ProcessingStep (GENESIS).

### 5.11 Meta (CORE and all engines)

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **OpenQuestion** | OQ | any engine, user, system | 0..n | `question: string(400)`, `raised_by: string(80)`, `severity: enum{informational, affects_section, affects_verdict}`, `about: list<ref<any>>`, `target_checkpoint: int (1–4)?`, `state: enum{open, answered, deferred}`, `resolution: text(1000)?`, `route: enum{owner_engine, checkpoint}` (E12: an engine-addressed question goes back to the owning engine once, then to the next checkpoint) |
| **SectionNarrative** | NAR | the section's owning engine (plan Section 5) | 1 per section 1–28 | `section: int (1–28)`, `text: text(6000)`, `mentions: list<ref<any>>`, `not_applicable: bool`, `na_justification: string(400)?`, `depth: enum{basic, standard, deep}`, `gaps_note: string(600)?` (a shallow section says so, D13) |

---

## 6. ML/Data Domain Pack Entities (D8)

Enabled when `ProjectContext.enabled_packs` contains `ml_data` (set from GENESIS's project-type tags).

| Entity | Key | Writer | Card. | Payload fields |
|---|---|---|---|---|
| **Dataset** | DS | ORACLE (found) or ATLAS (to be collected); only the creator may update it (E8) | 0..n | `name: string(120)`, `access: enum{public, on_request, private, to_be_collected}`, `modality: enum{tabular, text, image, audio, video, time_series, graph, multimodal}`, `size: string(120)?`, `license: string(80)?`, `labeling_needed: bool`, `labeling_effort: Range<hours>?`, `bias_notes: string(600)?`, `source: ref<Source>?` |
| **ModelOption** | MOD | ATLAS | 0..n | `name: string(100)`, `approach: enum{no_ml_rules, classical_ml, deep_learning, pretrained_finetune, llm_prompting, llm_rag, llm_finetune, hybrid}`, `pretrained: bool`, `size_note: string(200)?`, `description: string(600)` |
| **Metric** | MET | ATLAS; VERITAS owns `target` (E3) | 0..n | `name: string(80)`, `definition: string(400)`, `target: string(80)?`, `higher_is_better: bool` |
| **Baseline** | BSL | ORACLE | 0..n | `metric: ref<Metric>`, `value: string(60)`, `context: string(400)` (dataset, setting); **must** have `provenance.kind = evidence` |
| **ExperimentPlan** | EXP | VERITAS (E4) | 0..n | `hypothesis: string(400)`, `compares: list<ref<ModelOption>>[1..]`, `datasets: list<ref<Dataset>>`, `metrics: list<ref<Metric>>[1..]`, `ablations: list<string(200)>` — a design artefact: VISION never runs it (D8) |

Pack additions to core types: `Component.kind = ml_model` must link to at least 1 ModelOption (`realises`, 7.2); `TestStrategyItem.level = ml_evaluation` must `verify` at least 1 Metric.

---

## 7. Relations

### 7.1 Two kinds of relation

| Kind | What it is | Example |
|---|---|---|
| **Reference field** | A `ref<…>` inside an entity's payload. CORE **materialises** every reference field into the relation table automatically, so traceability and impact queries see one uniform graph | `Responsibility.component`, `Interface.provider` |
| **Link** | A standalone typed edge created with a `link` operation, used for many-to-many relationships that belong to neither side | `Component implements FR` |

**Rule:** an edge that needs its own attributes or provenance is an **entity** (Dependency, DataFlow, Score). Otherwise it is a reference field or a link.

### 7.2 Link types

| Link | From → To | Created by | Used for |
|---|---|---|---|
| `addresses` | Objective → Problem | GENESIS | §2–§3 |
| `measured_by` | Objective → Outcome | GENESIS | §3 |
| `derives_from` | FR, NFR → Objective | GENESIS | Traceability start |
| `serves` | FR → UserPersona | GENESIS | §4–§5 |
| `constrained_by` | FR, NFR, Component, Decision → Constraint | GENESIS, ATLAS | §11 |
| `requires_knowledge` | Component, TechnologyOption, FR → Concept, Prerequisite | COGNITO | §7–§8 |
| `implements` | Component → FR, NFR | ATLAS | Gate G1, §14 |
| `consumes_interface` | Component → Interface | ATLAS | §20 (providers are a reference field) |
| `reads_writes` | Component → DataStore | ATLAS | §17, §19 |
| `hosted_on` | Component, DataStore → InfrastructureElement | ATLAS | §13, §21 |
| `uses_technology` | Component, DataStore, InfrastructureElement → TechnologyOption | ATLAS | §18 |
| `realises` | Component → ModelOption | ATLAS | ML pack |
| `trained_or_evaluated_on` | ModelOption → Dataset | ATLAS | ML pack |
| `verifies` | TestStrategyItem → FR, NFR, Interface, Metric | VERITAS | Gate G10, §27 |
| `affects` | Risk → Component, Assumption, Milestone, Dataset, Decision | VERITAS | §23 |
| `precedes` | WorkPackage → WorkPackage | NEXUS | §26, gate G5 |
| `part_of` | FR → Feature | GENESIS | §5 grouping, perception view |
| `performs` | ConceptualBlock → ProcessingStep | GENESIS | Perception view |
| `refined_into` | ConceptualBlock → Component | ATLAS | Traceability from sketch to architecture |
| `supersedes` | any → same type | any writer of that type | History |

A link is valid only between the types listed. CORE rejects any other combination (pipeline step 1).

---

## 8. Proposals (What Engines Send)

A proposal is the **only** way an engine changes the model (D2). It is a strict-schema object:

| Field | Meaning |
|---|---|
| `engine`, `task_id`, `input_version` | Who sent it, for which job, based on which project version |
| `operations` | Ordered list of operations (below) |
| `open_questions` | New OpenQuestions (also allowed as `create` operations) |
| `notes` | string(1000)? — for traces only, never rendered |

**Operations**

| Operation | Fields | Notes |
|---|---|---|
| `create` | `temp_ref` (e.g. `new:3`), `type`, `payload`, `provenance`, `confidence` | Other operations in the same proposal may refer to `temp_ref`; CORE replaces it with the real ID |
| `update` | `id`, `base_version`, `payload` (full replacement), `provenance`, `confidence` | Full replacement keeps strict schemas simple; CORE computes the field diff |
| `suggest` | `id`, `base_version`, `payload`, `reason: string(400)` | Required instead of `update` for confirmed entities (3.3); shown at the next checkpoint |
| `retire` | `id`, `to: enum{rejected, superseded}`, `replacement: ref?`, `reason: string(300)` | Nothing is ever hard-deleted, except when the whole project is deleted |
| `link` / `unlink` | `link_type`, `from`, `to` | Allowed combinations only (7.2) |

**Illustrative example (design artefact, not for direct execution):** GENESIS proposing one requirement linked to an objective.

```json
{
  "engine": "GENESIS 1.0",
  "task_id": "…",
  "input_version": 3,
  "operations": [
    {
      "op": "create",
      "temp_ref": "new:1",
      "type": "FunctionalRequirement",
      "payload": {
        "statement": "The system shall let a student upload lecture notes as PDF.",
        "rationale": "Notes are the primary study material named in the idea.",
        "priority": "must",
        "acceptance_criteria": ["A PDF of up to 20 pages is accepted and listed in the student's library."]
      },
      "provenance": {"kind": "user_stated", "excerpt_refs": [], "assumption_refs": [], "basis_note": null},
      "confidence": {"level": "high", "justification": "Stated directly in the idea text."}
    },
    {"op": "link", "link_type": "derives_from", "from": "new:1", "to": "OBJ-001"}
  ],
  "open_questions": [],
  "notes": null
}
```

---

## 9. Consistency Gates (Invariants)

CORE runs these at proposal time (pipeline step 5) and in the full audit at Finalize. **Blocking** gates must pass before export. **Acknowledgeable** gates may be accepted by the user, and are then listed openly in §28 (plan Section 8, D12).

| Gate | Rule | Severity | Applies to |
|---|---|---|---|
| G1 | Every FR with priority `must` or `should` is `implemented` by at least 1 Component | Blocking | §5, §14 |
| G2 | Every non-external Component has at least 1 Responsibility and `implements` at least 1 FR or NFR | Blocking | §14–§15 |
| G3 | Every Component provides or consumes at least 1 Interface, unless the system has a single component | Acknowledgeable | §20 |
| G4 | Every Dependency and DataFlow endpoint exists; cycles among `hard` + `runtime` Dependencies raise an OpenQuestion | Blocking (endpoints) / Acknowledgeable (cycles) | §16–§17 |
| G5 | Roadmap order respects dependencies: if Component A has a hard Dependency on B, every WorkPackage covering A has B covered by itself or by a WorkPackage not ordered after it (E16, proposed: see 14.6) | Blocking | §26 |
| G6 | A Decision with `status = decided` has `chosen`, at least 1 Criterion, and `rationale` | Blocking | §18, §24 |
| G7 | The Criterion weights of one Decision add up to 1 (±0.01) | Blocking | §18 |
| G8 | Every Estimate has low ≤ likely ≤ high and at least 1 assumption reference | Blocking | §22 |
| G9 | Every entity with `provenance.kind = evidence` has at least 1 SourceExcerpt; every Baseline has evidence | Blocking | All, D3 |
| G10 | Every `must` FR and every `must` NFR is `verified` by at least 1 TestStrategyItem | Acknowledgeable | §27 |
| G11 | Risk `score` = likelihood × impact; every Risk with score ≥ 15 has a `mitigation` | Blocking | §23 |
| G12 | ResearchCoverage exists for all three categories (academic, open source, commercial) | Blocking | §9, D11 |
| G13 | Every Source of type `peer_reviewed` or `preprint` has `resolution = resolved` | Blocking | §9, D11 |
| G14 | All 28 SectionNarratives exist; each is either filled or `not_applicable` with a justification | Blocking | All |
| G15 | Every `mentions` reference in a SectionNarrative resolves to an active entity | Blocking | All |
| G16 | Every `must` NFR has a measurable `target` | Acknowledgeable | §6 |
| G17 | ML pack: every Metric used in an ExperimentPlan has a `target`; every ModelOption has at least 1 Baseline or an OpenQuestion explaining why there is none; every Dataset has a `license` or an OpenQuestion | Acknowledgeable | ML sections |
| G18 | No active entity is `stale` at export | Blocking | All, D5 |
| G19 | Exactly 1 active FeasibilityVerdict exists before Checkpoint 2 | Blocking | §12 |
| G20 | Every Feature has at least 1 FR `part_of` it; every `must` FR belongs to a Feature | Acknowledgeable | §5 |
| G21 | Every SystemInput is consumed by at least 1 ProcessingStep, and every SystemOutput is produced by one | Acknowledgeable (Checkpoint 1) | §1, §5 |
| G22 | After Architect, every ConceptualBlock is `refined_into` at least 1 Component, or retired with a reason | Acknowledgeable | §13–§14 |

**Feasibility report exception (D14):** when the user stops at Checkpoint 2, gates that only concern §13–§27 are skipped, and those sections are rendered as N/A with the verdict as justification.

---

## 10. Blueprint Section Coverage (Exit Criterion)

Every section draws on its SectionNarrative (NAR) plus the entities below. Diagrams are rendered by HOLO from the same entities.

| § | Section | Main entities | Supporting entities and links | Gates |
|---|---|---|---|---|
| 1 | Project overview | PRB, OBJ, CTX | VRD, CMP (top level), SIN, PRC, SOUT | G14, G21 |
| 2 | Problem statement | PRB | `addresses` | G14 |
| 3 | Objectives & outcomes | OBJ, OUT | `measured_by` | G14 |
| 4 | Target users | PER | `serves` | G14 |
| 5 | Functional requirements | FR, FEAT | `derives_from`, `serves`, `part_of` | G1, G20 |
| 6 | Non-functional requirements | NFR | `derives_from` | G16 |
| 7 | Technical domain explanation | CPT, GLO | `requires_knowledge` | G14 |
| 8 | Knowledge prerequisites | PRQ | TM, `requires_knowledge` | G14 |
| 9 | Existing solution research | EXS, SRC, EXC, APR, COV | LIM | G9, G12, G13 |
| 10 | Differentiation analysis | DIF | EXS | G9 |
| 11 | Assumptions & constraints | ASM, CON | `constrained_by` | G14 |
| 12 | Technical feasibility | VRD, FEA | ASM, EST | G19 |
| 13 | System architecture | CMP, INF | `hosted_on`, DEP, BLK (`refined_into`) | G2, G22 |
| 14 | Component decomposition | CMP | `implements` | G1, G2 |
| 15 | Component responsibilities | RSP | CMP | G2 |
| 16 | Dependency graph | DEP | CMP | G4 |
| 17 | Data-flow diagrams | DFL | DEN, DST, PER | G4 |
| 18 | Technology evaluation | TEC, DEC, CRT, SCR | `uses_technology`, SRC | G6, G7 |
| 19 | Database design (data design for ML) | DEN, DST | `reads_writes`; DS (ML) | G14 |
| 20 | API & interface specifications | IFC | `consumes_interface` | G3 |
| 21 | Infrastructure requirements | INF | EST, `hosted_on` | G8 |
| 22 | Resource & cost estimates | EST | ASM, TM, CTX | G8 |
| 23 | Risk analysis | RSK | `affects` | G11 |
| 24 | Alternative architectures | VAR, IMR | DEC | G6 |
| 25 | Recommended features | ENH, IMR | — | G14 |
| 26 | Implementation roadmap | MLS, WP | `precedes`, EST, TM | G5 |
| 27 | Testing & evaluation strategy | TST | `verifies`; MET, EXP (ML) | G10, G17 |
| 28 | Open questions | OQ | Acknowledged gate failures | — |

**Result: all 28 sections trace to defined entities. ✅** The exit criterion for P0-2 is met, pending review.

---

## 11. Staleness Propagation (D5)

When an entity changes (a new version, or retirement), the Impact Engine marks dependants `stale` by following these rules, then schedules the owning engines (Architecture 4.4).

| When this changes… | …these become stale | Re-run |
|---|---|---|
| Idea, ProjectContext | Problem, Objectives, FRs, NFRs, Constraints *(only after the user confirms re-clarification)* | GENESIS |
| Problem, Objective | FR, NFR (`derives_from`), VRD, DIF | GENESIS, VERITAS |
| SystemInput, ProcessingStep, SystemOutput, Feature | Related FRs, ConceptualBlocks, and the Components they were `refined_into` | GENESIS, ATLAS |
| ConceptualBlock | Components it was `refined_into` | ATLAS |
| FR, NFR | Components that `implement` them, TestStrategyItems that `verify` them, VRD | ATLAS, VERITAS |
| Constraint | Decisions and Components `constrained_by` it, Estimates, VRD | ATLAS, QUANTUM, VERITAS |
| Assumption status changes to `invalidated` | Every entity whose `provenance.assumption_refs` contains it | Owners of those entities |
| Component | Its Responsibilities, Interfaces, Dependencies, DataFlows, Estimates, Risks that `affect` it, WorkPackages that `cover` it, TestStrategyItems | ATLAS, NEXUS, QUANTUM, VERITAS |
| Interface, DataEntity, DataStore | DataFlows, TestStrategyItems, Estimates | NEXUS, VERITAS, QUANTUM |
| Decision (chosen changes) | Components and Infrastructure that `use` the old technology, Estimates, Risks | ATLAS, QUANTUM, VERITAS |
| Dependency | WorkPackage ordering, Milestones | NEXUS |
| Estimate | Decisions it scored, Risks, Milestone dates | QUANTUM, VERITAS, NEXUS |
| Any entity a SectionNarrative `mentions` | That SectionNarrative | The section's owner |
| TeamMember | Estimates, WorkPackage assignments, Prerequisite `team_has_it` | QUANTUM, NEXUS, COGNITO |

**Bounding rule:** propagation follows these rules only. It never follows reverse edges, and it stops at entities already marked stale, so a single change cannot spread through the whole model.

---

## 12. Engine Read Slices and Write Permissions

Write permissions are the engine **manifest** `writes` (Architecture 4.1). CORE enforces them in pipeline step 2.

| Engine | Reads | Writes (create and update) |
|---|---|---|
| GENESIS | IDEA, CTX, TM, prior clarification answers, OQ | PRB, OBJ, OUT, PER, FR, NFR (except `target`), CON, ASM, SIN, PRC, SOUT, FEAT, BLK, CTX `name`, `one_line`, `project_types` and `enabled_packs`, NAR §1–§6 |
| COGNITO | CTX, TM, FR, NFR, CMP, TEC | CPT, PRQ, GLO, NAR §7–§8 |
| ORACLE | PRB, FR, FEAT, CPT, PRQ, CTX tags | SRC, EXC, COV, EXS, APR, BSL, LIM and DS it creates (found), NAR §9 |
| VERITAS | All of the above; later CMP, IFC, EST, DEC, MET, MOD, DS | ASM `status` and `validation_note`, FEA, VRD, DIF, RSK (not `likelihood`, `impact`, `score`), TST, EXP, MET `target`, LIM it creates, NAR §10–§12, §23, §27 |
| ATLAS | Intent, requirements, validation, evidence, CPT | CMP, RSP, IFC, DEN, DST, INF, TEC, MOD, MET (not `target`), DEC (`question`, `options`, `rationale`), CRT (not `weight`), DS it creates (to be collected), NAR §13–§15, §18–§21 |
| NEXUS | CMP, IFC, DEN, DST, INF, EST, TM | DEP, DFL, MLS, WP, NAR §16–§17, §26 |
| QUANTUM | CMP, INF, NFR, TEC, DEC, CRT, WP, TM, CTX, RSK, ASM, FEA | EST, SCR, CRT `weight`, NFR `target`, RSK `likelihood` and `impact`, DEC `recommended` (status → recommended), NAR §22. Also runs a short task in Validate (E6) |
| EVOLVE | Everything (read-only on main) | VAR, ENH, IMR `summary`, NAR §24–§25; any type **on its own draft branch only** |
| HOLO | Everything | Nothing (render service, ADR-010) |
| CORE (system) | Everything | Envelope fields, derived fields (Risk `score`, Source `credibility_tier`), status changes, IMR (computed part), OQ, NAR §28 |
| User | Everything | Any entity at checkpoints (content edits mark it `confirmed`); IDEA, CTX, TM at any time; DEC `chosen` |

Every engine may create **Assumption** and **OpenQuestion** entities, whatever its manifest, because recording uncertainty must never be blocked.

---

## 13. Limits (Initial, for Student and Indie Scale, D7)

| Item | Initial limit | Why |
|---|---|---|
| Functional requirements | 80 active | Beyond this, the project should be split |
| Components | 40 active | Keeps diagrams readable and cost bounded |
| Sources | 150 per project | Research budget (D11) |
| Excerpt length | 1,200 characters | Quoting, not copying |
| Entities per proposal | 60 operations | Keeps changesets reviewable and retries cheap |
| Narrative per section | 6,000 characters | Readable sections; detail lives in entities |

These limits are checked by the validator and tuned during evaluation (Section 9 of the plan). Hitting one produces an OpenQuestion, not a silent truncation.

---

## 14. Changes from the Phase 0 Plan, and Open Items

### 14.1 Entity types added since the Plan's Section 3.2 (and why)

| Added | Reason |
|---|---|
| ProjectContext, TeamMember | Deadline, team, skill level and budget drive estimates and explanations (D7, D15) |
| SourceExcerpt | Quoting the supporting passage is how claims are checked (D11) |
| ResearchCoverage | Needed for the three-category coverage gate (D11, G12) |
| FeasibilityVerdict | The single verdict that Checkpoint 2 decides on (D14) |
| SectionNarrative | Section prose as an entity, checked by gates (Architecture 4.5) |
| ML pack: Dataset, ModelOption, Metric, Baseline, ExperimentPlan | D8, now fully specified |
| *(v0.2)* SystemInput, ProcessingStep, SystemOutput, Feature, ConceptualBlock; ProjectContext `name` and `one_line` | The GENESIS perception view (UX spec Section 9.1). ConceptualBlock keeps the rule that only ATLAS creates Components |

Also clarified: CheckpointDecision is **not** an entity. It is the decision log (Architecture 6.2) and references the changesets it produced. Quality gate results are audit records, not entities.

### 14.2 Open items

| # | Open item | Resolve in |
|---|---|---|
| M1 | Exact enum value lists after the first benchmark run (some will grow) | Phase 1, with schema versioning |
| M2 | Whether `Range` needs a distribution type for Monte Carlo (deferred depth, D13) | QUANTUM deepening (Phase 3) |
| M3 | Merge-conflict presentation when adopting a draft branch after main moved on | P0-5 (workflow specification) |
| M4 | Retention of rejected and superseded history (forever, or compacted after N versions) | P0-9, against storage cost |

### 14.3 Changes in v1.1 (D22)

Corrections E1–E12 from [`ENGINE_CONTRACTS.md`](./ENGINE_CONTRACTS.md) Section 2.2 are applied above: field-level ownership for Decision, Criterion, Metric and Risk; single owners for ExperimentPlan, TestStrategyItem and §1; creator ownership for Assumption, Limitation and Dataset; evidence required for learning-resource links; and routing for engine-addressed OpenQuestions. The resolved write-ownership matrix is in the engine contracts, Section 2.3.

### 14.4 Changes in v1.2 (D25)

**E13:** ResearchCoverage gains `status` (complete, partial, failed) and `failure_note`, so "a source was unavailable" is never confused with "nothing exists". Gate G12 passes only when every category's coverage is `complete` or `partial`, or when the user chose at Checkpoint 2 to continue with a `failed` category; that choice is recorded in the decision log ([`WORKFLOW_SPEC.md`](./WORKFLOW_SPEC.md) Section 7.1).

### 14.5 Changes in v1.3 (D34, D35)

**E15**, approved by D35. Draft branches are not stored yet (every read and write is on main), so EVOLVE's proposals carry what they would change:

- **ArchitectureVariant** gains `changes`: a list of `choose` (a decision and one of its own options, at least one per variant), `remove` (a component), `change` (a component and how) and `add` (a new component with EVOLVE's effort estimate). `draft_branch` only names the variant. Adopting it (Merge, not built) turns the list into one changeset on main.
- **Enhancement** gains `touches` (the existing parts it changes) and `effort_hours` (EVOLVE's estimate, always labelled as such), so CORE can compute its impact.
- **ImpactReport** gains `score_changes` (weighted totals of the options a variant chooses, from QUANTUM's scores) and `basis_note` (how CORE computed the deltas and what it could not compute). `summary` is empty until EVOLVE writes it.
- `decision_state` on both proposals is owned by the **user** (adopt, reject or defer at Checkpoint 4); EVOLVE creates every proposal as `proposed`.

When draft branches exist, `changes` can be replaced by entities on the branch without changing what the user sees.

### 14.6 Proposed correction E16 (D36, awaiting approval)

**E16**, proposed by D36 and not yet approved. G5 as written ("no WorkPackage covering B is ordered after a WorkPackage covering A") assumes each component is built in one work package. A component can be built first and extended later (the first live Finalize run built the local data store in one package and extended it for cloud sync in another). With such packages the rule can be impossible to satisfy: one package that extends both ends of a dependency chain has to come both before and after a third.

The proposed rule: **if Component A has a hard Dependency on B, every WorkPackage covering A has B covered by itself or by a WorkPackage not ordered after it.** In words: what a component needs has been started no later than any work on the component. When each component is in one package this is the same as the old rule. NEXUS's planner and the gate both use the proposed rule; G5's row in Section 9 is marked accordingly.
