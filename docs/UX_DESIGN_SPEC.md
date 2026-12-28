# PROJECT VISION — UX & Visual Design Specification

> **Status:** ✅ Visual direction approved (D17) · v1.0 · 2026-12-28
> **Source:** the *Premium UI/UX Master Design Prompt* (creative brief, 2026-12-28), reconciled with D1–D16, the approved [`ARCHITECTURE.md`](./ARCHITECTURE.md) and [`PROJECT_MODEL_SPEC.md`](./PROJECT_MODEL_SPEC.md).
> **Scope:** design definition, covering steps 1–9 of the brief's "How to execute" list. **No frontend code is written until this specification is approved.**

---

## 0. Summary

**Identity concept: "The Instrument."** PROJECT VISION should feel like a precision instrument for thinking about systems: dark, quiet, exact. Its distinctiveness comes not from effects but from three signatures no other product has:

1. **Provenance marks.** Every piece of content carries a small shape that shows where it came from: user-provided, inferred by VISION, confirmed by the user, or uncertain. This is D3 made visible, and it becomes VISION's visual signature.
2. **Construction lines.** Thin hairlines connect things that are actually traceable to each other (requirement → component → test). Lines appear only where the Project Model has a relation, so every line means something.
3. **Mono keys.** Every entity has a monospaced key (`FR-012`, `CMP-004`). Keys can be clicked anywhere and open the inspector. Precision becomes visible.

**Design philosophy:** *Less interface. More intelligence.* Typography, whitespace, dividers, tables and diagrams carry the hierarchy, and cards are the exception. Colour is about 75% neutral surfaces, 15% secondary surfaces and borders, and 10% meaningful accent.

---

## 1. Audit of the Current State (brief steps 1–3)

| Step | Finding |
|---|---|
| 1. Existing frontend and project structure | **No frontend exists.** The repository contains planning documents only (Phase 0). |
| 2. Existing working functionality | None yet. The backend is designed (approved architecture) but not built. |
| 3. Current design | Nothing to audit. This specification is the first design definition. |

**Constraints inherited from earlier decisions:**
- Web app, desktop browsers first, comfortable reading on phones (D9).
- The four checkpoints are the only points where the user decides (D14).
- Live progress comes from real engine events (Architecture: Server-Sent Events).
- Text alternatives for every diagram (D9).
- No placeholder features: a screen ships only when the engine behind it is real. Until then it stays hidden behind a feature flag (brief rule 11).

---

## 2. Creative Direction

### 2.1 Principles

| Principle | In practice |
|---|---|
| **Serious environment** | Dark, calm surfaces; no decorative motion inside the app; content starts at the top of the screen |
| **Editorial clarity** | Large, confident headings only where a section truly begins; long-form text set for reading (about 72 characters per line) |
| **Swiss structure** | A strict grid, left-aligned text, hierarchy from size and weight, generous margins, hairline dividers |
| **Engineering precision** | Mono keys and values, exact alignment, ranges instead of fake-precise numbers |
| **Intelligent restraint** | One primary action per screen; accent colour marks what matters now and nothing else |
| **Honesty** | Provenance always visible; uncertainty shown, never hidden; no fake data presented as real (brief rule 10) |

### 2.2 Visual motifs (used consistently, never decoratively)

| Motif | Meaning | Where |
|---|---|---|
| **Hairline construction lines** (1 px) | "These are connected in the model" | Diagrams, the input → processing → output band, traceability views |
| **Nodes** (small squares with a mono key) | An entity in the Project Model | Graphs, the landing hero, entity references |
| **Provenance marks** | Where the content came from | Everywhere content appears |
| **Measured whitespace** | Breathing room shows importance | Landing sections, section starts in the blueprint |
| **Ruled tables** | Structured comparison | Requirements, sources, estimates, decisions |

**Never used:** AI brains, robots, glowing spheres, rainbow gradients, glowing borders, heavy glassmorphism, animated backgrounds in the app, stock illustrations.

---

## 3. Colour System

### 3.1 Tokens

