# PROJECT VISION — Blueprint Template Specification

> **Status:** ✅ Approved (D24) · v1.0 · 2026-12-29
> **Change control:** a change to section content, the N/A policy, variants or format rules needs a new decision record.
> **Phase 0 deliverable:** P0-4. Exit criterion: *template reviewed against two sample ideas* (Section 9).
> **Builds on:** the 28 sections of [`PRODUCT_DEFINITION.md`](./PRODUCT_DEFINITION.md) §7; D12 (export formats), D13 (honest depth), D14 (feasibility report) and D21 (English) in [`PHASE_0_PLAN.md`](./PHASE_0_PLAN.md); the section coverage in [`PROJECT_MODEL_SPEC.md`](./PROJECT_MODEL_SPEC.md) v1.1 §10; section ownership in [`ENGINE_CONTRACTS.md`](./ENGINE_CONTRACTS.md); and the visual identity in [`UX_DESIGN_SPEC.md`](./UX_DESIGN_SPEC.md).
> **Scope:** what every section must contain, in what order, how it is rendered, when it may be N/A, and how the four formats differ. The renderer technology is chosen in P0-9.

---

## 0. Reading Guide

- **Sections 1–3:** the document model, the global rendering rules, and the N/A policy. They apply to every section.
- **Section 4:** one specification per blueprint section (§1–§28).
- **Section 5:** front matter, references and appendices.
- **Section 6:** the three document variants (full blueprint, feasibility report, executive summary).
- **Section 7:** format-specific rules (web, PDF, DOCX, Markdown) and the cross-format check.
- **Section 8:** completeness checks the renderer runs.
- **Section 9:** the review against two sample ideas, and the template changes it produced.

---

## 1. The Document Model

The Blueprint Assembler (Architecture 4.5) turns **one model version** into a document model. Every renderer reads only that document model (D12), so the formats cannot drift apart.

### 1.1 Block types

| Block | Built from | Deterministic? | Notes |
|---|---|---|---|
| **Heading** | Section number and title | Yes | Fixed numbering, §1–§28 |
| **Narrative** | SectionNarrative (NAR) | Generated text, stored as an entity | Every claim `mentions` entities (G15). At most 6,000 characters (Model Spec 13) |
| **Entity table** | Entities of one type, filtered and sorted | Yes | Column sets are defined per section (Section 4) |
| **Entity list** | Entities shown as labelled paragraphs | Yes | Used where a table would be too cramped (personas, decisions) |
| **Diagram** | HOLO diagram spec | Yes | Always paired with a **table equivalent** (D9) |
| **Key figures** | Counts and ranges computed from entities | Yes | For example "9 requirements · 7 components · effort 310–520 h" |
| **Callout** | A fixed label type (1.2) | Yes | Verdict, design artefact, gap, N/A, assumption |
| **Citation** | Source + SourceExcerpt | Yes | Numbered reference, with the quote available in the web view |
| **Traceability chip** | An entity key | Yes | `FR-012`, clickable on the web, plain text elsewhere |

**Rule:** a section never contains text that isn't either an entity field, a narrative, or a fixed template string. Fixed strings are part of this template and are versioned with it.

### 1.2 Fixed callouts

| Callout | When | Text pattern |
|---|---|---|
| **Verdict** | §1, §12, executive summary | "Feasibility verdict: *Proceed with changes* · confidence medium · see §12" |
| **Design artefact** | Every interface, schema, attribute list, pseudocode or formula block (D6) | "Design artefact — not for direct execution" |
| **Gap** | A section with a `gaps_note`, or at `basic` depth (D13) | "This section is at basic depth. Missing: … (listed in §28)" |
| **N/A** | A section marked not applicable (Section 3) | "Not applicable: [justification]" |
| **Assumption reliance** | A figure or finding that depends on an unverified, high-impact assumption | "Depends on ASM-004 (unverified)" |
| **Superseded user choice** | A Decision where the user overrode the recommendation | "You chose X over the recommended Y; the resulting risk is RSK-009" |

---

## 2. Global Rendering Rules

### 2.1 Numbering and structure

- **Parts I–V and sections §1–§28** use the numbers in the Product Definition. A section is never renumbered or dropped, even when N/A.
- **Sub-blocks** are numbered `n.m` (for example 19.1). **Figures** and **tables** are numbered per section: Figure 13.1, Table 13.2.
- **Entity keys** (`FR-012`, `CMP-004`) appear next to every entity. They are how readers cross-reference parts of the blueprint, and how the traceability appendix works.

