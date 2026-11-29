import { randomUUID } from "node:crypto";
import type { OrganizationId, SiteId, UserId } from "@website-bot-scroll/domain/ids";
import { organizationId, siteId } from "@website-bot-scroll/domain/ids";
import type { Site } from "@website-bot-scroll/domain/site";
import type { Prisma } from "../../generated/prisma/client.js";
import type { DatabaseClient } from "../client.js";

export type OwnerDeclarationScope = {
  seed_urls: string[];
  allowed_hosts: string[];
  include_patterns: string[];
  exclude_patterns: string[];
};

export type WorkspaceAuthorization = {
  id: string;
  organizationId: OrganizationId;
  siteId: SiteId;
  description: string;
  scope: OwnerDeclarationScope;
  createdAt: Date;
  revokedAt: Date | null;
};

export type WorkspaceCrawlError = {
  code: string;
  message: string;
  url: string | null;
  retryable: boolean;
};

export type CrawlRateLimitDetails = { request: "page" | "robots"; url: string; receivedAt: string };

export type WorkspaceCrawlRun = {
  id: string;
  status: "PENDING" | "RUNNING" | "COMPLETED" | "PARTIAL" | "FAILED" | "CANCELLED";
  createdAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  stopReason: string | null;
  coverage: {
    discovered: number;
    attempted: number;
    collected: number;
    failed: number;
    unattempted: number | null;
  };
  errors: WorkspaceCrawlError[];
  reportSaved?: boolean;
  retryAfterAt?: string;
  rateLimit?: CrawlRateLimitDetails;
};

export type WorkspaceCrawlPage = { url: string; statusCode: number | null };
export type WorkspaceCrawlHistoryItem = Pick<WorkspaceCrawlRun, "id" | "status" | "createdAt" | "finishedAt"> & {
  collected: number;
  reportSaved: boolean;
};

export type SiteWorkspace = {
  site: Site;
  authorization: WorkspaceAuthorization | null;
  latestRun: WorkspaceCrawlRun | null;
};

export type AuthorizeOwnerDeclarationInput = {
  organizationId: OrganizationId;
  siteId: SiteId;
  userId: UserId;
};

function toSite(record: {
  id: string;
  organizationId: string;
  name: string;
  origin: string;
  createdAt: Date;
  updatedAt: Date;
}): Site {
  return {
    ...record,
    id: siteId(record.id),
    organizationId: organizationId(record.organizationId),
  };
}

function toAuthorization(record: {
  id: string;
  organizationId: string;
  siteId: string;
  description: string;
  scope: unknown;
  createdAt: Date;
  revokedAt: Date | null;
}): WorkspaceAuthorization {
  return {
    ...record,
    organizationId: organizationId(record.organizationId),
    siteId: siteId(record.siteId),
    scope: record.scope as OwnerDeclarationScope,
  };
}

function ownerDeclarationScope(origin: string): OwnerDeclarationScope {
  const registeredOrigin = new URL(origin);
  return { seed_urls: [`${registeredOrigin.origin}/`], allowed_hosts: [registeredOrigin.hostname], include_patterns: [], exclude_patterns: [] };
}

function isOwnerDeclaration(record: { description: string; scope: unknown }, origin: string): boolean {
  if (record.description !== "Owner-declared crawl authorization" || !record.scope || typeof record.scope !== "object" || Array.isArray(record.scope)) return false;
  const actual = record.scope as Record<string, unknown>;
  const expected = ownerDeclarationScope(origin);
  return Object.keys(actual).length === 4
    && JSON.stringify(actual.seed_urls) === JSON.stringify(expected.seed_urls)
    && JSON.stringify(actual.allowed_hosts) === JSON.stringify(expected.allowed_hosts)
    && JSON.stringify(actual.include_patterns) === "[]"
    && JSON.stringify(actual.exclude_patterns) === "[]";
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

const reportRelations = {
  errors: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
  evidenceErrors: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }] },
} satisfies Prisma.CrawlRunInclude;

function toCrawlReport(run: Prisma.CrawlRunGetPayload<{ include: typeof reportRelations }>): WorkspaceCrawlRun {
  const frontier = run.frontier && typeof run.frontier === "object" && !Array.isArray(run.frontier) ? run.frontier : null;
  const retryAfterAt = frontier?.retryAfterAt;
  const rateLimit = frontier?.rateLimit;
  let rateLimitDetails: CrawlRateLimitDetails | undefined;
  if (run.stopReason === "rate_limited" && rateLimit && typeof rateLimit === "object" && !Array.isArray(rateLimit)) {
    const { request, url, receivedAt } = rateLimit;
    if ((request === "page" || request === "robots") && typeof url === "string"
      && typeof receivedAt === "string" && Number.isFinite(Date.parse(receivedAt))) {
      rateLimitDetails = { request, url, receivedAt };
    }
  }
  return {
    id: run.id,
    status: run.status,
    createdAt: run.createdAt,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    stopReason: run.stopReason,
    reportSaved: run.frozenAt !== null,
    ...(run.stopReason === "rate_limited" && typeof retryAfterAt === "string" && Number.isFinite(Date.parse(retryAfterAt)) ? { retryAfterAt } : {}),
    ...(rateLimitDetails ? { rateLimit: rateLimitDetails } : {}),
    coverage: {
      discovered: run.discoveredCount,
      attempted: run.attemptedCount,
      collected: run.collectedCount,
      failed: run.failedCount,
      unattempted: run.unattemptedCount,
    },
    errors: [
      ...run.errors.map(({ code, message, url, retryable }) => ({ code, message, url, retryable })),
      ...run.evidenceErrors.map(({ code, retryable }) => ({
        code,
        message: code === "timeout" ? "The page request timed out."
          : code === "evidence_persistence_error" ? "The page was fetched, but its evidence could not be saved."
          : code === "robots_disallowed" ? "The website’s robots.txt rules blocked a redirect destination."
          : /^http_[1-5]\d{2}$/.test(code) ? `The page returned HTTP ${code.slice(5)}.`
          : "The page could not be collected.",
        url: null,
        retryable,
      })),
    ],
  };
}

