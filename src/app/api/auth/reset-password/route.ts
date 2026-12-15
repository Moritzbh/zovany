import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { hashResetToken, isPasswordAcceptable } from "@/lib/password-reset";

/**
 * GET /api/auth/reset-password?token=…
 * Prüft, ob ein Link noch gültig ist, damit die Seite das sofort sagen kann.
 */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return NextResponse.json({ valid: false });
  const user = await prisma.user.findFirst({
    where: { resetTokenHash: hashResetToken(token), resetTokenExpires: { gt: new Date() }, deletedAt: null },
    select: { id: true },
  });
  return NextResponse.json({ valid: !!user });
}

/**
 * POST /api/auth/reset-password
 * Body: { token, password }
 *
 * Setzt das neue Passwort, verbraucht das Token und bestätigt die E-Mail mit,
 * weil der Zugriff auf das Postfach damit nachgewiesen ist.
 */
export async function POST(req: Request) {
  let token: string;
  let password: string;
  try {
    const body = (await req.json()) as { token?: string; password?: string };
    token = (body.token || "").trim();
    password = body.password || "";
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }
  if (!token) {
    return NextResponse.json({ error: "Der Link ist unvollständig." }, { status: 400 });
  }

  const pw = isPasswordAcceptable(password);
  if (!pw.ok) return NextResponse.json({ error: pw.error }, { status: 400 });

  const user = await prisma.user.findFirst({
    where: { resetTokenHash: hashResetToken(token), deletedAt: null },
    select: { id: true, resetTokenExpires: true },
  });
  if (!user || !user.resetTokenExpires || user.resetTokenExpires.getTime() < Date.now()) {
    return NextResponse.json(
      { error: "Der Link ist abgelaufen oder wurde schon benutzt. Bitte fordere einen neuen an." },
      { status: 400 }
    );
  }

  const hashedPassword = await bcrypt.hash(password, 12);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      hashedPassword,
      resetTokenHash: null,
      resetTokenExpires: null,
      // Wer die Mail öffnen konnte, hat die Adresse nachgewiesen
      emailVerified: true,
      verificationToken: null,
    },
  });

  // Offene Sitzungen beenden, damit ein fremder Zugang nicht bestehen bleibt
  await prisma.session.deleteMany({ where: { userId: user.id } }).catch(() => {});

  return NextResponse.json({ ok: true });
}
