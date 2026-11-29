import { loadEnv, type AppEnv } from "@website-bot-scroll/config";
import { createCrawlWorker } from "./crawl-worker.js";

type WorkerRuntime = { close(): Promise<void>; waitUntilReady?(): Promise<unknown> };

export function startWorker(
  source: NodeJS.ProcessEnv,
  write: (message: string) => void = console.log,
  createRuntime: (environment: AppEnv) => WorkerRuntime = createCrawlWorker,
): WorkerRuntime {
  const environment = loadEnv(source);
  const runtime = createRuntime(environment);
  const report = (event: string) => write(JSON.stringify({ component: "worker", event }));
  if (runtime.waitUntilReady) {
    report("starting");
    void runtime.waitUntilReady().then(() => report("ready"), () => report("redis_connection_failed"));
  } else {
    report("ready");
  }
  return runtime;
}

if (process.env.NODE_ENV !== "test") {
  const runtime = startWorker(process.env);
  const shutdown = async () => { await runtime.close(); };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