| Token | Value | Use |
|---|---|---|
| `surface.base` | `#080B12` | App and page background (deep midnight navy) |
| `surface.raised` | `#0D121B` | Side regions, secondary background |
| `surface.elevated` | `#131B27` | Inspector, menus, dialogs, selected rows |
| `border.subtle` | `#F2F5FA` at 8% | Hairline dividers |
| `border.strong` | `#F2F5FA` at 16% | Inputs, focused regions |
| `text.primary` | `#F2F5FA` | Headings, body text |
| `text.secondary` | `#A1ACBD` | Supporting text, labels |
| `text.muted` | **`#7A889C`** (adjusted, see 3.3) | Metadata, placeholder text, captions |
| `accent.primary` | `#62D9F5` electric cyan | Primary actions, active state, focus ring, selection |
| `accent.intelligence` | `#9185F5` refined violet | VISION's inferences, discovery, conceptual content (used sparingly) |
| `status.success` | `#3FB984` muted emerald | Confirmed, passed, validated |
| `status.warning` | `#E8C14F` amber | Uncertain, needs attention, acknowledgeable gate |
| `status.error` | `#E5675F` restrained red | Failed, blocking, invalidated |

**Gradients:** at most one in the whole product, the faint radial falloff behind the landing hero composition. None in the app.

**Print theme:** PDF and DOCX exports (D12) use a **light print palette** (dark text on white, accents darkened for print contrast). Reports are printed and submitted, so a dark theme there would be wrong.

### 3.2 Usage rules
- **Cyan** means "you can act here" or "this is active". It is never decoration.
- **Violet** means "VISION inferred or discovered this", for example the inferred provenance mark and ORACLE discoveries. If violet is everywhere, it means nothing, so it stays sparse.
- **Status colours** always appear with an icon or text label as well, never alone (colour-blind users, WCAG 1.4.1).
- **No coloured card backgrounds.** Accent colour appears on lines, marks, text and small indicators only.

### 3.3 Contrast check (computed 2026-12-28, WCAG 2.x ratios)

| Text colour | on `#080B12` | on `#0D121B` | on `#131B27` | Result |
|---|---|---|---|---|
| Primary `#F2F5FA` | 18.01 | 17.17 | 15.83 | ✅ AAA |
| Secondary `#A1ACBD` | 8.58 | 8.17 | 7.54 | ✅ AAA |
| **Muted as briefed `#69778A`** | 4.32 | 4.11 | **3.80** | ❌ **Below 4.5:1 for normal text** |
| **Muted adjusted `#7A889C`** | 5.46 | 5.21 | 4.80 | ✅ AA |
| Cyan `#62D9F5` | 11.96 | 11.40 | 10.52 | ✅ |
| Violet `#9185F5` | 6.45 | 6.14 | 5.67 | ✅ AA |

**Change from the brief:** muted text moves from `#69778A` to **`#7A889C`**. It looks almost the same but passes AA on every surface. Text on a cyan button uses `#080B12` (11.96:1).

---

## 4. Typography

### 4.1 Families (all open-licensed; licences confirmed again at implementation)

| Role | Family | Why |
|---|---|---|
| Interface and body | **Geist Sans** | Neutral, precise, excellent at small sizes; pairs with Geist Mono |
| Editorial display | **Manrope** (weights 500–600 only) | Restrained geometric display for landing headings and blueprint part titles |
| Technical metadata | **Geist Mono** | Keys, metrics, values, system states, timestamps |

Inter is the fallback if Geist Sans ever proves a problem.

### 4.2 Scale

| Token | Size / line height | Weight | Family | Use |
|---|---|---|---|---|
| `display.xl` | 72 / 76 (fluid down to 44 / 48) | 500 | Manrope | Landing hero heading only |
| `display.l` | 48 / 54 | 500 | Manrope | Landing section openings; blueprint Part titles |
| `heading.1` | 28 / 34 | 600 | Geist Sans | Screen title in the app |
| `heading.2` | 20 / 28 | 600 | Geist Sans | Section headings |
| `heading.3` | 16 / 24 | 600 | Geist Sans | Sub-sections, inspector groups |
| `body.editorial` | 18 / 30 | 400 | Geist Sans | Landing copy, blueprint reading mode |
| `body` | 15 / 24 | 400 | Geist Sans | Default app text |
| `body.small` | 13 / 20 | 400 | Geist Sans | Secondary information, table cells |
| `label` | 12 / 16, letter-spacing +0.06em, uppercase | 500 | Geist Mono | Technical labels, column headers |
| `mono` | 13 / 20 | 400 | Geist Mono | Keys (`FR-012`), metrics, values, states |

**Rules:**
- **One display heading per landing section,** and none inside the app except blueprint Part titles.
- **Weight carries hierarchy before size does.**
- **Body text is never smaller than 13 px,** and 12 px is used only for uppercase mono labels.
- **Numbers in tables use tabular figures.**

---

## 5. Space, Grid, Shape and Elevation

