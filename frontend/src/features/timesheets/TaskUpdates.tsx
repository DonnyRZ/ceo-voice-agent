import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Link } from "react-router-dom";
import { api } from "../../shared/api";
import type { PageResult, TaskUpdate } from "../../shared/types";
import { StatusBadge } from "../../shared/ui";
import { taskPath, useWorkFilters, workDay, workQuery } from "./data";
import { Pagination, WorkEmpty, WorkState } from "./ui";

export function TaskUpdates({ taskId }: { taskId: string }) {
  const f = useWorkFilters();
  const updates = useQuery({
    queryKey: ["updates", taskId, f.page, f.search],
    queryFn: ({ signal }) =>
      api<PageResult<TaskUpdate>>(
        `/api/tasks/${taskId}/updates?` +
          workQuery({ page: f.page, search: f.search }),
        { signal },
      ),
  });
  return (
    <section className="work-panel">
      <h2>Rincian pekerjaan</h2>
      <p>
        Terbaru di atas{updates.data ? ` · ${updates.data.total} update` : ""}
      </p>
      <label className="work-search">
        <Search aria-hidden="true" />
        <input
          type="search"
          aria-label="Cari rincian pekerjaan"
          placeholder="Cari rincian pekerjaan"
          maxLength={120}
          value={f.search}
          onChange={(e) => f.setSearch(e.target.value)}
        />
      </label>
      {updates.isPending ? (
        <WorkState pending />
      ) : updates.isError ? (
        <WorkState
          error="Rincian pekerjaan belum dapat dimuat."
          retry={() => void updates.refetch()}
        />
      ) : (
        <>
          <div
            className="work-table-scroll"
            tabIndex={0}
            role="region"
            aria-label="Tabel rincian dapat digulir horizontal jika diperlukan"
          >
            <table
              className="work-table work-update-table"
              aria-label="Rincian pekerjaan"
            >
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Rincian pekerjaan</th>
                  <th className="work-wide-column">Dicatat oleh</th>
                  <th className="work-wide-column">Status tugas</th>
                </tr>
              </thead>
              <tbody>
                {updates.data.items.length ? (
                  updates.data.items.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <time dateTime={u.date}>{workDay(u.date)}</time>
                      </td>
                      <td>
                        <span className="work-update-description">
                          {u.description || "—"}
                        </span>
                        <div className="work-narrow-update-meta">
                          <span>{u.authorName}</span>
                          <StatusBadge status={u.status} />
                        </div>
                      </td>
                      <td className="work-wide-column">{u.authorName}</td>
                      <td className="work-wide-column">
                        <StatusBadge status={u.status} />
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="work-empty-cell">
                      <WorkEmpty
                        title={
                          f.search
                            ? "Rincian tidak ditemukan"
                            : "Belum ada rincian pekerjaan"
                        }
                      >
                        {f.search
                          ? "Coba kata pencarian lain."
                          : "Catat kegiatan pertama untuk tugas ini."}
                        {!f.search && (
                          <Link
                            className="ui-button"
                            to={taskPath(taskId) + "/updates/new"}
                          >
                            Tambah update pertama
                          </Link>
                        )}
                      </WorkEmpty>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pagination data={updates.data} onPage={f.setPage} />
        </>
      )}
    </section>
  );
}
