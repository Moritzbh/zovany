import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { isClaudeConfigured } from "@/lib/claude";
import { buildBrandProfile } from "@/services/growth-loop-service";

export const maxDuration = 300;

/** Zugriff auf die Brand über lib/brand-zugriff (eigene Agentur oder Freigabe); `methode` sperrt Schreiben für „ansehen“ */
async function kundeDerAgentur(clientId: string, methode: string, opt: { nurAgentur?: boolean } = {}) {
  const z = await brandZugriff(clientId, { methode, nurAgentur: opt.nurAgentur });
  if (z.error) return { error: z.error };
  return { client: z.client, userId: z.user.id };
}

/** GET /api/clients/[id]/markenprofil: das Profil samt Grundlage, dazu was schon importiert ist. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "GET");
  if ("error" in k) return k.error;
  const [profil, produkte, anzeigen, bestellungen, claude] = await Promise.all([
    prisma.brandProfile.findUnique({ where: { clientId: id } }),
    prisma.shopProduct.count({ where: { clientId: id } }),
    prisma.metaAd.count({ where: { clientId: id } }),
    prisma.shopOrder.count({ where: { clientId: id } }),
    isClaudeConfigured(k.client.agencyId),
  ]);
  return NextResponse.json({
    client: { id: k.client.id, name: k.client.name },
    claude,
    grundlage: { produkte, anzeigen, bestellungen },
    profil: profil ? { version: profil.version, summary: profil.summary, data: profil.data, inputStats: profil.inputStats, model: profil.model, costCents: profil.costCents, stand: profil.updatedAt.toISOString() } : null,
  });
}

/** POST /api/clients/[id]/markenprofil: Profil (neu) ableiten. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = await kundeDerAgentur(id, "POST", { nurAgentur: true });
  if ("error" in k) return k.error;
  if (!(await isClaudeConfigured(k.client.agencyId))) {
    return NextResponse.json({ error: "Claude ist nicht eingerichtet. Schlüssel unter Einstellungen, eigene Schlüssel, oder als Plattformschlüssel hinterlegen." }, { status: 409 });
  }
  try {
    const e = await buildBrandProfile(id);
    return NextResponse.json({ version: e.version, summary: e.summary, data: e.data, inputStats: e.inputStats, costCents: e.usage.costCents, message: `Markenprofil Version ${e.version} erstellt.` });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Markenprofil] failed", id, message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
