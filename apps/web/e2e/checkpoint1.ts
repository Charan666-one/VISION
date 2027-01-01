/**
 * Browser test of the GENESIS flow in the web app, from a new idea through Checkpoint 1.
 * Starts a throwaway PostgreSQL (or uses TEST_DATABASE_URL), an engine worker with the scripted
 * test model (no real model requests), and the built web app (`npm run build -w @vision/web` first).
 *
 *   npx tsx apps/web/e2e/checkpoint1.ts [screenshot-dir]
 */
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { mkdtempSync, mkdirSync, chownSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPool, migrate, type Db } from "@vision/core";
import type { Transport } from "@vision/gateway";
import { engineHandlers, runWorker } from "@vision/worker";
import { makeExport } from "@vision/holo/server";
import { fakeModel } from "../../../packages/genesis/test/script";
import { COGNITO_SCRIPT } from "../../../packages/cognito/test/script";
import { ORACLE_SCRIPT } from "../../../packages/oracle/test/script";
import { fakeWeb } from "../../../packages/research/test/fixtures";
import { VALIDATE_SCRIPT } from "../../../packages/veritas/test/script";
import { ARCHITECT_SCRIPT } from "../../../packages/atlas/test/script";
import { EVOLVE_SCRIPT } from "../../../packages/evolve/test/script";
import { FINALIZE_SCRIPT } from "../../../packages/nexus/test/script";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright") as typeof import("playwright");

const shots = process.argv[2] ?? join(tmpdir(), "vision-e2e-shots");
mkdirSync(shots, { recursive: true });
const PORT = 3100 + Math.floor(Math.random() * 400);
const BASE = `http://localhost:${PORT}`;
const step = (m: string) => console.log(`· ${m}`);
const cleanups: (() => Promise<void> | void)[] = [];

async function startPostgres(): Promise<string> {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const bin = "/usr/lib/postgresql/16/bin";
  const dir = mkdtempSync(join(tmpdir(), "vision-e2e-pg-"));
  chownSync(dir, Number(execFileSync("id", ["-u", "postgres"]).toString().trim()), 0);
  const port = 56000 + Math.floor(Math.random() * 400);
  const as = (cmd: string, args: string[]) => execFileSync("runuser", ["-u", "postgres", "--", cmd, ...args], { stdio: "pipe" });
  as(`${bin}/initdb`, ["-D", `${dir}/data`, "-A", "trust", "-U", "postgres"]);
  as(`${bin}/pg_ctl`, ["-D", `${dir}/data`, "-o", `-p ${port} -k ${dir} -c listen_addresses=localhost`, "-l", `${dir}/log`, "-w", "start"]);
  cleanups.push(() => {
    as(`${bin}/pg_ctl`, ["-D", `${dir}/data`, "-m", "fast", "stop"]);
    rmSync(dir, { recursive: true, force: true });
  });
  as("psql", ["-h", "localhost", "-p", String(port), "-U", "postgres", "-c", "CREATE DATABASE vision_e2e"]);
  return `postgres://postgres@localhost:${port}/vision_e2e`;
}

/** The scripted model (every built engine), slowed down so the live steps can be seen. */
function slowScripted(ms: number): Transport {
  const { transport } = fakeModel({ ...COGNITO_SCRIPT, ...ORACLE_SCRIPT, ...VALIDATE_SCRIPT, ...ARCHITECT_SCRIPT, ...EVOLVE_SCRIPT, ...FINALIZE_SCRIPT });
  return async (url, init) => {
    await new Promise((r) => setTimeout(r, ms));
    return transport(url, init);
  };
}

