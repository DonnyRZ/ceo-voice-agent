import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../../shared/api";
import { useSessionUser } from "../../shared/session";
import type { Member, Project, Status, Task } from "../../shared/types";
import { statusLabels } from "../../shared/ui";
import { invalidateWork, projectPath, taskPath } from "./data";
import { SaveActions, WorkField, WorkHeading, WorkState } from "./ui";

export function TaskFormPage() {
  const { taskId, projectId: parentId } = useParams(),
    user = useSessionUser();
  const task = useQuery({
    queryKey: ["task-form", taskId],
    queryFn: () => api<Task>("/api/tasks/" + taskId),
    enabled: !!taskId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const projectId = taskId ? task.data?.projectId : parentId;
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => api<Project>("/api/projects/" + projectId),
    enabled: !!projectId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const members = useQuery({
    queryKey: ["members"],
    queryFn: () => api<Member[]>("/api/members"),
  });
  const failed = [project, members, ...(taskId ? [task] : [])].find(
    (q) => q.isError,
  );
  if (failed)
    return (
      <section className="work-page">
        <WorkHeading
          title={taskId ? "Edit Tugas" : "Tambah Tugas"}
          back="/timesheet"
        />
        <WorkState
          error="Formulir belum dapat dimuat."
          retry={() => void failed.refetch()}
        />
      </section>
    );
  if (!project.data || !members.data || (taskId && !task.data))
    return (
      <section className="work-page">
        <WorkHeading
          title={taskId ? "Edit Tugas" : "Tambah Tugas"}
          back="/timesheet"
        />
        <WorkState pending />
      </section>
    );
  const choices = [...members.data];
  if (task.data && !choices.some((m) => m.id === task.data.picId))
    choices.push({
      id: task.data.picId,
      name: task.data.picName + " (PIC tercatat)",
    });
  return (
    <section className="work-page">
      <WorkHeading
        title={taskId ? "Edit Tugas" : "Tambah Tugas"}
        back={taskId ? taskPath(taskId) : projectPath(project.data.id)}
        backLabel={taskId ? "Detail tugas" : "Detail proyek"}
      />
      <div className="work-banner">
        <h2>{project.data.name}</h2>
        <p>Divisi {user.divisionName}</p>
      </div>
      <TaskForm
        key={taskId ? task.data?.version : "new"}
        task={task.data}
        project={project.data}
        members={choices}
        reloading={task.isFetching}
        reload={() => void task.refetch()}
      />
    </section>
  );
}
function TaskForm({
  task,
  project,
  members,
  reload,
  reloading,
}: {
  task?: Task;
  project: Project;
  members: Member[];
  reload: () => void;
  reloading: boolean;
}) {
  const [title, setTitle] = useState(task?.title ?? ""),
    [description, setDescription] = useState(task?.description ?? "");
  const [picId, setPic] = useState(task?.picId ?? ""),
    [status, setStatus] = useState<Status>(task?.status ?? "pending");
  const navigate = useNavigate(),
    client = useQueryClient(),
    submitting = useRef(false);
  const save = useMutation({
    mutationFn: () =>
      api<Task>(task ? "/api/tasks/" + task.id : "/api/tasks", {
        method: task ? "PATCH" : "POST",
        body: JSON.stringify({
          title,
          description,
          picId,
          status,
          projectId: project.id,
          ...(task ? { version: task.version } : {}),
        }),
      }),
    onSuccess: async (saved) => {
      await invalidateWork(client);
      navigate(taskPath(saved.id));
    },
  });
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  return (
    <form
      className="work-panel work-form"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        try {
          await save.mutateAsync();
        } catch {
        } finally {
          submitting.current = false;
        }
      }}
    >
      <fieldset disabled={save.isPending}>
        <WorkField label="Nama tugas" error={fields.title}>
          <input
            aria-required="true"
            aria-invalid={!!fields.title}
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </WorkField>
        <WorkField label="Deskripsi (opsional)" error={fields.description}>
          <textarea
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </WorkField>
        <div className="work-form-columns">
          <WorkField label="PIC" error={fields.picId}>
            <select
              aria-required="true"
              value={picId}
              onChange={(e) => setPic(e.target.value)}
            >
              <option value="">Pilih anggota divisi</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </WorkField>
          <WorkField
            label={task ? "Status tugas" : "Status awal"}
            error={fields.status}
          >
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as Status)}
            >
              {Object.entries(statusLabels).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </WorkField>
        </div>
      </fieldset>
      <p className="work-help">
        {task
          ? "Perubahan disimpan pada tugas yang sama. Riwayat pekerjaan tetap tersimpan."
          : "Perkembangan bertanggal dicatat setelah tugas dibuat."}
      </p>
      {save.isError && (
        <div className="work-error" role="alert">
          <strong>Tugas belum tersimpan</strong>
          <p>{save.error.message}</p>
          {save.error instanceof ApiError && save.error.status === 409 && (
            <button
              type="button"
              className="ui-button work-outline"
              disabled={reloading}
              aria-busy={reloading}
              onClick={reload}
            >
              {reloading && <span className="ui-spinner" aria-hidden="true" />}
              Muat data terbaru
            </button>
          )}
        </div>
      )}
      <SaveActions
        pending={save.isPending}
        label={task ? "Simpan perubahan" : "Simpan tugas"}
        back={task ? taskPath(task.id) : projectPath(project.id)}
      />
    </form>
  );
}
