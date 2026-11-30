import type { PoolClient } from "pg";

// Read-only audit evidence used by the administrative reports, not the member work-update UI.
export async function taskHistory(db: PoolClient, id: string) {
  const { rows } = await db.query(
    `
    SELECT id, changed_at AS "changedAt", previous_status AS "previousStatus",
      status, actor_name AS "actorName" FROM task_status_history($1)
    ORDER BY changed_at DESC,id::bigint DESC
  `,
    [id],
  );
  return rows;
}