### 2.2 Provenance marks (D3, UX spec Section 9.2)

Every entity row and every narrative claim carries a provenance mark. The marks use shape as well as colour, so they also work in print and for colour-blind readers.

| Provenance | Web | PDF / DOCX | Markdown | Meaning |
|---|---|---|---|---|
| User-provided | Solid dot | ● | `(user)` | Stated by the user |
| AI-inferred | Hollow violet ring | ○ | `(inferred)` | Reasoned by VISION from other facts |
| User-confirmed | Ringed check | ✓ | `(confirmed)` | Reviewed and confirmed by the user at a checkpoint |
| Uncertain | Dashed amber ring | ◌ | `(uncertain)` | Low confidence or an open question |
| Evidence | Citation number | [n] | `[n]` | Backed by a retrieved source excerpt |

A **legend** appears on the "How to read this blueprint" page (Section 5.1) and, on the web, in a hover tooltip. **Marks cannot be turned off in any export** (D23).

### 2.3 Numbers, ranges and money

- **Every estimate is a range:** "310–520 h (likely 400 h)". A single number appears only for counts and for user-stated values (D3).
- **Money** is shown in the project's currency, taken from the unit of `ProjectContext.monthly_budget`; USD otherwise. VISION never converts currencies silently. A converted price cites the rate and its date.
- **Zero is allowed and stated:** "USD 0 / month (free tier, ASM-011)".
- **Dates** use ISO format (2027-04-30) in tables, and "30 April 2027" in narrative text.
- **Research date:** "Research current as of 2027-01-12" appears in the document control block and at the top of §9.

### 2.4 Length guides

| Block | Guide |
|---|---|
| Section narrative | 600–2,500 characters typical; 6,000 maximum |
| Table | No limit. Wide tables split columns into an "expand" (web) or a continuation table (print) |
| Diagram | At most 40 nodes. Larger graphs split by component group with an overview diagram (HOLO) |

### 2.5 Language and tone (D21)

- **British or US English is set once per project** (default US). Plain English, active voice, short sentences.
- Explanations are pitched at the project's `skill_level` (COGNITO's sections most of all).
- **No marketing tone.** The blueprint never praises the idea. A weak result is stated as a result.

---

## 3. N/A Policy

| Rule | Detail |
|---|---|
| **Who** | Only the section's owner engine may propose N/A (`not_applicable = true`). The user sees it at the next checkpoint, or in the reader, and can reject it |
| **Justification** | Required, at most 400 characters, specific to this project. "Not needed" is not a justification; "The tool keeps no data between runs; all state lives in memory for one session" is |
| **Never N/A** | §1–§5, §7, §9–§12, §22, §23, §26, §28. Every project has a problem, users, requirements, a domain, a landscape, assumptions, a feasibility view, costs, risks, a plan and open questions |
| **May be N/A** | §6, §8, §13–§16, §18–§21, §24 and §25, each only under the rule given for it in Section 4. §17 and §27 are N/A only in the feasibility report |
| **Partial N/A** | A section with sub-blocks can mark one sub-block N/A, for example §19.2 ML data for a project without ML |
| **Feasibility report** | §13–§27 are rendered as N/A, with the verdict as the justification (D14) |
| **Rendering** | The heading stays, followed by the N/A callout. It is never hidden |

---

## 4. Section Specifications

Each entry lists: **owner** (narrative and main entities) · **N/A** rule · the **blocks in order** · **minimum (MVP)** content at `basic` depth (D13) · **done when** (gates and template checks, Section 8). Entity column names follow the Project Model spec.

### Part I — Understanding

**§1 Project overview** · Owner GENESIS · N/A: never
1. Narrative: what is being built, for whom, and why, in one or two paragraphs.
2. **Project DNA** table: name, one-line description, project types, purpose, deadline, team size, skill level, hours per week, monthly budget.
3. **Key figures:** requirements, components, sources, open risks, effort range.
4. **Verdict** callout.
5. **System at a glance:** inputs → processing → outputs diagram (SIN, PRC, SOUT) with its table equivalent.
6. **Architecture overview** thumbnail (top-level components), linked to §13. Omitted in the feasibility report.
- *Minimum:* 1, 2, 5. *Done when:* G21 passes; the narrative mentions the Problem and at least one Objective.

