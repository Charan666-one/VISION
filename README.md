# PROJECT VISION

**Understand. Investigate. Validate. Architect. Decide. Evolve.**
*Engineering Ideas into Validated Systems.*

PROJECT VISION is an AI-powered **Engineering Planning and Decision Intelligence Platform**. It turns raw project ideas into validated, structured and easy-to-follow **engineering blueprints**.

VISION works *before* development starts. It does **not** write code, generate repositories or act as a development agent. Its job ends with a blueprint detailed enough for an independent engineering team to build from.

## Status

**Building.** Phase 0 planning is mostly done (P0-6 to P0-10 remain). VISION CORE, GENESIS, COGNITO, ORACLE, VERITAS, QUANTUM, ATLAS, NEXUS, EVOLVE and HOLO are built. The web app runs from a new idea through Checkpoint 1, Research, Validate, the Checkpoint 2 feasibility decision, the architecture design (with diagrams), the Checkpoint 3 key decisions, the Checkpoint 4 improvements and Finalize (roadmap, test strategy, risks and open questions), which completes all 28 sections, and HOLO's render: the Blueprint view and PDF, DOCX and Markdown downloads. Adopting a proposal (Merge) is not built yet.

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
- [`packages/genesis`](packages/genesis): GENESIS, from the idea to Checkpoint 1;
- [`packages/research`](packages/research): the Research Gateway (GitHub, OpenAlex, Semantic Scholar, arXiv, citation resolution through Crossref, de-duplication, injection pre-screen, quote checks);
- [`packages/cognito`](packages/cognito): COGNITO, the concepts, glossary and prerequisites (sections 7 and 8);
- [`packages/oracle`](packages/oracle): ORACLE, existing solutions, approaches and limitations from retrieved sources only (section 9);
- [`packages/veritas`](packages/veritas): VERITAS, claim checks, assumption statuses, feasibility findings, differentiation, risks, the verdict (sections 10 to 12);
- [`packages/quantum`](packages/quantum): QUANTUM, the effort range against available hours, the risk scores, per-component effort, monthly costs and the weighted decision scores (the model gives inputs, code computes);
- [`packages/atlas`](packages/atlas): ATLAS, components, responsibilities, interfaces, data, technology decisions with options and criteria, infrastructure (sections 13 to 15 and 18 to 21; design only, never code);
- [`packages/nexus`](packages/nexus): NEXUS, dependencies, data flows and a cycle check (sections 16 and 17), and the roadmap with its computed order, dates and deadline fit (section 26);
- [`packages/evolve`](packages/evolve): EVOLVE, one alternative architecture and a short list of enhancements (sections 24 and 25), and CORE's deterministic impact reports;
- [`packages/holo`](packages/holo): HOLO, diagrams drawn exactly from the Project Model (architecture, dependencies, data flows, data model), each with a table equivalent, and the rendered blueprint (the document model, template checks, and PDF, DOCX and Markdown exports);
- [`packages/worker`](packages/worker): the engine worker process that runs queued engine tasks;
- [`apps/web`](apps/web): the web app (Next.js): My Projects, the idea input, live understanding, Checkpoint 1 and the project overview, through to the Blueprint view and its downloads.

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

To run a real idea through every built engine with the model and the real research sources. It lets VISION assume every answer, confirms Checkpoint 1, runs Research and Validate up to Checkpoint 2, and prints what each engine produced, the research log, the verdict and the cost. `--deadline=2027-03-01 --hours=6-10` sets the deadline and weekly hours per person for the time check; `--no-confirm` stops at Checkpoint 1:

```bash
DATABASE_URL=postgres://vision:vision@localhost:5432/vision GROQ_API_KEY=your-key npx tsx packages/worker/src/live-cli.ts "your idea"
```

Research needs outbound access to api.github.com, raw.githubusercontent.com, api.openalex.org, api.semanticscholar.org, export.arxiv.org and api.crossref.org. A source that cannot be reached is recorded as a gap in the coverage, not hidden. ORACLE sends only keyword queries built from the confirmed problem and features, never the idea text.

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