export class SiteWorkspaceRepository {
  constructor(private readonly prisma: DatabaseClient) {}

  async get(tenantId: OrganizationId, id: SiteId): Promise<SiteWorkspace | null> {
    const record = await this.prisma.site.findFirst({
      where: { id, organizationId: tenantId },
      include: {
        exportAuthorizations: {
          where: { revokedAt: null },
          orderBy: { createdAt: "desc" },
        },
        crawlRuns: {
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 1,
          include: reportRelations,
        },
      },
    });
    if (!record) return null;

    const authorization = record.exportAuthorizations.find((candidate) => isOwnerDeclaration(candidate, record.origin));
    const latestRun = record.crawlRuns[0];
    return {
      site: toSite(record),
      authorization: authorization ? toAuthorization(authorization) : null,
      latestRun: latestRun ? toCrawlReport(latestRun) : null,
    };
  }

  async getCrawlRun(tenantId: OrganizationId, id: SiteId, runId: string): Promise<WorkspaceCrawlRun | null> {
    const run = await this.prisma.crawlRun.findFirst({
      where: { id: runId, siteId: id, organizationId: tenantId },
      include: reportRelations,
    });
    return run ? toCrawlReport(run) : null;
  }

  async listCrawlHistory(tenantId: OrganizationId, id: SiteId): Promise<WorkspaceCrawlHistoryItem[]> {
    const runs = await this.prisma.crawlRun.findMany({
      where: { siteId: id, organizationId: tenantId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 12,
      select: { id: true, status: true, createdAt: true, finishedAt: true, collectedCount: true, frozenAt: true },
    });
    return runs.map(({ collectedCount, frozenAt, ...run }) => ({
      ...run, collected: collectedCount, reportSaved: frozenAt !== null,
    }));
  }

  async getCrawlProgress(tenantId: OrganizationId, id: SiteId, runId: string) {
    const run = await this.prisma.crawlRun.findFirst({
      where: { id: runId, siteId: id, organizationId: tenantId },
      select: {
        status: true, startedAt: true, stopReason: true, discoveredCount: true,
        attemptedCount: true, collectedCount: true, failedCount: true, unattemptedCount: true,
      },
    });
    if (!run) return null;
    return {
      status: run.status, startedAt: run.startedAt?.toISOString() ?? null, stopReason: run.stopReason,
      coverage: {
        discovered: run.discoveredCount, attempted: run.attemptedCount, collected: run.collectedCount,
        failed: run.failedCount, unattempted: run.unattemptedCount,
      },
    };
  }

  async getCrawlPages(tenantId: OrganizationId, id: SiteId, runId: string): Promise<WorkspaceCrawlPage[] | null> {
    const run = await this.prisma.crawlRun.findFirst({
      where: { id: runId, siteId: id, organizationId: tenantId, frozenAt: { not: null } },
      select: {
        evidencePages: {
          orderBy: { position: "asc" },
          select: { finalUrl: true, transactions: { orderBy: { position: "desc" }, take: 1, select: { statusCode: true } } },
        },
      },
    });
    return run?.evidencePages.map(({ finalUrl, transactions }) => ({
      url: finalUrl, statusCode: transactions[0]?.statusCode ?? null,
    })) ?? null;
  }

  async authorizeOwnerDeclaration(
    input: AuthorizeOwnerDeclarationInput,
  ): Promise<WorkspaceAuthorization | null> {
    const authorize = () => this.prisma.$transaction(async (transaction) => {
      const site = await transaction.site.findFirst({
        where: { id: input.siteId, organizationId: input.organizationId },
        select: { id: true, organizationId: true, origin: true },
      });
      if (!site) return null;

      const now = new Date();
      await transaction.exportAuthorization.updateMany({
        where: { organizationId: input.organizationId, siteId: input.siteId, revokedAt: null },
        data: { revokedAt: now },
      });

      const scope = ownerDeclarationScope(site.origin);
      const authorization = await transaction.exportAuthorization.create({
        data: {
          id: `owner-declaration-${randomUUID()}`,
          organizationId: input.organizationId,
          siteId: input.siteId,
          description: "Owner-declared crawl authorization",
          scope,
        },
      });
      await transaction.auditEvent.create({
        data: {
          organizationId: input.organizationId,
          userId: input.userId,
          siteId: input.siteId,
          action: "site.crawl_authorized",
          targetId: authorization.id,
          metadata: { authorization_type: "owner_declaration" },
        },
      });
      return toAuthorization(authorization);
    });
    try { return await authorize(); }
    catch (error) { if (!isUniqueViolation(error)) throw error; return authorize(); }
  }
}