**§2 Problem statement** · Owner GENESIS · N/A: never
1. Narrative: the problem in the user's terms, separated from any proposed solution.
2. Entity list (PRB): statement, who is affected, current workarounds, impact.
3. Evidence about the problem (for example how common it is), cited if ORACLE found any; otherwise the statement keeps its provenance mark.
- *Minimum:* 1, 2.

**§3 Objectives and expected outcomes** · Owner GENESIS · N/A: never
1. Table: objectives (key, statement, priority), each followed by its outcomes (indicator, target, timeframe).
2. Narrative: how the objectives address the problem.
- *Done when:* each `must` objective has at least one outcome, or an OpenQuestion says why not (template check C1).

**§4 Target users** · Owner GENESIS · N/A: never
1. Entity list (PER), primary user first: name, description, goals, pain points, technical proficiency.
2. Table: requirements served per persona (count and keys), from `serves`.
- *Done when:* at least one primary persona exists.

**§5 Functional requirements** · Owner GENESIS · N/A: never
1. MoSCoW summary: counts of must, should, could and won't.
2. Tables **grouped by Feature**. Columns: key, statement, priority, personas served, acceptance criteria, provenance.
3. **Explicitly out of scope:** the `wont` requirements as a separate list, because exclusions are as useful to a team as inclusions.
- *Done when:* G20 passes; every FR has at least one acceptance criterion.

**§6 Non-functional requirements** · Owner GENESIS (targets by QUANTUM) · N/A: only if every category is explicitly not needed
1. Table by category: key, statement, metric, target, priority, provenance.
2. **Categories considered without requirements:** one line naming each of the 11 categories (Model Spec 5.2) that has no requirement, with a short reason. Omissions are visible, not silent.
- *Done when:* G16 passes, or its failures are acknowledged and listed in §28.

**§7 Technical domain explanation** · Owner COGNITO · N/A: never
1. Narrative: the domain in plain language, at the project's skill level.
2. Concepts in order of difficulty: name, explanation, why it matters here, difficulty, and what needs it (`requires_knowledge`).
3. Pointer to the glossary (Appendix C).
- *Minimum:* 1 and the key concepts (at most 12, ENGINE_CONTRACTS C3).

**§8 Knowledge prerequisites** · Owner COGNITO · N/A: if the team already has every required skill (stated as a finding, not as N/A text alone)
1. Table: skill, required level, team has it (yes, partly, no, unknown), learning effort range, verified resources (citation numbers).
2. **Per team member** columns, only when TeamMembers exist (T5).
3. **Skill-gap summary:** the total learning effort range, and the skills marked `unknown`.
- *Done when:* every resource with a link has a citation (E11).

### Part II — Research & Validation

**§9 Existing solution research** · Owner ORACLE · N/A: never
1. "Research current as of [date]", and the sources used.
2. **Coverage** table, one row per category (academic, open source, commercial): queries, results, date searched, and "no evidence found" where true.
3. Existing solutions grouped by kind: name, description, overlap, strengths, weaknesses, citations.
4. Approaches: name, description, typical use, pros, cons, citations.
5. Limitations, with what each applies to.
6. *ML pack:* found datasets (access, modality, size, license, citation) and baselines (metric, value, context, citation).
- *Done when:* G9, G12 and G13 pass.

**§10 Differentiation analysis** · Owner VERITAS · N/A: never
1. Narrative: what is new, what isn't, and how strong the difference is. Stated honestly, even when weak.
2. **Comparison matrix:** rows = differentiation points, columns = this project plus the existing solutions with partial or high overlap. Cells: present / partial / absent, with citations.
3. Strength of each point (weak, moderate, strong).
- *Done when:* every differentiation point names at least one compared solution.

**§11 Assumptions and constraints** · Owner VERITAS (constraints from GENESIS) · N/A: never
1. Assumptions table: key, statement, origin (user said "let VISION assume" / inferred), status (unverified, validated, invalidated), impact if wrong, validation note.
2. Constraints table: category, statement, hard or soft.
3. Invalidated assumptions are shown with what they changed (from the decision log).
- *Done when:* every high-impact assumption has a status other than "unverified", or is in §28.

