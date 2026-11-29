import { describe, expect, it, vi } from "vitest";
import { startWorker } from "./index.js";

describe("startWorker", () => {
  it("logs a structured ready event and returns a closeable runtime", async () => {
    const write = vi.fn();
    const close = vi.fn(async () => undefined);
    let connect!: () => void;
    const connection = new Promise<void>((resolve) => { connect = resolve; });
    const runtime = startWorker(
      {
        DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/website_bot_scroll",
        REDIS_URL: "redis://localhost:6379",
        AUTH_SECRET: "a".repeat(32),
        APP_BASE_URL: "http://localhost:3000",
        CRAWLER_CONTACT_URL: "https://example.com/crawler",
        BOOTSTRAP_OWNER_EMAIL: "owner@example.com",
        BOOTSTRAP_OWNER_PASSWORD: "correct-horse-battery-staple",
      },
      write,
      () => ({ close, waitUntilReady: () => connection }),
    );

    const ready = JSON.stringify({ component: "worker", event: "ready" });
    expect(write).not.toHaveBeenCalledWith(ready);
    connect();
    await connection;
    expect(write).toHaveBeenCalledWith(ready);
    await runtime.close();
    expect(close).toHaveBeenCalledOnce();
  });
});
