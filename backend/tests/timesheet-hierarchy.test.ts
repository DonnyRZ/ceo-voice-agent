import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { Pool } from "pg";
import { inTransaction } from "../db/transaction.js";
import { devCeoEmail } from "../db/admin-account.js";
import {
  prepareTimesheetFixture,
  type Page,
  type TaskRecord,
  type UpdateRecord,
  type ProjectRecord,
} from "./timesheet-fixture.js";

describe("Proyek → tugas → rincian pekerjaan", () => {
  let f: Awaited<ReturnType<typeof prepareTimesheetFixture>>;
  beforeAll(async () => {
    f = await prepareTimesheetFixture();
  }, 30000);
  afterAll(async () => {
    await f?.close();
  });

  test("tugas baru tanpa tanggal kerja, update terpisah, dan edit mempertahankan riwayat", async () => {
    const p = await f.project();
    let t = await f.task(p.id);
    expect(t).toMatchObject({
      updateCount: 0,
      latestUpdateDate: null,
      status: "pending",
    });
    expect(t).not.toHaveProperty("date");
    expect(await f.request("/api/tasks/" + t.id + "/updates")).toMatchObject({
      items: [],
      total: 0,
      page: 1,
      pageCount: 1,
    });
    const first = await f.update(t);
    t = first.task;
    expect(t).toMatchObject({
      updateCount: 1,
      latestUpdateDate: "2026-11-22",
      status: "on_progress",
    });
    const newTitle = "Nama setelah edit";
    t = await f.request<TaskRecord>("/api/tasks/" + t.id, "PATCH", {
      title: newTitle,
      description: "Deskripsi tugas diperbaiki",
      projectId: p.id,
      picId: f.members[1].id,
      status: "on_progress",
      version: t.version,
    });
    const history = await f.request<Page<UpdateRecord>>(
      "/api/tasks/" + t.id + "/updates",
    );
    expect(history.items).toEqual([
      expect.objectContaining({
        id: first.update.id,
        description: "Menyusun potongan awal",
        authorName: "Doni",
        status: "on_progress",
      }),
    ]);
    t = await f.request<TaskRecord>("/api/tasks/" + t.id, "PATCH", {
      ...t,
      status: "done",
      version: t.version,
    });
    const done = await f.request<ProjectRecord>("/api/projects/" + p.id);
    expect(done).toMatchObject({ taskCount: 1, doneCount: 1, status: "done" });
    const statuses = await f.request<Page<UpdateRecord>>(
      "/api/tasks/" + t.id + "/updates",
    );
    expect(statuses.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "status", status: "done" }),
        expect.objectContaining({ id: first.update.id, status: "on_progress" }),
      ]),
    );
    expect(
      (await f.request<{ total: number; done: number }>("/api/tasks/summary"))
        .done,
    ).toBeGreaterThanOrEqual(1);
  });

  test("submit bersamaan menolak revisi basi; retry identik tidak menggandakan catatan", async () => {
    const p = await f.project(),
      t = await f.task(p.id),
      requestId = randomUUID();
    const body = {
      date: "2026-11-23",
      description: "Satu perkembangan",
      status: "on_progress",
      version: t.version,
      requestId,
    };
    const url = "/api/tasks/" + t.id + "/updates";
    const bodies = [body, { ...body, requestId: randomUUID(), status: "done" }];
    const results = await Promise.all(
      bodies.map((payload) =>
        f.app.inject({ url, method: "POST", headers: f.member, payload }),
      ),
    );
    expect(results.map((r) => r.statusCode).sort()).toEqual([201, 409]);
    const saved = results
      .find((r) => r.statusCode === 201)!
      .json<{ update: UpdateRecord }>();
    const winningBody = bodies[results.findIndex((r) => r.statusCode === 201)];
    const retried = await f.request<{ update: UpdateRecord }>(
      url,
      "POST",
      winningBody,
      201,
    );
    expect(retried.update.id).toBe(saved.update.id);
    await f.request(
      url,
      "POST",
      { ...winningBody, description: "Payload berbeda" },
      409,
    );
    expect((await f.request<Page<UpdateRecord>>(url)).total).toBe(1);
    const stale = await f.request<{ message: string }>(
      url,
      "POST",
      { ...winningBody, requestId: randomUUID() },
      409,
    );
    expect(stale.message).toContain("diperbarui");
    const fresh = await f.request<TaskRecord>("/api/tasks/" + t.id);
    expect(fresh.version).toBe(t.version + 1);
  });

  test("otorisasi, validasi tanggal, snapshot pencatat dan RLS dipaksakan server", async () => {
    const p = await f.project(),
      t = await f.task(p.id),
      url = "/api/tasks/" + t.id + "/updates";
    const body = {
      date: "2026-11-22",
      description: "Catatan sah",
      status: "on_progress",
      version: t.version,
      requestId: randomUUID(),
    };
    await f.request(url, "POST", { ...body, date: "2026-02-30" }, 400);
    await f.request(url, "POST", { ...body, description: " " }, 400);
    await f.request(url, "POST", body, 404, f.finance);
    await f.request(url, "GET", undefined, 404, f.finance);
    const ceo = await f.login(devCeoEmail);
    await f.request(url, "POST", body, 403, ceo);
    const saved = await f.request<{ update: UpdateRecord }>(
      url,
      "POST",
      { ...body, authorName: "Nama palsu" },
      201,
    );
    expect(saved.update.authorName).toBe("Doni");
    const runtime = new Pool({ connectionString: f.config.DATABASE_URL });
    try {
      await expect(
        inTransaction(runtime, async (db) => {
          await db.query(
            "SELECT set_config('app.user_id',$1,true),set_config('app.division_id',$2,true)",
            [f.identity.id, f.identity.divisionId],
          );
          await db.query(
            "INSERT INTO task_updates(division_id,task_id,date,description,status,author_id,author_name) VALUES($1,$2,'2026-11-22','Tidak sah','pending',$3,'Palsu')",
            [f.identity.divisionId, t.id, f.members[1].id],
          );
        }),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      await runtime.end();
    }
    expect((await f.request<Page<UpdateRecord>>(url)).total).toBe(1);
  });

  test("status proyek tetap akurat ketika tugas berbeda diselesaikan bersamaan", async () => {
    const p = await f.project();
    const tasks = [];
    for (let i = 0; i < 6; i++) tasks.push(await f.task(p.id));
    await Promise.all(tasks.map((t) => f.update(t, { status: "done" })));
    expect(
      await f.request<ProjectRecord>("/api/projects/" + p.id),
    ).toMatchObject({ taskCount: 6, doneCount: 6, status: "done" });
  });

  test("pagination server meliputi 100 tugas, pencarian, batas halaman, dan urutan update", async () => {
    const p = await f.project();
    await f.db.query(
      `INSERT INTO tasks(division_id,title,project_id,pic_id,status)
      SELECT p.division_id,'Tugas uji '||n,p.id,$2,'pending' FROM projects p CROSS JOIN generate_series(1,100) n WHERE p.id=$1`,
      [p.id, f.members[0].id],
    );
    const first = await f.request<Page<TaskRecord>>(
      "/api/tasks?projectId=" + p.id,
    );
    const last = await f.request<Page<TaskRecord>>(
      "/api/tasks?projectId=" + p.id + "&page=20",
    );
    expect(first).toMatchObject({
      page: 1,
      pageSize: 5,
      total: 100,
      pageCount: 20,
    });
    expect(last.items).toHaveLength(5);
    expect(
      first.items
        .map((t) => t.id)
        .some((id) => last.items.some((t) => t.id === id)),
    ).toBe(false);
    expect(
      await f.request("/api/tasks?projectId=" + p.id + "&page=999"),
    ).toMatchObject({ page: 20, total: 100 });
    expect(
      await f.request(
        "/api/tasks?projectId=" + p.id + "&search=Tugas%20uji%20100",
      ),
    ).toMatchObject({ total: 1 });
    await f.request("/api/tasks?page=0", "GET", undefined, 400);
    await f.request("/api/projects?pageSize=10000", "GET", undefined, 400);
    let task = first.items[0];
    for (let day = 1; day <= 13; day++)
      task = (
        await f.update(task, {
          date: "2026-11-" + String(day).padStart(2, "0"),
          description: "Kegiatan " + day,
        })
      ).task;
    const updates = await f.request<Page<UpdateRecord>>(
      "/api/tasks/" + task.id + "/updates",
    );
    expect(updates).toMatchObject({
      total: 13,
      page: 1,
      pageSize: 3,
      pageCount: 5,
    });
    expect(updates.items.map((u) => u.date)).toEqual([
      "2026-11-13",
      "2026-11-12",
      "2026-11-11",
    ]);
    const search = await f.request<Page<UpdateRecord>>(
      "/api/tasks/" + task.id + "/updates?search=Kegiatan%2013",
    );
    expect(search).toMatchObject({ total: 1, pageCount: 1 });
    expect(
      (await f.request<ProjectRecord>("/api/projects/" + p.id)).taskCount,
    ).toBe(100);
  });
});
