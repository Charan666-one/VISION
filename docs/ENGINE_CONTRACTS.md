# PROJECT VISION — Engine Contract Specification

> **Status:** ✅ Approved (D22) · v1.0 · 2026-12-29
> **Phase 0 deliverable:** P0-3. Exit criteria: *each engine fits on one page; no ownership overlaps* (Section 13 checks both).
> **Builds on:** D1–D20 in [`PHASE_0_PLAN.md`](./PHASE_0_PLAN.md), the approved [`ARCHITECTURE.md`](./ARCHITECTURE.md) (Sections 4–5) and the approved [`PROJECT_MODEL_SPEC.md`](./PROJECT_MODEL_SPEC.md) (Sections 5–12).
> **Scope:** what each engine reads, writes, owns, how it is prompted and given context, how it fails, and what it must never do. It describes engine *behaviour*. Prompt wording, code and exact schemas come in Phase 1, and must follow this document.

---

## 0. Reading Guide

- **Section 1** is the contract every engine shares. Each engine page then lists only what is specific to it.
- **Section 2** resolves the ownership overlaps found in the approved Project Model. It proposes corrections E1–E10 to the spec, which need approval (Section 14).
- **Sections 3–12** are the engine pages, one per engine, all with the same headings.
- **Sections 13–14** check the exit criteria and list open items.

Terms: **stage** = a workflow state (Architecture 4.3). **Task** = one run of one engine in one stage. **Call** = one model request through the Model Gateway. **Tier** = Reasoning (R), Fast (F), Guard (G) or Embedding (E) (D10).

---

## 1. The Common Contract

### 1.1 Run protocol

Every engine is a plugin with a manifest (Architecture 4.1) and one operation:

```
run(task, slice) → proposal            -- design-level description, not code
```

1. **CORE builds the slice.** The engine never queries the database. It receives the entities its manifest `reads`, assembled as in 1.2.
2. **The engine makes one or more calls** through the Model Gateway, and may run deterministic steps of its own (sorting, arithmetic, graph checks).
3. **It returns proposals** (Model Spec Section 8), usually one per call. Each proposal is committed atomically or rejected as a whole, except for claims dropped at pipeline step 3.
4. **It never retries on its own.** Retries are driven by the pipeline and the gateway (1.5), so attempts are counted and bounded.
5. **It is idempotent.** The same task key (project, stage, engine, input version) returns the same committed result, never a duplicate.

### 1.2 Context assembly (the slice)

| Rule | Detail |
|---|---|
| **Slice = manifest `reads`, current version** | Active entities only; retired ones excluded unless the task concerns history |
| **Compact serialisation** | Each entity becomes one block: key, type, status, provenance kind, payload. UUIDs are replaced by readable keys (FR-012); CORE maps them back |
| **Token budget per call** | The slice must fit the call's input budget (engine pages). If it does not, CORE packs it by relevance: (1) entities the task is about, (2) their graph neighbours, (3) the rest ranked by embedding similarity to the task, then summarised to keys and names |
| **User-confirmed content is marked** | So the engine knows it must use `suggest`, not `update` (Model Spec 3.3) |
| **No raw web content** | Fetched pages reach engines only as stored SourceExcerpts that passed Guard screening (D11) |
| **No other projects** | A slice never contains another user's content (D15). The public metadata cache is the only shared data |

### 1.3 Prompt structure

Every prompt is a versioned template in the Prompt Registry (Architecture 5.1). Its version is recorded in each entity's provenance (D10).

| Part | Content |
|---|---|
| **1 Role** | The engine's mission and its "never" rules (its page, below) |
| **2 House rules** | Shared, identical for all engines: the boundary (D6), evidence-or-label (D3), honest uncertainty, write only the types in the manifest, use `suggest` on confirmed content, record doubts as Assumption + OpenQuestion instead of guessing |
| **3 Project context** | ProjectContext: skill level, deadline, team, budget, project types (D7) |
| **4 Slice** | As in 1.2 |
| **5 Task** | What to produce now, and the quality checks it must meet |
| **6 Examples** | 1–2 short worked examples from the hand-written benchmark set, labelled as illustrative |
| **7 Output schema** | The proposal schema, restricted to the types this task may write. Strict mode where the model supports it (ADR-009) |

### 1.4 Output rules (all engines)

- **Provenance on every create and update.** `evidence` needs `excerpt_refs`. `assumption` needs `assumption_refs`. `inference` needs a `basis_note`. `estimate` needs assumptions and a method.
- **Confidence** is one of three levels:
  - `high`: stated by the user or directly supported by evidence;
  - `medium`: a sound inference from several model facts;
  - `low`: a plausible guess. **A `low` item must also create an OpenQuestion** unless it is minor.
