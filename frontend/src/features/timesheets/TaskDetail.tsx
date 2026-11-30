import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, Plus } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api, ApiError } from "../../shared/api";
import type { Task } from "../../shared/types";
import { StatusBadge } from "../../shared/ui";
import { projectPath, taskPath } from "./data";
import { TaskUpdates } from "./TaskUpdates";
import { EditTaskIcon, WorkHeading, WorkState } from "./ui";

export function TaskDetail() {
  const { taskId = "" } = useParams();
  const task = useQuery({
    queryKey: ["task", taskId],
    queryFn: ({ signal }) => api<Task>("/api/tasks/" + taskId, { signal }),
  });
  if (task.isPending)
    return (
      <section className="work-page">
        <WorkHeading title="Detail Tugas" back="/timesheet" />
        <WorkState pending />
      </section>
    );
  if (task.isError)
    return (
      <section className="work-page">
        <WorkHeading title="Detail Tugas" back="/timesheet" />{" "}
        <WorkState
          error={
            task.error instanceof ApiError && task.error.status === 404
              ? "Tugas tidak ditemukan."
              : "Detail tugas belum dapat dimuat."
          }
          retry={() => void task.refetch()}
        />
      </section>
    );
  const t = task.data;
  return (
    <section className="work-page">
      <WorkHeading
        title="Detail Tugas"
        back={projectPath(t.projectId)}
        backLabel="Detail proyek"
      />
      <section className="work-panel work-task-summary">
        <div className="work-task-summary-main">
          <span className="work-tile">
            <ClipboardCheck aria-hidden="true" />
          </span>
          <div>
            <div className="work-task-summary-heading">
              <h2>{t.title}</h2>
              <div className="work-task-summary-status">
                <StatusBadge status={t.status} />
                <EditTaskIcon id={t.id} title={t.title} />
              </div>
            </div>
            <p>PIC: {t.picName}</p>
            <p>
              Proyek: <Link to={projectPath(t.projectId)}>{t.projectName}</Link>
            </p>
            {t.description && <p>{t.description}</p>}
          </div>
        </div>
        <Link className="ui-button" to={taskPath(t.id) + "/updates/new"}>
          <Plus aria-hidden="true" />
          Tambah update
        </Link>
      </section>
      <TaskUpdates taskId={t.id} />
    </section>
  );
}
