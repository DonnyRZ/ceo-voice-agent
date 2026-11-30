import { z } from "zod";

export const pageFields = {
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(5),
  search: z.string().trim().max(120).default(""),
};

export interface PageRequest {
  page: number;
  pageSize: number;
}
export function pageWindow(total: number, request: PageRequest) {
  const pageCount = Math.max(1, Math.ceil(total / request.pageSize));
  const page = Math.min(request.page, pageCount);
  return {
    page,
    pageSize: request.pageSize,
    total,
    pageCount,
    offset: (page - 1) * request.pageSize,
  };
}

export function pageResult<T>(
  items: T[],
  window: ReturnType<typeof pageWindow>,
) {
  const { offset: _, ...meta } = window;
  return { items, ...meta };
}
