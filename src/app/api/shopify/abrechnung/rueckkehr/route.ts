import { NextResponse } from "next/server";
import { aktuellerNutzer } from "@/lib/brand-zugriff";
import { abgleichen } from "@/lib/shopify-abrechnung";

/**
 * GET /api/shopify/abrechnung/rueckkehr: Shopify schickt den Händler nach Bestätigen oder Ablehnen des Abos hierher.
 * Der Stand wird bei Shopify gelesen (nie aus der URL übernommen), dann geht es zur Preisseite.
 */
export async function GET(req: Request) {
  const ziel = new URL("/pricing", req.url);
  const u = await aktuellerNutzer();
  if (!u) return NextResponse.redirect(new URL(`/login?callbackUrl=${encodeURIComponent("/api/shopify/abrechnung/rueckkehr")}`, req.url));
  try {
    const r = await abgleichen(u.agencyId);
    ziel.searchParams.set("shopify", r.status === "ACTIVE" ? "ok" : "abgebrochen");
  } catch (e) {
    console.error("[Shopify-Abrechnung] Rückkehr", e);
    ziel.searchParams.set("shopify", "fehler");
  }
  return NextResponse.redirect(ziel);
}
