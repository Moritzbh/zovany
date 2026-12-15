import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";
import {
  getMetaImportStatus,
  prepareMetaImportRun,
  runMetaImport,
  MetaImportBusyError,
  MetaImportConnectionError,
} from "@/services/meta-import-service";

export const maxDuration = 300;

const RUN_BUDGET_MS = 240_000;

async function clientForAgency(id: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const agencyId = (session as ExtendedSession).user.agencyId;
  const client = await prisma.client.findFirst({ where: { id, agencyId }, select: { id: true, name: true } });
  if (!client) return { error: NextResponse.json({ error: "Kunde nicht gefunden oder kein Zugriff" }, { status: 404 }) };
  return { client };
}

/**
 * POST /api/clients/[id]/meta-import — Import-Lauf starten (oder den offenen fortsetzen).
 * Body: { scope?: "initial" | "daily", days?: number }
 * Der Lauf wird angelegt, die Arbeit läuft nach der Antwort per after() im Hintergrund (bis 240 s),
 * der Rest über den Cron. Status über GET.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { client, error } = await clientForAgency(id);
  if (error) return error;

  let body: { scope?: string; days?: number } = {};
  try {
    body = await req.json();
  } catch {
    /* leerer Body ist erlaubt */
  }
  const scope = body.scope === "daily" ? "daily" : body.scope === "initial" ? "initial" : "manual";
  const days = typeof body.days === "number" && Number.isFinite(body.days) ? Math.max(1, Math.min(Math.round(body.days), 3 * 365)) : undefined;

  try {
    const { runId, resumed } = await prepareMetaImportRun(client.id, scope, days);
    after(async () => {
      try {
        await runMetaImport(client.id, { scope, days, budgetMs: RUN_BUDGET_MS });
      } catch (err) {
        if (!(err instanceof MetaImportBusyError)) {
          console.error("[MetaImport]", client.name, err instanceof Error ? err.message : String(err));
        }
      }
    });
    return NextResponse.json(
      {
        message: resumed ? "Offener Import wird fortgesetzt." : "Import gestartet, läuft im Hintergrund.",
        runId,
        scope,
        days: scope === "daily" ? 3 : days ?? 365,
      },
      { status: 202 },
    );
  } catch (err) {
    if (err instanceof MetaImportBusyError) {
      return NextResponse.json({ error: err.message, message: err.message }, { status: 409 });
    }
    if (err instanceof MetaImportConnectionError) {
      return NextResponse.json({ error: err.message, message: err.message }, { status: 400 });
    }
    const message = err instanceof Error ? err.message : "Import konnte nicht gestartet werden.";
    return NextResponse.json({ error: message, message }, { status: 500 });
  }
}

/**
 * GET /api/clients/[id]/meta-import — Stand des Imports: letzter Lauf, Anzeigen, Tage, Zeitraum, Fehler.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { client, error } = await clientForAgency(id);
  if (error) return error;

  const status = await getMetaImportStatus(client.id);
  let message: string;
  if (!status.connection || status.connection.status !== "active") message = "Meta ist nicht verbunden.";
  else if (!status.lastRun) message = "Noch kein Import gelaufen.";
  else if (status.lastRun.status === "running") message = `Import läuft (Schritt ${status.lastRun.step ?? "?"}).`;
  else if (status.lastRun.status === "partial") message = `Import unterbrochen bei Schritt ${status.lastRun.step ?? "?"}, wird fortgesetzt.`;
  else if (status.lastRun.status === "error") message = `Letzter Import fehlgeschlagen: ${status.lastRun.error ?? "unbekannter Fehler"}`;
  else message = `Letzter Import abgeschlossen: ${status.ads.total} Anzeigen, ${status.days.rows} Anzeigentage.`;

  return NextResponse.json({ message, ...status });
}
