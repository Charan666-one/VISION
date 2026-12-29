# PROJECT VISION — Workflow & Checkpoint Specification

> **Status:** Draft for review · v0.1 · 2026-12-29
> **Phase 0 deliverable:** P0-5. Exit criterion: *all of the plan's Section 6 specified, including failure and retry paths* (checked in Section 11).
> **Builds on:** D4, D5, D9, D13, D14 and D18 in [`PHASE_0_PLAN.md`](./PHASE_0_PLAN.md); the approved [`ARCHITECTURE.md`](./ARCHITECTURE.md) Sections 4.3–4.4; [`PROJECT_MODEL_SPEC.md`](./PROJECT_MODEL_SPEC.md) v1.1 Sections 4 and 11; [`ENGINE_CONTRACTS.md`](./ENGINE_CONTRACTS.md) v1.0.
> **Resolves:** engine contracts item C2 (order of the Validate stage) and Project Model item M3 (conflicts when adopting a draft branch).

---

## 0. Terms

| Term | Meaning |
|---|---|
| **Workflow** | One persisted state machine per project (Architecture 4.3) |
| **Stage** | A state in which engines run (Intake, Clarify, Research, …) |
| **Checkpoint** | A state in which **nothing runs** and the user decides (CP1–CP4, D14) |
| **Run** | One pass through a stage, numbered. A re-run after a change is a new run |
| **Task** | One engine's job inside a run (ENGINE_CONTRACTS 1.1). Tasks are queued as **jobs** |
| **Refresh** | A run that regenerates only stale entities, after a change (Section 6) |
| **Shown set** | The entities a checkpoint presents to the user (Section 5) |

---

## 1. Principles

1. **Persisted, not in memory.** The workflow state, every job and every checkpoint package live in PostgreSQL. A restart loses nothing; a user can leave for days (D9).
2. **One stage at a time per project.** Tasks inside a stage may run in parallel; two stages of the same project never do.
3. **Checkpoints are the only places the user changes content** (D14). While a stage runs, the project is read-only for the user, who can watch progress or cancel.
4. **Every path ends somewhere honest.** A stage either completes, or stops as **incomplete** with the reason shown. There is no silent failure and no hidden partial work.
5. **Degrade depth, don't fail** under budget pressure (Section 8): spend less on depth before giving up on structure (D13).
6. **Bounded loops.** Every retry, repair and feedback loop has a fixed limit (ENGINE_CONTRACTS 1.5–1.6).

---

## 2. The State Machine

```mermaid
stateDiagram-v2
    [*] --> Intake
    Intake --> Clarify
    Clarify --> CP1
    CP1 --> Clarify: revise
    CP1 --> Research: confirm
    Research --> Validate
    Validate --> CP2
    CP2 --> Clarify: reshape
    CP2 --> ScopeChange: accept changes
    ScopeChange --> Architect
    CP2 --> Architect: proceed
    CP2 --> FeasibilityReport: stop
    Architect --> MapAndQuantify
    MapAndQuantify --> CP3
    CP3 --> Refresh: change
    CP3 --> Evolve: decide
    Evolve --> CP4
    CP4 --> Merge: adopt
    Merge --> Refresh
    CP4 --> Finalize: done
    Refresh --> CP3: decisions affected
    Refresh --> Finalize: otherwise, after CP4
    Finalize --> Render
    Render --> Ready
    FeasibilityReport --> Render
    Ready --> Reopen: reopen a checkpoint
    Reopen --> CP1
    Reopen --> CP2
    Reopen --> CP3
    Reopen --> CP4
```

Compared with the approved architecture diagram (Architecture 4.3), this one adds **ScopeChange**, **Merge**, **Refresh** and **Reopen** as named states. They were implied there by "adopt → Architect" and "reopen any checkpoint". Making them explicit is what lets failure and retry paths be specified for them.

**Every stage has the same status values:** `queued` → `running` → `completed`, or `incomplete` (Section 7), or `paused_budget` (Section 8), or `cancelled`. A checkpoint is either `waiting` or `decided`.

---

## 3. Stage Specifications

Each row: the tasks in order (`∥` = in parallel), the gates checked before leaving, and where it goes next. Engine task names refer to the engine pages in ENGINE_CONTRACTS.

