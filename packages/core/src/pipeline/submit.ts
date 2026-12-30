import {
  ACTIVE_STATUSES,
  KEY_PATTERN,
  Proposal,
  DERIVED,
  REGISTRY,
  TEMP_REF_PATTERN,
  canCreate,
  canWriteSection,
  checkLink,
  editableFields,
  isEngine,
  reservedOnCreate,
  type EntityTypeName,
  type Operation,
  type Writer,
} from "@vision/model";
import type { z } from "zod";
import { inTransaction, type Db, type Tx } from "../db/pool";
import { listEntities } from "../store/read";
import type { StoredEntity } from "../store/types";
import {
  canonical,
  changedFields,
  insertEntity,
  insertRelation,
  lockProject,
  nextKey,
  openChangeset,
  removeLink,
  substituteRefs,
  syncRefRelations,
  updateEntity,
} from "../store/write";
import { checkBoundary } from "./boundary";
import type { Issue, Step, SubmitContext, SubmitResult } from "./types";

/** Spec 13: active-entity limits. Hitting one drops the extra creates and records an OpenQuestion. */
export const ACTIVE_LIMITS: Partial<Record<EntityTypeName, number>> = {
  FunctionalRequirement: 80,
  Component: 40,
  Source: 150,
};

/** Spec 5: types with "exactly 1" (active) per project. */
const AT_MOST_ONE: readonly EntityTypeName[] = ["ProjectContext", "Problem", "FeasibilityVerdict"];

type ProposalT = z.infer<typeof Proposal>;
type Resolved = { kind: "existing"; entity: StoredEntity } | { kind: "new"; op: number; type: EntityTypeName };

/**
 * Validates a proposal through the five steps (Architecture 4.2) and commits it as one
 * changeset, or rejects it as a whole. The whole run holds the project lock, so the
 * state it validated against is the state it commits to.
 */
