import { NextResponse } from "next/server";
import crypto from "crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendEmail, BASE_URL } from "@/lib/email";
import { accountVerificationEmail } from "@/lib/email-templates/account-verification";

export async function POST() {
  const session = await auth();

  if (!session?.user?.id) {
    return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
  });

  if (!user) {
    return NextResponse.json({ error: "Benutzer nicht gefunden" }, { status: 404 });
  }

  if (user.emailVerified) {
    return NextResponse.json({ error: "E-Mail bereits bestätigt" }, { status: 400 });
  }

  // Rate limit: max 1 resend per 60 seconds
  if (user.verificationSentAt) {
    const secondsSinceLastSend = (Date.now() - user.verificationSentAt.getTime()) / 1000;
    if (secondsSinceLastSend < 60) {
      return NextResponse.json(
        { error: "Bitte warte eine Minute, bevor du es erneut versuchst." },
        { status: 429 }
      );
    }
  }

  const verificationToken = crypto.randomUUID();

  await prisma.user.update({
    where: { id: user.id },
    data: {
      verificationToken,
      verificationSentAt: new Date(),
    },
  });

  const verificationUrl = `${BASE_URL}/api/auth/verify-email?token=${verificationToken}`;
  const template = accountVerificationEmail(verificationUrl);

  try {
    await sendEmail({
      to: user.email,
      subject: template.subject,
      html: template.html,
    });
  } catch (emailError) {
    console.error("[resend-verification] Failed to send:", emailError);
    return NextResponse.json(
      { error: "E-Mail konnte nicht gesendet werden. Bitte versuche es später erneut." },
      { status: 500 }
    );
  }

  return NextResponse.json({ success: true });
}
