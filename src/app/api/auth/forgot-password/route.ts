import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail, BASE_URL } from "@/lib/email";
import { passwordResetEmail } from "@/lib/email-templates/password-reset";
import { generateResetToken, RESET_THROTTLE_SECONDS, RESET_TOKEN_TTL_MINUTES } from "@/lib/password-reset";

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 *
 * Antwortet immer gleich, egal ob es die Adresse gibt. Sonst liesse sich über diese Route
 * herausfinden, wer ein Konto hat. Fehler beim Mailversand werden protokolliert, aber nicht
 * nach außen gegeben, damit auch daraus nichts ablesbar ist.
 */
export async function POST(req: Request) {
  const generisch = NextResponse.json({
    ok: true,
    message: "Wenn es ein Konto mit dieser Adresse gibt, ist die E-Mail unterwegs.",
  });

  let email: string;
  try {
    const body = (await req.json()) as { email?: string };
    email = (body.email || "").trim();
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "Bitte eine gültige E-Mail-Adresse angeben." }, { status: 400 });
  }

  try {
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
      select: { id: true, email: true, resetSentAt: true },
    });
    if (!user) return generisch;

    // Drosseln: nicht öfter als alle zwei Minuten je Konto
    if (user.resetSentAt && Date.now() - user.resetSentAt.getTime() < RESET_THROTTLE_SECONDS * 1000) {
      return generisch;
    }

    const { raw, hash, expires } = generateResetToken();
    await prisma.user.update({
      where: { id: user.id },
      data: { resetTokenHash: hash, resetTokenExpires: expires, resetSentAt: new Date() },
    });

    const resetUrl = `${BASE_URL}/reset-password?token=${encodeURIComponent(raw)}`;
    const template = passwordResetEmail(resetUrl, RESET_TOKEN_TTL_MINUTES);
    await sendEmail({ to: user.email, subject: template.subject, html: template.html });
  } catch (err) {
    console.error("[forgot-password] fehlgeschlagen:", err instanceof Error ? err.message : err);
  }

  return generisch;
}
