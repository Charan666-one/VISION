# PROJECT VISION

**Understand. Investigate. Validate. Architect. Decide. Evolve.**
*Engineering Ideas into Validated Systems.*

PROJECT VISION is an AI-powered **Engineering Planning and Decision Intelligence Platform**. It turns raw project ideas into validated, structured and easy-to-follow **engineering blueprints**.

VISION works *before* development starts. It does **not** write code, generate repositories or act as a development agent. Its job ends with a blueprint detailed enough for an independent engineering team to build from.

## Status

**Building.** Phase 0 planning is mostly done (P0-6 to P0-10 remain). VISION CORE and GENESIS are built, and the web app runs from a new idea through Checkpoint 1. The other engines are not built yet; a project waits at Research until ORACLE and COGNITO exist.

## Documents

- [Product Definition](docs/PRODUCT_DEFINITION.md): what VISION is and is not, its engines, the 28-section blueprint, and the boundary between planning and implementation.
- [Phase 0 Plan](docs/PHASE_0_PLAN.md): foundational design decisions, the Project Model, engine contracts, workflow, quality model, MVP options and open decisions.
- [Project Model Specification](docs/PROJECT_MODEL_SPEC.md): every entity, field, relation, lifecycle rule, consistency gate and the coverage of all 28 blueprint sections.
- [UX & Visual Design Specification](docs/UX_DESIGN_SPEC.md): visual identity, colour and type systems, information architecture, landing page, workspace, the GENESIS perception experience, motion, components and accessibility.
- [System Architecture](docs/ARCHITECTURE.md): VISION's own architecture (containers, modules, data model, gateways, technology choices, decision records) and the scope of future enhancements.
- [Engine Contracts](docs/ENGINE_CONTRACTS.md): what each engine reads, writes and owns, how it is prompted, how it fails, and what it must never do
- [Blueprint Template](docs/BLUEPRINT_TEMPLATE.md): what each of the 28 sections contains, the N/A policy, the three document variants and the four export formats
- [Workflow Specification](docs/WORKFLOW_SPEC.md): stages, checkpoints, refreshes after changes, merge conflicts, and every failure and retry path
- [Design prototype](prototype/README.md): coded, clickable mockups of four key screens, using illustrative data only

## Engines

GENESIS · COGNITO · ORACLE · VERITAS · NEXUS · ATLAS · QUANTUM · HOLO · EVOLVE · VISION CORE

## License

MIT. See [LICENSE](LICENSE).

## Development

VISION CORE is being built in TypeScript (D20, D26):
- [`packages/model`](packages/model): the Project Model as code, meaning the entity types, ownership, links and proposal format;
- [`packages/core`](packages/core): the PostgreSQL store, the five-step proposal pipeline, the workflow and the job queue.
- [`packages/gateway`](packages/gateway): the Model Gateway (Groq, tiers, retries, rate-limit pacing, budget guard);
- [`packages/engine-kit`](packages/engine-kit): what every engine shares (slices, house rules, structured calls, proposal building);
- [`packages/genesis`](packages/genesis): GENESIS, from the idea to Checkpoint 1.
- [`packages/worker`](packages/worker): the engine worker process that runs queued engine tasks;
- [`apps/web`](apps/web): the web app (Next.js): My Projects, the idea input, live understanding, Checkpoint 1 and the project overview.

To install and run the tests:

```bash
npm install
npm test
```

The tests need PostgreSQL 16. They start a throwaway server from local PostgreSQL binaries, or use `TEST_DATABASE_URL` if you set it. With Docker, start the development database and point the tests at it:

```bash
docker compose up -d
```

```bash
TEST_DATABASE_URL=postgres://vision:vision@localhost:5432/vision npm test
```

To run a real idea through GENESIS to Checkpoint 1 with the model (it prints the reconstruction, the questions and the cost). `--confirm` lets VISION assume every answer and confirms Checkpoint 1, which also writes the narratives for sections 1 to 6:

```bash
DATABASE_URL=postgres://vision:vision@localhost:5432/vision GROQ_API_KEY=your-key npx tsx packages/genesis/src/cli.ts "your idea" --confirm
```

Behind an HTTPS proxy, add `NODE_USE_ENV_PROXY=1` (Node 22.21 or later), because Node's built-in fetch does not read `HTTPS_PROXY` otherwise. On Groq's free plan a run to Checkpoint 1 takes about four minutes, because of the per-minute token limit, and uses about 9 of the 100 daily requests.

To run the web app with one engine worker (open http://localhost:3000):

```bash
DATABASE_URL=postgres://vision:vision@localhost:5432/vision GROQ_API_KEY=your-key npm run dev
```

The worker runs the engines; the web app never calls the model itself. `VISION_BUDGET_USD` sets each project's model budget (default $1.00). The browser test runs the whole Checkpoint 1 flow with a scripted model, so it uses no model requests:

```bash
npm run build -w @vision/web
```

```bash
npm run e2e -w @vision/web
```

