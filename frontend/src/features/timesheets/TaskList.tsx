import { CalendarDays, ClipboardCheck, UserRound } from "lucide-react";
import { Link } from "react-router-dom";
import type { PageResult, Task } from "../../shared/types";
import { StatusBadge } from "../../shared/ui";
import { taskPath, workDay } from "./data";
import { EditTaskIcon, Pagination, WorkEmpty } from "./ui";

export function TaskList({
  data,
  onPage,
  projectId,
  filtered = false,
}: {
  data: PageResult<Task>;
  onPage: (p: number) => void;
  projectId: string;
  filtered?: boolean;
}) {
  function date(t: Task) {
    return t.latestUpdateDate
      ? workDay(t.latestUpdateDate)
      : "Belum ada update";
  }
  function actions(t: Task) {
    return (
      <div className="work-row-actions">
        <Link className="ui-button work-outline" to={taskPath(t.id)}>
          Buka tugas
        </Link>
        <EditTaskIcon id={t.id} title={t.title} />
      </div>
    );
  }
  return (
    <>
      {!data.items.length ? (
        <WorkEmpty
          title={filtered ? "Tugas tidak ditemukan" : "Belum ada tugas"}
        >
          {filtered
            ? "Coba kata pencarian atau status lain."
            : "Tambahkan tugas pertama untuk proyek ini."}
          {!filtered && (
            <Link
              className="ui-button"
              to={`/timesheet/projects/${projectId}/tasks/new`}
            >
              Tambah tugas pertama
            </Link>
          )}
        </WorkEmpty>
      ) : (
        <>
          <table
            className="work-table work-task-table"
            aria-label="Daftar tugas"
          >
            <thead>
              <tr>
                <th>Tugas</th>
                <th>PIC</th>
                <th>Status</th>
                <th>Update terakhir</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((t) => (
                <tr key={t.id}>
                  <td>
                    <strong>{t.title}</strong>
                  </td>
                  <td>{t.picName}</td>
                  <td>
                    <StatusBadge status={t.status} />
                  </td>
                  <td>{date(t)}</td>
                  <td>{actions(t)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="work-task-cards">
            {data.items.map((t) => (
              <li className="work-panel" key={t.id}>
                <div className="work-task-card-top">
                  <span className="work-tile">
                    <ClipboardCheck aria-hidden="true" />
                  </span>
                  <div className="work-task-card-name">
                    <h3>{t.title}</h3>
                    <p>
                      <UserRound aria-hidden="true" />
                      {t.picName}
                    </p>
                  </div>
                  <StatusBadge status={t.status} />
                </div>
                <p className="work-task-card-date">
                  <CalendarDays aria-hidden="true" />
                  {date(t)}
                </p>
                {actions(t)}
              </li>
            ))}
          </ul>
        </>
      )}
      <Pagination data={data} onPage={onPage} />
    </>
  );
}
