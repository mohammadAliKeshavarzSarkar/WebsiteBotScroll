"use client";

import type { WorkspaceCrawlRun } from "@website-bot-scroll/db/site-workspace";
import { useCrawlProgress } from "./crawl-refresh";
import { CollectedPages } from "./collected-pages";

const runLabels: Record<WorkspaceCrawlRun["status"], string> = {
  PENDING: "Queued", RUNNING: "Crawling", COMPLETED: "Crawl complete",
  PARTIAL: "Crawl finished with limitations", FAILED: "Crawl failed", CANCELLED: "Crawl cancelled",
};

const stopMessages: Record<string, string> = {
  frontier_exhausted: "Finished checking the pages found within this crawl’s scope.",
  page_limit_reached: "Stopped at the configured page limit.",
  duration_limit_reached: "Stopped at the configured time limit.",
  rate_limited: "The website returned HTTP 429 (Too Many Requests). The crawler stopped sending requests and saved the pages it collected.",
  robots_disallowed: "Some pages were skipped because of robots.txt rules.",
  frontier_checkpoint_missing: "Some URLs from the interrupted crawl could not be recovered.",
  worker_error: "The worker could not finish this crawl.",
};

const completionDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 1) return "Under 1 second";
  if (seconds === 1) return "1 second";
  if (seconds < 60) return `${seconds} seconds`;
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

export function CrawlSummary({ initialRun, siteId }: { initialRun: WorkspaceCrawlRun; siteId: string }) {
  const endpoint = `/api/sites/${encodeURIComponent(siteId)}/crawl/${encodeURIComponent(initialRun.id)}`;
  const progress = useCrawlProgress(endpoint, initialRun.status === "PENDING" || initialRun.status === "RUNNING");
  const run = progress ? {
    ...initialRun, ...progress,
    startedAt: progress.startedAt === null ? null : new Date(progress.startedAt),
  } : initialRun;
  const { coverage, startedAt, finishedAt, errors } = run;
  const errorGroups = new Map<string, { message: string; url: string | null; count: number }>();
  for (const { code, message, url } of errors) {
    const key = JSON.stringify([code, message, url]);
    const group = errorGroups.get(key);
    if (group) group.count += 1;
    else errorGroups.set(key, { message, url, count: 1 });
  }
  const duration = startedAt && finishedAt ? formatDuration(finishedAt.getTime() - startedAt.getTime()) : null;
  const queueWait = startedAt ? formatDuration(startedAt.getTime() - run.createdAt.getTime()) : null;
  const saving = run.status === "RUNNING" && run.stopReason !== null;
  const notAttempted = coverage.unattempted ?? Math.max(0, coverage.discovered - coverage.attempted);
  const reason = run.stopReason && Object.hasOwn(stopMessages, run.stopReason) ? stopMessages[run.stopReason] : null;
  const metrics = [
    { label: "Pages collected", value: coverage.collected },
    { label: "Pages failed", value: coverage.failed },
    { label: "Pages discovered", value: coverage.discovered },
    { label: "Not attempted", value: notAttempted },
  ];
  return <>
    <div className="crawl-outcome" data-outcome={run.status.toLowerCase()} role="status">
      <h3><span className="crawl-outcome-dot" aria-hidden="true" />{saving ? "Saving results" : runLabels[run.status]}</h3>
      {saving ? <p>Page collection has ended. The worker is saving the crawl report.</p>
        : reason || run.status === "PENDING" ? <p>{reason ?? "Waiting for a crawl worker. The time limit starts when the crawl begins."}</p> : null}
      {!saving && run.stopReason === "rate_limited" ? <p>{run.retryAfterAt
        ? <>Website’s suggested retry time: <time dateTime={run.retryAfterAt}>{completionDate.format(new Date(run.retryAfterAt))} UTC</time>.</>
        : "Wait before starting another crawl."}</p> : null}
      {finishedAt || queueWait ? <div className="crawl-run-meta">
        {finishedAt ? <time dateTime={finishedAt.toISOString()}>{completionDate.format(finishedAt)} UTC</time> : null}
        {queueWait ? <span>Queue wait: {queueWait}</span> : null}
        {duration ? <span>Processing time: {duration}</span> : null}
      </div> : null}
    </div>
    {coverage.discovered > 0 ? <div className="crawl-coverage">
      <div><strong>Collection coverage</strong><span>{coverage.collected} of {coverage.discovered} pages collected</span></div>
      <meter min={0} max={coverage.discovered} value={coverage.collected} aria-label="Collection coverage" />
    </div> : null}
    <dl className="coverage-grid">
      {metrics.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {run.reportSaved && coverage.collected > 0 ? <CollectedPages endpoint={endpoint} count={coverage.collected} key={run.id} /> : null}
    {errors.length ? <details className="crawl-result-details" open>
      <summary>Collection errors ({errors.length})</summary>
      <ul className="error-list">{Array.from(errorGroups, ([key, error]) => <li key={key}>
        {error.message}{error.count > 1 ? ` (${error.count} requests)` : ""}{error.url ? <> <span>{error.url}</span></> : null}
      </li>)}</ul>
    </details> : null}
  </>;
}
