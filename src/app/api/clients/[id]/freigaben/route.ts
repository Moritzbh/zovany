import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { BASE_URL, sendEmail } from "@/lib/email";
import { brandFreigabeEmail } from "@/lib/email-templates/brand-freigabe";
import { EINLADUNG_TAGE, FREIGABE_ROLLEN, brandZugriff, darfFreigebenVerwalten, einladungsHash } from "@/lib/brand-zugriff";

/**
 * BRAND-FREIGABEN einer Brand.
 * GET     wer Zugriff hat: Team der Agentur (alle Brands), Freigaben dieser Brand, offene Einladungen. Gäste sehen Namen ohne E-Mail.
 * POST    { email, rolle }  einladen: immer Mail mit Link /freigabe/<token> (14 Tage, gespeichert nur als SHA-256), auch wenn
 *         die Adresse schon ein Konto hat. Zugriff entsteht erst beim Annehmen mit genau dieser Adresse (so kann niemand eine
 *         Freigabe abfangen, der die Adresse vorher registriert hat). Die Antwort verrät nicht, ob es ein Konto gibt.
 *         Grenzen: 20 Einladungen je Admin und Stunde, dieselbe Adresse höchstens alle 6 Stunden neu.
 * PATCH   { userId, rolle } Rolle ändern
 * DELETE  ?userId=… Freigabe entziehen, ?einladung=… Einladung zurückziehen
 * Ändern dürfen nur Admins der Agentur, der die Brand gehört.
 */

const MAX_OFFEN = 50;
const MAX_JE_STUNDE = 20;
const ERNEUT_NACH_MS = 6 * 3_600_000;

