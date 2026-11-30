import type { PoolClient } from "pg";
import { ApiError } from "../../http/api-error.js";
import { pageResult, pageWindow, type PageRequest } from "../pagination.js";
import { findTask, type WorkAuthor } from "./task-repository.js";
import type { UpdateInput } from "./task-schema.js";

export interface TaskUpdate {
  id: string;
  date: string;
  description: string;
  status: string;
  authorId: string | null;
  authorName: string;
  kind: "work" | "status" | "imported";
  createdAt: Date;
}
const fields = `id,to_char(date,'YYYY-MM-DD') AS date,description,status,author_id AS "authorId",
  author_name AS "authorName",kind,created_at AS "createdAt"`;
export async function listUpdates(
  db: PoolClient,
  divisionId: string,
  taskId: string,
  f: PageRequest & { search: string },
) {
  const args = [divisionId, taskId, f.search];
  const where =
    "WHERE division_id=$1 AND task_id=$2 AND strpos(lower(description),lower($3))>0";
  const {
    rows: [count],
  } = await db.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM task_updates ${where}`,
    args,
  );
  const window = pageWindow(count.total, f);
  const { rows } = await db.query<TaskUpdate>(
    `SELECT ${fields} FROM task_updates ${where}
    ORDER BY date DESC,created_at DESC,id LIMIT $4 OFFSET $5`,
    [...args, window.pageSize, window.offset],
  );
  return pageResult(rows, window);
}

export async function insertUpdate(
  db: PoolClient,
  divisionId: string,
  taskId: string,
  input: UpdateInput,
  author: WorkAuthor,
) {
  const {
    rows: [task],
  } = await db.query<{ version: number }>(
    "SELECT version FROM tasks WHERE division_id=$1 AND id=$2 FOR UPDATE",
    [divisionId, taskId],
  );
  if (!task) throw new ApiError(404, "Tugas tidak ditemukan.");
  const {
    rows: [existing],
  } = await db.query<TaskUpdate>(
    `SELECT ${fields} FROM task_updates
    WHERE division_id=$1 AND task_id=$2 AND request_id=$3`,
    [divisionId, taskId, input.requestId],
  );
  if (existing) {
    if (
      existing.date !== input.date ||
      existing.description !== input.description ||
      existing.status !== input.status ||
      existing.authorId !== author.id
    )
      throw new ApiError(
        409,
        "Permintaan ini sudah tersimpan dengan isian berbeda. Periksa rincian tugas.",
      );
    return { update: existing, task: await findTask(db, divisionId, taskId) };
  }
  if (task.version !== input.version)
    throw new ApiError(
      409,
      "Tugas sudah diperbarui pengguna lain. Muat data terbaru sebelum menyimpan.",
      undefined,
      await findTask(db, divisionId, taskId),
    );
  const {
    rows: [update],
  } = await db.query<TaskUpdate>(
    `
    INSERT INTO task_updates(division_id,task_id,date,description,status,author_id,author_name,request_id)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ${fields}
  `,
    [
      divisionId,
      taskId,
      input.date,
      input.description,
      input.status,
      author.id,
      author.name,
      input.requestId,
    ],
  );
  await db.query(
    `
    UPDATE tasks SET status=$3,version=version+1,updated_at=clock_timestamp(),
      date=(SELECT max(date) FROM task_updates WHERE division_id=$1 AND task_id=$2)
    WHERE division_id=$1 AND id=$2
  `,
    [divisionId, taskId, input.status],
  );
  return { update, task: await findTask(db, divisionId, taskId) };
}