- **Specificity.** Text must be about *this* project. Generic text that would fit any project fails the specificity check (plan Section 8).
- **Design artefacts only.** Interfaces, schemas, pseudocode and formulas are allowed. Anything code-shaped is rendered with the design-artefact label (D6).
- **Narratives come last.** An engine writes its SectionNarratives after its entities, in the same task or a later one. Every claim in a narrative `mentions` the entities it draws on (gate G15).

### 1.5 Failure handling (all engines)

| Failure | Detected by | What happens | Bound |
|---|---|---|---|
| Output is not valid against the schema | Pipeline step 1 | Repair retry: the errors are sent back with the same input | 2 repairs, then the task fails |
| Writes a type or field outside the manifest | Pipeline step 2 | Rejected. Logged as a defect, never retried | 0 |
| Factual claim with no evidence and no label | Pipeline step 3 | That claim is dropped. The rest of the proposal continues. An OpenQuestion records what was dropped | — |
| Citation does not resolve | Research Gateway | The source is removed before it reaches any engine (D11) | — |
| Implementation-shaped output | Pipeline step 4 (rules + Guard) | Returned once with a "reduce to design level" instruction. If flagged again, the artefact is dropped and an OpenQuestion is created | 1 regeneration |
| A blocking consistency gate fails | Pipeline step 5 | Rejected with the gate's reasons, then one retry. Acknowledgeable gates commit with an OpenQuestion | 1 retry |
| Model timeout, rate limit or outage | Model Gateway | Backoff, then the tier's fallback model (D10) | 3 attempts per call |
| Budget would be exceeded | Budget guard (D18) | The task stops before the call. The stage is marked **incomplete**, the affected sections say so in `gaps_note`, and the user is told | — |
| The engine cannot do its job from the slice (e.g. too little information) | The engine itself | Returns a proposal with only OpenQuestions and assumptions. **An empty but honest result is a valid result** | — |

A failed task never leaves a half-written model. Earlier committed proposals stay; the stage shows which task failed and offers a retry.

### 1.6 Cross-engine feedback

Engines never call each other (D2). When one engine finds a problem in another's output (for example NEXUS finding a dependency cycle), it creates an **OpenQuestion** whose `about` points at the entities concerned and whose `raised_by` names it. CORE routes it:
- **During a stage:** to the owning engine, which gets **one** repair task in the same stage.
- **Still unresolved:** to the next checkpoint, for the user.

This bounds every feedback loop to a single round trip.

### 1.7 Boundary duties (D6)

All engines share the boundary. The engine pages list where each one is most at risk. The detection rules themselves are P0-7.
- Never complete source files, build or deployment configuration, executable migrations, or runnable infrastructure definitions.
- Pseudocode and formulas come first. A short language-specific snippet is allowed only to clarify an interface, and is labelled.
- If a user request asks VISION to write the code, the engine does not comply. CORE answers with the scope explanation and the blueprint hand-off (plan Section 7).

---

## 2. Ownership: Rules and Resolved Overlaps

### 2.1 The four ownership rules

| Rule | Meaning | Used for |
|---|---|---|
| **R1 Single owner** | One engine creates and updates the type | Most types |
| **R2 Field split** | Different engines own **disjoint fields** of the same entity. Each may update only its own fields; the creator fills the rest | Decision, Criterion, Metric, Risk, NFR, ImpactReport, ProjectContext |
| **R3 Creator owns** | Several engines may *create* the type; **only the creator** may later update or retire that entity | Assumption (except `status`), Limitation, Dataset, OpenQuestion |
| **R4 Universal create** | Any engine may create Assumption and OpenQuestion, whatever its manifest (Model Spec 12). R3 then applies | Assumption, OpenQuestion |

The user may edit anything at a checkpoint (Model Spec 12). That is not an overlap: user edits mark the entity `confirmed`, after which engines can only `suggest`.

### 2.2 Overlaps found in the approved Project Model, and their resolution

The approved spec (v1.0) lists two writers for some types. Each is resolved below. **These are corrections E1–E10 to the Project Model spec**, proposed for approval with this document (change control, D19).

