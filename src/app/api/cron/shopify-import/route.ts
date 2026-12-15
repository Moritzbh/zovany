import { NextResponse } from "next/server";
import { clientsMitShopify, runShopifyImport } from "@/services/shopify-import-service";

export const maxDuration = 300;

/** Gesamtbudget je Aufruf; der Rest verteilt sich auf die Kunden, jeder bekommt mindestens MIN_BUDGET_MS */
const GESAMT_BUDGET_MS = 280_000;
const MIN_BUDGET_MS = 20_000;

/**
 * Cron: Shopify-Import (E-Com-Motor), täglich 04:00 UTC (vercel.json).
 * Für jeden Kunden mit aktiver Shopify-Verbindung: offene Läufe (partial) fortsetzen, sonst Tageslauf
 * (Produkte und Kollektionen komplett, Bestellungen der letzten 3 Tage plus alles seither Geänderte, Kennzahlen neu).
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const clients = await clientsMitShopify();
  const results: Array<{ clientId: string; clientName: string; ok: boolean; status?: string; products?: number; collections?: number; orders?: number; notes?: string[]; error?: string }> = [];

  for (let i = 0; i < clients.length; i++) {
    const client = clients[i];
    const rest = GESAMT_BUDGET_MS - (Date.now() - started);
    if (rest < MIN_BUDGET_MS) {
      results.push({ clientId: client.id, clientName: client.name, ok: false, error: "Kein Budget mehr, beim nächsten Lauf" });
      continue;
    }
    const budgetMs = Math.max(MIN_BUDGET_MS, Math.floor(rest / (clients.length - i)));
    try {
      const r = await runShopifyImport(client.id, { scope: "daily", budgetMs });
      results.push({ clientId: client.id, clientName: client.name, ok: r.status !== "error", status: r.status, products: r.products, collections: r.collections, orders: r.orders, notes: r.notes, error: r.error ?? undefined });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[Shopify Import Cron]", client.name, message);
      results.push({ clientId: client.id, clientName: client.name, ok: false, error: message });
    }
  }

  return NextResponse.json({ ok: true, clients: clients.length, durationMs: Date.now() - started, results });
}
