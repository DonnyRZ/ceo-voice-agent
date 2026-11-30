import { ArrowRight, CalendarDays, Layers } from "lucide-react";
import { Link } from "react-router-dom";
import type { PageResult, Project } from "../../shared/types";
import { StatusBadge } from "../../shared/ui";
import { projectPath, workDay } from "./data";
import { Pagination, WorkEmpty } from "./ui";

export function ProjectCollection({
  data,
  onPage,
  emptyTitle = "Belum ada proyek",
  showStatuses = false,
  filtered = false,
}: {
  data: PageResult<Project>;
  onPage: (page: number) => void;
  emptyTitle?: string;
  showStatuses?: boolean;
  filtered?: boolean;
}) {
  function latest(p: Project) {
    return p.latestUpdate ? (
      <>
        <time dateTime={p.latestUpdate.date}>
          {workDay(p.latestUpdate.date)}
        </time>
        <span>
          {p.latestUpdate.taskTitle} —{" "}
          {p.latestUpdate.description || "Catatan pekerjaan"}
        </span>
      </>
    ) : (
      <span>Belum ada update</span>
    );
  }
  return (
    <div className="work-collection">
      {!data.items.length ? (
        <WorkEmpty title={emptyTitle}>
          {filtered
            ? "Coba kata pencarian lain."
            : "Buat proyek pertama untuk mulai mencatat tugas dan perkembangan pekerjaan."}
          {!filtered && (
            <Link className="ui-button" to="/timesheet/projects/new">
              Tambah proyek pertama
            </Link>
          )}
        </WorkEmpty>
      ) : (
        <>
          <table
            className="work-table work-project-table"
            aria-label="Ringkasan proyek"
          >
            <thead>
              <tr>
                <th>Proyek</th>
                <th>Tugas selesai</th>
                <th>Update terakhir</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                  </td>
                  <td>
                    <span>
                      {p.doneCount} dari {p.taskCount} tugas selesai
                    </span>
                    <progress
                      className="work-progress"
                      max={Math.max(1, p.taskCount)}
                      value={p.doneCount}
                      aria-label={`Tugas selesai ${p.name}`}
                    />
                  </td>
                  <td>
                    <div className="work-latest">{latest(p)}</div>
                  </td>
                  <td>
                    <Link
                      className="ui-button work-outline"
                      to={projectPath(p.id)}
                    >
                      Lihat tugas
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="work-project-cards">
            {data.items.map((p) => (
              <li className="work-panel" key={p.id}>
                <div className="work-project-title">
                  <span className="work-tile">
                    <Layers aria-hidden="true" />
                  </span>
                  <div>
                    <h3>{p.name}</h3>
                    <p>
                      {p.doneCount} dari {p.taskCount} tugas selesai
                    </p>
                  </div>
                </div>
                {showStatuses && (
                  <div className="work-project-counts">
                    {(["done", "on_progress", "pending"] as const).map(
                      (status, i) => (
                        <div key={status}>
                          <strong>
                            {
                              [p.doneCount, p.onProgressCount, p.pendingCount][
                                i
                              ]
                            }
                          </strong>
                          <StatusBadge status={status} />
                        </div>
                      ),
                    )}
                  </div>
                )}
                <div className="work-latest-mobile">
                  <CalendarDays aria-hidden="true" />
                  <div>
                    <small>Update terakhir</small>
                    <div className="work-latest">{latest(p)}</div>
                  </div>
                </div>
                <Link
                  className="ui-button work-project-open"
                  to={projectPath(p.id)}
                >
                  Lihat tugas
                  <ArrowRight aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <Pagination data={data} onPage={onPage} />
    </div>
  );
}
