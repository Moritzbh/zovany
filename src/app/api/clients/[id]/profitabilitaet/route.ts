import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { VenonCredentialError } from "@/lib/venon-credentials";
import { loadProfitabilitaet, zeitraumPruefen } from "@/services/profitabilitaet-service";

export const maxDuration = 300;

/**
 * GET /api/clients/[id]/profitabilitaet?von=JJJJ-MM-TT&bis=JJJJ-MM-TT&luecken=1
 * Media-Buying-Profitabilität über einen Zeitraum aus den gespeicherten Tagesreports.
 * luecken=1 zieht vergangene Tage ohne Report nach (max. 10 je Abruf) und speichert sie.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: clientId } = await params;
  const z = await brandZugriff(clientId, { methode: "GET" });
  if (z.error) return z.error;

  const client = await prisma.client.findUnique({
    where: { id: z.client.id },
    select: { id: true, name: true, venonConnection: { select: { status: true } } },
  });
  if (!client) return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });

  const url = new URL(req.url);
  const zr = zeitraumPruefen(url.searchParams.get("von"), url.searchParams.get("bis"));
  if ("error" in zr) return NextResponse.json({ error: zr.error }, { status: 400 });
  const luecken = url.searchParams.get("luecken") === "1" && client.venonConnection?.status === "active";

  try {
    const data = await loadProfitabilitaet(clientId, zr.von, zr.bis, { luecken });
    return NextResponse.json({ client: { id: client.id, name: client.name }, venon: !!client.venonConnection, ...data });
  } catch (err) {
    if (err instanceof VenonCredentialError) {
      return NextResponse.json({ error: err.message, code: "VENON_MISSING" }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Profitabilitaet] failed", clientId, zr.von, zr.bis, message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
