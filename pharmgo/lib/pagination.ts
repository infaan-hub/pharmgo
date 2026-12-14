import { PAGE_SIZE, MAX_PAGE_SIZE } from "@/lib/constants";

export interface PageParams {
  page: number;
  pageSize: number;
  skip: number;
}

export function parsePagination(query: {
  page?: string;
  page_size?: string;
}): PageParams {
  const page = Math.max(1, Number(query.page) || 1);
  const requested = Number(query.page_size) || PAGE_SIZE;
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, requested));
  return { page, pageSize, skip: (page - 1) * pageSize };
}

/**
 * DRF PageNumberPagination envelope:
 * `{ count, next, previous, results }` with absolute URLs.
 */
export function pageEnvelope<T>(
  results: T[],
  count: number,
  params: PageParams,
  origin: string,
  pathname: string,
  extraQuery: Record<string, string | undefined> = {},
): { count: number; next: string | null; previous: string | null; results: T[] } {
  const hasNext = params.skip + results.length < count;
  const hasPrevious = params.page > 1;
  const makeUrl = (page: number): string => {
    const url = new URL(pathname, origin);
    url.searchParams.set("page", String(page));
    url.searchParams.set("page_size", String(params.pageSize));
    for (const [k, v] of Object.entries(extraQuery)) {
      if (v !== undefined) url.searchParams.set(k, v);
    }
    return url.toString();
  };
  return {
    count,
    next: hasNext ? makeUrl(params.page + 1) : null,
    previous: hasPrevious ? makeUrl(params.page - 1) : null,
    results,
  };
}