**§12 Technical feasibility assessment** · Owner VERITAS · N/A: never
1. **Verdict** callout: verdict, confidence, reasoning summary, required changes.
2. Findings table by dimension (technical, data, skill, time, cost, legal or ethical): finding, effect (supports, concern, blocker), evidence.
3. **Time fit:** QUANTUM's effort range against the team's available hours before the deadline, as a single line with both ranges.
- *Done when:* G19 passes; every blocker finding is reflected in the verdict.

### Part III — Architecture

**§13 System architecture** · Owner ATLAS · N/A: feasibility report only
1. Narrative: the architecture style (from the architecture-style Decision) and how the system works end to end.
2. **Architecture diagram:** components grouped by kind; external components (hosted LLM, hardware) drawn outside the system boundary with dashed outlines (T10); infrastructure shown as a layer.
3. From sketch to architecture: which ConceptualBlocks became which Components (`refined_into`).
- *Done when:* G2 and G22 pass.

**§14 Component decomposition** · Owner ATLAS · N/A: feasibility report only
1. Table: key, name, kind, purpose, requirements implemented, external flag.
- *Done when:* G1 passes.

**§15 Component responsibilities** · Owner ATLAS · N/A: feasibility report only
1. For each component (entity list): its responsibilities, the interfaces it provides and consumes, and the data stores it reads or writes.
- *Done when:* G2 passes.

**§16 Dependency graph** · Owner NEXUS · N/A: single-component systems only
1. Diagram, plus a table: from, to, kind, strength, rationale.
2. Cycles found, with how each was resolved or that it is in §28.
- *Done when:* G4 passes.

**§17 Data-flow diagrams** · Owner NEXUS · N/A: never in a full blueprint (every system moves data)
1. **Context diagram (level 0):** personas, the system as one node, external components.
2. **Level 1 diagram:** components and data stores.
3. Table: from, to, data carried, trigger, frequency, sensitive.
4. **Sensitive flows** are highlighted and cross-referenced to their risks in §23.

**§18 Technology evaluation** · Owner ATLAS (scores by QUANTUM) · N/A: never in a full blueprint
1. **Technology summary** table: technology, category, maturity, learning cost, license, used by.
2. For each Decision (entity list):
   - the question and its options;
   - criteria with weights;
   - the **score matrix** with weighted totals;
   - the recommended option and the chosen option, with who decided (accepted, user choice, user override);
   - the rationale, with citations.
- *Done when:* G6 and G7 pass.

**§19 Database design (data design)** · Owner ATLAS · N/A: per sub-block (T1)
- **19.1 Application data:**
  - a conceptual **ER diagram** (DataEntities and their associations);
  - one attribute table per entity, labelled as a design artefact;
  - a data stores table (kind, holds, rationale).

  N/A only with a justification such as "no persistent data".
- **19.2 ML data (ML pack only):** datasets (found and to be collected), access, modality, size, license, labelling effort, bias notes. N/A when the project has no ML.

**§20 API and interface specifications** · Owner ATLAS · N/A: single-component systems with no external interfaces (G3 acknowledged)
1. For each interface:
   - name, style, provider and consumers;
   - an **operations table**: operation, purpose, inputs, outputs, errors.

   All operations are labelled as design artefacts.
2. Library-call and on-device interfaces are shown compactly in a single table (T3).
- *Done when:* G3 passes or is acknowledged.

**§21 Infrastructure requirements** · Owner ATLAS (estimates by QUANTUM) · N/A: only for software that runs entirely on the user's own device, with that stated (T2)
1. Table: element, kind, description, sizing, monthly cost range, what it hosts.
2. **Deployment diagram** (`hosted_on`).
3. Free tiers and student credits, cited where used (D7).

### Part IV — Analysis & Decisions

**§22 Resource and cost estimates** · Owner QUANTUM · N/A: never
1. **Effort** table per work package or component: optimistic, likely, pessimistic, expected (PERT), method.
2. Total effort, and **team capacity against the deadline** (hours available vs hours needed).
3. **Monthly cost** and **one-time cost** tables, showing zero where free (T6).
4. Assumptions behind each figure (ASM keys) and the assumption that moves the total most.
- *Done when:* G8 passes.

**§23 Risk analysis** · Owner VERITAS (scores by QUANTUM) · N/A: never
1. **Risk matrix** (5 × 5, likelihood × impact) diagram, with its table equivalent.
2. Risks table sorted by score: key, statement, category, likelihood, impact, score, mitigation, contingency, what it affects. Risks scoring 15 or more are highlighted.
- *Done when:* G11 passes.

