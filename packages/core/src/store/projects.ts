import type { Db } from "../db/pool";

/** D20: one built-in development user until sign-in is chosen. Ownership is real from day one (D15). */
export const DEV_USER_NAME = "Local developer";

export async function ensureDevUser(db: Db): Promise<string> {
  const found = await db.query<{ id: string }>(`SELECT id FROM users WHERE display_name = $1 ORDER BY created_at LIMIT 1`, [
    DEV_USER_NAME,
  ]);
  if (found.rows[0]) return found.rows[0].id;
  const { rows } = await db.query<{ id: string }>(`INSERT INTO users(display_name) VALUES ($1) RETURNING id`, [DEV_USER_NAME]);
  return rows[0]!.id;
}

export async function createProject(db: Db, ownerId: string, title: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(`INSERT INTO projects(owner_id, title) VALUES ($1, $2) RETURNING id`, [
    ownerId,
    title,
  ]);
  return rows[0]!.id;
}

/** D15: deleting a project removes all of its content (cascades through every project table). */
export async function deleteProject(db: Db, projectId: string): Promise<void> {
  await db.query(`DELETE FROM projects WHERE id = $1`, [projectId]);
}
