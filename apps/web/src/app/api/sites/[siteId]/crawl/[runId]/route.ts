import { organizationId, siteId as toSiteId } from "@website-bot-scroll/domain/ids";
import type { SiteWorkspaceRepository } from "@website-bot-scroll/db/site-workspace";
import { AuthenticationRequired, requireOwnerSession, type AuthStore } from "../../../../../../lib/auth";
import { getAuthStore } from "../../../../../../lib/server-auth-store";
import { getSiteWorkspaceRepository } from "../../../../../../lib/server-site-workspace-repository";
import { crawlReportCsv } from "../../../../../../lib/crawl-report";

type Dependencies = { authStore: AuthStore; workspace: Pick<SiteWorkspaceRepository, "getCrawlProgress" | "getCrawlPages" | "getCrawlRun"> };
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store" };

export async function readCrawl(request: Request, siteId: string, runId: string, { authStore, workspace }: Dependencies): Promise<Response> {
  let session;
  try { session = await requireOwnerSession(request, authStore); }
  catch (error) {
    if (error instanceof AuthenticationRequired) return new Response(null, { status: 401, headers });
    throw error;
  }
  if (!uuid.test(siteId) || !uuid.test(runId)) return new Response(null, { status: 404, headers });
  const tenant = organizationId(session.organizationId);
  const site = toSiteId(siteId);
  const view = new URL(request.url).searchParams.get("view");
  if (view === "csv") {
    const run = await workspace.getCrawlRun(tenant, site, runId);
    if (!run?.reportSaved) return new Response(null, { status: 404, headers });
    const pages = await workspace.getCrawlPages(tenant, site, runId);
    if (!pages) return new Response(null, { status: 404, headers });
    return new Response(crawlReportCsv(run, pages), { headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="crawl-${runId}.csv"`,
      "X-Content-Type-Options": "nosniff",
    } });
  }
  if (view !== null && view !== "pages") return new Response(null, { status: 400, headers });
  const result = view === "pages" ? await workspace.getCrawlPages(tenant, site, runId) : await workspace.getCrawlProgress(tenant, site, runId);
  return result === null ? new Response(null, { status: 404, headers }) : Response.json(result, { headers });
}

export async function GET(request: Request, context: { params: Promise<{ siteId: string; runId: string }> }) {
  const { siteId, runId } = await context.params;
  return readCrawl(request, siteId, runId, { authStore: getAuthStore(), workspace: getSiteWorkspaceRepository() });
}
