import { afterEach, describe, expect, it, vi } from "vitest";
import { requestCrawlProgress } from "./crawl-refresh";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const endpoint = "/api/sites/site-1/crawl/run-1";
const progress = { status: "RUNNING", startedAt: null, stopReason: null, coverage: {
  discovered: 3, attempted: 1, collected: 1, failed: 0, unattempted: 2,
} };

describe("live crawl status requests", () => {
  it.each(["headers", "body"])("times out stalled %s and allows the next request to succeed", async (phase) => {
    vi.useFakeTimers();
    const lifecycle = new AbortController();
    let requestSignal: AbortSignal | null = null;
    const mockFetch = vi.fn<typeof fetch>()
      .mockImplementationOnce(async (_url, options) => {
        const signal = options?.signal;
        if (!signal) throw new Error("Expected a request signal");
        requestSignal = signal;
        const stall = () => new Promise<never>((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
        if (phase === "headers") return stall();
        return { ok: true, status: 200, redirected: false, json: stall } as unknown as Response;
      })
      .mockResolvedValueOnce(Response.json(progress));
    vi.stubGlobal("fetch", mockFetch);

    const stalled = requestCrawlProgress(endpoint, lifecycle.signal);
    try {
      await vi.advanceTimersByTimeAsync(4_000);
      expect(requestSignal).toMatchObject({ aborted: true });
      await expect(stalled).resolves.toBe("retry");
      expect(lifecycle.signal.aborted).toBe(false);
      await expect(requestCrawlProgress(endpoint, lifecycle.signal)).resolves.toEqual(progress);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      lifecycle.abort();
      await stalled;
    }
  });
});