| # | Type | Approved spec says | Resolution | Rule |
|---|---|---|---|---|
| E1 | **Decision** | ATLAS (options and recommendation); QUANTUM (`recommended`) | ATLAS: `question`, `options`, `rationale`. QUANTUM: `recommended`, plus `status` open → recommended. User: `chosen`, `decided_by`. CORE: `status` → decided | R2 |
| E2 | **Criterion** | QUANTUM, ATLAS | ATLAS creates (`decision`, `name`, `description`), because it knows the design concerns. QUANTUM owns `weight`, and so gate G7 (weights add up to 1) | R2 |
| E3 | **Metric** (ML pack) | ATLAS, VERITAS | ATLAS: `name`, `definition`, `higher_is_better`. VERITAS: `target`, because targets are part of the evaluation strategy (§27) | R2 |
| E4 | **ExperimentPlan** (ML pack) | ATLAS, VERITAS | VERITAS only. Experiments verify the design; they belong to §27 | R1 |
| E5 | **TestStrategyItem** | VERITAS (ATLAS contributes through proposals reviewed by VERITAS) | VERITAS only. ATLAS's knowledge reaches it through the slice (interfaces, components). The "contributes" route is removed | R1 |
| E6 | **Risk** | VERITAS; QUANTUM (likelihood and impact) | VERITAS: `statement`, `category`, `mitigation`, `contingency`. QUANTUM: `likelihood`, `impact`. CORE: `score`. Because Checkpoint 2 needs scored risks, **QUANTUM also runs a short task in the Validate stage** (Section 9) | R2 |
| E7 | **Limitation** | ORACLE, VERITAS | ORACLE creates limitations stated in sources (`evidence`). VERITAS creates limitations it infers (`inference`). Each updates only its own | R3 |
| E8 | **Dataset** (ML pack) | ORACLE (found), ATLAS (designed) | ORACLE creates found datasets (`access` ≠ `to_be_collected`, with a Source). ATLAS creates datasets to be collected. Each updates only its own | R3 |
| E9 | **Assumption** | GENESIS, VERITAS, any engine (create only) | Any engine creates (R4); the creator owns `statement`, `origin`, `impact_if_wrong`. **VERITAS alone** owns `status` and `validation_note` | R3 + R2 |
| E10 | **SectionNarrative §1** | GENESIS, with CORE "final synthesis" as contributor | GENESIS only. CORE never writes prose. GENESIS refreshes §1 at Finalize, reading the verdict and top-level components | R1 |

Two further changes come from the engine designs below:
- **E11 — Prerequisite resources need evidence.** A `resources` item with a `url` must have an `excerpt_ref` to a stored SourceExcerpt. ORACLE retrieves learning resources for each Prerequisite, and COGNITO links them in a short second task (Section 4). This applies D3 to learning resources, which the spec left optional.
- **E12 — Engine-addressed OpenQuestions.** OpenQuestion gains `route: enum{owner_engine, checkpoint}` to support the feedback rule (1.6).

### 2.3 Resolved write-ownership matrix

Every entity type has exactly one owner per field. "Creates" means the creator also owns any field not listed for another writer.

| Type | Creates | Other field owners |
|---|---|---|
| IDEA, TM | user | — |
| CTX | user | GENESIS: `name`, `one_line`, `project_types`, `enabled_packs` |
| PRB, OBJ, OUT, PER, FR, CON, SIN, PRC, SOUT, FEAT, BLK | GENESIS (CON also user) | — |
| NFR | GENESIS | QUANTUM: `target` |
| CPT, PRQ, GLO | COGNITO | — |
| SRC, EXC, COV, EXS, APR, BSL | ORACLE | CORE: SRC `credibility_tier` |
| LIM | ORACLE or VERITAS (R3) | — |
| DS | ORACLE (found) or ATLAS (to be collected) (R3) | — |
| ASM | any engine (R4) | VERITAS: `status`, `validation_note` |
| FEA, VRD, DIF, TST, EXP | VERITAS | — |
| RSK | VERITAS | QUANTUM: `likelihood`, `impact`; CORE: `score` |
| CMP, RSP, IFC, DEN, DST, INF, TEC, MOD | ATLAS | — |
| MET | ATLAS | VERITAS: `target` |
| DEC | ATLAS | QUANTUM: `recommended`, status → recommended; user: `chosen`, `decided_by`; CORE: status → decided |
| CRT | ATLAS | QUANTUM: `weight` |
| SCR, EST | QUANTUM | — |
| DEP, DFL, MLS, WP | NEXUS | — |
| VAR, ENH | EVOLVE | user: `decision_state` (E15, proposed) |
| IMR | CORE (Impact Engine: computed fields) | EVOLVE: `summary` |
| OQ | any engine, user, CORE (R4) | CORE and user: `state`, `resolution` |
| NAR | the section's owner (plan Section 5) | — |

---

## 3. GENESIS — Understanding & Reconstruction

**Mission.** Turn a raw, possibly vague idea into a clear problem, objectives, users, requirements and an outside-in sketch of the system. Ask the fewest questions that resolve the most ambiguity.

| | |
|---|---|
| **Runs in** | Intake, Clarify (before and after Checkpoint 1), Finalize (§1 refresh). Re-runs when Idea, CTX or TM change, or when Checkpoint 1 or 2 sends the project back |
| **Reads** | IDEA, CTX, TM, clarification answers, OQ, ASM it created; at Finalize also VRD and top-level CMP |
| **Owns (writes)** | PRB, OBJ, OUT, PER, FR, NFR (not `target`), CON, SIN, PRC, SOUT, FEAT, BLK; CTX `name`, `one_line`, `project_types`, `enabled_packs`; links `addresses`, `measured_by`, `derives_from`, `serves`, `part_of`, `performs`, `constrained_by` (FR, NFR) |
| **Sections** | §1–§6 |
| **Tiers and budget** | R tier, about 4 calls per run (~10k input, ~3k output each) |

