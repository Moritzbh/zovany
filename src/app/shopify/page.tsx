/**
 * App-URL der Zovany-Shopify-App (Dev Dashboard → App URL).
 *
 * Shopify ruft sie auf, wenn ein Händler die App aus dem App Store oder im Admin öffnet (?shop=…&hmac=…&timestamp=…).
 * - Shop noch nicht verbunden: Installation starten (OAuth), danach ordnet die Agentur den Shop nach dem Login einem
 *   Kunden zu (/shopify/zuordnen).
 * - Shop schon verbunden: kurze Bestätigung und Weg in die Zovany-Oberfläche.
 * Ohne shop-Parameter: Erklärseite. Die App ist nicht im Admin eingebettet.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { istShopDomain, shopifyAppKonfiguriert, verifyOAuthHmac } from "@/lib/shopify-oauth";

export const metadata = { title: "Zovany für Shopify" };
export const dynamic = "force-dynamic";

export default async function ShopifyAppPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const shop = typeof sp.shop === "string" ? sp.shop.toLowerCase() : null;

  if (shop && istShopDomain(shop) && shopifyAppKonfiguriert(shop)) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) if (typeof v === "string") q.set(k, v);
    const vonShopify = q.has("hmac") && verifyOAuthHmac(q);
    const verbunden = await prisma.shopifyConnection.findFirst({ where: { shopDomain: shop, status: "active" }, select: { clientId: true } });
    const offen = verbunden ? null : await prisma.shopifyPendingInstall.findUnique({ where: { shopDomain: shop }, select: { id: true } });
    if (!verbunden && !offen) {
      // Noch nicht installiert: Installation starten. Ohne gültige Signatur nur, wenn der Shop selbst kommt (Shopify signiert immer).
      if (vonShopify) redirect(`/api/shopify/install?shop=${encodeURIComponent(shop)}&quelle=shopify`);
    }
    if (offen) redirect(`/shopify/zuordnen?shop=${encodeURIComponent(shop)}`);
    // Bestätigung nur für Aufrufe aus dem Shopify-Admin (signiert), sonst verrät die Seite Verbindungsstatus und Kunden-Id.
    if (verbunden && vonShopify) {
      return (
        <main className="mx-auto max-w-2xl space-y-6 px-6 py-16">
          <h1 className="text-3xl font-bold tracking-tight">Zovany für Shopify</h1>
          <p className="rounded-lg border p-4 text-sm">
            <strong>{shop}</strong> ist mit Zovany verbunden. Die Auswertung findest du in der Zovany-Oberfläche unter Tagesreport und Profitabilität.
          </p>
          <div className="flex gap-3">
            <a href={`/api/aktive-brand?brand=${encodeURIComponent(verbunden.clientId)}&weiter=/tagesreport`} className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background">Zum Tagesreport</a>
            <Link href="/login" className="rounded-md border px-4 py-2 text-sm font-medium">Anmelden</Link>
          </div>
        </main>
      );
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-16">
      <h1 className="text-3xl font-bold tracking-tight">Zovany für Shopify</h1>
      <p className="text-muted-foreground">
        Zovany liest Bestellungen, Erstattungen, Versandstatus und die Herkunft je Bestellung aus Shopify und rechnet daraus den
        Tagesreport und die Profitabilität je Werbekanal. Es werden keine Kundendaten wie Namen oder Adressen gespeichert, nur
        Bestellnummern, Beträge, Zeitpunkte und Herkunft.
      </p>
      {shop && (
        <p className="rounded-lg border p-4 text-sm">
          Shop <strong>{shop}</strong>: Installation über den Shopify-Admin starten (Apps → Zovany) oder in Zovany unter Tagesreport → „Shopify verbinden“.
        </p>
      )}
      <div className="flex gap-3">
        <Link href="/tagesreport" className="rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background">Zum Tagesreport</Link>
        <Link href="/login" className="rounded-md border px-4 py-2 text-sm font-medium">Anmelden</Link>
      </div>
      <p className="text-xs text-muted-foreground">
        Gelesene Rechte: Bestellungen, Kunden (nur Bestellhistorie und Herkunft), Lieferungen, Berichte. Die App lässt sich jederzeit im Shopify-Admin unter Apps deinstallieren, damit erlischt der Zugriff sofort.
      </p>
    </main>
  );
}
