import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import {
  gdprConfirmationEmail,
  gdprAdminNotificationEmail,
} from "@/lib/email-templates/gdpr";

const ADMIN_EMAIL = "info@example.invalid";

// Simple IP-based rate limiting (max 3 requests per IP per hour)
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + 60 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 3) return false;
  entry.count++;
  return true;
}

/**
 * Public endpoint for GDPR requests (Art. 15-21 DSGVO).
 * No auth required — anyone can submit a GDPR request via email.
 * The admin team verifies identity before processing.
 */
export async function POST(req: Request) {
  // Rate limiting to prevent abuse
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Zu viele Anfragen. Bitte versuche es später erneut." },
      { status: 429 }
    );
  }

  const body = await req.json();
  const { type, email, name, description } = body;

  if (!type || !email) {
    return NextResponse.json(
      { error: "Typ und E-Mail sind erforderlich" },
      { status: 400 }
    );
  }

  const validTypes = [
    "AUSKUNFT",
    "BERICHTIGUNG",
    "LOESCHUNG",
    "EINSCHRAENKUNG",
    "DATENEXPORT",
    "WIDERSPRUCH",
  ];

  if (!validTypes.includes(type)) {
    return NextResponse.json(
      { error: "Ungültiger Anfragetyp" },
      { status: 400 }
    );
  }

  // Try to find existing user/agency
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, agencyId: true },
  });

  // Due date: 30 days from now (DSGVO Art. 12 Abs. 3)
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + 30);

  const request = await prisma.gdprRequest.create({
    data: {
      type,
      requesterEmail: email,
      requesterName: name || null,
      userId: user?.id || null,
      agencyId: user?.agencyId || null,
      description: description || null,
      dueDate,
    },
  });

  // Send confirmation email to requester
  try {
    const confirmation = gdprConfirmationEmail({
      type,
      requestId: request.id,
      dueDate: dueDate.toISOString(),
    });
    await sendEmail({ to: email, ...confirmation });
  } catch (err) {
    console.error("[GDPR] Confirmation email failed:", err);
  }

  // Notify admin
  try {
    const notification = gdprAdminNotificationEmail({
      type,
      requestId: request.id,
      requesterEmail: email,
      requesterName: name || null,
      description: description || null,
      dueDate: dueDate.toISOString(),
    });
    await sendEmail({ to: ADMIN_EMAIL, ...notification });
  } catch (err) {
    console.error("[GDPR] Admin notification email failed:", err);
  }

  return NextResponse.json({
    id: request.id,
    message:
      "Ihre DSGVO-Anfrage wurde erfolgreich eingereicht. Wir werden diese innerhalb von 30 Tagen bearbeiten.",
    dueDate: request.dueDate,
  });
}
