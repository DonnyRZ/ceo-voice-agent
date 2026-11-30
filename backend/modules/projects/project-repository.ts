import type { PoolClient } from "pg";
import type { WorkStatus } from "../work-status.js";
import { pageResult, pageWindow } from "../pagination.js";
import type {
  ProjectEdit,
  ProjectFilters,
  ProjectInput,
} from "./project-schema.js";

export interface Project {
  id: string;
  name: string;
  description: string;
  status: WorkStatus;
  version: number;
  updatedAt: Date;
  taskCount: number;
  doneCount: number;
  pendingCount: number;
  onProgressCount: number;
  latestUpdate: { date: string; description: string; taskTitle: string } | null;
}

const projectSelect = `
  SELECT p.id, p.name, p.description, p.status, p.version, p.updated_at AS "updatedAt",
    counts.total AS "taskCount", counts.done AS "doneCount",
    counts.pending AS "pendingCount", counts.progress AS "onProgressCount",
    recent.update AS "latestUpdate"
  FROM projects p
  CROSS JOIN LATERAL (
    SELECT count(*)::int AS total, count(*) FILTER (WHERE t.status='done')::int AS done,
      count(*) FILTER (WHERE t.status='pending')::int AS pending,
      count(*) FILTER (WHERE t.status='on_progress')::int AS progress
    FROM tasks t WHERE t.division_id=p.division_id AND t.project_id=p.id
  ) counts
  LEFT JOIN LATERAL (
    SELECT jsonb_build_object('date',to_char(u.date,'YYYY-MM-DD'),
      'description',u.description,'taskTitle',t.title) AS update, u.created_at
    FROM task_updates u JOIN tasks t ON t.id=u.task_id AND t.division_id=u.division_id
    WHERE t.project_id=p.id AND t.division_id=p.division_id
    ORDER BY u.date DESC,u.created_at DESC,u.id LIMIT 1
  ) recent ON true
`;

export async function listProjects(
  db: PoolClient,
  divisionId: string,
  filters: ProjectFilters,
) {
  const values = [divisionId, filters.search];
  const where =
    "WHERE p.division_id=$1 AND (strpos(lower(p.name),lower($2))>0 OR strpos(lower(p.description),lower($2))>0)";
  const {
    rows: [count],
  } = await db.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM projects p ${where}`,
    values,
  );
  const window = pageWindow(count.total, filters);
  const order =
    filters.sort === "recent"
      ? "greatest(p.updated_at,recent.created_at) DESC,p.id"
      : "lower(p.name),p.id";
  const { rows } = await db.query<Project>(
    `${projectSelect} ${where} ORDER BY ${order} LIMIT $3 OFFSET $4`,
    [...values, window.pageSize, window.offset],
  );
  return pageResult(rows, window);
}

export async function findProject(
  db: PoolClient,
  divisionId: string,
  id: string,
) {
  const {
    rows: [project],
  } = await db.query<Project>(
    `${projectSelect} WHERE p.division_id=$1 AND p.id=$2`,
    [divisionId, id],
  );
  return project;
}

export async function insertProject(
  db: PoolClient,
  divisionId: string,
  input: ProjectInput,
) {
  const {
    rows: [project],
  } = await db.query<{ id: string }>(
    `
    INSERT INTO projects(division_id,name,description) VALUES($1,$2,$3) RETURNING id
  `,
    [divisionId, input.name, input.description],
  );
  return findProject(db, divisionId, project.id);
}

export async function updateProject(
  db: PoolClient,
  divisionId: string,
  id: string,
  input: ProjectEdit,
) {
  const result = await db.query(
    `
    UPDATE projects SET name=$3,description=coalesce($4,description),
      version=version+1,updated_at=clock_timestamp()
    WHERE division_id=$1 AND id=$2 AND version=$5
  `,
    [divisionId, id, input.name, input.description ?? null, input.version],
  );
  return result.rowCount ? findProject(db, divisionId, id) : undefined;
}
