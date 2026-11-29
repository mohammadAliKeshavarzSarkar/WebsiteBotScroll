"use client";

import type { WorkspaceCrawlRun } from "@website-bot-scroll/db/site-workspace";
import { useCrawlProgress } from "./crawl-refresh";
import { CollectedPages } from "./collected-pages";
import { crawlStatusLabels, unattemptedPages } from "../../../lib/crawl-report";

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
const diagnosticDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
const coverageAdvice: Record<string, string> = {
  page_limit_reached: "To check more of these URLs, use a higher page limit on a future crawl.",
  duration_limit_reached: "To give a future crawl more time, increase the duration limit.",
  robots_disallowed: "If you manage the site, check its robots.txt rules for the pages you expected to see.",
  frontier_checkpoint_missing: "Start a new crawl if you need coverage of URLs the interrupted crawl couldn’t recover.",
};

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
  const { coverage, startedAt, finishedAt, errors, rateLimit } = run;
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
  const notAttempted = unattemptedPages(coverage);
  const reason = run.stopReason && Object.hasOwn(stopMessages, run.stopReason) ? stopMessages[run.stopReason] : null;
  const advice = run.stopReason && Object.hasOwn(coverageAdvice, run.stopReason) ? coverageAdvice[run.stopReason] : null;
  const metrics = [
    { label: "Pages collected", value: coverage.collected },
    { label: "Pages failed", value: coverage.failed },
    { label: "Pages discovered", value: coverage.discovered },
    { label: "Not attempted", value: notAttempted },
  ];
  return <>
    <div className="crawl-outcome" data-outcome={run.status.toLowerCase()} role="status">
      <h3><span className="crawl-outcome-dot" aria-hidden="true" />{saving ? "Saving results" : crawlStatusLabels[run.status]}</h3>
      {saving ? <p>Page collection has ended. The worker is saving the crawl report.</p>
        : reason || run.status === "PENDING" ? <p>{reason ?? "Waiting for a crawl worker. The time limit starts when the crawl begins."}</p> : null}
      {finishedAt || queueWait ? <div className="crawl-run-meta">
        {finishedAt ? <time dateTime={finishedAt.toISOString()}>{completionDate.format(finishedAt)} UTC</time> : null}
        {queueWait ? <span>Queue wait: {queueWait}</span> : null}
        {duration ? <span>Processing time: {duration}</span> : null}
      </div> : null}
    </div>
    {!saving && run.stopReason === "rate_limited" ? <section className="crawl-rate-limit">
      <h4>Why the crawl stopped</h4>
      <p>A request hit a rate limit set by the website or a service in front of it. A limit can apply to a specific URL, to traffic from a shared IP address, or to the whole site. The response code alone cannot identify which rule was triggered.</p>
      {rateLimit ? <dl className="scope-list">
        <div><dt>{rateLimit.request === "robots" ? "robots.txt check" : "Page request"}</dt><dd>{rateLimit.url}</dd></div>
        <div><dt>429 received</dt><dd><time dateTime={rateLimit.receivedAt}>{diagnosticDate.format(new Date(rateLimit.receivedAt))} UTC</time></dd></div>
      </dl> : null}
      <h4>What to check next</h4>
      <ul className="error-list">
        <li>{run.retryAfterAt
          ? <>Website’s suggested retry time: <time dateTime={run.retryAfterAt}>{diagnosticDate.format(new Date(run.retryAfterAt))} UTC</time>.</>
          : "The website gave no usable retry time. Wait before starting another crawl and avoid repeated retries."}</li>
        <li>If you manage the website, check your hosting or CDN logs for HTTP 429 responses{rateLimit
          ? " using the request and time above" : finishedAt
          ? <> around <time dateTime={finishedAt.toISOString()}>{diagnosticDate.format(finishedAt)} UTC</time></>
          : " around the time the crawl stopped"}. If someone else manages it, share the crawl time and report with them.</li>
        <li>After waiting, start with a smaller page limit to check a few URLs. Increasing the maximum duration gives the crawl more time to run and does not slow requests down.</li>
      </ul>
    </section> : null}
    {coverage.discovered > 0 ? <div className="crawl-coverage">
      <div><strong>Collection coverage</strong><span>{coverage.collected} of {coverage.discovered} pages collected</span></div>
      <meter min={0} max={coverage.discovered} value={coverage.collected} aria-label="Collection coverage" />
    </div> : null}
    <dl className="coverage-grid">
      {metrics.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {finishedAt && (coverage.failed > 0 || notAttempted > 0) ? <ul className="error-list">
      {coverage.failed > 0 ? <li><strong>Failed.</strong> These pages were attempted without a saved page result. Check Collection errors for details.</li> : null}
      {notAttempted > 0 ? <li><strong>Not attempted.</strong> These URLs were discovered but never collected or attempted. {advice}</li> : null}
    </ul> : null}
    {run.reportSaved && coverage.collected > 0 ? <CollectedPages endpoint={endpoint} count={coverage.collected} key={run.id} /> : null}
    {run.reportSaved ? <p><a className="button button-small button-ghost" href={`${endpoint}?view=csv`} download>Download report CSV</a></p> : null}
    {errors.length ? <details className="crawl-result-details" open>
      <summary>Collection errors ({errors.length})</summary>
      <ul className="error-list">{Array.from(errorGroups, ([key, error]) => <li key={key}>
        {error.message}{error.count > 1 ? ` (${error.count} requests)` : ""}{error.url ? <> <span>{error.url}</span></> : null}
      </li>)}</ul>
    </details> : null}
  </>;
}
