import type { CeoRequest } from './request-types.js';
import type { CeoWorkUpdate, RetrievalDatabase } from './schema.js';
import { timestamp } from './task-sql.js';

const currentTasks = `SELECT task.id, task.title, task.project_id, task.division_id, task.status
  FROM public.tasks task`;
const historicalTasks = `SELECT task.id, snapshot.title, snapshot.project_id, snapshot.division_id, snapshot.status
  FROM public.tasks task
  JOIN LATERAL public.ceo_work_status_as_of('task', task.id, $7::timestamptz) snapshot ON true`;

export async function readWorkUpdates(db: RetrievalDatabase, request: CeoRequest) {
  const entity = request.entity;
  if (!entity || entity.kind === 'division') return { total: 0, updates: [] as CeoWorkUpdate[] };
  const projectId = entity.kind === 'project' ? entity.id : request.parentProjectId ?? entity.projectId ?? null;
  const project = request.asOf
    ? `JOIN LATERAL public.ceo_work_status_as_of('project', task.project_id, $7::timestamptz) project ON true`
    : 'JOIN public.projects project ON project.id = task.project_id AND project.division_id = task.division_id';
  const projectName = request.asOf ? 'project.title' : 'project.name';
  const { rows: [result] } = await db.query<{ total: number; updates: CeoWorkUpdate[] }>(`
    WITH scoped_tasks AS (${request.asOf ? historicalTasks : currentTasks}), selected_updates AS MATERIALIZED (
      SELECT activity.id::text, task.id::text AS "taskId", task.title AS "taskTitle",
        task.project_id::text AS "projectId", ${projectName} AS "projectName",
        division.id::text AS "divisionId", division.name AS "divisionName",
        to_char(activity.date, 'YYYY-MM-DD') AS "workDate", activity.description,
        activity.author_name AS "authorName", activity.created_at AS "recordedAt",
        activity.kind, activity.status AS "statusAtUpdate"
      FROM public.task_updates activity
      JOIN scoped_tasks task ON task.id = activity.task_id AND task.division_id = activity.division_id
      JOIN public.divisions division ON division.id = task.division_id
      ${project}
      WHERE ($1::uuid IS NULL OR task.division_id = $1)
        AND ($2::uuid IS NULL OR task.project_id = $2)
        AND ($3::uuid IS NULL OR task.id = $3)
        AND ($4::date IS NULL OR activity.date >= $4)
        AND ($5::date IS NULL OR activity.date <= $5)
        AND ($6::work_status[] IS NULL OR task.status = ANY($6))
        AND ($7::timestamptz IS NULL OR activity.created_at <= $7)
        AND activity.kind <> 'status' AND btrim(activity.description) <> ''
    )
    SELECT (SELECT count(*)::int FROM selected_updates) AS total,
      (SELECT coalesce(json_agg(sample ORDER BY "workDate", "recordedAt", id), '[]'::json) FROM (
        SELECT * FROM selected_updates ORDER BY "workDate" DESC, "recordedAt" DESC, id DESC LIMIT $8
      ) sample) AS updates`, [
    request.division?.id ?? request.entityDivisionId ?? null, projectId, entity.kind === 'task' ? entity.id : null,
    request.period?.from ?? null, request.period?.to ?? null, request.statuses ?? null, request.asOf ?? null,
    request.latestUpdate ? 1 : 12,
  ]);
  return { total: result.total, updates: result.updates.map((row) => ({ ...row, recordedAt: timestamp(row.recordedAt) })) };
}
