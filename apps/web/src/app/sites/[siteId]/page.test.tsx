import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceCrawlRun } from "@website-bot-scroll/db/site-workspace";
import SiteDetailPage from "./page";

Object.assign(globalThis, { React });
const repository = vi.hoisted(() => ({ get: vi.fn(), getCrawlRun: vi.fn(), getCrawlPages: vi.fn(), listCrawlHistory: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("Report not found"); },
  redirect: vi.fn(),
  useRouter: () => ({ refresh() {} }),
}));
vi.mock("../../../lib/auth", () => ({ requireOwnerSession: async () => ({ organizationId: "org-1" }) }));
vi.mock("../../../lib/server-auth-store", () => ({ getAuthStore: vi.fn() }));
vi.mock("../../../lib/server-site-workspace-repository", () => ({ getSiteWorkspaceRepository: () => repository }));

const site = { id: "11111111-1111-4111-8111-111111111111", name: "Test site", origin: "https://example.com" };
const olderRun: WorkspaceCrawlRun = {
  id: "22222222-2222-4222-8222-222222222222", status: "COMPLETED",
  createdAt: new Date(0), startedAt: new Date(1000), finishedAt: new Date(5000), stopReason: "frontier_exhausted",
  reportSaved: true, errors: [], coverage: { discovered: 8, attempted: 8, collected: 8, failed: 0, unattempted: 0 },
};
const latestRun: WorkspaceCrawlRun = {
  ...olderRun, id: "33333333-3333-4333-8333-333333333333", status: "RUNNING",
  finishedAt: null, stopReason: null, reportSaved: false,
  coverage: { discovered: 2, attempted: 1, collected: 1, failed: 0, unattempted: 1 },
};

function page(run?: string, compare?: string) {
  return SiteDetailPage({ params: Promise.resolve({ siteId: site.id }), searchParams: Promise.resolve({ run, compare }) });
}

beforeEach(() => {
  vi.resetAllMocks();
  repository.get.mockResolvedValue({ site, latestRun, authorization: {
    id: "auth-1", description: "Owner declaration", createdAt: new Date(0),
    scope: { seed_urls: ["https://example.com/"], allowed_hosts: ["example.com"], include_patterns: [], exclude_patterns: [] },
  } });
  repository.getCrawlRun.mockResolvedValue(olderRun);
  repository.listCrawlHistory.mockResolvedValue([]);
});

describe("crawl report links", () => {
  it("opens the exact older report and links back to the active crawl", async () => {
    const html = renderToStaticMarkup(await page(olderRun.id));
    expect(repository.getCrawlRun).toHaveBeenCalledWith("org-1", site.id, olderRun.id);
    expect(html).toContain("8 of 8 pages collected");
    expect(html).toContain("View latest crawl");
    expect(html).toContain("A newer crawl is active");
    expect(html).not.toContain("1 of 2 pages collected");
    expect(html).not.toContain(`action="/api/sites/${site.id}/crawl"`);
  });

  it("returns not found for malformed or inaccessible run IDs", async () => {
    await expect(page("not-a-run")).rejects.toThrow("Report not found");
    expect(repository.getCrawlRun).not.toHaveBeenCalled();
    repository.getCrawlRun.mockResolvedValue(null);
    await expect(page(olderRun.id)).rejects.toThrow("Report not found");
  });

  it("uses the latest run without another query when it is already selected", async () => {
    const html = renderToStaticMarkup(await page(latestRun.id));
    expect(html).toContain("1 of 2 pages collected");
    expect(repository.getCrawlRun).not.toHaveBeenCalled();
  });

  it("shows comparison differences and requests pages for the two selected reports only", async () => {
    const current = { ...latestRun, status: "COMPLETED", reportSaved: true };
    repository.get.mockResolvedValue({ site, authorization: null, latestRun: current });
    repository.listCrawlHistory.mockResolvedValue([
      { ...current, collected: 2 },
      { ...olderRun, collected: 1 },
    ]);
    repository.getCrawlPages.mockResolvedValueOnce([{ url: "https://example.com/about", statusCode: 200 }])
      .mockResolvedValueOnce([{ url: "https://example.com/about", statusCode: 404 }, { url: "https://example.com/new", statusCode: 200 }]);
    const html = renderToStaticMarkup(await page(current.id, olderRun.id));
    expect(html).toContain("Crawl history");
    expect(html).toContain("Compare crawl reports");
    expect(html).toContain("Comparison HTTP 200, this report HTTP 404");
    expect(html).toContain("https://example.com/new");
    expect(html).toContain(`view=csv`);
    expect(repository.getCrawlPages).toHaveBeenCalledWith("org-1", site.id, olderRun.id);
    expect(repository.getCrawlPages).toHaveBeenCalledWith("org-1", site.id, current.id);
  });
});