| Token group | Values |
|---|---|
| **Spacing** (4 px base) | 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96 · 128 |
| **Landing grid** | 12 columns, 1200 px max content width, 24 px gutters; sections separated by 128–160 px |
| **App regions** | Left 248 px (collapses to a 56 px rail) · Center fluid · Right inspector 360 px (collapsible) |
| **Reading measure** | Blueprint reading mode: 680–720 px column (about 72 characters) |
| **Radius** | 6 px controls · 10 px panels and dialogs · 2 px graph nodes and keys · 0 for tables and diagram frames |
| **Elevation** | Shown by surface tone + a hairline border. Shadows are used **only** for floating layers (menus, dialogs, command palette): one soft shadow token |
| **Blur** | Only on the scrim behind a dialog, at most 8 px. No glass panels |

---

## 6. Information Architecture (brief step 5)

### 6.1 Site map

```
Public
├── Landing page
├── Sign in / Sign up
└── Shared blueprint (read-only link, D15)

App
├── Overview                 (home: next decisions across projects, recent activity)
├── My Projects              (table of projects: stage, completeness, last update)
├── ── Active project ──     (appears when a project is open)
│   ├── Project Overview     (Project DNA, stage line, blueprint map, next decision)
│   ├── Understanding        (GENESIS, COGNITO)            → Checkpoint 1
│   ├── Research             (ORACLE, VERITAS)             → Checkpoint 2
│   ├── Architecture         (ATLAS, NEXUS; HOLO views)    → Checkpoint 3
│   ├── Analysis             (QUANTUM)
│   ├── Evolution            (EVOLVE)                      → Checkpoint 4
│   ├── Blueprint            (28-section reader)
│   └── Exports & sharing
└── Settings                 (account, usage and budget, preferences)
```

### 6.2 Reconciling the brief's navigation

The brief lists *Overview · My Projects · Research · Architecture · Analysis · Settings*. Research, Architecture and Analysis only make sense **inside a project**, so:
- **Overview, My Projects and Settings** are always visible.
- **Research, Architecture and Analysis (plus Understanding, Evolution and Blueprint)** appear in the navigation **as the active project's areas**, under the project's name. With no project open, they are absent rather than shown disabled.
- This matches the brief's rule that engine experiences live in the project workspace, and that ten engine items are never permanently visible.

### 6.3 Engine divisions (new concept from the brief, mapping proposed)

| Division | Engines | Shared idea | Visual identity (landing page) |
|---|---|---|---|
| **ORIGIN** | GENESIS, COGNITO | Understanding the idea and the knowledge it needs | Language turning into structure: text that resolves into nodes |
| **INTELLIGENCE** | ORACLE, VERITAS | Evidence and judgement | A ruled evidence ledger: citations, quoted excerpts, the verdict |
| **CONSTRUCTION** | ATLAS, NEXUS, QUANTUM | Designing, connecting, measuring | Orthographic architectural drawing; dimension lines and ranges |
| **EXPERIENCE & EVOLUTION** | HOLO, EVOLVE | Seeing the system and exploring alternatives | Branching variants, side by side with differences highlighted |
| *(centre)* **VISION CORE** | — | Coordinates everything and keeps it consistent | The single line connecting all four divisions |

> **Needs your confirmation:** the brief names the four divisions but not which engines belong to each. The mapping above is my proposal (see Section 16).

### 6.4 How D9's screens map to this structure

| D9 screen | Location now |
|---|---|
| 1 Projects | My Projects |
| 2 Idea intake | GENESIS Stage 1 (Section 9) |
| 3 Clarification | GENESIS Stages 2–3 |
| 4 Research & validation | Research |
| 5 Architecture workspace | Architecture (+ Analysis) |
| 6 Explore alternatives | Evolution |
| 7 Blueprint reader | Blueprint |
| 8 Export | Exports & sharing |

---

## 7. Landing Page (brief step 6)

**One rule for the whole page:** product previews use **VISION's own example project**, a real blueprint generated by VISION and labelled *"Example project"*. Until VISION can generate one, previews are clearly marked design mockups and the page claims no results (brief rule 10).

