/**
 * META API TRACKING SERVICE — Aggregation & reporting for Meta API call data
 *
 * Provides summary metrics, time series, breakdowns, and Meta App Review readiness checks.
 * All queries run on the MetaApiCall table populated by meta-api-tracking.ts.
 */

import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";

// ── Types ──

interface DateRange {
  from: Date;
  to: Date;
}

interface Filters {
  agencyId?: string;
  clientId?: string;
  source?: string;
  adAccountId?: string;
  success?: boolean;
  callType?: string;
}

export interface CallSummary {
  total: number;
  today: number;
  last7d: number;
  last15d: number;
  last30d: number;
  errorRate15d: number;
  errorRate30d: number;
  avgDurationMs: number;
}

export interface TimeseriesEntry {
  date: string;
  total: number;
  errors: number;
  reads: number;
  writes: number;
}

export interface BreakdownEntry {
  label: string;
  count: number;
  errorCount: number;
  errorRate: number;
}

export interface MetaReviewReadiness {
  calls15d: number;
  errorRate15d: number;
  targetCalls: number;
  targetMaxErrorRate: number;
  onTrack: boolean;
  projectedCalls30d: number;
  daysRemaining: number;
}

// ── Helpers ──

function buildWhere(dateRange?: DateRange, filters?: Filters): Prisma.MetaApiCallWhereInput {
  const where: Prisma.MetaApiCallWhereInput = {};

  if (dateRange) {
    where.createdAt = { gte: dateRange.from, lte: dateRange.to };
  }
  if (filters?.agencyId) where.agencyId = filters.agencyId;
  if (filters?.clientId) where.clientId = filters.clientId;
  if (filters?.source) where.source = filters.source;
  if (filters?.adAccountId) where.adAccountId = filters.adAccountId;
  if (filters?.success !== undefined) where.success = filters.success;
  if (filters?.callType) where.callType = filters.callType;

  return where;
}

function daysAgo(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(0, 0, 0, 0);
  return d;
}

