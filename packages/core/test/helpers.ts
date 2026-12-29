import pg from "pg";
import { inject } from "vitest";
import { createProject, ensureDevUser, migrate, type Db } from "../src";

/** A fresh, migrated database for one test file. */
export async function freshDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const base = inject("databaseUrl");
  const name = `vision_test_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const admin = new pg.Client({ connectionString: base });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
  const url = new URL(base);
  url.pathname = `/${name}`;
  const db = new pg.Pool({ connectionString: url.toString(), max: 5 });
  await migrate(db);
  return {
    db,
    close: async () => {
      await db.end();
      const a = new pg.Client({ connectionString: base });
      await a.connect();
      await a.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await a.end();
    },
  };
}

export async function newProject(db: Db, title = "Test project") {
  const userId = await ensureDevUser(db);
  return { userId, projectId: await createProject(db, userId, title) };
}

export const engine = (name: string) => ({ actor_type: "engine" as const, actor: `${name} 1.0`, prompt_version: "test-1", model_id: "test-model" });

export const inference = { kind: "inference" as const, excerpt_refs: [] as string[], assumption_refs: [] as string[], basis_note: null };
export const confident = { level: "medium" as const, justification: "Test." };

export function proposal(engineName: string, operations: unknown[], extra: Record<string, unknown> = {}) {
  return { engine: `${engineName} 1.0`, task_id: "task-1", input_version: 0, operations, open_questions: [], notes: null, ...extra };
}

export const create = (temp: number, type: string, payload: Record<string, unknown>, provenance: unknown = inference) => ({
  op: "create", temp_ref: `new:${temp}`, type, payload, provenance, confidence: confident,
});

export const OBJECTIVE = { statement: "Help students revise steadily before exams", priority: "must" };
export const PROBLEM = {
  statement: "Students cram before exams and forget material soon after.",
  affected_users: "University students",
  current_workarounds: null,
  impact: "Lower grades and stress.",
};
export const FR = (statement: string) => ({ statement, rationale: null, priority: "must", acceptance_criteria: ["It works as stated."] });
