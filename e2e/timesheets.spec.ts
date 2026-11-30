import { expect, test } from "@playwright/test";
import { fixtureName, jakartaDate, firstMember } from "./data";
import { signIn, navLink } from "./session";

test("proyek → tugas → update bertanggal → edit seluruh data lewat pensil", async ({
  page,
}) => {
  await signIn(page);
  await navLink(page, "Timesheet").click();
  await page.getByRole("link", { name: "Tambah proyek", exact: true }).click();
  await page
    .getByRole("button", { name: "Simpan proyek", exact: true })
    .click();
  await expect(
    page.getByText("Nama proyek wajib diisi.", { exact: true }),
  ).toBeVisible();
  const projectName = fixtureName("Podcast hierarki");
  await page.getByLabel("Nama proyek", { exact: true }).fill(projectName);
  await page
    .getByLabel("Deskripsi (opsional)", { exact: true })
    .fill("Produksi podcast dari persiapan hingga publikasi.");
  await page
    .getByRole("button", { name: "Simpan proyek", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Detail Proyek", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Belum ada tugas", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Tambah tugas", exact: true }).click();
  await expect(page.locator("input[type=date]")).toHaveCount(0);
  const member = await firstMember(page),
    title = fixtureName("Editing video");
  await page.getByLabel("PIC", { exact: true }).selectOption(member.id);
  await page.getByRole("button", { name: "Simpan tugas", exact: true }).click();
  await expect(
    page.getByText("Nama tugas wajib diisi.", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Nama tugas", { exact: true }).fill(title);
  await page
    .getByLabel("Deskripsi (opsional)", { exact: true })
    .fill("Deskripsi awal tugas.");
  await page.getByRole("button", { name: "Simpan tugas", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Detail Tugas", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("table", { name: "Rincian pekerjaan", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Belum ada rincian pekerjaan",
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Tambah update", exact: true }).click();
  await page
    .getByLabel("Tanggal kegiatan", { exact: true })
    .fill(jakartaDate());
  const update = "Review dan mengerjakan revisi video.";
  await page.getByLabel("Uraian perkembangan", { exact: true }).fill(update);
  await page
    .getByLabel("Status tugas setelah update", { exact: true })
    .selectOption("on_progress");
  await page
    .getByRole("button", { name: "Simpan update", exact: true })
    .click();
  await expect(
    page
      .getByRole("table", { name: "Rincian pekerjaan", exact: true })
      .getByText(update, { exact: true }),
  ).toBeVisible();
  const pencil = page.getByRole("link", {
    name: "Edit tugas " + title,
    exact: true,
  });
  await expect(pencil).toHaveText("");
  await pencil.click();
  await expect(
    page.getByRole("heading", { name: "Edit Tugas", exact: true }),
  ).toBeVisible();
  await expect(page.locator("input[type=date]")).toHaveCount(0);
  const edited = title + " Final";
  await page.getByLabel("Nama tugas", { exact: true }).fill(edited);
  await page
    .getByLabel("Deskripsi (opsional)", { exact: true })
    .fill("Deskripsi tugas diperbarui.");
  await page.getByLabel("Status tugas", { exact: true }).selectOption("done");
  await page
    .getByRole("button", { name: "Simpan perubahan", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: edited, exact: true }),
  ).toBeVisible();
  await expect(
    page.locator(".work-task-summary").getByText("Done", { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("table", { name: "Rincian pekerjaan", exact: true })
      .getByText(update, { exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: edited, exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Detail proyek", exact: true }).click();
  await expect(
    page.getByText("1 dari 1 tugas selesai", { exact: true }),
  ).toBeVisible();
  const pager = page.getByRole("navigation", {
    name: "Pagination",
    exact: true,
  });
  await expect(pager).toHaveText("1/1");
  await expect(
    pager.getByRole("button", { name: "Halaman berikutnya" }),
  ).toBeDisabled();
});

test("100 tugas dan banyak rincian berpindah halaman dengan pagination ringkas yang ikut scroll", async ({
  page,
}) => {
  test.setTimeout(90000);
  await signIn(page);
  const member = await firstMember(page);
  const projectResponse = await page.request.post("/api/projects", {
    data: { name: fixtureName("Pagination 100 tugas") },
  });
  expect(projectResponse.status()).toBe(201);
  const project = await projectResponse.json();
  const ids: string[] = [];
  for (let batch = 0; batch < 10; batch++) {
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, j) =>
        page.request.post("/api/tasks", {
          data: {
            projectId: project.id,
            title: `Tugas ${String(batch * 10 + j + 1).padStart(3, "0")}`,
            description: "",
            picId: member.id,
            status: "pending",
          },
        }),
      ),
    );
    for (const response of responses) {
      expect(response.status()).toBe(201);
      ids.push((await response.json()).id);
    }
  }
  const firstPage = await (
    await page.request.get(`/api/tasks?projectId=${project.id}`)
  ).json();
  const secondPage = await (
    await page.request.get(`/api/tasks?projectId=${project.id}&page=2`)
  ).json();
  await page.goto(`/timesheet/projects/${project.id}`);
  const pager = page.getByRole("navigation", {
    name: "Pagination",
    exact: true,
  });
  await expect(pager).toHaveText("1/20");
  await expect(
    page
      .getByRole("link", {
        name: `Edit tugas ${firstPage.items[0].title}`,
        exact: true,
      })
      .filter({ visible: true }),
  ).toBeVisible();
  await pager.getByRole("button", { name: "Halaman berikutnya" }).click();
  await expect(pager).toHaveText("2/20");
  await expect(
    page
      .getByRole("link", {
        name: `Edit tugas ${secondPage.items[0].title}`,
        exact: true,
      })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: `Edit tugas ${firstPage.items[0].title}`,
      exact: true,
    }),
  ).toHaveCount(0);
  for (let i = 0; i < 8; i++) {
    const task = await (await page.request.get(`/api/tasks/${ids[0]}`)).json();
    const saved = await page.request.post(`/api/tasks/${ids[0]}/updates`, {
      data: {
        date: jakartaDate(),
        description: `Catatan ${i + 1}`,
        status: "on_progress",
        version: task.version,
        requestId: crypto.randomUUID(),
      },
    });
    expect(saved.status()).toBe(201);
  }
  await page.goto(`/timesheet/tasks/${ids[0]}`);
  await expect(pager).toHaveText("1/3");
  await expect(
    page.getByRole("table", { name: "Rincian pekerjaan" }).locator("tbody tr"),
  ).toHaveCount(3);
  await expect(page.getByText("Catatan 8", { exact: true })).toBeVisible();
  await pager.getByRole("button", { name: "Halaman berikutnya" }).click();
  await expect(pager).toHaveText("2/3");
  await expect(page.getByText("Catatan 5", { exact: true })).toBeVisible();
  expect(await pager.evaluate((el) => getComputedStyle(el).position)).toBe(
    "static",
  );
  const start = await pager.boundingBox();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  const end = await pager.boundingBox();
  expect(start && end && end.y <= start.y).toBe(true);
  if (test.info().project.name === "mobile")
    await expect(page.locator("progress:visible")).toHaveCount(0);
});
