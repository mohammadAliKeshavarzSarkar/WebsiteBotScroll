import type { WorkspaceCrawlPage, WorkspaceCrawlRun } from "@website-bot-scroll/db/site-workspace";

export const crawlStatusLabels: Record<WorkspaceCrawlRun["status"], string> = {
  PENDING: "Queued", RUNNING: "Crawling", COMPLETED: "Crawl complete",
  PARTIAL: "Crawl finished with limitations", FAILED: "Crawl failed", CANCELLED: "Crawl cancelled",
};

export function unattemptedPages(coverage: WorkspaceCrawlRun["coverage"]): number {
  return coverage.unattempted ?? Math.max(0, coverage.discovered - coverage.attempted);
}

export function filterCrawlPages(pages: WorkspaceCrawlPage[], search: string, response: string): WorkspaceCrawlPage[] {
  const query = search.trim().toLowerCase();
  return pages.filter(({ url, statusCode }) => {
    const statusGroup = statusCode === null ? "unavailable" : `${Math.floor(statusCode / 100)}xx`;
    return url.toLowerCase().includes(query) && (response === "all" || statusGroup === response);
  });
}

function indexPages(pages: WorkspaceCrawlPage[]): Map<string, WorkspaceCrawlPage> {
  const index = new Map<string, WorkspaceCrawlPage>();
  for (const page of pages) if (!index.has(page.url)) index.set(page.url, page);
  return index;
}

export function compareCrawlPages(baseline: WorkspaceCrawlPage[], selected: WorkspaceCrawlPage[]) {
  const before = indexPages(baseline);
  const after = indexPages(selected);
  const onlySelected: WorkspaceCrawlPage[] = [];
  const statusChanges: { url: string; baseline: number; selected: number }[] = [];
  for (const page of after.values()) {
    const prior = before.get(page.url);
    if (!prior) onlySelected.push(page);
    else if (prior.statusCode !== null && page.statusCode !== null && prior.statusCode !== page.statusCode) {
      statusChanges.push({ url: page.url, baseline: prior.statusCode, selected: page.statusCode });
    }
  }
  const onlyBaseline = [...before.values()].filter(({ url }) => !after.has(url));
  return { onlySelected, onlyBaseline, statusChanges };
}

function csvField(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  const safe = /^\s*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function crawlReportCsv(run: Pick<WorkspaceCrawlRun, "id" | "status" | "stopReason" | "coverage">, pages: WorkspaceCrawlPage[]): string {
  const coverage = run.coverage;
  const rows = [
    ["record_type", "run_id", "final_url", "http_status", "outcome", "stop_reason", "discovered", "attempted", "collected", "failed", "not_attempted"],
    ["summary", run.id, "", "", run.status, run.stopReason, coverage.discovered, coverage.attempted, coverage.collected, coverage.failed, unattemptedPages(coverage)],
    ...pages.map(({ url, statusCode }) => ["page", run.id, url, statusCode, "", "", "", "", "", "", ""]),
  ];
  return rows.map((row) => row.map(csvField).join(",")).join("\r\n") + "\r\n";
}