| Section | Objective | Content | Layout and visual | Motion |
|---|---|---|---|---|
| **01 Hero** | Establish the identity in one screen | **"Ideas deserve engineering clarity."** / "Transform raw project ideas into researched, validated and technically structured engineering blueprints." / CTA **Explore PROJECT VISION** (to sign-up) · secondary **Discover the system** (scrolls to 03) | Left: heading and CTAs on 6 columns. Right: the **idea-to-system composition**, a one-sentence example idea whose key phrases lift into nodes that join into a small architecture | Scroll-linked transformation in four states: sentence → highlighted phrases → nodes → connected system (Section 11.2) |
| **02 The Problem** | Show why ideas need planning | Editorial sequence **IDEA → UNCERTAINTY → RESEARCH → DESIGN → DECISIONS**, each with one sentence; ends with "PROJECT VISION helps you understand and evaluate what you intend to build, before development begins." | A single horizontal line across the grid with five stations; each word is set large as it becomes active | Stations reveal in turn as they enter the viewport; no pinning |
| **03 Engine Ecosystem** | Make the system understandable without overwhelming | Four **division sub-sections** (6.3), each with its own visual identity; engines discoverable inside each one (name, one line, colour code) | VISION CORE as a thin vertical line linking the four sub-sections; each sub-section has a **different layout** (text-led, ledger, drawing, branches), not ten identical cards | Each division's visual builds once as it enters (300–600 ms) |
| **04 How It Works** | The journey from idea to blueprint | Idea → Understanding (Checkpoint 1) → Research & validation (Checkpoint 2) → Architecture & decisions (Checkpoint 3) → Alternatives (Checkpoint 4) → Blueprint | A stage line with the four checkpoints marked; a real interface fragment for each stage | Progressive: the stage line fills as each stage scrolls into view |
| **05 Signature Capabilities** | Show the real product | Six capabilities, each with a real interface preview: Project Perception & Reconstruction (GENESIS perception view) · Research & Differentiation (evidence ledger, verdict) · Engineering Architecture (architecture canvas) · Quantitative Feasibility (range estimates, decision matrix) · Interactive Visualisation (dependency graph with text toggle) · Counterfactual Engineering (variant comparison with impact deltas) | Alternating left and right rows: preview on one side, a short caption on the other | Previews cross-fade in; gentle parallax (≤ 24 px) on the preview frame only |
| **06 Final CTA** | Confident close | **"Understand what you are building before you build it."** / CTA **Start with an idea** | Plenty of whitespace; one line of type; one button | Text reveal only |
| Footer | — | Product definition link, licence, contact | Hairline-separated, small type | None |

---

## 8. Application Workspace (brief step 7)

