import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin, createAdminAuditLog } from "@/lib/admin-auth";
import { sendEmail, BASE_URL } from "@/lib/email";
import { verificationEmail } from "@/lib/email-templates/verification";
import crypto from "crypto";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;

  const contact = await prisma.contact.findUnique({ where: { id } });
  if (!contact) {
    return NextResponse.json({ error: "Kontakt nicht gefunden" }, { status: 404 });
  }

  if (contact.emailVerified) {
    return NextResponse.json({ error: "Kontakt ist bereits verifiziert" }, { status: 400 });
  }

  // Generate new verification token
  const verificationToken = crypto.randomBytes(32).toString("hex");

  await prisma.contact.update({
    where: { id },
    data: {
      verificationToken,
      verificationSentAt: new Date(),
    },
  });

  const verifyUrl = `${BASE_URL}/api/public/verify?token=${verificationToken}`;
  const { subject, html } = verificationEmail(verifyUrl);

  await sendEmail({
    to: contact.email,
    subject,
    html,
  });

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "CONTACT_RESEND_VERIFICATION", "CONTACT", id, {
    email: contact.email,
  });

  return NextResponse.json({ success: true });
}
