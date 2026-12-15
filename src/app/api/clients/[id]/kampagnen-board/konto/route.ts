import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { MetaImportBusyError, MetaImportConnectionError, runMetaImport } from "@/services/meta-import-service";
import { kundeDerAgentur } from "../zugriff";

export const maxDuration = 300;

/** Zeitbudget des schnellen Imports; was nicht fertig wird, setzt der nächste Aufruf oder der Cron fort. */
const BUDGET_MS = 240_000;

/**
 * POST /api/clients/[id]/kampagnen-board/konto: Knopf „Konto neu lesen“.
 * Schneller Meta-Import (nur GET gegen Meta): Kampagnen, Ad Sets, Anzeigen, Laufzeitwerte je Kampagne und die
 * Tageszahlen der letzten 7 Tage inklusive heute. Antwort { ok, letzterImport, status, runId }.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST");
  if (k.error) return k.error;
  try {
    const r = await runMetaImport(k.client.id, { scope: "konto", budgetMs: BUDGET_MS });
    const conn = await prisma.metaConnection.findUnique({ where: { clientId: k.client.id }, select: { lastImportAt: true } });
    return NextResponse.json({
      ok: r.status === "done",
      status: r.status,
      runId: r.runId,
      letzterImport: conn?.lastImportAt?.toISOString() ?? null,
      ...(r.status === "partial" ? { hinweis: "Das Konto ist groß, ein Teil ist gelesen. Der Rest folgt beim nächsten Klick oder im nächtlichen Lauf." } : {}),
    });
  } catch (err) {
    if (err instanceof MetaImportBusyError) return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
    if (err instanceof MetaImportConnectionError) return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    const message = err instanceof Error ? err.message : "Import fehlgeschlagen";
    console.error("[Kampagnen-Board] Konto neu lesen", k.client.name, message);
    return NextResponse.json({ ok: false, error: message }, { status: 502 });
  }
}