### 8.1 Shell

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Top bar: project name · stage line (●─●─○─○ checkpoints) · engine        │
│ activity · command palette (⌘K) · account                                │
├────────────┬───────────────────────────────────────────┬─────────────────┤
│ LEFT       │ CENTER                                    │ RIGHT           │
│ Navigation │ Primary work: content, diagrams, reader   │ Inspector       │
│ project    │                                           │ (contextual,    │
│ areas,     │                                           │  collapsible)   │
│ sections   │                                           │                 │
├────────────┴───────────────────────────────────────────┴─────────────────┤
│ Decision bar (only while a checkpoint is waiting): "Checkpoint 2 ·       │
│ Feasibility verdict is ready" ·  [Review]                                │
└──────────────────────────────────────────────────────────────────────────┘
```

- **The stage line** shows where the project is in the workflow (D14). Done checkpoints are filled, the waiting one is cyan, future ones are hollow.
- **The decision bar** is the one persistent call to action. It appears only when a checkpoint is waiting for the user.
- **The command palette** jumps to any entity by key or name (`CMP-004`), screen or action.

### 8.2 Adaptive regions (no forced three columns)

| Screen | Left | Center | Right inspector |
|---|---|---|---|
| Overview, My Projects | Navigation | Table | — |
| Project Overview | Navigation | Project DNA, stage line, blueprint map | — |
| GENESIS perception | Index of the 10 elements | Reconstruction | Selected element |
| Research | Navigation | Evidence ledger, solutions table, verdict | Source or claim details |
| Architecture | Component tree | Canvas | Selected component (progressive disclosure, Section 13) |
| Analysis | Navigation | Range charts, decision matrix, risk matrix | Estimate assumptions |
| Evolution | Variant list | Side-by-side comparison | Impact details |
| Blueprint | Parts and sections | Reading column | Opens when a key is clicked |

### 8.3 Key screens

| Screen | Primary objective | Main content |
|---|---|---|
| **Overview** | "What needs me?" | A list of waiting checkpoints across projects, then recent activity. No metrics wall |
| **My Projects** | Find or start a project | A ruled table (name, stage, blueprint completeness, last change) plus one **New project** button |
| **Project Overview** | Orientation | **Project DNA** strip; stage line; **blueprint map**: the 28 sections as a compact grid of ticks showing filled, shallow, stale or N/A; the next decision |
| **Research** | Judge the evidence | **Evidence ledger** (claim · source type · excerpt on hover · date); existing solutions comparison table; **verdict block** with reasoning at Checkpoint 2 |
| **Architecture** | Understand and decide the system design | Interactive canvas with layers (components · data flows · dependencies); a **text/table toggle** for every view; decisions list at Checkpoint 3 |
| **Analysis** | See the numbers honestly | **Range bars** (low · likely · high, never a lone number); weighted decision matrix; 5×5 risk matrix |
| **Evolution** | Compare alternatives | Current design and variant side by side; **impact deltas** (effort, cost, risk) as signed ranges; adopt, reject or defer at Checkpoint 4 |
| **Blueprint** | Read the deliverable | Editorial reading mode; every key opens the inspector; provenance marks and citation markers inline |
| **Exports & sharing** | Hand off | Format, full or summary, citation style; version; share links with expiry and revoke |

### 8.4 Engine workspace template (brief §7, one pattern for all engines)

| Region | Content |
|---|---|
| **Identity line** | Engine code and name with its colour mark (e.g. `OR · ORACLE`), one-line purpose |
| **Context strip** | Project, version, the inputs this engine is using |
| **Execution status** | `QUEUED` · `RUNNING — searching open-source projects` · `WAITING FOR YOU` · `DONE` · `STALE` · `FAILED` (mono label plus a step description from real events; **never a fake percentage**) |
| **Structured output** | Tables and diagrams of the entities it produced, with provenance marks |
| **Evidence / provenance** | Inline, with the inspector for detail |
| **Editable decisions** | Only at checkpoints; otherwise shown read-only, with a "Suggest a change" action |
| **Next actions** | At most two, the primary one in cyan |

---

## 9. GENESIS: The Perception Experience (brief step 8)

### Stage 1 — Idea input
- **Layout:** a single centred column (max 760 px) and nothing else on screen. Navigation is reduced to the VISION mark and an exit control.
- **Heading:** "What are we envisioning?" (`heading.1`, but set in Manrope for this one moment).
- **Supporting text:** "Describe your idea in your own words. It does not need to be technically complete."
- **Text area:** large (starts at 8 lines and grows), `body.editorial` size, no visible box (only a hairline bottom rule, which turns cyan on focus), a character count in mono.
- **Optional context**, collapsed under "Add context (optional)": purpose, deadline, team size, skill level, hours per week. These map 1:1 to ProjectContext.
- **Attachments:** v1 accepts text and pasted links only. File attachments (PDF, documents) need an ingestion design and are listed as a future enhancement. The control is not shown until they work (brief rule 11).
- **Primary action:** **Begin understanding** (cyan), active once there are at least 20 characters.

### Stage 2 — Understanding (real progress, no percentages)
Five steps, each driven by a real engine event:

```
✓  Understanding the idea              Problem identified
✓  Identifying the project domain      Web app · LLM app
●  Extracting inputs and outputs       …
○  Reconstructing features
○  Mapping the initial system
```

- Each completed step shows a **one-line real result** in mono.
- The active step shows a slow-moving hairline under its label, not a spinner wall.
- If a step fails, it says so and offers **Retry**.

### Stage 3 — Perception preview (the signature interface)

```
┌ Index ───────┐ ┌ Reconstruction ─────────────────────────────────────┐ ┌ Inspector ───────┐
│ 1 Identity   │ │ STUDYMATE · Web app · LLM app · Academic   ● ○ ✓ ◌   │ │ FEAT-002         │
│ 2 Class.     │ │ Problem  ……………………………………………………… ○                     │ │ ○ Inferred       │
│ 3 Problem    │ │ Users    Student ●  Tutor ○                          │ │ "…from your      │
│ 4 Users      │ │ ──────────────────────────────────────────────────  │ │  phrase 'quiz    │
│ 5 Inputs     │ │ INPUTS          PROCESSING            OUTPUTS        │ │  me before       │
│ 6 Processing │ │ Lecture PDF ● ─▶ Extract topics ○ ─▶ Quiz set ○      │ │  exams'"         │
│ 7 Outputs    │ │ Exam date   ○ ─▶ Schedule review ○ ─▶ Study plan ○  │ │ [Edit] [Clarify] │
│ 8 Features   │ │ ──────────────────────────────────────────────────  │ │ [Remove]         │
│ 9 Relations  │ │ Features · Initial system sketch · Assumptions (3 ◌)│ │                  │
│ 10 Uncertain │ └─────────────────────────────────────────────────────┘ └──────────────────┘
└──────────────┘          [ Add ]                       [ Approve reconstruction ]
```

- **The 10 elements** from the brief, as visually connected sections rather than one long report. The left index jumps to each.
- **The input → processing → output band is the centrepiece.** It has three ruled columns joined by construction lines, and each line exists only because a processing step really consumes that input and produces that output.
- **Selecting any element** opens it in the inspector with its provenance. For an inferred element, that means *the quoted phrase from the user's idea it was inferred from*.
- **Actions:** **Edit**, **Add**, **Remove**, **Clarify** (asks GENESIS one targeted question, which counts toward the 7-question budget, D14), and **Approve reconstruction**.
- **Approve reconstruction = Checkpoint 1.** Before confirming, it shows how many inferred elements have not been reviewed. Unresolved uncertainties become labelled assumptions, consistent with "let VISION assume" (D14).

**Provenance marks** (shape plus colour plus text label, so meaning never depends on colour alone):

| Mark | State | Colour | Project Model mapping |
|---|---|---|---|
| ● solid dot | **User-provided** | `text.primary` | `provenance.kind = user_stated` |
| ○ hollow ring | **AI-inferred** | `accent.intelligence` (violet) | `kind = inference` or `assumption`, `status = proposed` |
| ✓ ringed check | **User-confirmed** | `status.success` | `status = confirmed` |
| ◌ dashed ring | **Uncertain** | `status.warning` | `confidence.level = low`, or a linked open OpenQuestion |

### Stage 4 — Approved Project DNA
- **Transition:** the reconstruction compresses into a single **Project DNA** strip (name · classification · problem in one line · counts of users, features, assumptions) that slides to the top of the new Project Overview (320 ms, Section 11).
- **Below it:** the stage line with Checkpoint 1 now filled, and **Research & validation** shown as `RUNNING` with its live step. This tells the user what happens next without them doing anything.

### 9.1 What the perception view needs from the Project Model

The brief's perception view shows **inputs, processing steps, outputs, features and initial component relationships**. The Project Model (v0.1) has no such entities, and GENESIS may not create Components, which ATLAS owns. So the model needs a small extension. It is applied in **PROJECT_MODEL_SPEC v0.2, Section 5.12**:

| New entity | Key | Purpose |
|---|---|---|
| SystemInput | SIN | What enters the system (data, files, user actions) |
| ProcessingStep | PRC | What the system does to inputs |
| SystemOutput | SOUT | What the system produces |
| Feature | FEAT | A user-visible capability, grouping functional requirements |
| ConceptualBlock | BLK | GENESIS's rough system sketch. **Not** a Component: ATLAS later refines blocks into Components |

Identity and classification use existing fields: ProjectContext gains `name` and `one_line`, and the classification is `project_types` + `purpose`.

---

## 10. Engine Visual Language

Engine colours appear **only** as small identifiers (a 6 px square), active states and details inside visualisations. They are always shown with a **two-letter mono code**, so colour is never the only cue.

| Engine | Code | Colour | Contrast on `#131B27` |
|---|---|---|---|
| GENESIS | GN | Cyan `#62D9F5` | 10.52 |
| COGNITO | CG | Violet `#9185F5` | 5.67 |
| ORACLE | OR | Indigo `#7B86F0` | 5.36 |
| VERITAS | VR | Emerald `#4FC79B` | 8.22 |
| NEXUS | NX | Blue-violet `#8FA2F7` | 7.15 |
| ATLAS | AT | Gold `#D8B65E` | 8.88 |
| QUANTUM | QT | Amber `#EE9B4A` | 7.76 |
| HOLO | HL | Cyan `#62D9F5` | 10.52 |
| EVOLVE | EV | Magenta `#DD7BD3` | 6.47 |
| VISION CORE | VC | Electric blue `#4D94FF` | 5.76 |

