import { z } from "zod";
import { editVersion } from "../work-status.js";
import { pageFields } from "../pagination.js";

const projectDescription = z
  .string()
  .trim()
  .max(2000, "Maksimal 2.000 karakter.");
export const createProject = z.object({
  name: z
    .string({ error: "Nama proyek wajib diisi." })
    .trim()
    .min(1, "Nama proyek wajib diisi.")
    .max(120, "Maksimal 120 karakter."),
  description: projectDescription.default(""),
});

export const editProject = createProject.extend({
  description: projectDescription.optional(),
  version: editVersion,
});
export type ProjectInput = z.infer<typeof createProject>;
export type ProjectEdit = z.infer<typeof editProject>;
export const projectFilters = z.object({
  ...pageFields,
  sort: z.enum(["name", "recent"]).default("name"),
});
export type ProjectFilters = z.infer<typeof projectFilters>;
