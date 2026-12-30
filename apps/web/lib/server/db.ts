import "server-only";
import { createPool, ensureDevUser, userActor, type Db } from "@vision/core";

/**
 * One connection pool per server process. In development, Next.js reloads modules on change,
 * so the pool is kept on globalThis rather than recreated on every edit.
 */
const g = globalThis as unknown as { visionDb?: Db; visionUser?: Promise<string> };

export function db(): Db {
  g.visionDb ??= createPool();
  return g.visionDb;
}

/** D20: one built-in local user until accounts arrive (open item A5). */
export async function currentUser(): Promise<{ id: string; actor: ReturnType<typeof userActor> }> {
  g.visionUser ??= ensureDevUser(db());
  const id = await g.visionUser;
  return { id, actor: userActor(id) };
}
