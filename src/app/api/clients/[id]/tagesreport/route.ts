import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { VenonCredentialError } from "@/lib/venon-credentials";
import {
  getOrBuildTagesreport,
  gesternBerlin,
  heuteBerlin,
  istGueltigerTag,
  loadVerlauf,
} from "@/services/tagesreport-service";

export const maxDuration = 300;

/**
 * GET /api/clients/[id]/tagesreport?date=JJJJ-MM-TT&refresh=1&verlauf=30
 * Tagesreport Meta gegen Shopify für einen Kunden. Ohne date: gestern.
 * refresh=1 zieht live neu. verlauf=N liefert zusätzlich die letzten N Tage.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: clientId } = await params;
  const z = await brandZugriff(clientId, { methode: "GET" });
  if (z.error) return z.error;

  const client = await prisma.client.findUnique({
    where: { id: z.client.id },
    select: { id: true, name: true, venonConnection: { select: { status: true, shopHandle: true, lastSyncAt: true } } },
  });
  if (!client) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  const url = new URL(req.url);
  const dateParam = url.searchParams.get("date");
  const day = dateParam === "heute" ? heuteBerlin() : istGueltigerTag(dateParam) ? dateParam : gesternBerlin();
  if (day > heuteBerlin()) {
    return NextResponse.json({ error: "Datum liegt in der Zukunft" }, { status: 400 });
  }
  const refresh = url.searchParams.get("refresh") === "1";
  const verlaufTage = Math.min(90, Math.max(0, parseInt(url.searchParams.get("verlauf") || "0", 10) || 0));

  try {
    const { report, warnings, fromCache } = await getOrBuildTagesreport(clientId, day, refresh);
    const verlauf = verlaufTage ? await loadVerlauf(clientId, verlaufTage, heuteBerlin()) : undefined;
    return NextResponse.json({
      client: { id: client.id, name: client.name, venon: client.venonConnection },
      report,
      warnings,
      fromCache,
      verlauf,
    });
  } catch (err) {
    if (err instanceof VenonCredentialError) {
      return NextResponse.json(
        { error: err.message, code: "VENON_MISSING", client: { id: client.id, name: client.name, venon: client.venonConnection } },
        { status: 409 }
      );
    }
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Tagesreport] build failed", clientId, day, message);
    await prisma.venonConnection
      .update({ where: { clientId }, data: { lastError: message.slice(0, 500) } })
      .catch(() => {});
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