| Stage | Tasks | Exit gates | Next |
|---|---|---|---|
| **Intake** | CORE stores the Idea and ProjectContext → GENESIS *classify* (project types, packs, ML-needed check, language check, D21) | Idea is English, at least 20 characters | Clarify. If not in English, the user is asked to restate it and Intake waits (not a checkpoint: nothing else has happened yet) |
| **Clarify** | GENESIS *reconstruct* → GENESIS *select questions* | G21 (acknowledgeable at CP1) | CP1 |
| **CP1 Idea baseline** | — | — | Confirm → Research (after the *apply answers* task, below) · Revise → Clarify |
| **Research** | COGNITO *concepts and prerequisites* ∥ ORACLE *research* | — | Validate, when both have finished |
| **Validate** (C2) | 1. VERITAS *check claims* ∥ COGNITO *link resources* → 2. VERITAS *validation pass 1* → 3. QUANTUM *Validate task* (effort range, risk scores) → 4. VERITAS *verdict and narratives* | G9, G12, G13, G19 | CP2 |
| **CP2 Feasibility** | — | — | Proceed → Architect · Accept changes → ScopeChange · Reshape → Clarify · Stop → FeasibilityReport |
| **ScopeChange** | GENESIS applies the verdict's `required_changes` as requirement and constraint updates, marked as accepted by the user → Refresh of the Validate entities they affect | G19 | Architect |
| **Architect** | ATLAS *decompose* → *interfaces and data* → *technology and decisions* → *infrastructure and narratives* | G1, G2, G3 (ack.), G22 (ack.) | MapAndQuantify |
| **MapAndQuantify** | NEXUS *relations* → (one ATLAS repair task if NEXUS raised a cycle, 1.6) → QUANTUM *full estimates and scoring* | G4, G6 (for decisions marked recommended), G7, G8 | CP3 |
| **CP3 Key decisions** | — | — | Decide → Evolve · Change → Refresh |
| **Evolve** | EVOLVE *alternative architecture* (on a draft branch) ∥ EVOLVE *enhancements* → Impact Engine computes each ImpactReport on its branch → EVOLVE writes the summaries | Each proposal has an ImpactReport, or is marked as not changing the design | CP4 |
| **CP4 Proposals** | — | — | Adopt any → Merge · Done (nothing adopted, or everything already merged) → Finalize |
| **Merge** | CORE merges each adopted branch into main (Section 6.3) | No unresolved conflict | Refresh |
| **Refresh** | The minimal set of engine tasks for the stale entities, in stage order (Section 6.1) | The gates of every stage it touched | CP3 if any Decision's options, recommendation or choice changed; otherwise Finalize (after CP4) or the next checkpoint (when reopened) |
| **Finalize** | 1. VERITAS *finalize* (risks, test strategy, ML evaluation) ∥ NEXUS *roadmap* ∥ COGNITO *refresh* → 2. Every owner refreshes its stale narratives; GENESIS refreshes §1 → 3. CORE full audit (all gates, template checks C1–C9) | All blocking gates; G18 (nothing stale) | Render |
| **FeasibilityReport** | CORE marks §13–§27 N/A with the verdict as justification; VERITAS refreshes §28-relevant questions; CORE audit of §1–§12 gates only (Model Spec 9) | The §1–§12 gates | Render |
| **Render** | HOLO builds the document model and the web view. PDF, DOCX and Markdown are rendered as separate jobs **when the user asks** for them | Template checks | Ready |
| **Ready** | — | — | Reopen any checkpoint |

### 3.1 Inside CP1: the single clarification round (D14)

1. The user sees the reconstruction and **up to 7 questions**. They may answer, choose "Let VISION assume", or edit any item.
2. **Approve** stores the answers and edits, then runs GENESIS *apply answers* followed by GENESIS *narratives §1–§6*. This is the only engine work triggered from inside a checkpoint, and it runs before the state moves to Research.
3. New uncertainty found while applying the answers becomes Assumptions and OpenQuestions. In the MVP there is **no second question round** (D13). Later versions allow up to three rounds, only for critical gaps.

### 3.2 Inside CP3: when the user enters their own option

A Decision's `chosen` must point to a TechnologyOption, and only ATLAS creates those (E1). When the user types their own option:
1. ATLAS *add user option* creates the TechnologyOption with provenance `user_stated`.
2. QUANTUM scores it against the decision's criteria.
3. VERITAS adds a Risk if it conflicts with a constraint (D14). The user's choice is never blocked.

