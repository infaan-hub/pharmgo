import { describe, expect, it } from "vitest";
import { MAX_PAGE_SIZE, PAGE_SIZE } from "@/lib/constants";
import { pageEnvelope, parsePagination } from "@/lib/pagination";

describe("parsePagination", () => {
  it("defaults to page 1 with the default page size", () => {
    expect(parsePagination({})).toEqual({ page: 1, pageSize: PAGE_SIZE, skip: 0 });
  });

  it("computes skip from the page number", () => {
    expect(parsePagination({ page: "3", page_size: "10" })).toEqual({
      page: 3,
      pageSize: 10,
      skip: 20,
    });
  });

  it("clamps page_size to the maximum", () => {
    expect(parsePagination({ page_size: "500" }).pageSize).toBe(MAX_PAGE_SIZE);
  });

  it("falls back on invalid or non-positive input", () => {
    expect(parsePagination({ page: "abc" }).page).toBe(1);
    expect(parsePagination({ page: "-4" }).page).toBe(1);
    expect(parsePagination({ page_size: "0" }).pageSize).toBe(PAGE_SIZE);
  });
});

describe("pageEnvelope (DRF contract)", () => {
  const origin = "http://localhost:3000";
  const path = "/api/medicines";

  it("returns next/previous URLs on a middle page", () => {
    const env = pageEnvelope([1, 2], 10, { page: 2, pageSize: 2, skip: 2 }, origin, path);
    expect(env.count).toBe(10);
    expect(env.results).toEqual([1, 2]);
    expect(env.previous).toBe(`${origin}${path}?page=1&page_size=2`);
    expect(env.next).toBe(`${origin}${path}?page=3&page_size=2`);
  });

  it("nulls previous on the first page and next on the last", () => {
    const first = pageEnvelope([1], 3, { page: 1, pageSize: 1, skip: 0 }, origin, path);
    expect(first.previous).toBeNull();
    expect(first.next).toBe(`${origin}${path}?page=2&page_size=1`);

    const last = pageEnvelope([1], 3, { page: 3, pageSize: 1, skip: 2 }, origin, path);
    expect(last.next).toBeNull();
    expect(last.previous).toBe(`${origin}${path}?page=2&page_size=1`);
  });

  it("nulls next when results exactly fill the final page", () => {
    const env = pageEnvelope([1, 2], 4, { page: 2, pageSize: 2, skip: 2 }, origin, path);
    expect(env.next).toBeNull();
  });

  it("preserves extra query params in generated URLs", () => {
    const env = pageEnvelope([1], 5, { page: 2, pageSize: 1, skip: 1 }, origin, path, {
      category: "3",
      search: undefined,
    });
    expect(env.next).toContain("category=3");
    expect(env.next).not.toContain("search=");
  });
});