async function main() {
  const url = await startPostgres();
  const db: Db = createPool(url);
  cleanups.push(() => db.end());
  await migrate(db);
  step("database ready");

  const stopWorker = new AbortController();
  const worker = runWorker(db, engineHandlers(db, { transport: slowScripted(700), fetcher: fakeWeb().fetcher }), { idleMs: 300, signal: stopWorker.signal, log: () => {}, exporter: makeExport });
  cleanups.push(async () => {
    stopWorker.abort();
    await worker;
  });

  const web: ChildProcess = spawn("npx", ["next", "start", "--port", String(PORT)], {
    cwd: join(import.meta.dirname, ".."),
    detached: true, // its own process group, so the server npx starts is stopped too
    env: { ...process.env, DATABASE_URL: url, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let webLog = "";
  web.stdout!.on("data", (d) => (webLog += d));
  web.stderr!.on("data", (d) => (webLog += d));
  cleanups.push(() => {
    try {
      process.kill(-web.pid!, "SIGTERM");
    } catch {
      // already gone
    }
  });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/projects`)).ok) break;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (web.exitCode !== null) throw new Error(`the web app did not start:\n${webLog}`);
  step(`web app on ${BASE}`);

  const browser = await chromium.launch();
  cleanups.push(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, deviceScaleFactor: 1 });
  const errors: string[] = [];
  page.on("console", (m: { type(): string; text(): string }) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e: Error) => errors.push(e.message));
  const shot = (name: string) => page.screenshot({ path: join(shots, `${name}.png`), fullPage: false });

  // My Projects, empty
  await page.goto(`${BASE}/projects`);
  await page.getByRole("heading", { name: "Start with an idea" }).waitFor();
  await shot("01-projects-empty");

  // Stage 1: idea input
  await page.getByRole("link", { name: "New project" }).click();
  await page.getByRole("heading", { name: "What are we envisioning?" }).waitFor();
  const begin = page.getByRole("button", { name: "Begin understanding" });
  if (!(await begin.isDisabled())) throw new Error("Begin understanding should wait for 20 characters");
  await page.getByLabel("Your idea").fill("An app that helps university students plan revision from their lecture notes and exam dates. I am building it alone.");
  await page.getByRole("button", { name: "Add context (optional)" }).click();
  await page.getByLabel("Team size").fill("1");
  await shot("02-idea-input");
  await begin.click();
  step("idea submitted");

  // Stage 2: live understanding, driven by real job events
  await page.getByRole("heading", { name: "Understanding your idea" }).waitFor({ timeout: 15000 });
  await page.getByText("Identifying the project domain").waitFor();
  await page.waitForFunction(() => document.body.innerText.includes("Problem identified"), null, { timeout: 30000 });
  await shot("03-understanding");
  step("understanding steps update live");

  // Stage 3: Checkpoint 1
  await page.getByText("WAITING FOR YOU · CHECKPOINT 1").waitFor({ timeout: 60000 });
  await page.getByRole("heading", { name: "Questions for you" }).waitFor();
  await shot("04-checkpoint1");
  const questionBoxes = page.getByRole("textbox", { name: /Your answer to OQ-/ });
  const nQuestions = await questionBoxes.count();
  if (nQuestions < 2) throw new Error(`expected at least 2 questions, found ${nQuestions}`);
  step(`checkpoint 1 shows ${nQuestions} questions`);

  // Answer one question, let VISION assume the next
  const first = questionBoxes.first();
  const firstId = (await first.getAttribute("id"))!.replace("a-", "");
  await first.fill("Two hours a day on weekdays.");
  await page.locator("li", { has: page.locator(`#a-${firstId}`) }).getByRole("button", { name: "Answer", exact: true }).click();
  await page.getByText("Your answer: Two hours a day on weekdays.").waitFor();
  await page.getByRole("button", { name: "Let VISION assume" }).first().click();
  await page.getByText(/VISION will assume:/).first().waitFor();
  step(`answered ${firstId}; let VISION assume another`);

  // Inspect and edit an objective
  await page.locator("#objectives").getByRole("button", { name: /OBJ-001/ }).click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByText("OBJ-001").first().waitFor();
  await inspector.getByText("Provenance").waitFor();
  await shot("05-inspector");
  await inspector.getByRole("button", { name: "Edit" }).click();
  await inspector.getByLabel("Objective").fill("Give each student a realistic daily revision plan they can keep to");
  await inspector.getByRole("button", { name: "Save" }).click();
  await page.locator("#objectives").getByText("Give each student a realistic daily revision plan they can keep to").waitFor();
  await inspector.getByText("Confirmed by you.").waitFor();
  step("edited OBJ-001; it is now confirmed");

  // Add a requirement under the first feature
  await page.locator("#features").getByRole("button", { name: "+ Add requirement" }).first().click();
  await inspector.getByLabel("Requirement").fill("The system shall remind the student the evening before each planned session.");
  await inspector.getByLabel("Acceptance criteria").fill("A reminder is sent before every planned session.");
  await inspector.getByRole("button", { name: "Add", exact: true }).click();
  await page.locator("#features").getByText("The system shall remind the student the evening before each planned session.").waitFor();
  step("added a requirement");

  // Remove a constraint
  const constraint = page.locator("#constraints").getByRole("button").filter({ hasText: /CON-\d+/ }).first();
  const conKey = (await constraint.innerText()).match(/CON-\d+/)![0];
  await constraint.click();
  await inspector.getByRole("button", { name: "Remove" }).click();
  await inspector.getByRole("group", { name: "Confirm removal" }).getByRole("button", { name: "Remove" }).click();
  await page.locator("#constraints").getByText(conKey).waitFor({ state: "detached" });
  step(`removed ${conKey}`);

  // A rejected edit explains itself (an empty requirement breaks the schema)
  await page.locator("#features").getByRole("button", { name: /FR-001/ }).click();
  await inspector.getByRole("button", { name: "Edit" }).click();
  await inspector.getByLabel("Requirement").fill("");
  await inspector.getByRole("button", { name: "Save" }).click();
  await inspector.getByRole("alert").filter({ hasText: "Not saved" }).waitFor();
  await inspector.getByRole("button", { name: "Cancel" }).click();
  step("an invalid edit is refused with a reason");

  // Approve = Checkpoint 1
  await page.getByRole("region", { name: "Checkpoint 1 decision" }).getByRole("button", { name: "Approve reconstruction" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("heading", { name: "Approve the reconstruction?" }).waitFor();
  await shot("06-approve-dialog");
  await dialog.getByRole("button", { name: "Approve reconstruction" }).click();

  // Stage 4: the overview, with the narratives GENESIS writes after approval
  await page.getByText("Project DNA").waitFor({ timeout: 30000 });
  await page.waitForFunction(() => document.body.innerText.includes("§6"), null, { timeout: 60000 });
  await shot("07-overview");
  step("approved; overview shows sections 1–6");

  // Research and Validate run (scripted model and web); Checkpoint 2 opens on its own
  await page.getByText("Checkpoint 2 · waiting for you").waitFor({ timeout: 240000 });
  await page.getByText("Proceed with changes", { exact: true }).waitFor();
  await page.getByText("Learn the scheduling basics before building.").waitFor();
  await page.getByText("4 × 4 = 16").waitFor();
  const bar = page.getByRole("region", { name: "Checkpoint 2 decision" });
  if (!(await bar.getByRole("button", { name: "Accept changes" }).isDisabled())) throw new Error("Accept changes should be disabled in this version");
  if (!(await bar.getByRole("button", { name: "Stop here" }).isDisabled())) throw new Error("Stop should be disabled in this version");
  await page.locator("#findings").getByText(/Not assessed/).waitFor();
  await shot("07a-checkpoint2");
  step("Checkpoint 2 shows the verdict (blocker rules out proceed), findings, risk scores and required changes");

  await page.getByRole("navigation", { name: "Research and feasibility" }).getByRole("link", { name: "Research evidence" }).click();
  await page.getByRole("heading", { name: "Research", level: 1 }).waitFor();
  await page.getByText("Research complete").waitFor();
  await page.getByRole("heading", { name: "Existing solutions" }).waitFor();
  await page.getByText("Flashdeck", { exact: true }).waitFor();
  if (await page.getByText("Imaginary Planner Pro").count()) throw new Error("an uncited solution is shown");
  await page.getByText("Not searched", { exact: true }).waitFor();
  await page.locator("#solutions").getByText(/Evidence · \d quote/).first().click();
  await page.locator("#solutions blockquote").first().waitFor();
  await page.getByRole("link", { name: "other/flashdeck" }).first().waitFor();
  await shot("07c-research");
  step("Research evidence shows concepts, prerequisites, coverage gaps, cited solutions and sources");

  // Decide Checkpoint 2: proceed (differs from the recommendation, which is recorded)
  await page.getByRole("navigation", { name: "Research and feasibility" }).getByRole("link", { name: /Feasibility/ }).click();
  await bar.getByRole("button", { name: "Proceed to architecture" }).click();
  const dialog2 = page.getByRole("dialog");
  await dialog2.getByText(/differs from VISION's recommendation/).waitFor();
  await shot("07d-cp2-dialog");
  await dialog2.getByRole("button", { name: "Proceed to architecture" }).click();
  await page.getByText("You decided: Proceeded to architecture").waitFor({ timeout: 30000 });
  step("proceeded to architecture");

  // Architect and MapAndQuantify run (scripted); Checkpoint 3 opens
  const projectUrl = page.url().split("?")[0]!;
  await page.goto(`${projectUrl}?view=overview`);
  await page.getByRole("link", { name: "Open Checkpoint 3 →" }).waitFor({ timeout: 240000 });
  await page.getByRole("link", { name: "Open Checkpoint 3 →" }).click();
  await page.getByText("Checkpoint 3 · waiting for you").waitFor();
  await page.getByRole("heading", { name: "What overall architecture style should the system use?" }).waitFor();
  const cp3 = page.getByRole("region", { name: "Checkpoint 3 decision" });
  if (!(await cp3.getByRole("button", { name: "Add your own option" }).isDisabled())) throw new Error("Add your own option should be disabled in this version");
  await cp3.getByText("all as recommended").waitFor();
  if ((await page.getByText("recommended", { exact: true }).count()) < 3) throw new Error("each decision should show its recommended option");
  await page.locator("#summary").getByText("Effort to build").waitFor();
  await page.locator("#cp3-questions").getByText(/Dependency cycle:/).waitFor();
  await shot("07e-checkpoint3");
  step("Checkpoint 3 shows decisions with weights, scores, computed totals and the recommendation");

  // Choose SQLite over the recommended PostgreSQL for the database decision
  await page.getByRole("radio", { name: /SQLite/ }).check();
  await cp3.getByText("1 differ from the recommendation").waitFor();
  await cp3.getByRole("button", { name: "Confirm decisions" }).click();
  const dialog3 = page.getByRole("dialog");
  await dialog3.getByText(/you chose SQLite over the recommended PostgreSQL/).waitFor();
  await shot("07f-cp3-dialog");
  await dialog3.getByRole("button", { name: "Confirm decisions" }).click();
  await page.getByText("Checkpoint 3 · decided").waitFor({ timeout: 30000 });
  await page.getByText(/Decided: SQLite \(you chose another option\)/).waitFor();

  // The architecture view
  await page.getByRole("navigation", { name: "Architecture" }).getByRole("link", { name: "Architecture", exact: true }).click();
  await page.getByRole("heading", { name: "Architecture", level: 1 }).waitFor();
  await page.getByText("Planning service", { exact: true }).first().waitFor();
  if (await page.getByText("Analytics engine").count()) throw new Error("a component serving no requirement is shown");
  await page.locator("#relations").getByText("sensitive", { exact: true }).waitFor();
  // HOLO's diagrams, each with its table equivalent
  const archFig = page.locator("figure").filter({ hasText: "System architecture" }).first();
  await archFig.locator(".holo-svg svg").waitFor({ timeout: 30000 });
  await archFig.getByRole("button", { name: "Show as table" }).click();
  await archFig.getByRole("columnheader", { name: "From" }).waitFor();
  await archFig.getByRole("cell", { name: /Planning service \(CMP-\d+\)/ }).first().waitFor();
  await archFig.getByRole("button", { name: "Show diagram" }).click();
  if ((await page.locator("figure .holo-svg svg").count()) < 3) throw new Error("expected HOLO diagrams for architecture, data and relations");
  await shot("07g-architecture");
  step("decided; architecture lists components, interfaces, data, infrastructure and relations, with HOLO's diagrams and tables");

  // Evolve runs (scripted); Checkpoint 4 opens
  await page.goto(`${projectUrl}?view=overview`);
  await page.getByRole("link", { name: "Open Checkpoint 4 →" }).waitFor({ timeout: 120000 });
  await page.getByRole("link", { name: "Open Checkpoint 4 →" }).click();
  await page.getByText("Checkpoint 4 · waiting for you").waitFor();
  await page.getByRole("heading", { name: "Mobile-first with an embedded database" }).waitFor();
  const variant = page.locator("#variant");
  await variant.getByText("computed by VISION").waitFor();
  await variant.getByText("scores lower on your criteria").waitFor();
  await variant.getByText(/60–120 h, EVOLVE's estimate/).waitFor();
  if (!(await variant.getByRole("radio", { name: /Adopt/ }).isDisabled())) throw new Error("Adopt should be disabled until Merge exists");
  await page.getByRole("heading", { name: "Exam countdown" }).waitFor();
  await page.getByRole("heading", { name: "Shared study groups" }).waitFor();
  if (await page.getByRole("heading", { name: "exam countdown", exact: true }).count()) throw new Error("duplicate enhancement shown");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Evolution" }).waitFor();
  await shot("07h-checkpoint4");
  await variant.getByText("computed by VISION").scrollIntoViewIfNeeded();
  await shot("07h2-impact");
  step("Checkpoint 4 shows the alternative and enhancements with computed impact; adopt disabled");

  // Defer the variant, reject one enhancement, finish
  await variant.getByRole("radio", { name: "Defer" }).check();
  const groups = page.locator("article").filter({ has: page.getByRole("heading", { name: "Shared study groups" }) });
  await groups.getByRole("radio", { name: "Reject" }).check();
  const cp4 = page.getByRole("region", { name: "Checkpoint 4 decision" });
  await cp4.getByText("1 open · 1 deferred · 1 rejected").waitFor();
  await cp4.getByRole("button", { name: "Finish Checkpoint 4" }).click();
  const dialog4 = page.getByRole("dialog");
  await dialog4.getByText(/1 rejected, 1 deferred and 1 left open/).waitFor();
  await dialog4.getByRole("button", { name: "Finish Checkpoint 4" }).click();
  await page.getByText("Checkpoint 4 · done").waitFor({ timeout: 30000 });
  await page.getByText("Deferred", { exact: true }).waitFor();
  step("Checkpoint 4 finished: variant deferred, one enhancement rejected");

  // Finalize runs (scripted): roadmap, tests, knowledge refresh, §1, audit; then HOLO renders the blueprint
  await page.goto(`${projectUrl}?view=plan`);
  await page.getByRole("heading", { name: "Roadmap & tests" }).waitFor();
  await page.getByText("Finalized · blueprint ready").waitFor({ timeout: 120000 });
  await page.getByText("Deadline fit", { exact: true }).waitFor();
  await page.getByText(/must-have requirements? (is|are) verified by at least one test/).waitFor();
  await page.getByText(/demonstrable/).first().waitFor();
  await page.getByText(/sections are at basic depth in this version/).waitFor();
  if (await page.getByText("No roadmap yet.").count()) throw new Error("roadmap missing");
  await shot("07j-roadmap");
  await page.locator("#tests").scrollIntoViewIfNeeded();
  await shot("07k-tests");
  step("Finalize wrote the roadmap with the deadline fit, the test strategy with coverage, and section 28");

  await page.goto(`${projectUrl}?view=overview`);
  await page.getByText("Read the blueprint →").waitFor({ timeout: 30000 });
  if (await page.getByText("Waiting · engines not built yet").count()) throw new Error("the overview still waits for an engine");
  for (const n of [1, 22, 23, 25, 26, 27, 28]) await page.getByText(`§${n}`, { exact: true }).first().waitFor({ timeout: 10000 });
  await shot("07i-overview-after-finalize");
  step("overview shows all 28 sections and the blueprint ready");

  // The Blueprint reader: every section, a diagram with its table, the references and Appendix E
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Blueprint" }).click();
  await page.getByText("Rendered · version 1").waitFor();
  const sectionHeads = page.locator("main section[id^='s'] h2");
  if ((await sectionHeads.count()) !== 28) throw new Error(`expected 28 section headings, got ${await sectionHeads.count()}`);
  await page.getByRole("heading", { name: "Appendix E. Method and provenance statement" }).waitFor();
  await page.getByText(/cannot be removed \(D23\)/).waitFor();
  await page.getByText("Design artefact — not for direct execution").first().waitFor();
  await shot("07l-blueprint");
  await page.locator("#s13").scrollIntoViewIfNeeded();
  await page.locator("#s13 svg").first().waitFor({ timeout: 20000 });
  await shot("07m-blueprint-architecture");
  step("Blueprint reader shows all 28 sections, diagrams, references and Appendix E");

  // Exports: make a PDF, a DOCX and a Markdown ZIP and download them
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Exports & sharing" }).click();
  await page.getByRole("heading", { name: "Exports & sharing" }).waitFor();
  if (await page.getByRole("button", { name: "Create read-only link" }).isEnabled()) throw new Error("sharing should be disabled");
  for (const f of ["PDF", "DOCX", "Markdown"]) await page.getByRole("button", { name: `Make ${f}` }).click();
  for (const f of ["PDF", "DOCX", "ZIP"]) await page.getByRole("link", { name: `Download ${f}` }).waitFor({ timeout: 120000 });
  await shot("07n-exports");
  const downloads: Record<string, Buffer> = {};
  for (const f of ["PDF", "DOCX", "ZIP"]) {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: `Download ${f}` }).click()]);
    const path = join(shots, (dl as { suggestedFilename(): string }).suggestedFilename());
    await (dl as { saveAs(p: string): Promise<void> }).saveAs(path);
    downloads[f] = readFileSync(path);
  }
  if (downloads.PDF!.subarray(0, 5).toString() !== "%PDF-") throw new Error("the PDF download is not a PDF");
  if (downloads.DOCX!.subarray(0, 2).toString() !== "PK" || downloads.ZIP!.subarray(0, 2).toString() !== "PK") throw new Error("the DOCX or ZIP download is not a ZIP container");
  const { rows: ex } = await db.query(`SELECT format, status, counts FROM exports ORDER BY format`);
  if (ex.map((e) => `${e.format}:${e.status}`).join(",") !== "docx:succeeded,markdown:succeeded,pdf:succeeded") throw new Error(`unexpected exports ${JSON.stringify(ex)}`);
  if (new Set(ex.map((e) => JSON.stringify(e.counts))).size !== 1) throw new Error("the formats disagree on their counts");
  step("PDF, DOCX and Markdown made by the worker and downloaded; the formats agree on their counts");

  const { rows: [n28] } = await db.query(`SELECT count(DISTINCT (payload->>'section')::int) AS n FROM entities WHERE type = 'SectionNarrative' AND status IN ('proposed', 'confirmed')`);
  if (Number(n28.n) !== 28) throw new Error(`expected 28 sections, got ${n28.n}`);

  // The decisions and the baseline are in the database
  const { rows: decisions } = await db.query(`SELECT checkpoint, decision, differs_from_recommendation AS d FROM checkpoint_decisions ORDER BY decided_at`);
  if (decisions.map((d) => `${d.checkpoint}:${d.decision}`).join(",") !== "CP1:confirm,CP2:proceed,CP3:decide,CP4:done") throw new Error(`unexpected decisions ${JSON.stringify(decisions)}`);
  const { rows: props } = await db.query(`SELECT type, payload->>'decision_state' AS s FROM entities WHERE type IN ('ArchitectureVariant', 'Enhancement') AND status IN ('proposed', 'confirmed') ORDER BY key`);
  if (props.map((r) => `${r.type}:${r.s}`).join(",") !== "Enhancement:proposed,Enhancement:rejected,ArchitectureVariant:deferred") throw new Error(`unexpected proposal states ${JSON.stringify(props)}`);
  const { rows: decs } = await db.query(`SELECT e.key, e.payload->>'decided_by' AS by, e.payload->>'status' AS status, t.payload->>'name' AS chosen FROM entities e JOIN entities t ON t.project_id = e.project_id AND t.key = e.payload->>'chosen' WHERE e.type = 'Decision' AND e.status IN ('proposed', 'confirmed') ORDER BY e.key`);
  if (decs.map((d) => `${d.chosen}/${d.by}/${d.status}`).join(",") !== "Single web app with a backend/accepted_recommendation/decided,SQLite/user_override/decided,PostgreSQL/accepted_recommendation/decided") throw new Error(`unexpected decisions ${JSON.stringify(decs)}`);
  const { rows: obj } = await db.query(`SELECT status, payload->>'statement' AS s FROM entities WHERE key = 'OBJ-001'`);
  if (obj[0].status !== "confirmed" || !String(obj[0].s).includes("keep to")) throw new Error("OBJ-001 edit not stored");

  // The approved reconstruction stays readable under Understanding, without the decision bar
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Understanding" }).click();
  await page.getByText("CHECKPOINT 1 · APPROVED").waitFor();
  if (await page.getByRole("region", { name: "Checkpoint 1 decision" }).count()) throw new Error("decision bar shown after approval");
  step("approved reconstruction readable; no decision bar");

  // My Projects lists it; the small-screen perception layout
  await page.goto(`${BASE}/projects`);
  await page.getByRole("link", { name: "Revision Planner" }).waitFor();
  await shot("08-projects");
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await phone.goto(page.url().replace("/projects", "/projects/new"));
  await phone.getByRole("heading", { name: "What are we envisioning?" }).waitFor();
  await phone.screenshot({ path: join(shots, "09-phone-idea.png") });

  const relevant = errors.filter((e) => !/favicon/.test(e));
  if (relevant.length) throw new Error(`browser errors:\n${relevant.join("\n")}`);
  if (/Error:|unhandled/i.test(webLog)) throw new Error(`server errors:\n${webLog}`);
  step(`passed; screenshots in ${shots}`);
}

let failed = false;
try {
  await main();
} catch (err) {
  failed = true;
  console.error(`FAILED: ${(err as Error).message}`);
} finally {
  for (const c of cleanups.reverse()) {
    try {
      await c();
    } catch {
      // best effort
    }
  }
}
process.exit(failed ? 1 : 0);
