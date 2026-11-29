import { describe, expect, it, vi } from "vitest";
import type { AuthStore } from "../../../../../../lib/auth";
import { readCrawl } from "./route";

const tenant = "11111111-1111-4111-8111-111111111111";
const site = "22222222-2222-4222-8222-222222222222";
const run = "33333333-3333-4333-8333-333333333333";

function setup() {
  const authStore = {
    findSessionByDigest: vi.fn().mockResolvedValue({ organizationId: tenant, userId: tenant, expiresAt: new Date(Date.now() + 60_000) }),
  } as unknown as AuthStore;
  const progress = { status: "RUNNING" as const, startedAt: null, stopReason: null, coverage: {
    discovered: 3, attempted: 1, collected: 1, failed: 0, unattempted: 2,
  } };
  const workspace = {
    getCrawlProgress: vi.fn().mockResolvedValue(progress),
    getCrawlPages: vi.fn().mockResolvedValue([{ url: "https://example.com/about", statusCode: 200 }]),
    getCrawlRun: vi.fn().mockResolvedValue({ id: run, reportSaved: true, status: "PARTIAL", stopReason: "rate_limited", coverage: progress.coverage }),
  };
  return { authStore, workspace };
}

const request = (query = "", authenticated = true) => new Request(`http://localhost/api/sites/${site}/crawl/${run}${query}`, {
  headers: authenticated ? { cookie: "website_bot_scroll_session=owner-token" } : {},
});

describe("crawl report reads", () => {
  it("returns only private progress by default", async () => {
    const dependencies = setup();
    const response = await readCrawl(request(), site, run, dependencies);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ status: "RUNNING", startedAt: null, stopReason: null, coverage: {
      discovered: 3, attempted: 1, collected: 1, failed: 0, unattempted: 2,
    } });
    expect(dependencies.workspace.getCrawlProgress).toHaveBeenCalledWith(tenant, site, run);
    expect(dependencies.workspace.getCrawlPages).not.toHaveBeenCalled();
  });

  it("returns collected pages only when requested", async () => {
    const dependencies = setup();
    const response = await readCrawl(request("?view=pages"), site, run, dependencies);
    expect(await response.json()).toEqual([{ url: "https://example.com/about", statusCode: 200 }]);
    expect(dependencies.workspace.getCrawlPages).toHaveBeenCalledWith(tenant, site, run);
    expect(dependencies.workspace.getCrawlProgress).not.toHaveBeenCalled();
  });

  it("requires a session and returns not found for inaccessible results", async () => {
    const dependencies = setup();
    expect((await readCrawl(request("", false), site, run, dependencies)).status).toBe(401);
    expect(dependencies.workspace.getCrawlProgress).not.toHaveBeenCalled();
    dependencies.workspace.getCrawlPages.mockResolvedValueOnce(null);
    expect((await readCrawl(request("?view=pages"), site, run, dependencies)).status).toBe(404);
  });

  it("downloads a private CSV for a saved report and rejects an unfinished run", async () => {
    const dependencies = setup();
    const response = await readCrawl(request("?view=csv"), site, run, dependencies);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toBe(`attachment; filename="crawl-${run}.csv"`);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const csv = await response.text();
    expect(csv).toContain('"PARTIAL","rate_limited"');
    expect(csv).toContain('"https://example.com/about","200"');
    dependencies.workspace.getCrawlRun.mockResolvedValueOnce({ reportSaved: false });
    expect((await readCrawl(request("?view=csv"), site, run, dependencies)).status).toBe(404);
    expect(dependencies.workspace.getCrawlPages).toHaveBeenCalledOnce();
  });
});
