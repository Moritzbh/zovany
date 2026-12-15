import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { aktuellerNutzer, einladungsHash } from "@/lib/brand-zugriff";

/**
 * POST /api/freigabe/annehmen { token }: Einladung zu einer Brand annehmen. Nur angemeldet und nur mit der E-Mail-Adresse,
 * an die die Einladung ging (ein weitergeleiteter Link öffnet die Brand nicht für jemand anderen).
 * Antwort { brandId } zum Weiterleiten über /api/aktive-brand.
 */
export async function POST(req: Request) {
  const user = await aktuellerNutzer();
  if (!user) return NextResponse.json({ error: "Bitte zuerst anmelden." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!/^[a-f0-9]{64}$/.test(token)) return NextResponse.json({ error: "Der Link ist ungültig." }, { status: 400 });
  const e = await prisma.brandEinladung.findUnique({ where: { tokenHash: einladungsHash(token) }, select: { id: true, clientId: true, email: true, rolle: true, status: true, expiresAt: true, erteiltVonId: true, client: { select: { agencyId: true } } } });
  // Jeder Link gilt genau einmal: angenommen, zurückgezogen oder abgelaufen heißt neue Einladung nötig
  if (!e || e.status !== "offen") return NextResponse.json({ error: "Diese Einladung ist nicht mehr gültig. Bitte um eine neue." }, { status: 404 });
  if (e.expiresAt < new Date()) return NextResponse.json({ error: "Die Einladung ist abgelaufen. Bitte um eine neue." }, { status: 410 });
  if ((user.email ?? "").toLowerCase() !== e.email.toLowerCase()) {
    return NextResponse.json({ error: `Die Einladung gilt für ${e.email}. Du bist als ${user.email ?? "jemand anderes"} angemeldet.` }, { status: 403 });
  }
  if (e.client.agencyId !== user.agencyId) {
    await prisma.brandZugang.upsert({
      where: { clientId_userId: { clientId: e.clientId, userId: user.id } },
      create: { clientId: e.clientId, userId: user.id, rolle: e.rolle, erteiltVonId: e.erteiltVonId },
      update: { rolle: e.rolle },
    });
  }
  await prisma.brandEinladung.update({ where: { id: e.id }, data: { status: "angenommen" } });
  // Der Link kam an genau diese Adresse: sie ist damit bestätigt. Wer nur über eine Freigabe kommt (eigene Agentur ohne
  // Brand), muss die Einrichtung einer eigenen Brand nicht erst durchlaufen; eine eigene Brand kann er später anlegen.
  await prisma.user.update({ where: { id: user.id }, data: { emailVerified: true } });
  const eigeneBrands = await prisma.client.count({ where: { agencyId: user.agencyId } });
  if (!eigeneBrands) await prisma.agency.update({ where: { id: user.agencyId }, data: { onboardingCompleted: true } });
  return NextResponse.json({ brandId: e.clientId });
}
