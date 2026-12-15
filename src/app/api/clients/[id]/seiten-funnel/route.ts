import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { heuteIn, tagVerschieben } from "@/services/tagesreport-service";
import { ladeSeitenFunnel } from "@/services/seiten-funnel-service";
import { fehlerAntwort, kundeDerAgentur } from "./zugriff";

export const maxDuration = 60;

/**
 * GET /api/clients/[id]/seiten-funnel?von=JJJJ-MM-TT&bis=JJJJ-MM-TT
 * Seiten-Funnel aus PostHog (SeitenFunnelAnsicht). Liest nur aus der Datenbank, nie von PostHog oder Meta.
 * Ohne Angabe: die letzten 7 Tage bis gestern (Zeitzone der Verbindung).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if (k.error) return k.error;
  const sp = new URL(req.url).searchParams;
  try {
    const conn = await prisma.posthogConnection.findUnique({ where: { clientId: k.client.id }, select: { zeitzone: true } });
    const gestern = tagVerschieben(heuteIn(conn?.zeitzone ?? "Europe/Berlin"), -1);
    const bis = sp.get("bis") ?? gestern;
    const von = sp.get("von") ?? tagVerschieben(bis, -6);
    return NextResponse.json(await ladeSeitenFunnel(k.client.id, von, bis));
  } catch (err) {
    return fehlerAntwort(err, "Ansicht");
  }
}