const FreigebenSchema = z.object({ email: z.string().trim().toLowerCase().email().max(200), rolle: z.enum(FREIGABE_ROLLEN).default("bearbeiten") });
const RolleSchema = z.object({ userId: z.string().min(1), rolle: z.enum(FREIGABE_ROLLEN) });

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z0 = await brandZugriff(id, { methode: "GET" });
  if (z0.error) return z0.error;
  const intern = z0.rolle === "agentur";
  // Gäste sehen nur die eigene Freigabe und den Namen der Agentur, nicht deren Team und nicht die anderen Gäste
  const [team, gaeste, einladungen, agentur] = await Promise.all([
    intern ? prisma.user.findMany({ where: { agencyId: z0.agencyId, deletedAt: null }, select: { id: true, name: true, email: true, role: true }, orderBy: { createdAt: "asc" } }) : Promise.resolve([]),
    prisma.brandZugang.findMany({ where: { clientId: id, user: { deletedAt: null }, ...(intern ? {} : { userId: z0.user.id }) }, select: { rolle: true, createdAt: true, user: { select: { id: true, name: true, email: true, agency: { select: { name: true } } } } }, orderBy: { createdAt: "asc" } }),
    intern ? prisma.brandEinladung.findMany({ where: { clientId: id, status: "offen", expiresAt: { gt: new Date() } }, select: { id: true, email: true, rolle: true, createdAt: true, expiresAt: true }, orderBy: { createdAt: "desc" } }) : Promise.resolve([]),
    prisma.agency.findUnique({ where: { id: z0.agencyId }, select: { name: true } }),
  ]);
  return NextResponse.json({
    brand: { id: z0.client.id, name: z0.client.name },
    eigeneRolle: z0.rolle,
    darfVerwalten: darfFreigebenVerwalten(z0),
    ichBin: z0.user.id,
    agentur: agentur?.name ?? null,
    team: team.map((u) => ({ id: u.id, name: u.name, email: intern ? u.email : null, admin: u.role === "ADMIN" })),
    gaeste: gaeste.map((g) => ({ id: g.user.id, name: g.user.name, email: intern || g.user.id === z0.user.id ? g.user.email : null, agentur: g.user.agency?.name ?? null, rolle: g.rolle, seit: g.createdAt.toISOString() })),
    einladungen: einladungen.map((e) => ({ ...e, createdAt: e.createdAt.toISOString(), expiresAt: e.expiresAt.toISOString() })),
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z0 = await brandZugriff(id, { methode: "POST" });
  if (z0.error) return z0.error;
  if (!darfFreigebenVerwalten(z0)) return NextResponse.json({ error: "Freigaben verwalten nur Admins der Agentur, der die Brand gehört." }, { status: 403 });
  const p = FreigebenSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Bitte eine gültige E-Mail-Adresse angeben." }, { status: 400 });
  const { email, rolle } = p.data;

  // Nur Admins mit bestätigter Adresse verschicken Einladungen (sonst ließe sich Zovany als Absender für Spam nutzen)
  const admin = await prisma.user.findUnique({ where: { id: z0.user.id }, select: { emailVerified: true } });
  if (!admin?.emailVerified) return NextResponse.json({ error: "Bitte zuerst die eigene E-Mail-Adresse bestätigen." }, { status: 403 });

  const imTeam = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" }, agencyId: z0.agencyId, deletedAt: null }, select: { id: true } });
  if (imTeam) return NextResponse.json({ error: "Diese Person ist schon im Team der Agentur und sieht alle Brands." }, { status: 409 });

  const jetzt = Date.now();
  const letzteStunde = await prisma.brandEinladung.count({ where: { erteiltVonId: z0.user.id, createdAt: { gt: new Date(jetzt - 3_600_000) } } });
  if (letzteStunde >= MAX_JE_STUNDE) return NextResponse.json({ error: `Höchstens ${MAX_JE_STUNDE} Einladungen je Stunde. Bitte später nochmal.` }, { status: 429 });
  const offen = await prisma.brandEinladung.count({ where: { clientId: id, status: "offen", expiresAt: { gt: new Date() } } });
  if (offen >= MAX_OFFEN) return NextResponse.json({ error: `Höchstens ${MAX_OFFEN} offene Einladungen je Brand.` }, { status: 429 });

  const bisher = await prisma.brandEinladung.findUnique({ where: { clientId_email: { clientId: id, email } }, select: { status: true, createdAt: true, rolle: true } });
  if (bisher?.status === "offen" && jetzt - bisher.createdAt.getTime() < ERNEUT_NACH_MS) {
    if (bisher.rolle !== rolle) await prisma.brandEinladung.update({ where: { clientId_email: { clientId: id, email } }, data: { rolle } });
    return NextResponse.json({ art: "eingeladen", email, rolle, versendet: true, erneut: false }, { status: 201 });
  }

  const agentur = await prisma.agency.findUnique({ where: { id: z0.agencyId }, select: { name: true } });
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(jetzt + EINLADUNG_TAGE * 86_400_000);
  await prisma.brandEinladung.upsert({
    where: { clientId_email: { clientId: id, email } },
    create: { clientId: id, email, rolle, tokenHash: einladungsHash(token), erteiltVonId: z0.user.id, expiresAt },
    update: { rolle, tokenHash: einladungsHash(token), erteiltVonId: z0.user.id, status: "offen", expiresAt, createdAt: new Date() },
  });
  const mail = brandFreigabeEmail({ brandName: z0.client.name, agenturName: agentur?.name ?? "Agentur", vonName: z0.userName, rolle, url: `${BASE_URL}/freigabe/${token}` });
  let versendet = true;
  await sendEmail({ to: email, subject: mail.subject, html: mail.html }).catch((e) => {
    versendet = false;
    console.error("[Freigabe] Mail", e instanceof Error ? e.message : e);
  });
  return NextResponse.json({ art: "eingeladen", email, rolle, versendet }, { status: 201 });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const z0 = await brandZugriff(id, { methode: "PATCH" });
  if (z0.error) return z0.error;
  if (!darfFreigebenVerwalten(z0)) return NextResponse.json({ error: "Freigaben verwalten nur Admins der Agentur, der die Brand gehört." }, { status: 403 });
  const p = RolleSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "userId und rolle (bearbeiten, ansehen) fehlen." }, { status: 400 });
  const r = await prisma.brandZugang.updateMany({ where: { clientId: id, userId: p.data.userId }, data: { rolle: p.data.rolle } });
  if (!r.count) return NextResponse.json({ error: "Keine Freigabe für diese Person." }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // Rechte prüft die Route selbst (auch „ansehen“ darf die eigene Freigabe zurückgeben)
  const z0 = await brandZugriff(id, { methode: "GET" });
  if (z0.error) return z0.error;
  const q = new URL(req.url).searchParams;
  const userId = q.get("userId");
  const einladung = q.get("einladung");
  // Gäste dürfen ihre eigene Freigabe zurückgeben, alles andere nur Admins der Agentur
  if (!darfFreigebenVerwalten(z0) && !(userId && userId === z0.user.id)) return NextResponse.json({ error: "Freigaben verwalten nur Admins der Agentur, der die Brand gehört." }, { status: 403 });
  if (userId) {
    await prisma.brandZugang.deleteMany({ where: { clientId: id, userId } });
    // Alte Links dürfen den Zugang nicht zurückholen
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (u?.email) await prisma.brandEinladung.updateMany({ where: { clientId: id, email: { equals: u.email, mode: "insensitive" }, status: { in: ["offen", "angenommen"] } }, data: { status: "zurueckgezogen" } });
    return NextResponse.json({ ok: true });
  }
  if (einladung) {
    await prisma.brandEinladung.updateMany({ where: { clientId: id, id: einladung, status: "offen" }, data: { status: "zurueckgezogen" } });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "userId oder einladung fehlt." }, { status: 400 });
}
