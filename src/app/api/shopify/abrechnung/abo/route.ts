import { NextResponse } from "next/server";
import { aktuellerNutzer } from "@/lib/brand-zugriff";
import { AbrechnungsFehler, SHOPIFY_PLAENE, aboStarten, type ShopifyPlan } from "@/lib/shopify-abrechnung";

/**
 * POST /api/shopify/abrechnung/abo { planId } → { url }: Paket über Shopify Billing buchen. Die Seite leitet auf `url`
 * (Bestätigung im Shopify-Admin), Shopify schickt danach auf /api/shopify/abrechnung/rueckkehr. Nur Admins der Agentur.
 */
export async function POST(req: Request) {
  const u = await aktuellerNutzer();
  if (!u) return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  if (u.role !== "ADMIN") return NextResponse.json({ error: "Pakete bucht der Inhaber der Agentur." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { planId?: string };
  const plan = SHOPIFY_PLAENE.find((p) => p === body.planId) as ShopifyPlan | undefined;
  if (!plan) return NextResponse.json({ error: "Ungültiges Paket" }, { status: 400 });
  try {
    const r = await aboStarten(u.agencyId, plan);
    return NextResponse.json({ url: r.bestaetigenUrl });
  } catch (e) {
    if (e instanceof AbrechnungsFehler) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("[Shopify-Abrechnung] Abo", e);
    return NextResponse.json({ error: "Das Paket konnte nicht bei Shopify angelegt werden." }, { status: 500 });
  }
}