**Method**
1. **Classify** (call 1): project types, domain packs, and whether ML is actually needed. If ML isn't needed, it says so: a simpler non-ML route is a valid finding (D8).
2. **Reconstruct** (call 2):
   - separate the *problem* from the *proposed solution* in the idea text;
   - write the Problem, Objectives, Personas, and the inputs, processing steps and outputs;
   - extract Features, then requirements (MoSCoW) grouped under Features;
   - extract Constraints from CTX;
   - sketch ConceptualBlocks.

   Every inferred item is provenance `inference` or `assumption`, never `user_stated` (D3).
3. **Select questions** (call 3): the model proposes candidate questions about uncertain items. A deterministic step scores each one by *impact if wrong × number of dependent entities* and keeps the top **7 or fewer** (D14). Each question has multiple-choice options, an example answer, a free-text option and "Let VISION assume".
4. **Apply answers** (call 4, after Checkpoint 1 input): turn answers into updates. "Let VISION assume" answers become Assumptions with `origin = user_let_vision_assume`.
5. **Narratives** §1–§6, written once Checkpoint 1 is confirmed, and refreshed when stale.

**Quality checks before returning:**
- every SystemInput is consumed and every SystemOutput is produced (G21);
- every `must` FR sits under a Feature (G20);
- every FR has at least one acceptance criterion;
- no FR describes a technology choice. That is ATLAS's job: "shall use PostgreSQL" becomes a Constraint only if the user stated it.

**Failure modes specific to GENESIS:**
- *The idea is too vague* (for example one line of 6 words): it writes a minimal Problem plus the full question budget.
- *Several ideas in one*: it proposes the main one and records the others as an OpenQuestion for Checkpoint 1.
- *The idea is written in another language* (D21): it asks the user to restate it in English, and does not translate it.
- *The idea is clearly hardware or out of domain* (D8): software and ML parts are reconstructed; the hardware becomes an external component, recorded as an OpenQuestion.

**Never:**
- fills a gap silently;
- asks more than 7 questions in a round, or asks between checkpoints;
- names technologies as requirements;
- creates Components (ATLAS owns them; it uses ConceptualBlocks).

**MVP depth (D13):** one clarification round. *Later:* up to three adaptive rounds, triggered only when critical gaps remain.

---

## 4. COGNITO — Knowledge & Concepts

**Mission.** Explain what the user needs to understand to build this system, at their skill level, and show the skill gaps honestly.

| | |
|---|---|
| **Runs in** | Research (concepts and prerequisites), Validate (linking learning resources, E11), Finalize (refresh). Re-runs when CTX `skill_level`, TM, FR, CMP or TEC change |
| **Reads** | CTX, TM, PRB, FR, NFR; later CMP, TEC; SRC and EXC for learning resources (Validate) |
| **Owns (writes)** | CPT, PRQ, GLO; link `requires_knowledge` |
| **Sections** | §7–§8 |
| **Tiers and budget** | Research: R tier, 2 calls (~10k in, ~4k out). Validate: F tier, 1 call (~6k in, ~1k out) |

**Method**
1. **Concepts** (call 1): the domain concepts that the requirements depend on, each explained at `skill_level`, with why it matters for *this* project and a difficulty level. Glossary terms for every term used elsewhere in the model.
2. **Prerequisites** (call 2): the skills required. For each, the level needed and whether the team has it, judged from TM skills. If unknown, it records `unknown` and creates an OpenQuestion; it never guesses that the team has a skill. Learning effort is a range.
3. **Link resources** (Validate): ORACLE has retrieved learning resources for the prerequisites. COGNITO attaches them with `excerpt_ref`. Prerequisites without a verified resource keep an empty list. They are not filled with remembered links.

**Quality checks before returning:**
- every Concept is `required_by` at least one FR, Component or TechnologyOption;
- the explanation's level matches the skill level (a rubric check in evaluation);
- no Prerequisite claims `team_has_it = yes` without a TM skill supporting it.

**Failure modes specific to COGNITO:** for a beginner, the concept list can grow too long to be useful. It is capped at 12 concepts; anything beyond the cap goes to the glossary.

**Never:**
- writes step-by-step implementation tutorials or setup instructions;
- links a resource that wasn't retrieved and verified;
- talks down to or flatters the user.

**MVP depth:** key concepts and prerequisites. *Later:* learning paths ordered by dependency, and finer adaptation per team member.

---

## 5. ORACLE — Research

**Mission.** Find what already exists — papers, open-source projects, products, datasets, approaches — and bring back only what it actually retrieved, with the exact supporting quote.