**Conflicts in the brief's engine colours (flagged, needs your decision; Section 16):**
1. **GENESIS and HOLO share cyan, which is also the primary interaction colour.** GENESIS identifiers could be mistaken for "clickable" or "active".
2. **QUANTUM amber is close to the warning colour, and VERITAS emerald is close to success.** Engine identity could be read as status.
3. **COGNITO, ORACLE, NEXUS and CORE all sit in the blue-violet range** and are hard to tell apart at 6 px.

**Proposed mitigation (already built into this spec):** the mono code always travels with the colour; status colours always carry an icon and text; engine colours never fill areas. If you prefer, HOLO could move to a pale teal and QUANTUM to a copper tone to remove conflicts 1 and 2.

---

## 11. Motion Specification (brief step 9)

### 11.1 Tokens

| Token | Duration | Easing | Use |
|---|---|---|---|
| `motion.instant` | 80 ms | linear | Hover, press feedback |
| `motion.fast` | 140 ms | `cubic-bezier(0.2, 0, 0, 1)` | Dropdowns, tooltips, tabs |
| `motion.base` | 200 ms | `cubic-bezier(0.2, 0, 0, 1)` | Panels, inspector, dialogs |
| `motion.slow` | 320 ms | `cubic-bezier(0.2, 0, 0, 1)` | Diagram layout changes, the Project DNA transition |
| `motion.narrative` | 600–900 ms | `cubic-bezier(0.16, 1, 0.3, 1)` | Landing page only |
| Exit | 0.75 × entry | `cubic-bezier(0.4, 0, 1, 1)` | Anything leaving the screen |