These three tasks run as a short Refresh, and the user then sees CP3 again with the scored option.

---

## 4. Jobs, Queueing and Concurrency

| Topic | Rule |
|---|---|
| **Job key** | (project, stage, run number, engine, task, input version). Submitting an existing key returns the existing job (idempotency, Architecture 4.3) |
| **Queue** | One shared queue in PostgreSQL. **Fair scheduling:** round-robin across projects, so one large project cannot starve others; paid plans get priority later (D18). In v1 development there is a single user (D20) |
| **Concurrency** | At most **3 tasks in parallel per project**, and a global worker limit set by the model provider's rate limits (D18 risk, architecture item A7) |
| **Leases** | A worker holds a job under a lease with a heartbeat. If the heartbeat stops (crash, restart), the lease expires after 2 minutes and the job is re-queued. Idempotency makes this safe |
| **Timeouts** | Each task has a time limit of 3 × its expected duration (Section 8). A timed-out task follows the retry rules in Section 7 |
| **Cancellation** | The user can cancel a running stage. Running tasks finish their current call; their proposals are discarded. Already committed work from earlier tasks stays, the stage becomes `cancelled`, and the workflow returns to the previous checkpoint (or Intake) |
| **Progress events** | Each task emits `task_started`, `task_progress` (with real counts, such as "12 of 30 sources read") and `task_finished`. The web app streams them for the live progress screens (UX spec, GENESIS Stage 2). No progress is ever simulated in the product |

---

## 5. Checkpoint Mechanics

### 5.1 What each checkpoint shows (its shown set)

| Checkpoint | Shown set | Decisions the user makes |
|---|---|---|
| **CP1** | PRB, OBJ, PER, FR (must and should), CON, CTX, SIN, PRC, SOUT, FEAT, BLK, the Assumptions made so far, and the selected questions | Confirm, edit, answer, let VISION assume; Approve or Revise |
| **CP2** | VRD, FEA, DIF, top EXS (high overlap), top RSK (by score), COV gaps, the effort range against the deadline | Proceed, accept the required changes, reshape, or stop |
| **CP3** | Every DEC with its options, scores and recommendation; the architecture-style decision; summary EST (effort, monthly cost) | Accept the recommendation, choose another option, or enter their own (3.2), per decision |
| **CP4** | Each VAR and ENH with its ImpactReport | Adopt, reject or defer each |

### 5.2 Rules common to all checkpoints

- **Summary first** (D14): the checkpoint screen shows the shown set, never all 28 sections.
- **Recommendations are pre-selected.** "Accept all recommendations" completes the checkpoint in one action.
- **Every decision is logged** in the checkpoint decision log: who, when, what was shown, what was chosen, and whether it differed from the recommendation (D7, Appendix D of the template).
- **User edits mark entities `confirmed`** (Model Spec 3.3). From then on engines can only `suggest` changes to them, and suggestions appear at the next checkpoint.
- **Leaving and coming back** changes nothing. A waiting checkpoint never times out.
- **Acknowledging gates is not a checkpoint.** Acknowledgeable gate failures are recorded as OpenQuestions in §28 and listed on the Ready screen and in the export dialog. Exporting is the acknowledgement. This keeps exactly four checkpoints (D14).

---

## 6. Changes After a Checkpoint (D5)

### 6.1 Refresh planning

When a changeset commits outside a normal stage run (a checkpoint edit, an adoption, a reopened checkpoint):
1. The **Impact Engine** computes the stale set using the propagation rules (Model Spec 11).
2. It maps each stale entity to its owning engine and task (ENGINE_CONTRACTS 2.3).
3. It orders the tasks by **stage order**: Clarify → Research → Validate → Architect → MapAndQuantify → Evolve → Finalize. Tasks of the same stage may run in parallel.
4. The Refresh runs only those tasks, each with a slice limited to the stale entities plus their neighbours.

### 6.2 The stop rule

> **A Refresh stops at a checkpoint only if something in that checkpoint's shown set changed. Otherwise it passes through it automatically.**

