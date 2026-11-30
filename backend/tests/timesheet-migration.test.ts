import { readFile } from "node:fs/promises";
import { expect, test } from "vitest";
import { prepareAdminFixture } from "./admin-fixture.js";

test("upgrade database lama mempertahankan seluruh tugas, tanggal, uraian dan status", async () => {
  // This database belongs exclusively to this test and is dropped by the fixture.
  const f = await prepareAdminFixture();
  try {
    const sql = await readFile(
      new URL(
        "../db/migrations/1795651200035_task_updates.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const [up, down] = sql.split("-- Down Migration");
    await f.db.query(down);
    const before = await f.db.query(
      "SELECT id,division_id,date::text,description,status,version FROM tasks ORDER BY id",
    );
    const auditBefore = await f.db.query(
      "SELECT id FROM audit_log WHERE record_table='tasks' ORDER BY id",
    );
    await f.db.query(up);
    const after = await f.db.query(
      "SELECT id,division_id,date::text,description,status,version FROM tasks ORDER BY id",
    );
    expect(after.rows).toEqual(before.rows);
    const imported = await f.db.query(
      "SELECT task_id AS id,division_id,date::text,description,status FROM task_updates WHERE kind='imported' ORDER BY task_id",
    );
    expect(imported.rows).toEqual(
      before.rows.map(({ version: _, ...row }) => row),
    );
    const transitions = await f.db.query(
      "SELECT count(*)::int AS total FROM audit_log WHERE record_table='tasks' AND action='UPDATE' AND old_row->>'status' IS DISTINCT FROM new_row->>'status'",
    );
    const migratedTransitions = await f.db.query(
      "SELECT count(*)::int AS total FROM task_updates WHERE kind='status'",
    );
    expect(migratedTransitions.rows[0].total).toBe(transitions.rows[0].total);
    expect(
      (
        await f.db.query(
          "SELECT id FROM audit_log WHERE record_table='tasks' ORDER BY id",
        )
      ).rows,
    ).toEqual(auditBefore.rows);
  } finally {
    await f.close();
  }
}, 30000);
