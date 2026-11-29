import type { OwnerDeclarationScope, WorkspaceCrawlHistoryItem, WorkspaceCrawlRun } from "@website-bot-scroll/db/site-workspace";
import { CrawlSummary } from "./crawl-summary";
import { CrawlComparisonView, CrawlHistory, type CrawlComparison } from "./crawl-history";

type SiteSummary = { id: string; name: string; origin: string };
type AuthorizationSummary = { id: string; description: string; scope: OwnerDeclarationScope; createdAt: Date };
type Feedback = { authorized?: boolean; error?: string };

export function SiteDetailView({ site, authorization, latestRun, selectedRun = latestRun, history = [], comparison, feedback = {} }: {
  site: SiteSummary;
  authorization: AuthorizationSummary | null;
  latestRun: WorkspaceCrawlRun | null;
  selectedRun?: WorkspaceCrawlRun | null;
  history?: WorkspaceCrawlHistoryItem[];
  comparison?: CrawlComparison;
  feedback?: Feedback;
}) {
  const activeRun = latestRun?.status === "PENDING" || latestRun?.status === "RUNNING";
  const showingHistory = selectedRun !== null && selectedRun.id !== latestRun?.id;
  const reportActive = selectedRun?.status === "PENDING" || selectedRun?.status === "RUNNING";
  return <main className="workspace-shell detail-shell">
    <header className="workspace-header"><a className="brand" href="/"><span className="brand-mark" aria-hidden="true">W</span><span>WebsiteBotScroll</span></a><a className="text-link" href="/sites">← All websites</a></header>
    <section className="detail-hero"><div><p className="eyebrow">Registered website</p><h1>{site.name}</h1><p className="detail-origin">{site.origin}</p></div><span className={`status-chip ${authorization ? "status-ready" : ""}`}>{authorization ? "Authorized" : "Authorization required"}</span></section>
    {feedback.authorized ? <div className="notice notice-success" role="status"><strong>Authorization recorded.</strong> You can now configure a bounded manual crawl.</div> : null}
    {feedback.error ? <div className="notice notice-error" role="alert">{feedback.error}</div> : null}
    <div className="detail-grid">
      <section className="detail-panel"><p className="panel-kicker">Step 2 of 3</p><h2>Owner declaration</h2>
        {authorization ? <><h3>Authorized for bounded collection</h3><p>This owner declaration is recorded permission, not technical domain verification.</p><dl className="scope-list"><div><dt>Seed URL</dt><dd>{authorization.scope.seed_urls.join(", ")}</dd></div><div><dt>Allowed host</dt><dd>{authorization.scope.allowed_hosts.join(", ")}</dd></div></dl></> : <><p>Confirm that you own this website or have permission to crawl it. This is an owner declaration, not technical domain verification.</p><form className="site-form" method="post" action={`/api/sites/${site.id}/authorize`}><label className="check-row"><input name="declaration" type="checkbox" required /> I own this website or have permission to crawl it.</label><button className="button button-primary form-submit" type="submit">Record authorization</button></form></>}
      </section>
      <section className="detail-panel"><h2>{showingHistory ? "Crawl report" : "Latest crawl"}</h2>
        {showingHistory ? <p><a className="text-link" href={`/sites/${encodeURIComponent(site.id)}`}>View latest crawl →</a></p> : null}
        <div data-active-run={reportActive ? "true" : "false"}>{!selectedRun ? <p className="muted-copy">No crawl has been run yet.</p> : <CrawlSummary key={selectedRun.id} initialRun={selectedRun} siteId={site.id} />}</div>
        {authorization ? activeRun ? <p className="muted-copy">{showingHistory ? "A newer crawl is active for this website." : "The summary updates automatically while this tab is visible."}</p> : <details className="crawl-result-details" open={!latestRun}><summary>{latestRun ? "Configure another crawl" : "Configure your first crawl"}</summary><form className="site-form crawl-form" method="post" action={`/api/sites/${site.id}/crawl`}><label>Maximum pages<input name="maxPages" type="number" min="1" max="100" step="1" defaultValue="25" required /></label><label>Maximum depth<input name="maxDepth" type="number" min="0" max="3" step="1" defaultValue="1" required /></label><label>Maximum duration (seconds)<input name="maxDurationSeconds" type="number" min="10" max="300" step="1" defaultValue="60" required /></label><p className="field-help">Maximum duration limits total crawl time. Each response is limited to 5 MiB. The registered host is the only allowed scope.</p><button className="button button-primary form-submit" type="submit">Start crawl</button></form></details> : null}
      </section>
    </div>
    {comparison && selectedRun ? <CrawlComparisonView comparison={comparison} selected={selectedRun} /> : null}
    <CrawlHistory siteId={site.id} history={history} selected={selectedRun} />
  </main>;
}
