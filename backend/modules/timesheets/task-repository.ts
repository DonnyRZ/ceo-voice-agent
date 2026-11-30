import type { PoolClient } from "pg";
import { ApiError } from "../../http/api-error.js";
import { pageResult, pageWindow } from "../pagination.js";
import type { TaskEdit, TaskFilters, TaskInput } from "./task-schema.js";

export type Task = TaskInput & {
  id: string;
  projectName: string;
  picName: string;
  version: number;
  updatedAt: Date;
  latestUpdateDate: string | null;
  updateCount: number;
};
export interface WorkAuthor {
  id: string;
  name: string;
}

const taskSelect = `
  SELECT t.id,t.title,t.description,t.project_id AS "projectId",p.name AS "projectName",
    t.pic_id AS "picId",m.name AS "picName",t.status,t.version,t.updated_at AS "updatedAt",
    (SELECT to_char(max(u.date),'YYYY-MM-DD') FROM task_updates u WHERE u.task_id=t.id AND u.division_id=t.division_id) AS "latestUpdateDate",
    (SELECT count(*)::int FROM task_updates u WHERE u.task_id=t.id AND u.division_id=t.division_id) AS "updateCount"
  FROM tasks t JOIN projects p ON p.id=t.project_id AND p.division_id=t.division_id
  JOIN members m ON m.id=t.pic_id AND m.division_id=t.division_id
`;

export async function listTasks(
  db: PoolClient,
  divisionId: string,
  f: TaskFilters,
) {
  const args = [
    divisionId,
    f.projectId,
    f.picId,
    f.status,
    f.search,
    f.from,
    f.to,
  ];
  const where = `WHERE t.division_id=$1 AND ($2::uuid IS NULL OR t.project_id=$2)
    AND ($3::text IS NULL OR t.pic_id=$3) AND ($4::work_status IS NULL OR t.status=$4)
    AND (strpos(lower(t.title),lower($5))>0 OR strpos(lower(t.description),lower($5))>0)
    AND (($6::date IS NULL AND $7::date IS NULL) OR EXISTS (
      SELECT 1 FROM task_updates u WHERE u.task_id=t.id AND u.division_id=t.division_id
        AND ($6::date IS NULL OR u.date >= $6) AND ($7::date IS NULL OR u.date <= $7)))`;
  const {
    rows: [count],
  } = await db.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM tasks t ${where}`,
    args,
  );
  const window = pageWindow(count.total, f);
  const { rows } = await db.query<Task>(
    `${taskSelect} ${where}
    ORDER BY t.updated_at DESC,t.id LIMIT $8 OFFSET $9`,
    [...args, window.pageSize, window.offset],
  );
  return pageResult(rows, window);
}

export async function taskCounts(db: PoolClient, divisionId: string) {
  const {
    rows: [counts],
  } = await db.query(
    `
    SELECT count(*)::int AS total,count(*) FILTER(WHERE status='pending')::int AS pending,
      count(*) FILTER(WHERE status='on_progress')::int AS on_progress,
      count(*) FILTER(WHERE status='done')::int AS done FROM tasks WHERE division_id=$1
  `,
    [divisionId],
  );
  return counts as {
    total: number;
    pending: number;
    on_progress: number;
    done: number;
  };
}

export async function findTask(db: PoolClient, divisionId: string, id: string) {
  const {
    rows: [task],
  } = await db.query<Task>(`${taskSelect} WHERE t.division_id=$1 AND t.id=$2`, [
    divisionId,
    id,
  ]);
  return task;
}

async function validateAssignment(
  db: PoolClient,
  divisionId: string,
  input: TaskInput,
  taskId?: string,
) {
  const {
    rows: [assignment],
  } = await db.query<{ project: boolean; pic: boolean }>(
    `
    SELECT EXISTS(SELECT 1 FROM projects WHERE division_id=$1 AND id=$2) AS project,
      (app_private.is_active_member($1,$3) OR EXISTS(
        SELECT 1 FROM tasks WHERE division_id=$1 AND id=$4 AND pic_id=$3)) AS pic
  `,
    [divisionId, input.projectId, input.picId, taskId ?? null],
  );
  const fields: Record<string, string> = {};
  if (!assignment.project)
    fields.projectId = "Pilih proyek yang tersedia di divisi Anda.";
  if (!assignment.pic) fields.picId = "Pilih PIC dari divisi Anda.";
  if (Object.keys(fields).length)
    throw new ApiError(400, "Periksa kembali isian Anda.", fields);
}

export async function insertTask(
  db: PoolClient,
  divisionId: string,
  input: TaskInput,
) {
  await validateAssignment(db, divisionId, input);
  const {
    rows: [row],
  } = await db.query<{ id: string }>(
    `
    INSERT INTO tasks(division_id,title,description,project_id,pic_id,status)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id
  `,
    [
      divisionId,
      input.title,
      input.description,
      input.projectId,
      input.picId,
      input.status,
    ],
  );
  return findTask(db, divisionId, row.id);
}

const labels = { pending: "Pending", on_progress: "On Progress", done: "Done" };
export async function updateTask(
  db: PoolClient,
  divisionId: string,
  id: string,
  input: TaskEdit,
  author: WorkAuthor,
) {
  await validateAssignment(
    db,
    divisionId,
    { ...input, description: input.description ?? "" },
    id,
  );
  const {
    rows: [before],
  } = await db.query<{ status: keyof typeof labels }>(
    `
    SELECT status FROM tasks WHERE division_id=$1 AND id=$2 AND version=$3 FOR UPDATE
  `,
    [divisionId, id, input.version],
  );
  if (!before) return undefined;
  const changed = before.status !== input.status;
  if (changed)
    await db.query(
      `
    INSERT INTO task_updates(division_id,task_id,date,description,status,author_id,author_name,kind)
    VALUES($1,$2,(now() AT TIME ZONE 'Asia/Jakarta')::date,$3,$4,$5,$6,'status')
  `,
      [
        divisionId,
        id,
        `Status tugas diubah dari ${labels[before.status]} menjadi ${labels[input.status]}.`,
        input.status,
        author.id,
        author.name,
      ],
    );
  await db.query(
    `
    UPDATE tasks SET title=$3,description=coalesce($4,description),project_id=$5,pic_id=$6,status=$7,
      date=CASE WHEN $8 THEN (SELECT max(date) FROM task_updates WHERE division_id=$1 AND task_id=$2) ELSE date END,
      version=version+1,updated_at=clock_timestamp() WHERE division_id=$1 AND id=$2
  `,
    [
      divisionId,
      id,
      input.title,
      input.description ?? null,
      input.projectId,
      input.picId,
      input.status,
      changed,
    ],
  );
  return findTask(db, divisionId, id);
}