function todayStart(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// ── Summary ──

export async function getCallSummary(filters?: Filters): Promise<CallSummary> {
  const now = new Date();

  const [total, today, last7d, last15d, last30d, errors15d, errors30d, avgDuration] = await Promise.all([
    prisma.metaApiCall.count({ where: buildWhere(undefined, filters) }),
    prisma.metaApiCall.count({ where: buildWhere({ from: todayStart(), to: now }, filters) }),
    prisma.metaApiCall.count({ where: buildWhere({ from: daysAgo(7), to: now }, filters) }),
    prisma.metaApiCall.count({ where: buildWhere({ from: daysAgo(15), to: now }, filters) }),
    prisma.metaApiCall.count({ where: buildWhere({ from: daysAgo(30), to: now }, filters) }),
    prisma.metaApiCall.count({ where: { ...buildWhere({ from: daysAgo(15), to: now }, filters), success: false } }),
    prisma.metaApiCall.count({ where: { ...buildWhere({ from: daysAgo(30), to: now }, filters), success: false } }),
    prisma.metaApiCall.aggregate({
      where: buildWhere({ from: daysAgo(30), to: now }, filters),
      _avg: { durationMs: true },
    }),
  ]);

  return {
    total,
    today,
    last7d,
    last15d,
    last30d,
    errorRate15d: last15d > 0 ? Number(((errors15d / last15d) * 100).toFixed(1)) : 0,
    errorRate30d: last30d > 0 ? Number(((errors30d / last30d) * 100).toFixed(1)) : 0,
    avgDurationMs: Math.round(avgDuration._avg.durationMs ?? 0),
  };
}

// ── Time Series ──

export async function getCallTimeseries(dateRange: DateRange, filters?: Filters): Promise<TimeseriesEntry[]> {
  const _whereClause = buildWhere(dateRange, filters);

  // Use Prisma groupBy with raw date extraction
  const rows = await prisma.$queryRaw<Array<{
    date: string;
    total: bigint;
    errors: bigint;
    reads: bigint;
    writes: bigint;
  }>>`
    SELECT
      DATE("createdAt") as date,
      COUNT(*) as total,
      SUM(CASE WHEN "success" = false THEN 1 ELSE 0 END) as errors,
      SUM(CASE WHEN "callType" = 'read' THEN 1 ELSE 0 END) as reads,
      SUM(CASE WHEN "callType" = 'write' THEN 1 ELSE 0 END) as writes
    FROM "MetaApiCall"
    WHERE "createdAt" >= ${dateRange.from}
      AND "createdAt" <= ${dateRange.to}
      ${filters?.clientId ? Prisma.sql`AND "clientId" = ${filters.clientId}` : Prisma.empty}
      ${filters?.agencyId ? Prisma.sql`AND "agencyId" = ${filters.agencyId}` : Prisma.empty}
      ${filters?.source ? Prisma.sql`AND "source" = ${filters.source}` : Prisma.empty}
      ${filters?.success !== undefined ? Prisma.sql`AND "success" = ${filters.success}` : Prisma.empty}
      ${filters?.callType ? Prisma.sql`AND "callType" = ${filters.callType}` : Prisma.empty}
    GROUP BY DATE("createdAt")
    ORDER BY date ASC
  `;

  return rows.map((r) => ({
    date: String(r.date),
    total: Number(r.total),
    errors: Number(r.errors),
    reads: Number(r.reads),
    writes: Number(r.writes),
  }));
}

// ── Breakdowns ──

export async function getBreakdownBySource(dateRange: DateRange, filters?: Filters): Promise<BreakdownEntry[]> {
  const where = buildWhere(dateRange, filters);
  const groups = await prisma.metaApiCall.groupBy({
    by: ["source"],
    where,
    _count: { _all: true },
  });

  const errorGroups = await prisma.metaApiCall.groupBy({
    by: ["source"],
    where: { ...where, success: false },
    _count: { _all: true },
  });

  const errorMap = new Map(errorGroups.map((g) => [g.source, g._count._all]));

  return groups
    .map((g) => {
      const errorCount = errorMap.get(g.source) || 0;
      return {
        label: g.source,
        count: g._count._all,
        errorCount,
        errorRate: g._count._all > 0 ? Number(((errorCount / g._count._all) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.count - a.count);
}

export async function getBreakdownByEndpoint(dateRange: DateRange, filters?: Filters): Promise<BreakdownEntry[]> {
  const where = buildWhere(dateRange, filters);
  const groups = await prisma.metaApiCall.groupBy({
    by: ["endpoint"],
    where,
    _count: { _all: true },
  });

  const errorGroups = await prisma.metaApiCall.groupBy({
    by: ["endpoint"],
    where: { ...where, success: false },
    _count: { _all: true },
  });

  const errorMap = new Map(errorGroups.map((g) => [g.endpoint, g._count._all]));

  return groups
    .map((g) => {
      const errorCount = errorMap.get(g.endpoint) || 0;
      return {
        label: g.endpoint,
        count: g._count._all,
        errorCount,
        errorRate: g._count._all > 0 ? Number(((errorCount / g._count._all) * 100).toFixed(1)) : 0,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);
}

export async function getBreakdownByClient(dateRange: DateRange, limit = 20): Promise<Array<{ clientId: string; clientName: string; count: number }>> {
  const groups = await prisma.metaApiCall.groupBy({
    by: ["clientId"],
    where: { createdAt: { gte: dateRange.from, lte: dateRange.to }, clientId: { not: null } },
    _count: { _all: true },
    orderBy: { _count: { clientId: "desc" } },
    take: limit,
  });

  // Fetch client names
  const clientIds = groups.map((g) => g.clientId).filter(Boolean) as string[];
  const clients = clientIds.length > 0
    ? await prisma.client.findMany({
        where: { id: { in: clientIds } },
        select: { id: true, name: true },
      })
    : [];
  const nameMap = new Map(clients.map((c) => [c.id, c.name]));

  return groups.map((g) => ({
    clientId: g.clientId || "unknown",
    clientName: nameMap.get(g.clientId || "") || "Unbekannt",
    count: g._count._all,
  }));
}

// ── Recent Logs ──

export async function getRecentLogs(
  filters?: Filters & { limit?: number; offset?: number },
  dateRange?: DateRange
): Promise<{ logs: Array<Record<string, unknown>>; total: number }> {
  const where = buildWhere(dateRange, filters);
  const limit = Math.min(filters?.limit || 50, 200);
  const offset = filters?.offset || 0;

  const [logs, total] = await Promise.all([
    prisma.metaApiCall.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      skip: offset,
    }),
    prisma.metaApiCall.count({ where }),
  ]);

  return { logs, total };
}

// ── Meta App Review Readiness ──

export async function getMetaReviewReadiness(): Promise<MetaReviewReadiness> {
  const now = new Date();
  const fifteenDaysAgo = daysAgo(15);
  const TARGET_CALLS = 1500;
  const TARGET_MAX_ERROR_RATE = 10; // percent

  const [calls15d, errors15d] = await Promise.all([
    prisma.metaApiCall.count({ where: { createdAt: { gte: fifteenDaysAgo } } }),
    prisma.metaApiCall.count({ where: { createdAt: { gte: fifteenDaysAgo }, success: false } }),
  ]);

  const errorRate15d = calls15d > 0 ? Number(((errors15d / calls15d) * 100).toFixed(1)) : 0;

  // Calculate days elapsed in this 15-day window
  const msElapsed = now.getTime() - fifteenDaysAgo.getTime();
  const daysElapsed = Math.max(1, msElapsed / (1000 * 60 * 60 * 24));
  const dailyRate = calls15d / daysElapsed;
  const projectedCalls30d = Math.round(dailyRate * 30);
  const daysRemaining = Math.max(0, Math.ceil(15 - daysElapsed));

  const onTrack = calls15d >= TARGET_CALLS && errorRate15d <= TARGET_MAX_ERROR_RATE;

  return {
    calls15d,
    errorRate15d,
    targetCalls: TARGET_CALLS,
    targetMaxErrorRate: TARGET_MAX_ERROR_RATE,
    onTrack,
    projectedCalls30d,
    daysRemaining,
  };
}
