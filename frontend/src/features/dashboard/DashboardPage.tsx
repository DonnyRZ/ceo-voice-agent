import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, Laptop } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../shared/api";
import { useSessionUser } from "../../shared/session";
import type { PageResult, Project, Status } from "../../shared/types";
import { statusIcons, statusLabels } from "../../shared/ui";
import { useWorkFilters, workQuery } from "../timesheets/data";
import { ProjectCollection } from "../timesheets/ProjectCollection";
import { WorkHeading, WorkState } from "../timesheets/ui";
import "../timesheets/work.css";
import "../timesheets/work-mobile.css";
import "./dashboard.css";

export function DashboardPage() {
  const user = useSessionUser(),
    f = useWorkFilters();
  const counts = useQuery({
    queryKey: ["task-counts"],
    queryFn: ({ signal }) =>
      api<Record<Status | "total", number>>("/api/tasks/summary", { signal }),
  });
  const projects = useQuery({
    queryKey: ["projects", "dashboard", f.page],
    queryFn: ({ signal }) =>
      api<PageResult<Project>>(
        "/api/projects?" + workQuery({ page: f.page, sort: "recent" }),
        { signal },
      ),
  });
  const month = new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(new Date());
  return (
    <section className="work-page work-dashboard">
      <WorkHeading title="Dashboard Divisi">
        <p>
          {user.divisionName} · {month}
        </p>
      </WorkHeading>
      <section className="work-banner work-dashboard-team">
        <span className="work-tile">
          <Laptop aria-hidden="true" />
        </span>
        <div>
          <h2>{user.divisionName}</h2>
          <strong>Anggota Divisi</strong>
        </div>
      </section>
      <div className="work-dashboard-stats" aria-label="Status tugas">
        {(["pending", "on_progress", "done"] as const).map((status) => {
          const Icon = statusIcons[status];
          return (
            <div
              key={status}
              className={"work-dashboard-stat work-dashboard-stat-" + status}
            >
              <Icon aria-hidden="true" />
              <div>
                <strong>
                  {counts.isPending ? (
                    <span
                      className="ui-spinner"
                      role="status"
                      aria-label="Memuat ringkasan"
                    />
                  ) : counts.isError ? (
                    "—"
                  ) : (
                    counts.data[status]
                  )}
                </strong>
                <span>{statusLabels[status]}</span>
              </div>
            </div>
          );
        })}
      </div>
      <Link className="work-dashboard-open" to="/timesheet">
        <span className="work-tile">
          <CalendarDays aria-hidden="true" />
        </span>
        <h2>Timesheet Divisi</h2>
        <span className="ui-button">
          Buka Timesheet
          <ArrowRight aria-hidden="true" />
        </span>
      </Link>
      <section className="work-panel work-collection-panel">
        <h2>Ringkasan proyek</h2>
        {projects.isPending ? (
          <WorkState pending />
        ) : projects.isError || counts.isError ? (
          <WorkState
            error="Ringkasan belum dapat dimuat."
            retry={() => {
              void projects.refetch();
              void counts.refetch();
            }}
          />
        ) : (
          <>
            <p>
              {projects.data.total} proyek · {counts.data?.total ?? 0} tugas
            </p>
            <ProjectCollection data={projects.data} onPage={f.setPage} />
          </>
        )}
      </section>
    </section>
  );
}
