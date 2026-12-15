import { NextResponse } from "next/server";
import { getPortalSession, verifyPortalToken } from "@/lib/portal-auth";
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
 * GET /api/portal/[token]/tagesreport?date=JJJJ-MM-TT&verlauf=30
 * Der Tagesreport im Kundenportal. Kein refresh-Parameter: Vergangene Tage kommen aus dem Speicher,
 * heute wird live gezogen.
 */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const session = await getPortalSession(req);
  if (!session || session.token !== token) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  const portalAccess = await verifyPortalToken(token);
  if (!portalAccess) {
    return NextResponse.json({ error: "Ungültiger Portal-Zugang" }, { status: 404 });
  }

  const url = new URL(req.url);
  const dateParam = url.searchParams.get("date");
  const day = dateParam === "heute" ? heuteBerlin() : istGueltigerTag(dateParam) ? dateParam : gesternBerlin();
  if (day > heuteBerlin()) {
    return NextResponse.json({ error: "Datum liegt in der Zukunft" }, { status: 400 });
  }
  const verlaufTage = Math.min(90, Math.max(0, parseInt(url.searchParams.get("verlauf") || "0", 10) || 0));

  try {
    const { report, warnings } = await getOrBuildTagesreport(portalAccess.clientId, day, false);
    const verlauf = verlaufTage ? await loadVerlauf(portalAccess.clientId, verlaufTage, heuteBerlin()) : undefined;
    return NextResponse.json({ report, warnings, verlauf });
  } catch (err) {
    if (err instanceof VenonCredentialError) {
      return NextResponse.json({ error: "Für diesen Kunden ist noch kein Tagesreport eingerichtet.", code: "VENON_MISSING" }, { status: 409 });
    }
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
