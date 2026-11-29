import { CrawlOverlapError } from "@website-bot-scroll/queue/client";
import { AuthenticationRequired, requireOwnerSession, type AuthStore } from "../../../../../lib/auth";
import { parseStartCrawlInput } from "../../../../../lib/crawl-input";
import { CrawlAuthorizationRequiredError, CrawlSiteNotFoundError, CrawlWorkerUnavailableError, getCrawlService, type CrawlService } from "../../../../../lib/server-crawl-service";
import { getAuthStore } from "../../../../../lib/server-auth-store";
import { redirectWithinSite } from "../../../../../lib/same-origin-redirect";

type Dependencies = { authStore: AuthStore; crawl: CrawlService };
const errorRedirect = (siteId: string, message: string) => redirectWithinSite(`/sites/${encodeURIComponent(siteId)}?${new URLSearchParams({ error: message })}`);

export async function startSiteCrawl(request: Request, siteId: string, dependencies: Dependencies): Promise<Response> {
  let session;
  try { session = await requireOwnerSession(request, dependencies.authStore); }
  catch (error) { if (error instanceof AuthenticationRequired) return redirectWithinSite(error.location); throw error; }
  try { await dependencies.crawl.requireSite({ organizationId: session.organizationId, siteId }); }
  catch (error) { if (error instanceof CrawlSiteNotFoundError) return new Response("Not found", { status: 404 }); throw error; }
  const form = await request.formData();
  let limits;
  try { limits = parseStartCrawlInput({ maxPages: form.get("maxPages") ?? undefined, maxDepth: form.get("maxDepth") ?? undefined, maxDurationSeconds: form.get("maxDurationSeconds") ?? undefined }); }
  catch (error) { return errorRedirect(siteId, error instanceof Error ? error.message : "Crawl controls are invalid"); }
  try {
    const runId = await dependencies.crawl.start({ organizationId: session.organizationId, userId: session.userId, siteId, limits });
    return redirectWithinSite(`/sites/${encodeURIComponent(siteId)}?run=${encodeURIComponent(runId)}`);
  } catch (error) {
    if (error instanceof CrawlSiteNotFoundError) return new Response("Not found", { status: 404 });
    if (error instanceof CrawlAuthorizationRequiredError) return errorRedirect(siteId, "Authorize this website before starting a crawl");
    if (error instanceof CrawlWorkerUnavailableError) return errorRedirect(siteId, "No crawl worker is connected. Start the worker, then try again.");
    if (error instanceof CrawlOverlapError || (error instanceof Error && error.name === "CrawlOverlapError")) return errorRedirect(siteId, "A crawl is already active for this website");
    return errorRedirect(siteId, "The crawl queue is unavailable. Check Redis and the worker, then try again.");
  }
}

export async function POST(request: Request, context: { params: Promise<{ siteId: string }> }): Promise<Response> {
  const { siteId } = await context.params;
  return startSiteCrawl(request, siteId, { authStore: getAuthStore(), crawl: getCrawlService() });
}