For example, when a user edits a requirement at a reopened CP1:
- if the change alters the verdict, the Refresh stops at CP2;
- if it alters only component responsibilities, it passes CP2 and CP3 and goes straight to Finalize.

This keeps the user in control of every decision that actually changes, without asking them to re-approve what didn't (D14).

### 6.3 Adopting a draft branch (resolves M3)

A draft branch starts from main at version *v* (Model Spec 4.3). At adoption (Merge):

| Situation for an entity | Result |
|---|---|
| Changed on the branch only | The branch version is applied |
| Changed on main only (after *v*) | Main is kept |
| Changed on both | **Conflict** |
| Confirmed by the user on main, and changed on the branch | **Always a conflict.** User-confirmed content is never overwritten silently (Model Spec 3.3) |
| Retired on one side, changed on the other | Conflict |

- **Without conflicts,** the merge commits as one changeset and the Refresh runs.
- **With conflicts,** CP4 stays open and shows each conflict as a pair: the current version and the variant's version, with a recommendation. The user picks one for each, then the merge commits.
- **A proposal goes stale under an open CP4:** if main changes while CP4 is waiting (only possible after a reopen), the ImpactReports are recomputed before CP4 is shown again.

### 6.4 Reopening a checkpoint after Ready

- Any checkpoint can be reopened from Ready (D14).
- Later checkpoint decisions **are kept**, not discarded. The stop rule (6.2) shows a later checkpoint again only if its shown set changes.
- The previous exported versions stay available, unchanged (D12 snapshots).

---

## 7. Failure and Retry Paths

### 7.1 Task-level failures

Task failures follow ENGINE_CONTRACTS 1.5 (schema repairs, ownership rejection, evidence drops, boundary regeneration, gate retries, gateway fallbacks). When a task has used all its retries, it is **failed**, and the stage handles it as follows:

| Failed task | Stage result | User options |
|---|---|---|
| Any task in Intake, Clarify, Architect or MapAndQuantify | Stage `incomplete`: these stages have no meaningful partial result | **Retry stage** (from the failed task: completed tasks are not repeated, thanks to idempotency) |
| COGNITO in Research | Research completes; §7–§8 marked with a gap; COGNITO is retried automatically in Finalize | None needed; retry offered |
| ORACLE in Research, one category failed | Validate can run, but G12 cannot pass, so the coverage record is marked **failed** for that category (W1) and the verdict's confidence is capped at medium | Retry research for that category, or **continue with the gap stated** at CP2. Continuing is recorded in the decision log |
| ORACLE, all categories failed | Stage `incomplete` | Retry stage |
| VERITAS in Validate | Stage `incomplete`. A verdict cannot be skipped (G19) | Retry stage |
| QUANTUM's Validate task | VERITAS's verdict pass runs without effort and risk scores; the time-fit finding becomes a concern with low confidence | Retry offered at CP2 |
| EVOLVE in Evolve | CP4 shows the proposals that exist, or "no proposals" with the reason | Retry, or continue to Finalize |
| An owner's task in Finalize | Its blocking gate fails | **Retry**, or **reopen** the relevant checkpoint |
| A render job | The web view keeps the last good render; the export shows an error | Retry the export |

### 7.2 System-level failures

| Failure | Handling |
|---|---|
| **Worker crash or restart** | The lease expires; the job is re-queued and resumes from its last committed proposal |
| **Model provider outage** | Gateway retries and fallback model (D10). If both tiers are down, the task waits with an **automatic retry** at 1, 5 and 15 minutes, then fails visibly with "the model service is unavailable" |
| **Research source outage** | That adapter is marked unavailable; ORACLE continues with the other sources and records the gap (7.1) |
| **Database unavailable** | Workers stop taking jobs; nothing is lost because nothing is committed outside the database |
| **Rate limit reached across all users** | Jobs stay queued; the user sees their place in the queue and an estimated wait (D18) |

### 7.3 What the user always sees

- **Which stage and which task** failed, in plain language, never a stack trace.
- **What is kept:** everything committed before the failure.
- **What to do:** the options in the tables above, with the recommended one first.

---

## 8. Time and Budget per Stage

The targets come from D18. They are measured from the start of a stage to its exit, excluding queue waits.

