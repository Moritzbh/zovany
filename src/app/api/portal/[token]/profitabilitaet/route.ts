import { NextResponse } from "next/server";
import { getPortalSession, verifyPortalToken } from "@/lib/portal-auth";
import { loadProfitabilitaet, zeitraumPruefen } from "@/services/profitabilitaet-service";

export const maxDuration = 60;

/**
 * GET /api/portal/[token]/profitabilitaet?von=&bis=
 * Kundenportal: nur gespeicherte Tagesreports, keine Lücken nachziehen.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await getPortalSession(req);
  if (!session || session.token !== token) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) return NextResponse.json({ error: "Ungültiger Portal-Zugang" }, { status: 404 });

  const url = new URL(req.url);
  const zr = zeitraumPruefen(url.searchParams.get("von"), url.searchParams.get("bis"));
  if ("error" in zr) return NextResponse.json({ error: zr.error }, { status: 400 });

  try {
    const data = await loadProfitabilitaet(portalAccess.clientId, zr.von, zr.bis);
    return NextResponse.json(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
