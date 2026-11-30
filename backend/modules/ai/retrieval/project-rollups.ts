import type { CeoRequest } from './request-types.js';
import type { CeoProjectRollup, RetrievalDatabase } from './schema.js';
import { currentTasks, historicalTasks } from './task-sql.js';

const projectsNow = `SELECT project.id, project.name, project.division_id
  FROM public.projects project`;
const projectsThen = `SELECT project.id, snapshot.title AS name, snapshot.division_id
  FROM public.projects project
  JOIN LATERAL public.ceo_work_status_as_of('project', project.id, $7::timestamptz) snapshot ON true`;

// Aggregate tasks before sampling projects: a large project's tasks must never
// crowd smaller projects out of a division/company overview.
export async function readProjectRollups(db: RetrievalDatabase, request: CeoRequest) {
  const { rows: [result] } = await db.query<{ total: number; projects: CeoProjectRollup[] }>(`
    WITH selected_tasks AS MATERIALIZED (${request.asOf ? historicalTasks : currentTasks}),
    visible_projects AS (${request.asOf ? projectsThen : projectsNow}), project_rollups AS MATERIALIZED (
      SELECT project.id::text, project.name, division.id::text AS "divisionId", division.name AS "divisionName",
        json_build_object(
          'pending', count(task.id) FILTER (WHERE task.status = 'pending')::int,
          'on_progress', count(task.id) FILTER (WHERE task.status = 'on_progress')::int,
          'done', count(task.id) FILTER (WHERE task.status = 'done')::int,
          'total', count(task.id)::int
        ) AS counts
      FROM visible_projects project
      JOIN public.divisions division ON division.id = project.division_id
      LEFT JOIN selected_tasks task ON task."projectId" = project.id::text AND task."divisionId" = division.id::text
      WHERE ($1::uuid IS NULL OR division.id = $1)
      GROUP BY project.id, project.name, division.id, division.name
      HAVING count(task.id) > 0 OR ($4::date IS NULL AND $5::date IS NULL AND $6::work_status[] IS NULL)
    )
    SELECT (SELECT count(*)::int FROM project_rollups) AS total,
      (SELECT coalesce(json_agg(sample ORDER BY name, id), '[]'::json) FROM (
        SELECT * FROM project_rollups ORDER BY name, id LIMIT 12
      ) sample) AS projects`, [
    request.division?.id ?? request.entityDivisionId ?? (request.entity?.kind === 'division' ? request.entity.id : null),
    null, null, request.period?.from ?? null, request.period?.to ?? null, request.statuses ?? null, request.asOf ?? null,
  ]);
  return result;
}