| Stage | Target (median) | Budget share of a full blueprint |
|---|---|---|
| Intake + Clarify | ≤ 60 s | 8% |
| Research + Validate | ≤ 5 min | 40% |
| Architect + MapAndQuantify | ≤ 4 min | 25% |
| Evolve | ≤ 3 min | 10% |
| Finalize + Render (with one export) | ≤ 60 s + render | 12% |
| **Reserve** for retries and Refreshes | — | 5% |

**The budget guard plans ahead.** Before each stage, it **reserves** the minimum-depth cost of every remaining stage. A stage may spend only up to its share plus any unused share from earlier stages, never the reserve. When a stage approaches its limit, it **degrades depth instead of failing**:
- ORACLE reads fewer sources;
- EVOLVE stops after one proposal;
- a narrative stays at basic depth.

Each degradation is recorded in the section's `gaps_note` and in §28. Only if even minimum depth no longer fits does the stage pause as `paused_budget`, with the reason shown.

**A Refresh** is charged against the 30% target for re-runs (D18) and against the remaining allowance. In v1 development, a single user and no plans (D20), the ceiling is a configuration value.

---

## 9. Events and Notifications

| Event | When | Seen in |
|---|---|---|
| `stage_started`, `stage_completed` | Stage transitions | Project Overview, stage line |
| `task_progress` | During tasks, with real counts | Live progress screens |
| `checkpoint_ready` | A checkpoint starts waiting | Decision bar (UX spec) |
| `stage_incomplete`, `paused_budget` | Section 7 or 8 | Decision bar, with the options |
| `blueprint_ready` | Render completes | Project Overview |

In v1 notifications are **in-app only**. Email or push notifications need hosting and sign-in (D20) and come later (W2).

---

## 10. Recording

Every workflow transition, task result, checkpoint decision, merge and refresh is stored with its time, the model version before and after, and the actor (user, engine or CORE). From this record:
- the decision log (template Appendix D);
- the method statement (template Appendix E, D23);
- the cost ledger (D18);
- the evaluation metrics (P0-8) such as time per stage and repair rates.

---

## 11. Exit Criterion Check: the Plan's Section 6, Step by Step

| Plan Section 6 element | Specified in |
|---|---|
| Raw idea → GENESIS (understand and rebuild) | §3 Intake, Clarify |
| Checkpoint 1: confirm baseline; revise → GENESIS | §3, §3.1, §5 |
| Confirmed → COGNITO ∥ ORACLE | §3 Research |
| → VERITAS (assumptions, feasibility, differentiation) | §3 Validate (C2 order) |
| Checkpoint 2: verdict; reconsider → GENESIS; proceed → ATLAS | §3 CP2, ScopeChange; stop → FeasibilityReport |
| ATLAS → NEXUS → QUANTUM | §3 Architect, MapAndQuantify |
| Checkpoint 3: key decisions; change → ATLAS | §3 CP3, §3.2, §6 Refresh |
| → EVOLVE | §3 Evolve |
| Checkpoint 4: adopt → ATLAS; done → CORE | §3 CP4, Merge, §6.3 |
| CORE audit, VERITAS risks and test strategy, NEXUS roadmap | §3 Finalize |
| HOLO render → export | §3 Render, Ready |
| Rule: checkpoints are where the user decides | §1, §5.2 |
| Rule: iteration through impact propagation | §6 |
| Rule: "Reconsider" is a valid outcome | §3 CP2 (reshape, stop) |
| Rule: export only when gates pass or are acknowledged | §3 Finalize, §5.2 |
| **Failure and retry paths** | §7 for every stage, §4 for jobs, §8 for budget |

**Result:** every element of the plan's Section 6 is specified, including failure and retry paths. ✅ The exit criterion for P0-5 is met, pending your review.

---

## 12. Open Items

| # | Item | Proposal / resolve in |
|---|---|---|
| W1 | **ResearchCoverage needs a status.** Today it has only `no_evidence_found`, so "the source was down" and "nothing exists" look the same | Add `status: enum{complete, partial, failed}` and `failure_note: string(300)?` to COV, as **correction E13** to the Project Model spec (v1.2). For approval with this document |
| W2 | Email or push notifications | After hosting and sign-in (D20) |
| W3 | The per-stage budget shares in Section 8 | Measured on the benchmark in P0-9, then tuned |
| W4 | Whether a second clarification round is needed in practice | Evaluation (P0-8) |
