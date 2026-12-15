import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail, BASE_URL } from "@/lib/email";
import { welcomeEmail } from "@/lib/email-templates/welcome";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get("token");

  if (!token) {
    return NextResponse.redirect(`${BASE_URL}/?verified=error`);
  }

  // Find contact by verification token
  const contact = await prisma.contact.findUnique({
    where: { verificationToken: token },
  });

  if (!contact) {
    return NextResponse.redirect(`${BASE_URL}/?verified=error`);
  }

  // Set emailVerified=true, grant marketing consent, clear token
  await prisma.contact.update({
    where: { id: contact.id },
    data: {
      emailVerified: true,
      marketingConsent: true,
      consentTimestamp: new Date(),
      consentSource: contact.source || "website_subscribe",
      verificationToken: null,
    },
  });

  // Build unsubscribe URL for welcome email
  const unsubscribeToken = crypto
    .createHash("sha256")
    .update(contact.id + contact.email)
    .digest("hex");
  const unsubscribeUrl = `${BASE_URL}/api/public/unsubscribe?email=${encodeURIComponent(contact.email)}&token=${unsubscribeToken}`;

  // Send welcome email
  const template = welcomeEmail(unsubscribeUrl);
  await sendEmail({
    to: contact.email,
    subject: template.subject,
    html: template.html,
  });

  return NextResponse.redirect(`${BASE_URL}/?verified=true`);
}
