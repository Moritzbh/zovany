import { NextResponse } from "next/server";
import { aktuellerNutzer } from "@/lib/brand-zugriff";
import { AbrechnungsFehler, guthabenKaufen } from "@/lib/shopify-abrechnung";

/** POST /api/shopify/abrechnung/guthaben { packageId } oder { customAmount }: Guthaben über Shopify kaufen (Nutzungsabrechnung) */
export async function POST(req: Request) {
  const u = await aktuellerNutzer();
  if (!u) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  if (u.role !== "ADMIN") return NextResponse.json({ error: "Guthaben kauft der Inhaber der Agentur." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { packageId?: string; customAmount?: number };
  try {
    const r = await guthabenKaufen(u.agencyId, body);
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    if (e instanceof AbrechnungsFehler) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[Shopify-Abrechnung] Guthaben", e);
    return NextResponse.json({ error: "Guthaben konnte nicht gebucht werden." }, { status: 500 });
  }
}
