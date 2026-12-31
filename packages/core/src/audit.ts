import type { StoredEntity } from "./store/types";
import { EXIT_GATES } from "./workflow/definition";
import { loadModelView, runGates, type ModelView } from "./workflow/gates";
import { recordAcknowledgeable } from "./workflow/orchestrator";
import type { HandlerRegistry, TaskContext, TaskOutcome } from "./workflow/queue";

/**
 * CORE.audit, the last step of Finalize (Workflow Spec 3; Engine Contracts 12). Deterministic, no
 * model call:
 * 1. runs every gate; acknowledgeable findings become open questions now (not at the exit), so
 *    §28 lists them; blocking ones are reported and stop the stage at its exit gates;
 * 2. writes §28 from the open questions, the undecided decisions, the gate findings and the
 *    shallow sections (Blueprint Template §28). CORE writes no other prose (E10).
 * The renderer's template checks C1–C9 belong to Render, which is not built yet.
 */

export const AUDIT_VERSION = "core.audit@1";
const GATE_FINDING = /^G\d+: /;
const SEVERITY: [string, string][] = [["affects_verdict", "Affects the verdict"], ["affects_section", "Affects a section"], ["informational", "Informational"]];
const MAX_TEXT = 6000;

const p = (e: StoredEntity) => e.payload as Record<string, unknown>;
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** §28's text and the keys it mentions (pure, so it is tested directly). */
export function section28(m: ModelView): { text: string; mentions: string[] } {
  const oqs = m.ofType("OpenQuestion").filter((q) => p(q).state !== "answered");
  const findings = oqs.filter((q) => GATE_FINDING.test(String(p(q).question)));
  const questions = oqs.filter((q) => !findings.includes(q));
  const answered = m.ofType("OpenQuestion").length - oqs.length;
  const mentions: string[] = [];
  const blocks: string[] = [];
  const line = (q: StoredEntity) => {
    mentions.push(q.key);
    const about = (p(q).about as string[]).slice(0, 4);
    const cp = p(q).target_checkpoint ? `, for Checkpoint ${p(q).target_checkpoint}` : "";
    return `- ${q.key} (${String(p(q).raised_by).split(" ")[0]}${cp}, ${p(q).state}): ${cut(String(p(q).question), 220)}${about.length ? ` About: ${about.join(", ")}.` : ""}`;
  };

  blocks.push(questions.length
    ? `Open questions (${questions.length}${answered ? `; ${answered} answered and not listed` : ""})`
    : `There are no open questions${answered ? ` (${answered} answered)` : ""}.`);
  for (const [sev, title] of SEVERITY) {
    const of = questions.filter((q) => p(q).severity === sev);
    if (of.length) blocks.push(`${title}\n${of.map(line).join("\n")}`);
  }
  const undecided = m.ofType("Decision").filter((d) => p(d).status !== "decided" || !p(d).chosen);
  blocks.push(undecided.length
    ? `Undecided decisions\n${undecided.map((d) => { mentions.push(d.key); return `- ${d.key}: ${cut(String(p(d).question), 160)}${p(d).recommended ? ` Recommended: ${p(d).recommended}, not yet chosen.` : " No recommendation yet."}`; }).join("\n")}`
    : "Undecided decisions: none. Every key decision was made at Checkpoint 3.");
  blocks.push(findings.length
    ? `Gate findings to acknowledge before export (${findings.length})\n${findings.map(line).join("\n")}`
    : "Gate findings to acknowledge: none.");
  const nar = m.ofType("SectionNarrative");
  // §28 itself is at basic depth and may not exist yet when this runs.
  const has28 = nar.some((n) => p(n).section === 28);
  const basic = nar.filter((n) => p(n).depth === "basic").length + (has28 ? 0 : 1);
  const gaps = nar.filter((n) => p(n).gaps_note).sort((a, b) => Number(p(a).section) - Number(p(b).section));
  blocks.push(`Shallow sections\n- ${basic} of ${nar.length + (has28 ? 0 : 1)} sections are at basic depth in this version (D13).${gaps.length ? `\n${gaps.map((n) => `- §${p(n).section}: ${cut(String(p(n).gaps_note), 200)}`).join("\n")}` : ""}`);

  // Keep the text within the narrative's limit: drop list lines from the end and say how many.
  let text = blocks.join("\n\n");
  if (text.length > MAX_TEXT) {
    const lines = text.split("\n");
    let dropped = 0;
    while (lines.join("\n").length > MAX_TEXT - 80) {
      const i = lines.map((l) => l.startsWith("- ")).lastIndexOf(true);
      if (i < 0) break;
      lines.splice(i, 1);
      dropped++;
    }
    text = `${lines.join("\n")}\n\n…and ${dropped} more items, listed in the app.`;
  }
  return { text, mentions: [...new Set(mentions)].slice(0, 100) };
}

async function audit(ctx: TaskContext): Promise<TaskOutcome> {
  const projectId = ctx.job.project_id;
  const gates = EXIT_GATES.Finalize!;
  const results = runGates(await loadModelView(ctx.db, projectId), gates);
  const ack = results.flatMap((r) => r.violations).filter((v) => v.severity === "acknowledgeable");
  // §28 is written below, so its own absence is not a finding.
  const blocking = results.flatMap((r) => r.violations).filter((v) => v.severity === "blocking" && !(v.gate === "G14" && v.message === "Section 28 has no narrative."));
  await recordAcknowledgeable(ctx.db, projectId, { state: "Finalize", run_number: ctx.job.run_number }, ack);
  await ctx.progress(1, 2, `${gates.length} gates run · ${ack.length} finding${ack.length === 1 ? "" : "s"} to acknowledge · ${blocking.length} blocking`);

  const m = await loadModelView(ctx.db, projectId);
  const { text, mentions } = section28(m);
  const payload = { section: 28, text, mentions, not_applicable: false, na_justification: null, depth: "basic", gaps_note: null };
  const prov = { provenance: { kind: "derived", excerpt_refs: [], assumption_refs: [], basis_note: "Assembled by CORE from the open questions, decisions, gate findings and sections." }, confidence: { level: "high", justification: "Deterministic: lists what the Project Model holds." } };
  const existing = m.ofType("SectionNarrative").find((n) => p(n).section === 28);
  const op = existing
    ? { op: "update", id: existing.key, base_version: existing.version, payload, ...prov }
    : { op: "create", temp_ref: "new:1", type: "SectionNarrative", payload, ...prov };
  const r = await ctx.submit({ engine: "CORE 1.0", task_id: `${ctx.job.id}:28`, input_version: ctx.job.input_version, operations: [op], open_questions: [], notes: null }, { producedBy: { prompt_version: AUDIT_VERSION } });
  if (r.status !== "committed") {
    return { status: "failed", retryable: false, reason: r.status === "discarded" ? "the audit was cancelled" : `§28 was refused: ${r.issues.map((i) => i.message).join("; ")}` };
  }
  await ctx.progress(2, 2, `section 28 written${blocking.length ? ` · blocking: ${blocking.map((v) => v.gate).filter((g, i, a) => a.indexOf(g) === i).join(", ")}` : ""}`);
  return { status: "succeeded" };
}

export function auditHandlers(): HandlerRegistry {
  return { "CORE.audit": { version: "1.0", run: audit } };
}
