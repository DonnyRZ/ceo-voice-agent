import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../../shared/api";
import { useSessionUser } from "../../shared/session";
import type { Status, Task } from "../../shared/types";
import { StatusBadge, statusLabels } from "../../shared/ui";
import { invalidateWork, taskPath, today } from "./data";
import { SaveActions, WorkField, WorkHeading, WorkState } from "./ui";

export function UpdateFormPage() {
  const { taskId = "" } = useParams(),
    user = useSessionUser();
  const task = useQuery({
    queryKey: ["task-form", taskId],
    queryFn: () => api<Task>("/api/tasks/" + taskId),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  if (task.isPending)
    return (
      <section className="work-page">
        <WorkHeading title="Tambah Update" back="/timesheet" />
        <WorkState pending />
      </section>
    );
  if (task.isError)
    return (
      <section className="work-page">
        <WorkHeading title="Tambah Update" back="/timesheet" />{" "}
        <WorkState
          error="Formulir belum dapat dimuat."
          retry={() => void task.refetch()}
        />
      </section>
    );
  const t = task.data;
  return (
    <section className="work-page">
      <WorkHeading
        title="Tambah Update"
        back={taskPath(t.id)}
        backLabel={t.title}
      />
      <section className="work-panel work-update-context">
        <p>Proyek</p>
        <h2>{t.projectName}</h2>
        <p>
          Tugas: <strong>{t.title}</strong>
        </p>
        <div>
          <span>PIC: {t.picName}</span>
          <span>
            Status tugas saat ini: <StatusBadge status={t.status} />
          </span>
        </div>
      </section>
      <UpdateForm
        key={t.version}
        task={t}
        author={user.name}
        reloading={task.isFetching}
        reload={() => void task.refetch()}
      />
    </section>
  );
}
function UpdateForm({
  task,
  author,
  reload,
  reloading,
}: {
  task: Task;
  author: string;
  reload: () => void;
  reloading: boolean;
}) {
  const [date, setDate] = useState(today),
    [description, setDescription] = useState(""),
    [status, setStatus] = useState<Status>(task.status);
  const requestId = useRef(crypto.randomUUID()),
    submitting = useRef(false),
    client = useQueryClient(),
    navigate = useNavigate();
  const save = useMutation({
    mutationFn: () =>
      api("/api/tasks/" + task.id + "/updates", {
        method: "POST",
        body: JSON.stringify({
          date,
          description,
          status,
          version: task.version,
          requestId: requestId.current,
        }),
      }),
    onSuccess: async () => {
      await invalidateWork(client);
      navigate(taskPath(task.id));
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
        <WorkField label="Tanggal kegiatan" error={fields.date}>
          <input
            type="date"
            aria-required="true"
            aria-invalid={!!fields.date}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </WorkField>
        <WorkField label="Uraian perkembangan" error={fields.description}>
          <textarea
            maxLength={2000}
            aria-required="true"
            aria-invalid={!!fields.description}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </WorkField>
        <WorkField label="Status tugas setelah update" error={fields.status}>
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
      </fieldset>
      <p className="work-help">
        Status ini menjadi status terbaru tugas {task.title}.
      </p>
      <p>
        Dicatat oleh <strong>{author}</strong>
      </p>
      {save.isError && (
        <div className="work-error" role="alert">
          <strong>Update belum tersimpan</strong>
          <p>{save.error.message}</p>
          {save.error instanceof ApiError && save.error.status === 409 && (
            <button
              className="ui-button work-outline"
              type="button"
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
        label="Simpan update"
        back={taskPath(task.id)}
      />
    </form>
  );
}
