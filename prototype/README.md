# PROJECT VISION — Design Prototype

A coded, clickable prototype of four key screens. Its job is to get the visual identity and the core interactions approved before real frontend work starts. It is **not** the product: no engine runs, nothing is generated, and nothing is saved.

> **All project content is illustrative.** The example project ("StudyMate") was written by hand to show the design. VISION did not generate it. Every screen carries a "Design prototype" notice that says so.

## Screens

| Route | Screen | What to review |
|---|---|---|
| `/` | Landing page | Hero scroll sequence (idea → understanding → entities → system), the problem section, final CTA |
| `/projects/studymate/genesis` | GENESIS, Stages 1–3 | Idea input → understanding (timing simulated, labelled as such) → interactive perception view with provenance marks, clarify / edit / confirm / remove, and the Checkpoint 1 approval |
| `/projects/studymate?moment=after-cp1` | Project Overview, right after Checkpoint 1 | Project DNA arrival, engines starting |
| `/projects/studymate` | Project Overview, later at Checkpoint 3 | Stage line, engine activity, 28-section blueprint map, decision bar |
| `/projects/studymate/architecture` | Architecture workspace | React Flow canvas with layers, table alternative, inspector with progressive disclosure, Checkpoint 3 key decisions |

Navigation items in muted text are not part of this prototype and are not clickable.

## Run it

Requires Node.js 20 or later.

```bash
cd prototype
npm install
npm run dev
```

Open http://localhost:3000.

## Stack

Next.js (App Router), React, TypeScript, Tailwind CSS v4, React Flow (`@xyflow/react`) and Motion (`motion/react`), matching the UI brief. Design tokens are in `app/globals.css` and follow `docs/UX_DESIGN_SPEC.md`.

## What was checked

- Production build and type check pass (`npm run build`).
- Every flow was clicked through in a headless browser with no console errors or warnings.
- Layout checked at 1440, 1280 and 430/390 px widths; reduced-motion mode shows the hero without scroll pinning.
- Canvas nodes are keyboard-focusable; every diagram has a table alternative.
