import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { organizationId, siteId as toSiteId } from "@website-bot-scroll/domain/ids";
import { AuthenticationRequired, requireOwnerSession } from "../../../lib/auth";
import { getAuthStore } from "../../../lib/server-auth-store";
import { getSiteWorkspaceRepository } from "../../../lib/server-site-workspace-repository";
import { SiteDetailView } from "./site-detail-view";

const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;
const runIdPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export default async function SiteDetailPage({ params, searchParams }: { params: Promise<{ siteId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { siteId } = await params;
  let session;
  try { session = await requireOwnerSession(new Request(`http://localhost/sites/${siteId}`, { headers: await headers() }), getAuthStore()); }
  catch (error) { if (error instanceof AuthenticationRequired) redirect(error.location); throw error; }
  const tenant = organizationId(session.organizationId);
  const site = toSiteId(siteId);
  const repository = getSiteWorkspaceRepository();
  const [workspace, query] = await Promise.all([repository.get(tenant, site), searchParams]);
  if (!workspace) notFound();
  const requestedRun = query.run;
  if (requestedRun !== undefined && (typeof requestedRun !== "string" || !runIdPattern.test(requestedRun))) notFound();
  const runId = requestedRun?.toLowerCase();
  const selectedRun = runId && runId !== workspace.latestRun?.id
    ? await repository.getCrawlRun(tenant, site, runId)
    : workspace.latestRun;
  if (runId && !selectedRun) notFound();
  const error = first(query.error);
  return <SiteDetailView site={workspace.site} authorization={workspace.authorization} latestRun={workspace.latestRun} selectedRun={selectedRun} feedback={{ ...(first(query.authorized) === "1" ? { authorized: true } : {}), ...(error ? { error } : {}) }} />;
}
