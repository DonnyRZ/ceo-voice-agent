import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, ApiError } from "../../shared/api";
import { useSessionUser } from "../../shared/session";
import type { Project } from "../../shared/types";
import { invalidateWork, projectPath } from "./data";
import { SaveActions, WorkField, WorkHeading, WorkState } from "./ui";

export function ProjectFormPage() {
  const { projectId } = useParams(),
    user = useSessionUser();
  const project = useQuery({
    queryKey: ["project-form", projectId],
    queryFn: () => api<Project>("/api/projects/" + projectId),
    enabled: !!projectId,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  return (
    <section className="work-page">
      <WorkHeading
        title={projectId ? "Edit Proyek" : "Tambah Proyek"}
        back={projectId ? projectPath(projectId) : "/timesheet"}
        backLabel={projectId ? "Detail proyek" : "Timesheet"}
      >
        <p>
          {projectId
            ? "Perbarui nama dan deskripsi proyek."
            : "Buat proyek sebelum menambahkan tugas."}
        </p>
      </WorkHeading>
      {projectId && project.isError ? (
        <WorkState
          error="Proyek belum dapat dimuat."
          retry={() => void project.refetch()}
        />
      ) : projectId && !project.data ? (
        <WorkState pending />
      ) : (
        <ProjectForm
          key={project.data?.version ?? "new"}
          project={project.data}
          division={user.divisionName}
          reloading={project.isFetching}
          reload={() => void project.refetch()}
        />
      )}
    </section>
  );
}
function ProjectForm({
  project,
  division,
  reload,
  reloading,
}: {
  project?: Project;
  division: string;
  reload: () => void;
  reloading: boolean;
}) {
  const [name, setName] = useState(project?.name ?? ""),
    [description, setDescription] = useState(project?.description ?? "");
  const navigate = useNavigate(),
    client = useQueryClient(),
    submitting = useRef(false);
  const save = useMutation({
    mutationFn: () =>
      api<Project>(project ? "/api/projects/" + project.id : "/api/projects", {
        method: project ? "PATCH" : "POST",
        body: JSON.stringify({
          name,
          description,
          ...(project ? { version: project.version } : {}),
        }),
      }),
    onSuccess: async (saved) => {
      await invalidateWork(client);
      navigate(projectPath(saved.id));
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
        <WorkField label="Divisi">
          <input value={division} readOnly />
        </WorkField>
        <WorkField label="Nama proyek" error={fields.name}>
          <input
            aria-required="true"
            aria-invalid={!!fields.name}
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </WorkField>
        <WorkField label="Deskripsi (opsional)" error={fields.description}>
          <textarea
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </WorkField>
      </fieldset>
      {save.isError && (
        <div className="work-error" role="alert">
          <strong>Proyek belum tersimpan</strong>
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
        label={project ? "Simpan perubahan" : "Simpan proyek"}
        back={project ? projectPath(project.id) : "/timesheet"}
      />
    </form>
  );
}
