import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { prepareAdminFixture } from "./admin-fixture.js";

export type TaskRecord = {
  id: string;
  version: number;
  title: string;
  description: string;
  projectId: string;
  picId: string;
  status: "pending" | "on_progress" | "done";
  updateCount: number;
  latestUpdateDate: string | null;
};
export type ProjectRecord = {
  id: string;
  name: string;
  version: number;
  taskCount: number;
  doneCount: number;
  status: string;
};
export type UpdateRecord = {
  id: string;
  date: string;
  description: string;
  authorName: string;
  status: string;
  kind: string;
};
export type Page<T> = {
  items: T[];
  page: number;
  pageSize: number;
  pageCount: number;
  total: number;
};

export async function prepareTimesheetFixture() {
  const f = await prepareAdminFixture();
  try {
    const member = await f.login("doni@ruangkerja.test"),
      finance = await f.login("laura@ruangkerja.test");
    async function request<T>(
      url: string,
      method: "GET" | "POST" | "PATCH" = "GET",
      payload?: object,
      expected = 200,
      headers = member,
    ) {
      const r = await f.app.inject({ url, method, payload, headers });
      expect(r.statusCode, r.body).toBe(expected);
      return r.json<T>();
    }
    const members =
      await request<{ id: string; name: string }[]>("/api/members");
    const identity = (
      await request<{ user: { id: string; divisionId: string } }>(
        "/api/session",
      )
    ).user;
    const project = () =>
      request<ProjectRecord>(
        "/api/projects",
        "POST",
        { name: "Hierarki " + randomUUID() },
        201,
      );
    const task = async (projectId: string) =>
      request<TaskRecord>(
        "/api/tasks",
        "POST",
        {
          title: "Editing video " + randomUUID(),
          description: "Uraian tugas",
          projectId,
          picId: members[0].id,
          status: "pending",
        },
        201,
      );
    const update = (t: TaskRecord, patch: object = {}) =>
      request<{ task: TaskRecord; update: UpdateRecord }>(
        "/api/tasks/" + t.id + "/updates",
        "POST",
        {
          date: "2026-11-22",
          description: "Menyusun potongan awal",
          status: "on_progress",
          version: t.version,
          requestId: randomUUID(),
          ...patch,
        },
        201,
      );
    return {
      ...f,
      member,
      finance,
      members,
      identity,
      request,
      project,
      task,
      update,
    };
  } catch (e) {
    await f.close();
    throw e;
  }
}
