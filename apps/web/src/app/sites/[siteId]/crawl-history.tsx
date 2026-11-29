import type { WorkspaceCrawlHistoryItem, WorkspaceCrawlRun } from "@website-bot-scroll/db/site-workspace";
import { crawlStatusLabels, type compareCrawlPages } from "../../../lib/crawl-report";

const dateLabel = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const reportDate = (run: Pick<WorkspaceCrawlRun, "finishedAt" | "createdAt">) => run.finishedAt ?? run.createdAt;

export type CrawlComparison = {
  baseline: WorkspaceCrawlRun;
  changes: ReturnType<typeof compareCrawlPages>;
};

export function CrawlHistory({ siteId, history, selected }: {
  siteId: string;
  history: WorkspaceCrawlHistoryItem[];
  selected: WorkspaceCrawlRun | null;
}) {
  if (!history.length) return null;
  const sitePath = `/sites/${encodeURIComponent(siteId)}`;
  return <section className="detail-panel crawl-history" aria-labelledby="crawl-history-title">
    <h2 id="crawl-history-title">Crawl history</h2>
    <p>Latest {history.length} {history.length === 1 ? "run" : "runs"} · Times in UTC</p>
    <ul className="crawl-history-list">
      {history.map((run) => {
        const date = reportDate(run);
        const open = run.id === selected?.id;
        const compare = selected?.reportSaved && run.reportSaved && !open
          ? `${sitePath}?${new URLSearchParams({ run: selected.id, compare: run.id })}#crawl-comparison`
          : null;
        return <li key={run.id}>
          <div><a href={`${sitePath}?${new URLSearchParams({ run: run.id })}`} aria-current={open ? "page" : undefined}>
            <time dateTime={date.toISOString()}>{dateLabel.format(date)}</time>
          </a><span>{crawlStatusLabels[run.status]} · {run.collected} collected</span></div>
          {compare ? <a className="text-link" href={compare}>Compare with this report</a> : null}
        </li>;
      })}
    </ul>
  </section>;
}

export function CrawlComparisonView({ comparison, selected }: { comparison: CrawlComparison; selected: WorkspaceCrawlRun }) {
  const { onlySelected, onlyBaseline, statusChanges } = comparison.changes;
  return <section className="detail-panel crawl-history" id="crawl-comparison" aria-labelledby="crawl-comparison-title">
    <h2 id="crawl-comparison-title">Compare crawl reports</h2>
    <p>Comparing {dateLabel.format(reportDate(comparison.baseline))} UTC with this report from {dateLabel.format(reportDate(selected))} UTC.</p>
    <p>A URL can be absent because a crawl stopped early or didn’t reach it. This comparison uses unique final URLs and the first response recorded for each.</p>
    <dl className="coverage-grid">
      <div><dt>Only in this report</dt><dd>{onlySelected.length}</dd></div>
      <div><dt>Only in comparison report</dt><dd>{onlyBaseline.length}</dd></div>
      <div><dt>HTTP status changed</dt><dd>{statusChanges.length}</dd></div>
    </dl>
    {onlySelected.length ? <details className="crawl-result-details"><summary>URLs seen only in this report</summary>
      <ul className="error-list">{onlySelected.map(({ url }) => <li key={url}>{url}</li>)}</ul>
    </details> : null}
    {onlyBaseline.length ? <details className="crawl-result-details"><summary>URLs seen only in the comparison report</summary>
      <ul className="error-list">{onlyBaseline.map(({ url }) => <li key={url}>{url}</li>)}</ul>
    </details> : null}
    {statusChanges.length ? <details className="crawl-result-details" open><summary>HTTP status changes</summary>
      <ul className="error-list">{statusChanges.map(({ url, baseline, selected: status }) => <li key={url}>
        {url} · Comparison HTTP {baseline}, this report HTTP {status}
      </li>)}</ul>
    </details> : null}
  </section>;
}
