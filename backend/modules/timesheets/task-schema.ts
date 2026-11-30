import { z } from "zod";
import { editVersion, workStatus } from "../work-status.js";
import { pageFields } from "../pagination.js";

const taskDate = z.iso
  .date({ error: "Pilih tanggal yang valid." })
  .refine((date) => !date.startsWith("0000-"), "Pilih tanggal yang valid.");
const projectId = z.uuid({ error: "Pilih proyek." });
const picId = z
  .string({ error: "Pilih PIC." })
  .trim()
  .min(1, "Pilih PIC.")
  .max(128);
const taskDescription = z.string().trim().max(2000, "Maksimal 2.000 karakter.");

export const createTask = z.object({
  title: z
    .string({ error: "Nama tugas wajib diisi." })
    .trim()
    .min(1, "Nama tugas wajib diisi.")
    .max(120, "Maksimal 120 karakter."),
  description: taskDescription.default(""),
  projectId,
  picId,
  status: workStatus,
});

export const editTask = createTask.extend({
  description: taskDescription.optional(),
  version: editVersion,
});

export const taskFilters = z
  .object({
    ...pageFields,
    from: taskDate.optional(),
    to: taskDate.optional(),
    projectId: projectId.optional(),
    picId: picId.optional(),
    status: workStatus.optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ["to"],
    error: "Tanggal akhir harus sama atau setelah tanggal awal.",
  });

export type TaskInput = z.infer<typeof createTask>;
export type TaskEdit = z.infer<typeof editTask>;
export type TaskFilters = z.infer<typeof taskFilters>;

export const updateFilters = z.object({
  ...pageFields,
  pageSize: pageFields.pageSize.default(3),
});
export const createUpdate = z.object({
  date: taskDate,
  description: z
    .string()
    .trim()
    .min(1, "Uraian perkembangan wajib diisi.")
    .max(2000, "Maksimal 2.000 karakter."),
  status: workStatus,
  version: editVersion,
  requestId: z.uuid(),
});
export type UpdateInput = z.infer<typeof createUpdate>;