export async function submitProposal(db: Db, ctx: SubmitContext, raw: unknown): Promise<SubmitResult> {
  return inTransaction(db, async (tx) => {
    const current = await lockProject(tx, ctx.projectId);
    const run = new Run(tx, ctx, current);
    const result = await run.execute(raw);
    await tx.query(
      `INSERT INTO proposal_log(project_id, writer, task_id, outcome, step, issues, changeset_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        ctx.projectId,
        ctx.writer,
        run.taskId,
        result.status,
        result.status === "rejected" ? result.step : null,
        JSON.stringify(result.status === "rejected" ? result.issues : result.dropped),
        result.status === "committed" ? result.changesetId : null,
      ],
    );
    return result;
  });
}

class Run {
  taskId: string | null = null;
  private byKey = new Map<string, StoredEntity>();
  private byTemp = new Map<string, { op: number; type: EntityTypeName }>();
  private ops: Operation[] = [];
  private payloads = new Map<number, Record<string, unknown>>();
  private dropped = new Map<number, Issue>();
  private generatedQuestions: { question: string; about: string[] }[] = [];

  constructor(
    private tx: Tx,
    private ctx: SubmitContext,
    private currentVersion: number,
  ) {}

  async execute(raw: unknown): Promise<SubmitResult> {
    for (const e of await listEntities(this.tx, this.ctx.projectId)) this.byKey.set(e.key, e);

    const s1 = this.step1Schema(raw);
    if (s1.issues.length) return reject(1, "repair", s1.issues);
    const proposal = s1.proposal!;

    const s2 = this.step2Ownership(proposal);
    if (s2.length) return reject(2, "none", s2);

    this.step3Evidence();

    const s4 = this.step4Boundary();
    if (s4.length) return reject(4, "regenerate", s4);

    const s5 = this.step5Consistency();
    const stale = s5.filter((i) => i.code === "stale_base");
    if (stale.length) return reject(5, "refresh", stale);
    if (s5.length) return reject(5, "repair", s5);

    return this.commit(proposal);
  }

  // ---------- helpers ----------

  private live(i: number) {
    return !this.dropped.has(i);
  }

  private resolve(ref: string): Resolved | null {
    if (TEMP_REF_PATTERN.test(ref)) {
      const t = this.byTemp.get(ref);
      return t && this.live(t.op) ? { kind: "new", ...t } : null;
    }
    const e = this.byKey.get(ref);
    return e ? { kind: "existing", entity: e } : null;
  }

  private typeOf(r: Resolved): EntityTypeName {
    return r.kind === "new" ? r.type : r.entity.type;
  }

  private isActive(r: Resolved): boolean {
    return r.kind === "new" || ACTIVE_STATUSES.includes(r.entity.status);
  }

  /** Drops an operation, and every live operation that refers to what it created. */
  private drop(i: number, issue: Issue) {
    if (this.dropped.has(i)) return;
    this.dropped.set(i, issue);
    const op = this.ops[i]!;
    if (op.op !== "create") return;
    this.ops.forEach((other, j) => {
      if (j !== i && this.live(j) && JSON.stringify(other).includes(`"${op.temp_ref}"`)) {
        this.drop(j, { step: issue.step, code: "depends_on_dropped", message: `refers to ${op.temp_ref}, which was dropped`, op: j });
      }
    });
  }

  // ---------- step 1: schema ----------

  private step1Schema(raw: unknown): { proposal?: ProposalT; issues: Issue[] } {
    const parsed = Proposal.safeParse(raw);
    if (!parsed.success) return { issues: zodIssues(1, parsed.error, null) };
    const proposal = parsed.data;
    this.taskId = proposal.task_id;
    this.ops = proposal.operations;
    const issues: Issue[] = [];

    this.ops.forEach((op, i) => {
      if (op.op === "create") {
        if (this.byTemp.has(op.temp_ref)) issues.push({ step: 1, code: "duplicate_temp_ref", message: `${op.temp_ref} is used twice`, op: i });
        this.byTemp.set(op.temp_ref, { op: i, type: op.type });
      }
    });
    this.ops.forEach((op, i) => {
      let type: EntityTypeName | undefined;
      if (op.op === "create") type = op.type;
      else if (op.op === "update" || op.op === "suggest") type = this.byKey.get(op.id)?.type;
      if (!type || !("payload" in op)) return; // unknown targets are reported by step 5
      const schema = REGISTRY[type].payload;
      if (!schema) {
        issues.push({ step: 1, code: "type_not_available", message: `${type} has no payload schema in this version`, op: i });
        return;
      }
      const r = schema.safeParse(op.payload);
      if (r.success) this.payloads.set(i, r.data as Record<string, unknown>);
      else issues.push(...zodIssues(1, r.error, i));
    });
    return { proposal, issues };
  }

  // ---------- step 2: ownership ----------

  private step2Ownership(proposal: ProposalT): Issue[] {
    const w = this.ctx.writer;
    const issues: Issue[] = [];
    const bad = (i: number | null, code: string, message: string) => issues.push({ step: 2, code, message, op: i });

    if (isEngine(w) && proposal.engine.split(" ")[0] !== w) {
      bad(null, "engine_mismatch", `proposal says ${proposal.engine}, but the job belongs to ${w}`);
    }

    this.ops.forEach((op, i) => {
      if (op.op === "create") {
        if (!canCreate(w, op.type)) return bad(i, "type_not_owned", `${w} may not create ${op.type}`);
        const payload = this.payloads.get(i)!;
        for (const [field, initial] of Object.entries(reservedOnCreate(w, op.type))) {
          if (canonical(payload[field]) !== canonical(initial)) {
            bad(i, "field_not_owned", `${op.type}.${field} belongs to another writer; leave it as ${JSON.stringify(initial)}`);
          }
        }
        if (op.type === "SectionNarrative" && !canWriteSection(w, payload.section as number)) {
          bad(i, "section_not_owned", `${w} does not own section ${payload.section}`);
        }
        if (op.type === "OpenQuestion" && payload.state !== "open" && w !== "user" && w !== "CORE") {
          bad(i, "field_not_owned", "a new OpenQuestion starts in state open");
        }
        return;
      }
      if (op.op === "update" || op.op === "suggest" || op.op === "retire") {
        const target = this.byKey.get(op.id);
        if (!target) return; // step 5
        const editable = editableFields(w, target.type, target.creator);
        if (editable.kind === "none") return bad(i, "type_not_owned", `${w} may not change ${target.key}`);
        if (op.op === "retire") {
          if (editable.kind !== "all" && !isMainWriter(w, target)) return bad(i, "type_not_owned", `${w} may not retire ${target.key}`);
          if (w !== "user" && target.status === "confirmed") {
            bad(i, "confirmed_requires_suggest", `${target.key} is confirmed by the user; an engine cannot retire it`);
          }
          return;
        }
        const payload = this.payloads.get(i);
        if (!payload) return;
        const changed = changedFields(target.payload, payload);
        if (editable.kind === "only") {
          const outside = changed.filter((f) => !editable.fields.includes(f));
          if (outside.length) bad(i, "field_not_owned", `${w} may not change ${target.key}: ${outside.join(", ")}`);
        }
        if (op.op === "update" && w !== "user") {
          // D27.10: on a confirmed entity, a field's own owner (R2) may still fill a field the
          // user did not edit; every other change must be suggested (Spec 3.3).
          const ownFields = REGISTRY[target.type].ownership.fields;
          const notOwn = changed.filter((f) => !ownFields[f]?.owners.includes(w));
          if (target.status === "confirmed" && notOwn.length) {
            bad(i, "confirmed_requires_suggest", `${target.key} is confirmed; propose a suggested change instead`);
          }
          const edited = changed.filter((f) => target.user_edited_fields.includes(f));
          if (edited.length) bad(i, "user_edited_requires_suggest", `the user edited ${edited.join(", ")} on ${target.key}`);
        }
        if (op.op === "suggest" && w === "user") bad(i, "user_cannot_suggest", "the user edits directly");
        return;
      }
      // link / unlink
      const from = this.resolve(op.from);
      const to = this.resolve(op.to);
      if (!from || !to) return; // step 5
      const why = checkLink(op.link_type, this.typeOf(from), this.typeOf(to), w, (x, t) => canCreate(x, t));
      if (why) bad(i, "link_not_allowed", why);
    });
    return issues;
  }

  // ---------- step 3: evidence ----------

  private step3Evidence() {
    this.ops.forEach((op, i) => {
      if ((op.op !== "create" && op.op !== "update") || !this.live(i)) return;
      if (op.provenance.kind !== "evidence") return;
      const ok =
        op.provenance.excerpt_refs.length > 0 &&
        op.provenance.excerpt_refs.every((r) => {
          const x = this.resolve(r);
          return x && this.isActive(x) && this.typeOf(x) === "SourceExcerpt";
        });
      if (ok) return;
      const issue: Issue = {
        step: 3,
        code: "unsupported_evidence",
        message: "marked as evidence, but it cites no stored source excerpt",
        op: i,
      };
      this.drop(i, issue);
      this.generatedQuestions.push({
        question: truncate(`A claim was left out because it had no stored evidence: ${summarise(this.payloads.get(i))}`, 400),
        about: op.op === "update" ? [op.id] : [],
      });
    });
  }

  // ---------- step 4: boundary ----------

  private step4Boundary(): Issue[] {
    if (this.ctx.writer === "user") return []; // the boundary governs VISION's output, not the user's own words
    const issues: Issue[] = [];
    this.ops.forEach((op, i) => {
      if (!this.live(i) || !("payload" in op)) return;
      for (const f of checkBoundary(this.payloads.get(i) ?? op.payload)) {
        issues.push({ step: 4, code: f.rule, message: `${f.path}: implementation-shaped output (${f.excerpt}). Reduce it to design level.`, op: i });
      }
    });
    if (!issues.length || (this.ctx.boundaryRegenerations ?? 0) < 1) return issues;
    // Already regenerated once: drop the flagged artefacts and record them (Engine Contracts 1.5).
    for (const issue of issues) {
      const op = this.ops[issue.op!]!;
      this.drop(issue.op!, issue);
      this.generatedQuestions.push({
        question: truncate(`Implementation-level content was left out (VISION designs, it does not code): ${issue.message}`, 400),
        about: op.op === "update" || op.op === "suggest" ? [op.id] : [],
      });
    }
    return [];
  }

  // ---------- step 5: consistency ----------

  private step5Consistency(): Issue[] {
    const issues: Issue[] = [];
    const bad = (i: number, code: string, message: string) => issues.push({ step: 5, code, message, op: i });

    const checkRef = (i: number, ref: string, allowed: readonly EntityTypeName[] | "any", what: string) => {
      const r = this.resolve(ref);
      if (!r) return bad(i, "unknown_reference", `${what} refers to ${ref}, which does not exist`);
      if (!this.isActive(r)) return bad(i, "inactive_reference", `${what} refers to ${ref}, which is no longer active`);
      if (allowed !== "any" && !allowed.includes(this.typeOf(r))) {
        bad(i, "wrong_reference_type", `${what} must refer to ${allowed.join(" or ")}, not ${this.typeOf(r)} (${ref})`);
      }
    };

    this.ops.forEach((op, i) => {
      if (!this.live(i)) return;
      if (op.op === "update" || op.op === "suggest" || op.op === "retire") {
        const target = this.byKey.get(op.id);
        if (!target) return bad(i, "unknown_reference", `${op.id} does not exist`);
        if (!ACTIVE_STATUSES.includes(target.status)) return bad(i, "inactive_reference", `${op.id} is ${target.status}`);
        if (op.op !== "retire" && op.base_version !== target.version) {
          return bad(i, "stale_base", `${op.id} is at version ${target.version}, not ${op.base_version}`);
        }
        if (op.op === "retire" && op.replacement) {
          checkRef(i, op.replacement, [target.type], "replacement");
        }
      }
      if (op.op === "create" || op.op === "update" || op.op === "suggest") {
        const type = op.op === "create" ? op.type : this.byKey.get(op.id)!.type;
        const payload = this.payloads.get(i)!;
        for (const rf of REGISTRY[type].refFields) {
          const v = payload[rf.field];
          for (const ref of Array.isArray(v) ? v : v ? [v] : []) checkRef(i, ref as string, rf.targets, `${type}.${rf.field}`);
        }
        if (op.op !== "suggest") {
          for (const r of op.provenance.assumption_refs) checkRef(i, r, ["Assumption"], "provenance.assumption_refs");
          for (const r of op.provenance.excerpt_refs) checkRef(i, r, ["SourceExcerpt"], "provenance.excerpt_refs");
        }
      }
      if (op.op === "link" || op.op === "unlink") {
        checkRef(i, op.from, "any", `${op.link_type}.from`);
        checkRef(i, op.to, "any", `${op.link_type}.to`);
      }
    });

    // Cardinality and limits, counted on the state after this proposal.
    const retiring = new Set(this.ops.filter((o, i) => this.live(i) && o.op === "retire").map((o) => (o as { id: string }).id));
    const counts = new Map<EntityTypeName, number>();
    for (const e of this.byKey.values()) {
      if (ACTIVE_STATUSES.includes(e.status) && !retiring.has(e.key)) counts.set(e.type, (counts.get(e.type) ?? 0) + 1);
    }
    this.ops.forEach((op, i) => {
      if (op.op !== "create" || !this.live(i)) return;
      const n = (counts.get(op.type) ?? 0) + 1;
      counts.set(op.type, n);
      if (AT_MOST_ONE.includes(op.type) && n > 1) {
        bad(i, "cardinality", `a project has exactly one active ${op.type}; retire or supersede the existing one in the same proposal`);
      }
      const limit = ACTIVE_LIMITS[op.type];
      if (limit !== undefined && n > limit) {
        this.drop(i, { step: 5, code: "limit_reached", message: `the limit of ${limit} active ${op.type} entities was reached`, op: i });
        if (n === limit + 1) {
          this.generatedQuestions.push({
            question: `The limit of ${limit} active ${op.type} entities was reached, so some were left out. Should the project be split or narrowed?`,
            about: [],
          });
        }
      }
    });
    return issues;
  }

  // ---------- commit ----------

  private async commit(proposal: ProposalT): Promise<SubmitResult> {
    const tx = this.tx;
    const ctx = this.ctx;
    const version = this.currentVersion + 1;
    const live = this.ops.map((op, i) => ({ op, i })).filter(({ i }) => this.live(i));

    // Keys first, so every reference can be substituted before anything is written.
    const keys: Record<string, string> = {};
    for (const { op } of live) if (op.op === "create") keys[op.temp_ref] = await nextKey(tx, ctx.projectId, op.type);
    const keyOf = (t: string) => keys[t];
    const resolvedOps = live.map(({ op }) => substituteRefs(op, keyOf));

    const changesetId = await openChangeset(tx, ctx.projectId, version, ctx.origin, ctx.originRef ?? null, ctx.producedBy, resolvedOps);
    const idOf = (key: string) => this.byKey.get(key)?.id;
    const isUser = ctx.writer === "user";
    const touched: StoredEntity[] = [];

    for (const { op, i } of live) {
      if (op.op === "create") {
        const e = await insertEntity(tx, ctx.projectId, changesetId, version, {
          key: keys[op.temp_ref]!,
          type: op.type,
          status: isUser ? "confirmed" : "proposed",
          payload: withDerived(op.type, substituteRefs(this.payloads.get(i)!, keyOf)),
          provenance: substituteRefs(op.provenance, keyOf),
          confidence: op.confidence,
          producedBy: ctx.producedBy,
          creator: ctx.writer,
          userEditedFields: isUser ? userWrittenFields(op.type, this.payloads.get(i)!) : [],
        });
        this.byKey.set(e.key, e);
        touched.push(e);
      } else if (op.op === "update") {
        const target = this.byKey.get(op.id)!;
        const payload = withDerived(target.type, substituteRefs(this.payloads.get(i)!, keyOf));
        const e = await updateEntity(tx, target, changesetId, version, {
          payload,
          provenance: substituteRefs(op.provenance, keyOf),
          confidence: op.confidence,
          producedBy: ctx.producedBy,
          status: isUser ? "confirmed" : target.status === "stale" ? "proposed" : target.status,
          addUserEditedFields: isUser ? changedFields(target.payload, payload) : [],
        });
        this.byKey.set(e.key, e);
        touched.push(e);
      } else if (op.op === "suggest") {
        const target = this.byKey.get(op.id)!;
        await tx.query(
          `INSERT INTO suggestions(project_id, entity_id, base_version, payload, reason, proposed_by, changeset_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [ctx.projectId, target.id, op.base_version, substituteRefs(this.payloads.get(i)!, keyOf), op.reason, ctx.producedBy, changesetId],
        );
      }
    }
    // Edges after all entities exist, so references among new entities resolve.
    for (const e of touched) await syncRefRelations(tx, ctx.projectId, e, version, idOf);

    for (const { op } of live) {
      if (op.op === "link") {
        await insertRelation(tx, ctx.projectId, op.link_type, "link", idOf(keyOf(op.from) ?? op.from)!, idOf(keyOf(op.to) ?? op.to)!, version);
      } else if (op.op === "unlink") {
        await removeLink(tx, ctx.projectId, op.link_type, idOf(keyOf(op.from) ?? op.from)!, idOf(keyOf(op.to) ?? op.to)!, version);
      } else if (op.op === "retire") {
        const target = this.byKey.get(op.id)!;
        const e = await updateEntity(tx, target, changesetId, version, { status: op.to, producedBy: ctx.producedBy });
        this.byKey.set(e.key, e);
        if (op.replacement) {
          const rep = keyOf(op.replacement) ?? op.replacement;
          await insertRelation(tx, ctx.projectId, "supersedes", "link", idOf(rep)!, target.id, version);
        }
      }
    }

    // OpenQuestions: the proposal's own, and those recording what was dropped.
    const questions: string[] = [];
    const allQuestions = [
      ...proposal.open_questions.map((q) => ({ ...q, about: q.about.map((r) => keyOf(r) ?? r).filter((r) => KEY_PATTERN.test(r) && this.byKey.has(r)) })),
      ...this.generatedQuestions.map((q) => ({
        question: q.question,
        severity: "affects_section" as const,
        about: q.about.filter((r) => this.byKey.has(r)),
        target_checkpoint: null,
        route: "checkpoint" as const,
      })),
    ];
    for (const q of allQuestions) {
      const key = await nextKey(tx, ctx.projectId, "OpenQuestion");
      const e = await insertEntity(tx, ctx.projectId, changesetId, version, {
        key,
        type: "OpenQuestion",
        status: "proposed",
        payload: {
          question: q.question,
          raised_by: truncate(ctx.producedBy.actor, 80),
          severity: q.severity,
          about: q.about,
          target_checkpoint: q.target_checkpoint,
          state: "open",
          resolution: null,
          route: q.route,
        },
        provenance: { kind: "inference", excerpt_refs: [], assumption_refs: [], basis_note: null },
        confidence: { level: "medium", justification: "Raised while the model was being built." },
        producedBy: ctx.producedBy,
        creator: ctx.writer,
      });
      this.byKey.set(key, e);
      await syncRefRelations(tx, ctx.projectId, e, version, idOf);
      questions.push(key);
    }

    return {
      status: "committed",
      changesetId,
      projectVersion: version,
      keys,
      dropped: [...this.dropped.values()],
      questions,
    };
  }
}