**§24 Alternative architectural approaches** · Owner EVOLVE · N/A: only when EVOLVE found no meaningful alternative, with its reason
1. **Comparison** table: the chosen architecture against each variant, on the key decisions and on the effort, cost and risk deltas.
2. For each variant: description, tradeoffs, impact summary, and the user's decision (adopted, rejected, deferred).

### Part V — Evolution & Execution Plan

**§25 Recommended features and enhancements** · Owner EVOLVE · N/A: rare, with a reason
1. Enhancements grouped by scope: **must for the deadline**, **stretch**, **future work**. For each: title, category, description, impact summary, and the user's decision.

**§26 Implementation roadmap** · Owner NEXUS (estimates by QUANTUM) · N/A: never
1. **Timeline diagram:** milestones in sequence with their work packages, the first demonstrable version marked.
2. Table: milestone, goal, target date, demonstrable, work packages (effort range, assignee).
3. **Deadline fit** statement (mandatory, T7): "Fits with N weeks of slack", or "Exceeds the deadline by N–M weeks; see §28".
- *Done when:* G5 passes.

**§27 Testing and evaluation strategy** · Owner VERITAS · N/A: feasibility report only
1. Table by level (unit, integration, system, acceptance, performance, security, usability, ML evaluation): key, description, method, exit criterion, what it verifies.
2. **Coverage:** the share of `must` requirements verified.
3. *ML pack:* metrics with targets, and experiment plans (hypothesis, compared models, datasets, metrics, ablations), each labelled "designed, not run" (D8).
- *Done when:* G10 passes or is acknowledged; G17 for ML projects.

**§28 Open questions and unresolved decisions** · Owner CORE (deterministic) · N/A: never
1. Open questions grouped by severity (affects the verdict, affects a section, informational): key, question, raised by, about, target checkpoint, state.
2. Undecided Decisions (still `open` or `recommended`).
3. **Acknowledged gate failures,** with the user's acknowledgement.
4. **Shallow sections:** every section at basic depth, with its gaps note (D13).
- If there are no open questions, the section says so, and still lists items 3 and 4.

---

## 5. Front Matter, References and Appendices

### 5.1 Front matter (in order)