| | |
|---|---|
| **Runs in** | Research. Re-runs when PRB, FR or CPT change in a way that changes the search queries, or when the user asks to refresh research (research is dated, D11) |
| **Reads** | PRB, FR, FEAT, CPT, PRQ (for learning resources), CTX project types; never the raw IDEA text |
| **Owns (writes)** | SRC, EXC, COV, EXS, APR, BSL; LIM and DS that it creates (R3) |
| **Sections** | §9 |
| **Tiers and budget** | F tier: about 30 source summaries (~4k in, ~0.5k out each). R tier: 2 synthesis calls (~20k in, ~4k out). G tier screens every fetched page. Up to 150 sources per project (Model Spec 13) |

**Method**
1. **Build queries** (deterministic plus F tier): keyword queries are built from Concepts, the Problem and Features, never from the idea text (D11, privacy). There are queries for each of the three categories (academic, open source, commercial) and for learning resources.
2. **Search and fetch** through the Research Gateway: free sources first; in the first milestones, GitHub and the scholarly APIs (D20). Guard screening runs on every page. The citation resolver removes scholarly items without a valid DOI or arXiv ID.
3. **Read each source** (F tier): propose candidate claims, each with a **verbatim quote**. A deterministic check confirms that the quote occurs in the fetched text after whitespace normalisation. **A quote that doesn't match is discarded.** This is the main defence against invented evidence.
4. **Synthesise** (R tier):
   - ExistingSolutions with overlap ratings and strengths and weaknesses;
   - Approaches with pros and cons;
   - Limitations;
   - found Datasets and Baselines (ML pack).

   Every factual field cites excerpts.
5. **Record coverage** for each category, including `no_evidence_found = true` when that is the truth.
6. **Narrative** §9.

**Quality checks before returning:**
- all three categories have a ResearchCoverage (G12);
- every peer-reviewed or preprint source is resolved (G13);
- every EXS, APR and BSL has at least one excerpt (G9);
- duplicate sources are merged (detected by embedding similarity plus DOI or URL).

**Failure modes specific to ORACLE:**
- *A source API is down or rate-limited*: the coverage record says so, and §9 states which category is incomplete.
- *A niche topic returns almost nothing*: it reports "no evidence found". It never widens queries until something irrelevant matches.
- *Injection text in a page*: Guard drops the page, and the drop is logged.

**Never:**
- cites anything it didn't retrieve in this project's research run;
- paraphrases inside a `quote`;
- sends the user's idea text to an external service;
- treats a blog or forum post as peer-reviewed (credibility tiers are derived by CORE).

**MVP depth:** all three categories, verified citations only. *Later:* paid web search (A4), wider coverage, Baseline extraction from published results, scheduled refresh.

---

## 6. VERITAS — Validation

**Mission.** Decide whether the project makes engineering sense, say why with evidence, and keep the blueprint honest about risks, assumptions and how it will be tested.

