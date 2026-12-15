import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { runMetaImport, MetaImportBusyError } from "@/services/meta-import-service";

export const maxDuration = 300;

/** Gesamtbudget je Cron-Lauf, der Rest wartet auf den nächsten Tag */
const TOTAL_BUDGET_MS = 280_000;
/** Unter dieser Restzeit lohnt kein weiterer Aufruf mehr */
const MIN_SLICE_MS = 40_000;

interface CronResult {
  clientId: string;
  clientName: string;
  runId?: string;
  status?: "done" | "partial";
  scope?: "initial" | "daily";
  adsImported?: number;
  daysImported?: number;
  mediaCopied?: number;
  error?: string;
}

/**
 * Cron: Meta-Import für alle aktiven Verbindungen (Vercel Cron, 03:30 UTC).
 * Täglicher Nachlauf (letzte 3 Tage, Meta korrigiert nach). Offene `partial`-Läufe werden fortgesetzt,
 * Verbindungen ohne bisherigen Import bekommen einen Erstimport. Das Budget wird auf die Kunden verteilt,
 * danach bekommen noch offene Läufe die Restzeit.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const remaining = () => TOTAL_BUDGET_MS - (Date.now() - started);

  const connections = await prisma.metaConnection.findMany({
    where: { status: "active", accessToken: { not: null }, adAccountId: { not: null } },
    select: { clientId: true, lastImportAt: true, client: { select: { name: true } } },
    orderBy: { lastImportAt: { sort: "asc", nulls: "first" } },
  });

  const results = new Map<string, CronResult>();
  const runOne = async (clientId: string, clientName: string, scope: "initial" | "daily", budgetMs: number) => {
    const entry: CronResult = results.get(clientId) ?? { clientId, clientName };
    try {
      const r = await runMetaImport(clientId, { scope, budgetMs });
      Object.assign(entry, { runId: r.runId, status: r.status, scope, adsImported: r.adsImported, daysImported: r.daysImported, mediaCopied: r.mediaCopied, error: undefined });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!(err instanceof MetaImportBusyError)) console.error("[MetaImport Cron]", clientName, message);
      entry.error = message;
    }
    results.set(clientId, entry);
  };

  // Erste Runde: jeder Kunde bekommt einen Anteil des Budgets
  for (let i = 0; i < connections.length; i++) {
    const left = remaining();
    if (left < MIN_SLICE_MS) break;
    const c = connections[i];
    const slice = Math.max(MIN_SLICE_MS, Math.floor(left / (connections.length - i)));
    await runOne(c.clientId, c.client.name, c.lastImportAt ? "daily" : "initial", Math.min(slice, left - 5_000));
  }

  // Zweite Runde: Restzeit an Läufe, die noch nicht fertig sind
  for (const c of connections) {
    const left = remaining();
    if (left < MIN_SLICE_MS) break;
    const entry = results.get(c.clientId);
    if (!entry || entry.status !== "partial") continue;
    await runOne(c.clientId, c.client.name, entry.scope ?? "daily", left - 5_000);
  }

  const list = [...results.values()];
  return NextResponse.json({
    ok: true,
    connections: connections.length,
    processed: list.length,
    done: list.filter((r) => r.status === "done").length,
    partial: list.filter((r) => r.status === "partial").length,
    failed: list.filter((r) => r.error).length,
    durationMs: Date.now() - started,
    results: list,
  });
}
