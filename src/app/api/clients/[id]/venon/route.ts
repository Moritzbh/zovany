import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { connectVenon } from "@/lib/venon-credentials";
import { setVenonCostKey } from "@/lib/venon-cost-key";
import { pruefeVenonSchluessel } from "@/lib/venon-kosten-api";
import { tryConsume } from "@/lib/rate-limiter";
import { DEFAULT_SETTINGS, mergeSettings, sanitizeSettings, SettingsFehler } from "@/services/tagesreport-settings";
import type { TagesreportSettings } from "@/types/tagesreport";

async function ownedClient(clientId: string) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId }, select: { id: true } });
  if (!client) return { error: NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 }) };
  return { agencyId, clientId };
}

/** GET /api/clients/[id]/venon: Verbindungsstatus und Settings (nie der Key, beim Schreibschlüssel nur ob er da ist). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;

  const conn = await prisma.venonConnection.findUnique({
    where: { clientId: id },
    select: { status: true, shopHandle: true, settings: true, lastSyncAt: true, lastError: true, connectedAt: true, costKey: true },
  });
  const { costKey, ...connection } = conn ?? { costKey: null };
  return NextResponse.json({
    connected: !!conn && conn.status === "active",
    connection: conn ? connection : null,
    hasCostKey: !!costKey,
    settings: mergeSettings((conn?.settings as Partial<TagesreportSettings> | null) || null),
    defaults: DEFAULT_SETTINGS,
  });
}

/**
 * POST /api/clients/[id]/venon
 * Body: { apiKey?: string, shopHandle?: string, settings?: Partial<TagesreportSettings>, costKey?: string | null }
 * Ohne apiKey werden nur Settings aktualisiert (Verbindung muss dann bestehen).
 * `costKey`: zweiter Venon-Schlüssel mit Scope cost:write für „In Venon übernehmen“ im Kosten-Check. Wird live geprüft
 * und verschlüsselt gespeichert, leerer Text oder null entfernt ihn.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;

  let body: { apiKey?: string; shopHandle?: string; settings?: Partial<TagesreportSettings>; costKey?: string | null };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültiger Body" }, { status: 400 });
  }

  let settings: Partial<TagesreportSettings> | undefined;
  try {
    settings = body.settings ? sanitizeSettings(body.settings) : undefined;
  } catch (err) {
    if (err instanceof SettingsFehler) return NextResponse.json({ error: err.message }, { status: 400 });
    return NextResponse.json({ error: "Einstellungen nicht lesbar." }, { status: 400 });
  }

  if (body.costKey !== undefined && !body.apiKey) {
    const existiert = await prisma.venonConnection.findUnique({ where: { clientId: id }, select: { id: true } });
    if (!existiert) return NextResponse.json({ error: "Erst Venon verbinden, dann den Schlüssel zum Schreiben hinterlegen." }, { status: 409 });
    const key = typeof body.costKey === "string" ? body.costKey.trim() : "";
    if (!key) {
      await setVenonCostKey(id, null);
      return NextResponse.json({ ok: true, hasCostKey: false });
    }
    if (key.length > 500) return NextResponse.json({ error: "Schlüssel zu lang." }, { status: 400 });
    const limit = tryConsume(`${own.agencyId}:${id}`, "integration_connect");
    if (!limit.allowed) return NextResponse.json({ error: "Zu viele Versuche, bitte kurz warten." }, { status: 429 });
    const pruefung = await pruefeVenonSchluessel(key);
    if (!pruefung.ok) return NextResponse.json({ error: pruefung.error }, { status: 400 });
    await setVenonCostKey(id, key);
    if (!settings && body.shopHandle === undefined) return NextResponse.json({ ok: true, hasCostKey: true });
  }

  if (body.apiKey) {
    const result = await connectVenon({
      clientId: id,
      agencyId: own.agencyId,
      apiKey: body.apiKey,
      shopHandle: body.shopHandle ?? null,
      settings: settings ?? null,
    });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  const existing = await prisma.venonConnection.findUnique({ where: { clientId: id }, select: { id: true } });
  if (!existing) {
    return NextResponse.json({ error: "Kein Venon-Key hinterlegt." }, { status: 409 });
  }
  await prisma.venonConnection.update({
    where: { clientId: id },
    data: {
      shopHandle: body.shopHandle ?? undefined,
      settings: settings ? (settings as object) : undefined,
    },
  });
  return NextResponse.json({ ok: true });
}

/** DELETE /api/clients/[id]/venon — Verbindung trennen (Key wird gelöscht, Reports bleiben). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const own = await ownedClient(id);
  if ("error" in own) return own.error;
  await prisma.venonConnection.deleteMany({ where: { clientId: id } });
  return NextResponse.json({ ok: true });
}