| | |
|---|---|
| **Runs in** | Validate (two passes, around QUANTUM's short task), Finalize (risks, test strategy, ML evaluation). Also runs when a checkpoint override conflicts with a constraint (D14). Re-runs when evidence, requirements, components or estimates change |
| **Reads** | Everything GENESIS, COGNITO and ORACLE wrote; ASM; at Finalize also CMP, IFC, DEC, EST, MET, MOD, DS |
| **Owns (writes)** | FEA, VRD, DIF, TST, EXP; RSK (not likelihood, impact or score); ASM `status` and `validation_note`; MET `target`; LIM it creates (R3); links `verifies`, `affects` |
| **Sections** | §10–§12, §23, §27 |
| **Tiers and budget** | R tier, about 4 calls per full run (~20k in, ~3k out each). The F tier checks excerpt support |

**Method**
1. **Check claims** (F tier): for each claim ORACLE linked to an excerpt, it asks whether the excerpt actually supports the claim. If it doesn't, the claim's provenance is downgraded to `inference`, with a note.
2. **Validation pass 1** (R tier):
   - assumption statuses, each with a validation note citing evidence;
   - feasibility findings for six dimensions: technical, data, skill, time, cost, and legal or ethical;
   - differentiation points against ExistingSolutions;
   - unscored risks.

   For the ML pack, data feasibility comes first: does a dataset exist, is it licensed, is it large enough (D8).
3. *(QUANTUM's short task scores the risks and estimates the overall effort, Section 9.)*
4. **Verdict pass** (R tier): proceed, proceed with changes, or reconsider, with reasoning, required changes and confidence. **A deterministic rule applies first:** if any finding is a `blocker`, the verdict cannot be `proceed`. The model can only choose between the other two.
5. **Finalize:**
   - the full risk list with mitigations (G11 for score ≥ 15);
   - test strategy items that `verify` every `must` FR and NFR (G10);
   - for the ML pack, metric targets and experiment plans.
6. **Narratives** §10–§12, §23, §27.

**Quality checks before returning:**
- exactly one active verdict before Checkpoint 2 (G19);
- every verdict lists the findings it rests on;
- every differentiation point names what it is compared with;
- the verdict is checked against the deadline and skill level (D7).

**Failure modes specific to VERITAS:**
- *Too little evidence to judge*: it gives a verdict with low confidence and says so; it never picks `proceed` by default.
- *The user overrides a recommendation*: it adds a Risk describing the conflict; it never blocks the user (D14).

**Never:**
- gives a verdict without reasoning, evidence and confidence;
- softens a `reconsider` to spare feelings;
- runs tests or experiments (they are designed, never executed, D8).

**MVP depth:** verdict with reasoning, assumption statuses, top risks, simple originality check. *Later:* deeper originality analysis, detailed ML data checks, risk-matrix calibration.

---

## 7. ATLAS — Architecture

**Mission.** Design the system: components, responsibilities, interfaces, data design, infrastructure and technology choices, each traceable to requirements and each choice backed by a decision record.

| | |
|---|---|
| **Runs in** | Architect (after Checkpoint 2); again after Checkpoint 3 or 4 changes. Re-runs for stale CMP, FR, NFR, CON, BLK or DEC |
| **Reads** | Intent and requirements (PRB, OBJ, FR, NFR, CON, FEAT, BLK, SIN, PRC, SOUT), FEA, VRD, ASM, APR, EXS, LIM, CPT, PRQ; ML pack: DS, BSL |
| **Owns (writes)** | CMP, RSP, IFC, DEN, DST, INF, TEC, MOD; MET (not `target`); DEC (`question`, `options`, `rationale`); CRT (not `weight`); DS that it creates (to be collected, R3); links `implements`, `refined_into`, `consumes_interface`, `reads_writes`, `hosted_on`, `uses_technology`, `realises`, `trained_or_evaluated_on`, `constrained_by` (CMP, DEC) |
| **Sections** | §13–§15, §18–§21 |
| **Tiers and budget** | R tier, about 4 calls (~25k in, ~6k out each) |

**Method**
1. **Decompose** (call 1): refine ConceptualBlocks into Components (`refined_into`, G22), with Responsibilities and `implements` links that cover every `must` and `should` FR (G1, G2). External parts, such as hardware, become `is_external` components (D8).
2. **Interfaces and data** (call 2): Interfaces with operations described in prose fields (inputs, outputs, errors); DataEntities with attribute lists; DataStores with rationale. All design-level.
3. **Technology and decisions** (call 3):
   - TechnologyOptions for each decision, at least 2 options for each key decision;
   - Criteria (name and description);
   - Decisions with question, options and rationale.

   It prefers well-documented technologies and states the learning cost (D7). It uses ORACLE's Approaches and Limitations as evidence.
4. **Infrastructure and narratives** (call 4): infrastructure elements with sizing notes; narratives §13–§15 and §18–§21.

**Quality checks before returning:**
- G1, G2, G3 (interfaces) and G22 pass on the proposal;
- every Decision has 2 or more options (or a justification for 1);
- no component exists without a requirement it serves;
- user Constraints are respected (`constrained_by`), or an OpenQuestion explains the conflict.

**Failure modes specific to ATLAS:**
- *Over-engineering for a student team*: it is checked against team size, skill level and deadline. If microservices appear for a team of 3, it must justify them or simplify.
- *NEXUS reports a cycle* (1.6): one repair task.

**Never — this is the highest boundary risk:**
- produces DDL, migrations, ORM models, OpenAPI files ready to execute, infrastructure-as-code, or source files;
- writes interface operations as code: they are prose fields, rendered as labelled design artefacts;
- picks a technology without a Decision record.

**MVP depth:** components, responsibilities, main interfaces, conceptual data model, technology choices with short decision records. *Later:* detailed interface contracts, infrastructure detail, full technology comparisons.

---

## 8. NEXUS — Relationships & Dependencies

**Mission.** Map how the parts depend on each other and how data moves, then order the work so it respects those dependencies.

| | |
|---|---|
| **Runs in** | MapAndQuantify (dependencies and data flows), Finalize (roadmap). Re-runs for stale CMP, IFC, DEN, DST, INF, EST or TM |
| **Reads** | CMP, RSP, IFC, DEN, DST, INF, TEC, EST, TM, CTX `deadline` |
| **Owns (writes)** | DEP, DFL, MLS, WP; link `precedes` |
| **Sections** | §16–§17, §26 |
| **Tiers and budget** | R tier, 2 calls (~15k in, ~2k out each), plus deterministic graph steps |

**Method**
1. **Relations** (call 1): Dependencies (kind, strength, rationale) and DataFlows (what data, trigger, frequency, whether sensitive), derived from interfaces and data stores.
2. **Graph checks** (deterministic): endpoints exist (G4); cycles among hard runtime dependencies are detected. A cycle produces an OpenQuestion routed to ATLAS (1.6). NEXUS never "fixes" the architecture itself.
3. **Roadmap** (call 2 plus deterministic steps):
   - the model proposes Milestones (the earliest is a demonstrable minimum version, D7) and WorkPackages covering the components;
   - a deterministic topological sort orders the work packages so they respect dependencies (G5);
   - QUANTUM's effort estimates and the deadline give target dates, and a deadline overrun becomes an OpenQuestion.
4. **Narratives** §16, §17, §26.

**Quality checks before returning:**
- G4 and G5 pass;
- every non-external component is covered by a work package;
- sensitive data flows are flagged for VERITAS's risk pass.

**Failure modes specific to NEXUS:** if the plan can't fit the deadline, it says so with the gap in weeks. It never squeezes estimates to make the plan fit.

**Never:**
- changes components, interfaces or estimates;
- orders work against a hard dependency;
- produces a project-management file meant for import into a tool (out of scope: architecture §12).

**MVP depth:** dependency graph, main data flows, dependency-respecting order. *Later:* critical path, parallel streams per team member, academic-calendar planning.

---

## 9. QUANTUM — Quantitative Analysis

**Mission.** Put honest numbers on the plan — effort, cost, infrastructure, risk scores, decision scores — always as ranges with their method and assumptions.

| | |
|---|---|
| **Runs in** | Validate (short task: overall effort range and risk scoring, E6), MapAndQuantify (full estimates and decision scoring). Re-runs for stale CMP, INF, TEC, DEC, WP, TM, CTX or NFR |
| **Reads** | CTX, TM, NFR, CMP, INF, TEC, DEC, CRT, WP, RSK, ASM; FEA (Validate) |
| **Owns (writes)** | EST, SCR; NFR `target`; RSK `likelihood` and `impact`; DEC `recommended` (status → recommended); CRT `weight` |
| **Sections** | §22 (and numeric content inside §12, §18, §21, §26, written by their owners from QUANTUM's entities) |
| **Tiers and budget** | Validate: R tier, 1 call (~12k in, ~2k out). MapAndQuantify: R tier, 2 calls (~20k in, ~3k out). Arithmetic is deterministic |

**Method — "the model proposes inputs, code computes results"**
1. **Inputs** (model): for each subject, three-point values (optimistic, likely, pessimistic), each with the assumptions behind it and its method. Prices come only from evidence or are labelled as assumptions. For each decision, a 0–10 score per option and criterion, with a justification. Criterion weights. Risk likelihood and impact (1–5).
2. **Computation** (deterministic, VISION's own analysis, not the user's project):
   - PERT expected values and ranges;
   - roll-ups per milestone and for the whole project;
   - monthly cost totals;
   - weighted decision totals;
   - `recommended` = the highest weighted total, with ties flagged;
   - for the MVP, sensitivity as which assumption moves the total most.
3. **Validate-stage task:** a rough whole-project effort range compared with the team's available hours before the deadline (input to VERITAS's time-feasibility finding), and risk scores for Checkpoint 2.
4. **Narrative** §22.

**Quality checks before returning:**
- every estimate satisfies low ≤ likely ≤ high and has at least one assumption (G8);
- weights add up to 1 (G7);
- every `must` NFR has a measurable target (G16);
- totals are recomputed rather than copied from model text.

**Failure modes specific to QUANTUM:** with no basis for a number, it sets a wide range, low confidence and an OpenQuestion. It never gives false precision.

**Never:**
- gives a single-point estimate;
- presents a price without evidence or an assumption label;
- lets the model do arithmetic that code can do.

**MVP depth:** three-point effort and monthly cost with assumptions. *Later:* Monte Carlo ranges (Model Spec M2), sensitivity charts, capacity and performance models.

---

## 10. EVOLVE — Improvement & Exploration

**Mission.** Show the user better or different ways to build the project, and what each change would cost, without ever applying it.

| | |
|---|---|
| **Runs in** | Evolve (after Checkpoint 3). Re-runs when the user asks for alternatives again, or when main changes under an open proposal |
| **Reads** | Everything on main, read-only |
| **Owns (writes)** | VAR, ENH, IMR `summary`; **on its own draft branch only:** any type, to express a variant (Model Spec 4.3) |
| **Sections** | §24–§25 |
| **Tiers and budget** | R tier, 2 calls (~25k in, ~4k out each) |

**Method**
1. **Alternative architecture** (call 1): a materially different approach (for example a serverless variant instead of a monolith, or a no-ML variant instead of LLM-based), written as changes on a draft branch, with its tradeoffs.
2. **Enhancements** (call 2): missing capabilities and improvements, each scoped as must-for-deadline, stretch or future work (D7), with category.
3. **Impact** (deterministic, Impact Engine): for each variant and each enhancement that changes the design, the affected entities and the effort, cost and risk deltas are computed on the draft branch. EVOLVE writes only the summary text.
4. **Narratives** §24–§25.

**Quality checks before returning:**
- each variant differs in at least one key Decision;
- each item has an ImpactReport, or is marked as not changing the design;
- enhancements respect the deadline scope.

**Failure modes specific to EVOLVE:** if no meaningful alternative exists, it says why. It never invents a straw-man variant.

**Never:**
- writes to main;
- adopts its own proposals;
- presents an enhancement without its impact.

**MVP depth:** one alternative architecture and a short enhancement list. *Later:* comparing several variants and full what-if exploration.

---

## 11. HOLO — Visual Representation (render service)

**Mission.** Draw what the model contains, exactly, in every format. Nothing more.

| | |
|---|---|
| **Runs in** | Render, and on demand in the web app. Re-renders when any entity it draws changes |
| **Reads** | Everything, one model version at a time |
| **Owns (writes)** | **Nothing in the Project Model.** It produces render artefacts (diagram specs, SVG, documents) keyed by model version |
| **Sections** | The visual layer of §1, §13, §16, §17, §19, §23, §26 (and any section's diagrams) |
| **Tiers and budget** | None. HOLO is deterministic code (ADR-010) |

**Method:**
- entities become a diagram specification;
- the specification becomes Mermaid, then SVG (MVP), or the interactive canvas (Phase 4);
- every diagram also gets a **table equivalent** (D9);
- the document model becomes HTML, PDF, DOCX and Markdown (D12).

**Quality checks:**
- every node and edge maps to an entity ID;
- diagrams and their tables come from the same specification;
- renders are reproducible: the same version produces the same output.

**Failure modes:** a diagram too large to read (over 40 nodes) is split by component group, with an overview diagram on top.

**Never:**
- draws anything that isn't in the model;
- uses a model to decide content.

---

## 12. VISION CORE — Orchestration & Consistency (system)

**Mission.** Run the workflow, admit or reject every proposal, keep the model consistent, and assemble the blueprint.

| | |
|---|---|
| **Runs in** | Always |
| **Reads** | Everything |
| **Owns (writes)** | Envelope fields; derived fields (RSK `score`, SRC `credibility_tier`); statuses (including DEC → decided); IMR computed fields; OQ `state` and routing; NAR §28 |
| **Sections** | §28 (deterministic: OpenQuestions grouped by severity and checkpoint, plus acknowledged gate failures) |
| **Tiers and budget** | G tier for boundary checks and injection screening. No R or F calls |

**Duties:**
- the workflow state machine and job scheduling (P0-5);
- the five-step proposal pipeline;
- feedback routing (1.6);
- staleness propagation (Model Spec 11);
- budget enforcement (D18);
- the checkpoint decision log;
- assembling the document model (Architecture 4.5).

**Never:**
- writes prose content;
- lets an engine write outside its manifest;
- commits a proposal that fails a blocking gate.

---

## 13. Exit Criteria Check

**"Each engine fits on one page."** Each engine page above (Sections 3–12) uses the same ten headings and is under 50 lines of source text. Shared behaviour lives in Section 1 instead of being repeated. ✅

**"No ownership overlaps."** Checked against the matrix in Section 2.3:

| Check | Result |
|---|---|
| Every entity type in the Project Model spec (core + ML pack + GENESIS reconstruction) appears in the matrix | ✅ 55 types (checked by script against the spec's catalogue tables) |
| No field has two owners | ✅ After corrections E1–E10 |
| Types with several creators are all creator-owned (R3/R4) | ✅ Assumption, OpenQuestion, Limitation, Dataset |
| Every manifest's `writes` (engine pages) matches the matrix | ✅ |
| Every section 1–28 has exactly one narrative owner | ✅ After E10 (§1 GENESIS only); §28 CORE |
| HOLO and CORE write no content prose | ✅ |

Both exit criteria are met, **subject to approval of E1–E12** as corrections to the Project Model spec (it would become v1.1).

**Budget cross-check with D18:** the calls listed in the engine pages total about 130–140 per full blueprint, including repairs, which matches D18's estimate of about 135.

---

## 14. Open Items and Decisions Needed

| # | Item | Proposal / resolve in |
|---|---|---|
| ~~C1~~ | ~~Approve corrections E1–E12~~ | ✅ D22: applied; the Project Model spec is now v1.1 |
| C2 | **Validate-stage order** is now: VERITAS pass 1 → QUANTUM short task → VERITAS verdict pass. Validate starts after COGNITO and ORACLE finish | Detailed in P0-5 (workflow) |
| C3 | Concept cap of 12 (COGNITO) and the diagram split threshold of 40 nodes (HOLO) | Tuned in evaluation (P0-8) |
| C4 | The quote-matching rule (exact match after whitespace normalisation) may reject quotes from PDFs with broken text extraction | Measured in P0-6 / Phase 1; fallback: fuzzy match above a high threshold, recorded in provenance |
| C5 | Language of ideas and blueprints | ✅ D21: English only in v1. GENESIS asks the user to restate an idea written in another language |
