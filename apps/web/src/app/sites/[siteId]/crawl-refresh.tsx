"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { SiteWorkspaceRepository } from "@website-bot-scroll/db/site-workspace";

type Progress = NonNullable<Awaited<ReturnType<SiteWorkspaceRepository["getCrawlProgress"]>>>;
const POLL_INTERVAL_MS = 5_000;
const STATUS_REQUEST_TIMEOUT_MS = 4_000;

export async function requestCrawlProgress(endpoint: string, signal: AbortSignal): Promise<Progress | "refresh" | "retry"> {
  if (signal.aborted) return "retry";
  const request = new AbortController();
  const abort = () => request.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, STATUS_REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(endpoint, { signal: request.signal, cache: "no-store" });
    if (request.signal.aborted) return "retry";
    if (response.redirected || response.status === 401 || response.status === 404) return "refresh";
    if (!response.ok) return "retry";
    const update: Progress = await response.json();
    return request.signal.aborted ? "retry" : update;
  } catch {
    return "retry";
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}

export function useCrawlProgress(endpoint: string, active: boolean): Progress | null {
  const router = useRouter();
  const [progress, setProgress] = useState<Progress | null>(null);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let fetching = false;
    let finished = false;
    const refresh = async () => {
      if (finished || fetching || document.visibilityState !== "visible") return;
      fetching = true;
      try {
        const update = await requestCrawlProgress(endpoint, controller.signal);
        if (controller.signal.aborted || update === "retry") return;
        if (update === "refresh" || (update.status !== "PENDING" && update.status !== "RUNNING")) {
          finished = true;
          router.refresh();
        } else {
          setProgress(update);
        }
      } finally {
        fetching = false;
      }
    };
    const timer = window.setInterval(refresh, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, endpoint, router]);
  return active ? progress : null;
}
