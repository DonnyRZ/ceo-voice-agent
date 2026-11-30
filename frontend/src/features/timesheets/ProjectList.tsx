import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../shared/api";
import { useSessionUser } from "../../shared/session";
import type { PageResult, Project } from "../../shared/types";
import { useWorkFilters, workQuery } from "./data";
import { ProjectCollection } from "./ProjectCollection";
import { WorkHeading, WorkState } from "./ui";

export function ProjectList() {
  const user = useSessionUser(),
    f = useWorkFilters();
  const projects = useQuery({
    queryKey: ["projects", f.page, f.search],
    queryFn: ({ signal }) =>
      api<PageResult<Project>>(
        "/api/projects?" + workQuery({ page: f.page, search: f.search }),
        { signal },
      ),
  });
  return (
    <section className="work-page">
      <WorkHeading title="Timesheet">
        <p>Proyek Divisi {user.divisionName}</p>
      </WorkHeading>
      <section className="work-panel work-collection-panel">
        <div className="work-toolbar">
          <Link className="ui-button" to="/timesheet/projects/new">
            <Plus aria-hidden="true" />
            Tambah proyek
          </Link>
          <label className="work-search">
            <Search aria-hidden="true" />
            <input
              aria-label="Cari proyek"
              type="search"
              placeholder="Cari proyek"
              maxLength={120}
              value={f.search}
              onChange={(e) => f.setSearch(e.target.value)}
            />
          </label>
        </div>
        {projects.isPending ? (
          <WorkState pending />
        ) : projects.isError ? (
          <WorkState
            error="Daftar proyek belum dapat dimuat."
            retry={() => void projects.refetch()}
          />
        ) : (
          <>
            <p className="work-count">{projects.data.total} proyek</p>
            <ProjectCollection
              data={projects.data}
              onPage={f.setPage}
              emptyTitle={
                f.search ? "Proyek tidak ditemukan" : "Belum ada proyek"
              }
              filtered={!!f.search}
              showStatuses
            />
          </>
        )}
      </section>
    </section>
  );
}