### 11.2 Landing page
- **Native scrolling always.** No scroll hijacking, no smooth-scroll libraries, no cursor effects, no horizontal scrolling.
- **One pinned sequence at most: the hero transformation** (about 150 % of viewport height). It shows four states, sentence → highlighted phrases → nodes → connected system, driven by scroll position. Because it is driven by position rather than time, it never delays content: the reader can scroll past it at any speed.
- **Text reveals:** a short upward fade (8–12 px, `motion.narrative`), triggered once per element, never repeated on the way back up.
- **Parallax:** ≤ 24 px, on product preview frames only.
- **Progressive diagram construction:** nodes appear first, then lines are drawn along their paths. Used in 03 and 04.

### 11.3 Application
- Inspector and side panels: slide plus fade over `motion.base`. Content never shifts behind them.
- Diagram changes (layer toggles, layout updates): nodes move smoothly to their new positions over `motion.slow`, so the user can follow what moved.
- **Loading:** skeletons shaped like the real content. Engine work shows step text (8.4), never spinners on their own.
- **No animated backgrounds, no ambient motion.**

### 11.4 Reduced motion (`prefers-reduced-motion`)
- The hero shows its **final connected state** as a static composition, with the four states available as a step control.
- Reveals, parallax and diagram line drawing are switched off. Panel transitions become ≤ 100 ms fades.

---

## 12. Component Inventory (Design System)

Every component defines: default, hover, focus-visible, active, disabled, loading and error states; the tokens it uses; its keyboard behaviour.

| Group | Components |
|---|---|
| **Foundations** | Colour, type, spacing, radius, elevation and motion tokens (Sections 3–5, 11) |
| **Navigation** | Side navigation (full and rail) · Top bar · Stage line · Command palette · Breadcrumb (blueprint only) |
| **Actions** | Button (primary cyan, secondary, ghost, destructive) · Icon button · Segmented control |
| **Inputs** | Text input · Text area (including the GENESIS large variant) · Select · Combobox · Checkbox · Radio · Date input · Range input (low · likely · high) |
| **Containers** | Panel · Inspector section · Dialog · Popover · Tooltip · Tabs · Disclosure (for progressive disclosure) · **Card, only for objects you act on** (a project tile, a graph node) |
| **Data display** | Data table (sortable, ruled, tabular figures) · **Entity key** (mono chip that opens the inspector) · **Provenance mark** · **Citation marker + excerpt popover** · **Range bar** · Decision matrix · Risk matrix · **Impact delta** · **Verdict block** · **Blueprint map** |
| **Visualisation** | Graph node (component, data store, external, persona) · Edge (dependency, data flow, construction line) · Architecture canvas · Mermaid diagram frame · Diagram text/table alternative |
| **Feedback** | Status indicator (mono label plus icon) · Engine tag (colour mark plus code) · **Execution status line** · Progress steps (GENESIS Stage 2) · Toast (rare) · Decision bar |
| **States** | Empty state (explains what will appear and what triggers it) · Error state (what happened, and the next action) · Loading skeleton · Stale marker ("needs refresh") |

---

## 13. Information Density: Progressive Disclosure

Three levels, consistent everywhere:

| Level | Shown | Example: Component |
|---|---|---|
| **L0 — glance** (in lists, on the canvas) | What it is, and whether it needs attention | Name · main responsibility · status mark |
| **L1 — inspect** (inspector, on selection) | What it does and how it connects | Inputs · outputs (interfaces) · dependencies · technologies · related requirements |
| **L2 — investigate** (expandable groups in the inspector) | Why: the reasoning behind it | Risks · evidence and excerpts · decision records · history of versions |

**Card rule:** a card is used only for an object the user acts on as a unit. Information that is only read is set as text, rows, tables or diagrams.

**Density limits:** at most 7 L0 items per group before grouping or pagination; at most 2 accent-coloured elements in view outside visualisations; one primary action per screen.

