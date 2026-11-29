"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { SiteWorkspaceRepository } from "@website-bot-scroll/db/site-workspace";

type Progress = NonNullable<Awaited<ReturnType<SiteWorkspaceRepository["getCrawlProgress"]>>>;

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
        const response = await fetch(endpoint, { signal: controller.signal, cache: "no-store" });
        if (response.redirected || response.status === 401 || response.status === 404) {
          finished = true;
          router.refresh();
        } else if (response.ok) {
          const update: Progress = await response.json();
          if (controller.signal.aborted) return;
          if (update.status === "PENDING" || update.status === "RUNNING") {
            setProgress(update);
          } else {
            finished = true;
            router.refresh();
          }
        }
      } catch {
        // Keep the last confirmed status and retry on the next visible tick.
      } finally {
        fetching = false;
      }
    };
    const timer = window.setInterval(refresh, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, endpoint, router]);
  return active ? progress : null;
}
