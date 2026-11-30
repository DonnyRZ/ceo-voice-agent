import { useSearchParams } from "react-router-dom";
import type { QueryClient } from "@tanstack/react-query";
import type { Status } from "../../shared/types";

export const projectPath = (id: string) => `/timesheet/projects/${id}`;
export const taskPath = (id: string) => `/timesheet/tasks/${id}`;
export function useWorkFilters() {
  const [params, setParams] = useSearchParams();
  const parsed = Number(params.get("page") ?? 1);
  const page =
    Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 1_000_000
      ? parsed
      : 1;
  const search = params.get("search") ?? "";
  const status = (
    ["pending", "on_progress", "done"].includes(params.get("status") ?? "")
      ? params.get("status")
      : ""
  ) as Status | "";
  function set(key: string, value: string) {
    setParams(
      (old) => {
        const next = new URLSearchParams(old);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== "page") next.delete("page");
        return next;
      },
      { replace: true },
    );
  }
  return {
    page,
    search,
    status,
    setSearch: (v: string) => set("search", v),
    setStatus: (v: string) => set("status", v),
    setPage: (v: number) => set("page", String(v)),
  };
}
export function workQuery(values: Record<string, string | number | undefined>) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") q.set(key, String(value));
  return q.toString();
}
export function workDay(date: string) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date.slice(0, 10) + "T00:00:00Z"));
}
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(new Date());
}
export async function invalidateWork(client: QueryClient) {
  await Promise.all(
    [
      "projects",
      "tasks",
      "task",
      "task-form",
      "project",
      "project-form",
      "updates",
      "task-counts",
    ].map((key) => client.invalidateQueries({ queryKey: [key] })),
  );
}