/** Fields the user actually wrote on create: not fields owned by another writer that the user left at their initial value. */
/** Derived fields are computed by CORE on every write (Spec 5.4); the writer left them null. */
function withDerived(type: EntityTypeName, payload: Record<string, unknown>): Record<string, unknown> {
  const rules = DERIVED[type];
  if (!rules) return payload;
  const out = { ...payload };
  for (const [field, fn] of Object.entries(rules)) out[field] = fn(out);
  return out;
}

function userWrittenFields(type: EntityTypeName, payload: Record<string, unknown>): string[] {
  const owned = REGISTRY[type].ownership.fields;
  return Object.keys(payload).filter((f) => !owned[f] || canonical(payload[f]) !== canonical(owned[f]!.initial));
}

function isMainWriter(w: Writer, target: StoredEntity): boolean {
  const o = REGISTRY[target.type].ownership;
  return o.creatorOwned ? target.creator === w : o.creators.includes(w);
}

function reject(step: Step, retry: "repair" | "regenerate" | "refresh" | "none", issues: Issue[]): SubmitResult {
  return { status: "rejected", step, retry, issues };
}

function zodIssues(step: Step, err: z.ZodError, op: number | null): Issue[] {
  return err.issues.slice(0, 30).map((x) => ({
    step,
    code: "schema",
    message: `${x.path.join(".") || "(root)"}: ${x.message}`,
    op: op ?? (x.path[0] === "operations" && typeof x.path[1] === "number" ? x.path[1] : null),
  }));
}

function truncate(s: string, n: number) {
  return s.length <= n ? s : `${s.slice(0, n - 1)}…`;
}

function summarise(payload: Record<string, unknown> | undefined): string {
  if (!payload) return "(unknown)";
  const text = Object.values(payload).find((v) => typeof v === "string" && v.length > 0) as string | undefined;
  return text ? `"${truncate(text, 200)}"` : "(no text)";
}