---

## 14. Responsiveness and Accessibility

| Breakpoint | Layout |
|---|---|
| ≥ 1440 px | All three regions side by side |
| 1024–1439 px (laptop) | Left region full; the inspector **overlays** the centre instead of pushing it |
| 768–1023 px (tablet) | Left region collapses to the rail; the inspector becomes a bottom sheet |
| < 768 px (mobile) | Reading and **essential interactions**: Overview, blueprint reading, checkpoint decisions, share links. Diagram editing is not available on phones (D9); diagrams switch to their table alternatives |

**Accessibility (WCAG 2.2 AA target):**
- **Contrast:** verified for all tokens (3.3, 10).
- **Visible focus:** 2 px cyan ring with a 2 px offset.
- **Full keyboard navigation**, including the canvas: arrow keys move between connected nodes, Enter opens the inspector.
- **Every diagram has a table alternative,** available from a toggle (D9).
- **Status never depends on colour alone** (marks, icons, labels).
- **Reduced motion** (11.4).
- **Live engine progress is announced** through a polite live region.
- **Minimum text size** 13 px.
- **Target size** of at least 24 × 24 px.

---

## 15. Implementation Plan (after approval)

### 15.1 Stack (from the brief; consistent with the approved architecture)
**Next.js + React + TypeScript + Tailwind CSS** (with design tokens as CSS variables mapped into Tailwind's theme), **React Flow** for the interactive architecture and dependency canvas, **Mermaid** for deterministic diagrams and exports (ADR-006), **Motion** (formerly Framer Motion) plus CSS transitions for animation, and native browser scrolling. No other UI dependencies without a reason recorded. This settles part of open item A5 in the architecture (the frontend framework). Exact versions are checked against current documentation when Phase 1 starts.

### 15.2 Phasing, aligned with the build phases (D13)
The brief's UI phases put GENESIS in Phase 2, but the walking skeleton (D13) needs the whole flow working end to end in Build Phase 1. Resolution: **every screen exists in basic form in Build Phase 1; the UI phases decide when each screen reaches full design quality.**

| UI phase | Brought to full design quality | Build phase (D13) |
|---|---|---|
| UI-1 | Design system and tokens, navigation and shell, landing page, My Projects, Project Overview | Phase 1 |
| UI-2 | GENESIS Stages 1–4 (the perception experience), editing and approval | Phases 1–2 |
| UI-3 | Engine workspaces, Research and Architecture screens, Analysis visualisations | Phases 2–3 |
| UI-4 | Advanced diagrams (React Flow canvas), Evolution comparisons, cross-engine refinements | Phase 4 |

**Before any code: visual mockups** of the key screens (landing hero, Project Overview, GENESIS perception, Architecture canvas) for your approval, so the identity is agreed before it is built.

### 15.3 Evaluation after each UI phase
| Check | Method |
|---|---|
| Visual consistency | Every screen uses only tokens; a review against this specification |
| Usability | Sessions with 3–5 students and solo builders on the benchmark ideas (D7) |
| Responsiveness | All four breakpoints checked |
| Performance | Landing page Core Web Vitals in the "good" range; app interactions < 100 ms; canvas responsive with 40 components (the limit in the model spec) |
| Accessibility | Automated checks + manual keyboard and screen-reader pass |
| Interaction quality | Motion review against Section 11; reduced-motion pass |

---

## 16. Decisions

All five were settled by D17 (2026-12-28). U1 and U4 were adopted as proposed, without objection; either can be reopened with a new decision record.

| # | Decision | Outcome |
|---|---|---|
| U1 | **Division membership** (6.3) | ORIGIN = GENESIS, COGNITO · INTELLIGENCE = ORACLE, VERITAS · CONSTRUCTION = ATLAS, NEXUS, QUANTUM · EXPERIENCE & EVOLUTION = HOLO, EVOLVE · VISION CORE at the centre |
| U2 | **Engine colour conflicts** (Section 10) | Keep the brief's colours, always paired with the two-letter engine code (as in the prototype). The optional HOLO/QUANTUM hue changes were not adopted |
| U3 | **Muted text colour** | `#7A889C` replaces `#69778A` (accessibility), as used in the prototype |
| U4 | **File attachments at idea input** | Not in v1 (text and links only); future enhancement |
| U5 | **Where the visual mockups are made** | A coded clickable prototype in the repository: [`prototype/`](../prototype/README.md) |

---

**Prototype:** the coded mockups of the landing hero, Project Overview, GENESIS perception and Architecture workspace are in [`prototype/`](../prototype/README.md).
