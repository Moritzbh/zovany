import { NextResponse, after } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAgencyActivity } from "@/lib/agency-activity";
import { runShopifyImport, shopifyImportStatus, type ShopifyImportScope } from "@/services/shopify-import-service";

export const maxDuration = 300;

const SCOPES: ShopifyImportScope[] = ["initial", "daily", "manual"];

async function ownedClient(clientId: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const { agencyId, id: userId } = session.user as unknown as { agencyId: string; id: string };
  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId }, select: { id: true } });
  if (!client) return { error: NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 }) };
  return { agencyId, userId, clientId };
}

/** GET /api/clients/[id]/shopify-import: Status, letzter Lauf, Zähler, fehlende Rechte, Fehler (nie der Token). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;
  return NextResponse.json(await shopifyImportStatus(id));
}

/**
 * POST /api/clients/[id]/shopify-import
 * Body: { scope?: "initial" | "daily" | "manual", orderDays?: number, sync?: boolean }
 * Startet einen Lauf im Hintergrund (Antwort 202, Status per GET); mit sync wartet die Antwort auf das Ergebnis.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;

  let body: { scope?: string; orderDays?: number | string; sync?: boolean } = {};
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return NextResponse.json({ error: "Ungültiger Body" }, { status: 400 });
  }
  const scope: ShopifyImportScope = SCOPES.includes(body.scope as ShopifyImportScope) ? (body.scope as ShopifyImportScope) : "manual";
  const tage = Number(body.orderDays);
  const orderDays = Number.isFinite(tage) && tage >= 1 && tage <= 365 ? Math.round(tage) : undefined;

  const conn = await prisma.shopifyConnection.findUnique({ where: { clientId: id }, select: { status: true, shopDomain: true } });
  if (!conn || conn.status !== "active") return NextResponse.json({ error: "Shopify ist nicht verbunden", code: "SHOPIFY_MISSING" }, { status: 409 });

  void logAgencyActivity({
    agencyId: own.agencyId, clientId: id, userId: own.userId, type: "SHOPIFY_DATA_ACCESS", surface: "shopify_import",
    metadata: { shop: conn.shopDomain, scope, orderDays: orderDays ?? 60, felder: "shop,products,variants,collections,orders,line_items,customer_id,customer_journey" },
  });

  if (body.sync) {
    const result = await runShopifyImport(id, { scope, orderDays });
    return NextResponse.json(result, { status: result.status === "error" ? 502 : 200 });
  }

  after(async () => {
    try {
      await runShopifyImport(id, { scope, orderDays });
    } catch (err) {
      console.error("[Shopify Import] Lauf aus der Oberfläche", id, err instanceof Error ? err.message : String(err));
    }
  });
  return NextResponse.json({ ok: true, status: "gestartet", scope, orderDays: orderDays ?? 60 }, { status: 202 });
}
