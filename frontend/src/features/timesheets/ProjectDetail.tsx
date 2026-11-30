import { useQuery } from "@tanstack/react-query";
import { Layers, Pencil, Plus, Search } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../../shared/api";
import type { PageResult, Project, Task } from "../../shared/types";
import { projectPath, useWorkFilters, workQuery } from "./data";
import { TaskList } from "./TaskList";
import { WorkHeading, WorkState } from "./ui";
import { statusLabels } from "../../shared/ui";

export function ProjectDetail() {
  const { projectId = "" } = useParams(),
    f = useWorkFilters();
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: ({ signal }) =>
      api<Project>("/api/projects/" + projectId, { signal }),
  });
  const tasks = useQuery({
    queryKey: ["tasks", projectId, f.page, f.search, f.status],
    queryFn: ({ signal }) =>
      api<PageResult<Task>>(
        "/api/tasks?" +
          workQuery({
            projectId,
            page: f.page,
            search: f.search,
            status: f.status,
          }),
        { signal },
      ),
  });
  if (project.isPending)
    return (
      <section className="work-page">
        <WorkHeading title="Detail Proyek" back="/timesheet" />
        <WorkState pending />
      </section>
    );
  if (project.isError)
    return (
      <section className="work-page">
        <WorkHeading title="Detail Proyek" back="/timesheet" />{" "}
        <WorkState
          error={
            project.error instanceof ApiError && project.error.status === 404
              ? "Proyek tidak ditemukan."
              : "Detail proyek belum dapat dimuat."
          }
          retry={() => void project.refetch()}
        />
      </section>
    );
  const p = project.data;
  return (
    <section className="work-page">
      <WorkHeading title="Detail Proyek" back="/timesheet" />
      <section className="work-banner">
        <div className="work-banner-title">
          <span className="work-tile">
            <Layers aria-hidden="true" />
          </span>
          <div>
            <h2>{p.name}</h2>
            <p>{p.description}</p>
          </div>
          <Link
            className="work-icon-button"
            to={projectPath(p.id) + "/edit"}
            aria-label="Edit proyek"
          >
            <Pencil aria-hidden="true" />
          </Link>
        </div>
        <strong>
          {p.doneCount} dari {p.taskCount} tugas selesai
        </strong>
        <progress
          className="work-progress"
          max={Math.max(1, p.taskCount)}
          value={p.doneCount}
          aria-label="Tugas selesai"
        />
      </section>
      <section className="work-panel work-collection-panel">
        <div className="work-toolbar">
          <Link className="ui-button" to={projectPath(p.id) + "/tasks/new"}>
            <Plus aria-hidden="true" />
            Tambah tugas
          </Link>
          <label className="work-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              aria-label="Cari tugas"
              placeholder="Cari tugas"
              value={f.search}
              maxLength={120}
              onChange={(e) => f.setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter status tugas"
            value={f.status}
            onChange={(e) => f.setStatus(e.target.value)}
          >
            <option value="">Semua status</option>
            {Object.entries(statusLabels).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </div>
        <h2>Daftar tugas</h2>
        {tasks.isPending ? (
          <WorkState pending />
        ) : tasks.isError ? (
          <WorkState
            error="Tugas belum dapat dimuat."
            retry={() => void tasks.refetch()}
          />
        ) : (
          <TaskList
            filtered={!!(f.search || f.status)}
            data={tasks.data}
            onPage={f.setPage}
            projectId={p.id}
          />
        )}
      </section>
    </section>
  );
}
