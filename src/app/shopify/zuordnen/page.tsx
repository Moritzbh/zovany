/**
 * /shopify/zuordnen?shop=…  Nach einer Installation aus dem App Store oder Shop-Admin: Agentur ordnet den Shop
 * einem ihrer Kunden zu. Login nötig (Weiterleitung zum Login mit Rücksprung).
 */
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { istShopDomain } from "@/lib/shopify-oauth";
import { ShopifyZuordnen } from "./zuordnen-form";

export const metadata = { title: "Shopify zuordnen · Zovany" };
export const dynamic = "force-dynamic";

export default async function ZuordnenPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const shop = typeof sp.shop === "string" ? sp.shop.toLowerCase() : "";
  const session = await auth();
  if (!session?.user) redirect(`/login?callbackUrl=${encodeURIComponent(`/shopify/zuordnen?shop=${shop}`)}`);
  if (!istShopDomain(shop)) redirect("/tagesreport");
  return (
    <main className="mx-auto max-w-2xl space-y-6 px-6 py-16">
      <h1 className="text-2xl font-bold tracking-tight">Shopify-Shop zuordnen</h1>
      <p className="text-sm text-muted-foreground">
        <strong className="text-foreground">{shop}</strong> hat Zovany installiert. Wähle den Kunden, zu dem dieser Shop gehört. Danach zieht der Tagesreport die Bestellungen direkt aus Shopify.
      </p>
      <ShopifyZuordnen shop={shop} />
    </main>
  );
}