1. **Cover:** project name, one-line description, author(s) (the owner's display name), date, blueprint version, and "Prepared with PROJECT VISION" (D12).
2. **Document control:** blueprint version, model version, generation date, "research current as of", variant (full, feasibility report, executive summary), quality status (gates passed, acknowledged, failed).
3. **How to read this blueprint:** the provenance legend (2.2), the callouts (1.2), how entity keys work, and that the blueprint is a plan, not an implementation (D6).
4. **Contents,** list of figures and list of tables (PDF and DOCX).

### 5.2 References

- All Sources cited anywhere, numbered in order of first citation.
- **IEEE style by default, APA optional** (D12), rendered with CSL styles (Architecture 5.3).
- Each reference shows its retrieval date, and its DOI or arXiv ID where it has one.

### 5.3 Appendices

| Appendix | Content |
|---|---|
| **A Traceability matrix** | Objective → FR → Component → Interface → Test. One row per `must` and `should` FR; gaps shown as empty cells, never hidden |
| **B Decision records** | Every Decision in full: options, criteria, scores, rationale, evidence, who decided and when |
| **C Glossary** | GlossaryTerms, alphabetical |
| **D Checkpoint decision log** | Every checkpoint decision the user made, with date and outcome (D7, D14) |
| **E Method and provenance statement** | How the blueprint was produced: the engines, the model tiers and prompt versions used, research dates, and the counts of user-provided, AI-inferred, user-confirmed and evidence-backed items. This is VISION's AI-use statement. It is part of every export and cannot be removed (D23) |

---

## 6. Variants

| Variant | Contents | When |
|---|---|---|
| **Full blueprint** | Front matter, §1–§28, references, appendices A–E | After Finalize (all four checkpoints) |
| **Feasibility report** | Front matter, §1–§12 in full, §13–§27 as N/A with the verdict as justification, §28, references, appendices A (objectives → requirements only), C, D, E | The user stops at Checkpoint 2 (D14) |
| **Executive summary** | 2–3 pages: §1 narrative and DNA; the problem in one paragraph; the verdict and top three findings; the architecture diagram; key decisions (chosen options); effort and monthly cost ranges; the top five risks; open questions that affect the verdict; a pointer to the full blueprint | Any time after Checkpoint 2; most useful after Finalize |

The executive summary is selected from the same document model. It contains no text that the full blueprint doesn't contain.

---

## 7. Format-Specific Rules (D12)

| Rule | Web (read-only link) | PDF | DOCX | Markdown |
|---|---|---|---|---|
| **Layout** | Reader layout from the UX spec: section index, main column, inspector for entity detail | A4 by default, US Letter optional; running header (project, version), page numbers | Word heading styles (Heading 1 = Part, 2 = section, 3 = sub-block), so the contents table updates; caption styles for figures and tables | GitHub-flavoured Markdown, one file, plus an images folder, downloaded as a ZIP |
| **Diagrams** | Interactive (zoom, highlight connections); table toggle | Vector graphics, numbered captions | Images at print resolution with alt text, numbered captions | Mermaid blocks, with an image fallback link |
| **Table equivalents** | Toggle next to every diagram | Printed after each diagram | After each diagram | After each Mermaid block |
| **Entity keys** | Clickable chips that open the inspector | Plain text | Plain text | Plain text |
| **Citations** | Number with the quoted excerpt on hover | Number, with the reference list | Number, with the reference list | Number, with the reference list |
| **Provenance marks** | Visual marks (UX spec) | Symbols (2.2) | Symbols (2.2) | Words in brackets (2.2) |
| **Long tables** | Expand rows | Repeat the header row on each page | Repeat the header row | Plain table |
| **Accessibility** | WCAG 2.2 AA (UX spec Section 14) | Tagged PDF with a reading order and alt text | Alt text on every image | Alt text on every image |

**Cross-format check (plan Section 9):** for the same version, all four formats must have the same 28 headings, the same counts of requirements, components, risks and references, and the same N/A sections. The check runs on every export in testing, and on a sample in production.

---

## 8. Completeness Checks the Renderer Runs

Gates G1–G22 run in CORE before export (Model Spec 9). The renderer adds **template checks**. A failure becomes a Gap callout and a §28 entry; it never blocks export on its own.

| Check | Rule |
|---|---|
| C1 | Every `must` Objective has at least one Outcome |
| C2 | Every FR has at least one acceptance criterion |
| C3 | Every NFR category without a requirement is named in §6 |
| C4 | Every N/A section has a justification, and no "never N/A" section is N/A outside the feasibility report |
| C5 | Every diagram has its table equivalent, and both come from the same spec |
| C6 | Every citation number resolves to a reference, and every reference is cited |
| C7 | Every code-shaped block carries the design-artefact label |
| C8 | §26 contains the deadline-fit statement |
| C9 | The executive summary contains nothing absent from the full blueprint |

---

## 9. Review Against Two Sample Ideas (Exit Criterion)

The template was walked through section by section for two deliberately different ideas. **This is a desk review of the template's fit, not generated content.** The expected content below was written by hand to test the structure; it would come from the engines in practice.

| | **Idea A: StudyMate** | **Idea B: LeafCheck** |
|---|---|---|
| Idea | "An app where I upload my lecture notes, and it quizzes me before exams and plans my revision" | "A phone app that tells farmers which disease their crop leaves have from a photo, and works without internet" |
| Types | Web app · LLM app | Mobile app · deep learning |
| Context | Academic, team of 3, intermediate, 4-month deadline | Personal, solo, beginner–intermediate, 4 months, near-zero budget |
| Stresses | External LLM provider, RAG, team planning, privacy of notes | ML pack, on-device model, offline use, datasets and labelling, low-literacy users |

### 9.1 Section walk-through

| § | StudyMate: fits? | LeafCheck: fits? | Finding |
|---|---|---|---|
| 1 | ✅ | ✅ | — |
| 2 | ✅ | ✅ Evidence about crop loss would be cited if found | — |
| 3 | ✅ | ✅ | — |
| 4 | ✅ Student, tutor (uncertain) | ✅ Farmer, agricultural extension worker | Low-literacy users drive accessibility NFRs, see §6 finding |
| 5 | ✅ Grouped by 4 features | ✅ | — |
| 6 | ✅ Privacy, cost | ⚠️ Offline availability and on-device performance are central, while scalability isn't needed | **T8:** "categories considered without requirements" line added, so omissions are explicit |
| 7 | ✅ RAG, prompting, spaced repetition | ✅ Image classification, transfer learning, on-device inference | — |
| 8 | ⚠️ Three team members with different skills | ✅ Solo | **T5:** per-member columns only when TeamMembers exist |
| 9 | ✅ | ✅ Found datasets and published baselines are central | ML sub-block 6 confirmed necessary |
| 10 | ✅ Comparison against existing quiz and flashcard tools | ✅ Against existing plant-disease apps | — |
| 11 | ✅ | ✅ "Photos are taken in daylight" is a high-impact assumption | — |
| 12 | ✅ | ⚠️ Offline plus beginner skill level may produce "proceed with changes" | Time-fit line (block 3) confirmed necessary |
| 13 | ⚠️ The hosted LLM sits outside the system | ✅ | **T10:** external components drawn outside the system boundary |
| 14–15 | ✅ | ✅ | — |
| 16 | ✅ | ✅ Small graph | — |
| 17 | ✅ Notes are a sensitive flow | ✅ Photos may contain location data | Sensitive-flow highlighting confirmed |
| 18 | ✅ | ✅ Model choice and mobile framework decisions | — |
| 19 | ✅ Relational data | ❌ The main data is a training image set, not an application database; "Database design" alone did not fit | **T1:** §19 split into 19.1 Application data and 19.2 ML data, each N/A on its own |
| 20 | ✅ REST API between web client and service | ⚠️ Interfaces are mostly library calls between the app and the on-device model | **T3:** compact table for library-call and on-device interfaces |
| 21 | ✅ | ❌ Nearly no hosted infrastructure; only model distribution | **T2:** §21 may say "runs on the user's device", with what little is hosted listed |
| 22 | ✅ | ❌ Budget near zero: the cost table needed explicit zeros | **T6:** zeros stated with their free-tier assumption |
| 23 | ✅ | ✅ | — |
| 24 | ✅ e.g. no-RAG variant | ✅ e.g. cloud inference variant (needs internet) | — |
| 25 | ✅ | ✅ | — |
| 26 | ✅ | ❌ A solo developer may not fit four months; the roadmap had nowhere to say so | **T7:** mandatory deadline-fit statement |
| 27 | ✅ | ✅ ML evaluation plus field testing with farmers | "Designed, not run" label confirmed |
| 28 | ✅ | ✅ | — |

**Feasibility report check:** for LeafCheck stopping at Checkpoint 2, §1–§12 carry everything a supervisor needs to judge the idea, and §13–§27 render as N/A with the verdict as justification. ✅

### 9.2 Template changes made during the review

| # | Change | Where |
|---|---|---|
| T1 | §19 split into 19.1 Application data and 19.2 ML data, each with its own N/A | §19 |
| T2 | §21 may state "runs on the user's device", listing only what is hosted | §21 |
| T3 | Compact table for library-call and on-device interfaces | §20 |
| T5 | Per-team-member columns only when TeamMembers exist | §8 |
| T6 | Zero costs stated with their assumption | §22, 2.3 |
| T7 | Mandatory deadline-fit statement | §26, check C8 |
| T8 | NFR categories without requirements are named | §6, check C3 |
| T10 | External components drawn outside the system boundary | §13 |

*(T4 and T9 were considered and needed no change: the §10 matrix already takes differentiation points as rows, and §27 already covers field testing as acceptance tests.)*

**Result:** the template fits both ideas after T1–T10. ✅ The exit criterion for P0-4 is met (approved, D24).

---

## 10. Open Items

| # | Item | Resolve in |
|---|---|---|
| ~~B1~~ | ~~Can the user remove the AI-use statement or the provenance marks?~~ | ✅ D23: no. Both are part of every export |
| B2 | `InfrastructureElement.kind` has no "end-user device" value. LeafCheck uses `compute` with a description for now | Model Spec enum review after the first benchmark run (M1) |
| ~~B3~~ | ~~Renderer technology for each format~~ | ✅ D38: Chromium (Playwright) for diagrams and PDF, the docx library for Word, Markdown zipped with images |
| B4 | Whether the executive summary needs its own short narrative (it currently reuses §1's) | Evaluation (P0-8) |
