import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { sendEmail, BASE_URL } from "@/lib/email";
import { verificationEmail } from "@/lib/email-templates/verification";
import { headers } from "next/headers";

// Simple in-memory rate limit (per IP, max 5 requests per minute)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || entry.resetAt < now) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }

  if (entry.count >= 5) {
    return false;
  }

  entry.count++;
  return true;
}

export async function POST(req: Request) {
  // Rate limit check
  const headersList = await headers();
  const ip =
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headersList.get("x-real-ip") ||
    "unknown";

  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Zu viele Anfragen. Bitte versuchen Sie es später erneut." },
      { status: 429 }
    );
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage" }, { status: 400 });
  }
  const { email, name, source, consent } = body;

  // Validate email
  if (!email || typeof email !== "string") {
    return NextResponse.json({ error: "E-Mail ist erforderlich" }, { status: 400 });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return NextResponse.json({ error: "Ungültige E-Mail-Adresse" }, { status: 400 });
  }

  if (typeof consent !== "boolean") {
    return NextResponse.json(
      { error: "Zustimmung (consent) ist erforderlich" },
      { status: 400 }
    );
  }

  // Check if contact already exists
  let contact;
  try {
    contact = await prisma.contact.findUnique({ where: { email } });
  } catch (dbError) {
    console.error("[subscribe] Database error:", dbError);
    return NextResponse.json(
      { error: "Ein technischer Fehler ist aufgetreten. Bitte versuche es später erneut." },
      { status: 500 }
    );
  }

  if (contact && contact.emailVerified) {
    // Already subscribed and verified — return success silently
    return NextResponse.json({ success: true, message: "Bereits angemeldet." });
  }

  const verificationToken = crypto.randomUUID();
  const verificationUrl = `${BASE_URL}/api/public/verify-email?token=${verificationToken}`;

  try {
    if (!contact) {
      // Create new contact with emailVerified=false
      contact = await prisma.contact.create({
        data: {
          email,
          firstName: name || null,
          contactType: "newsletter",
          source: source || "website_subscribe",
          marketingConsent: false,
          emailVerified: false,
          verificationToken,
          verificationSentAt: new Date(),
          status: "active",
        },
      });
    } else {
      // Existing but not verified — update token and resend
      contact = await prisma.contact.update({
        where: { id: contact.id },
        data: {
          verificationToken,
          verificationSentAt: new Date(),
          firstName: name || contact.firstName,
        },
      });
    }
  } catch (dbError) {
    console.error("[subscribe] Failed to create/update contact:", dbError);
    return NextResponse.json(
      { error: "Ein technischer Fehler ist aufgetreten. Bitte versuche es später erneut." },
      { status: 500 }
    );
  }

  // Send verification email (non-blocking — don't fail the signup if email service is down)
  let emailSent = false;
  try {
    const template = verificationEmail(verificationUrl);
    await sendEmail({
      to: email,
      subject: template.subject,
      html: template.html,
    });
    emailSent = true;
  } catch (emailError) {
    console.error("[subscribe] Failed to send verification email:", emailError);
  }

  // Create form submission
  try {
    await prisma.formSubmission.create({
      data: {
        formSource: source || "website_subscribe",
        email,
        name: name || null,
        contactId: contact.id,
        data: JSON.stringify({ consent, source, emailSent }),
      },
    });
  } catch (formError) {
    console.error("[subscribe] Failed to create form submission:", formError);
  }

  return NextResponse.json({
    success: true,
    message: emailSent
      ? "Bitte bestätige deine E-Mail-Adresse."
      : "Anmeldung erfolgreich! Die Bestätigungs-E-Mail wird in Kürze gesendet.",
  });
}
