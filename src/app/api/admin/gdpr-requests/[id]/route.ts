import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin, createAdminAuditLog } from "@/lib/admin-auth";
import { sendEmail } from "@/lib/email";
import { gdprResponseEmail } from "@/lib/email-templates/gdpr";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;

  const request = await prisma.gdprRequest.findUnique({
    where: { id },
    include: {
      agency: { select: { id: true, name: true } },
      user: { select: { id: true, email: true, name: true } },
      completedBy: { select: { id: true, name: true, email: true } },
    },
  });

  if (!request) {
    return NextResponse.json({ error: "Anfrage nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json(request);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;
  const body = await req.json();
  const { status, internalNotes, responseText } = body;

  const existing = await prisma.gdprRequest.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Anfrage nicht gefunden" }, { status: 404 });
  }

  const adminId = (session!.user as { id: string }).id;

  const data: Record<string, unknown> = {};

  if (status) data.status = status;
  if (internalNotes !== undefined) data.internalNotes = internalNotes;
  if (responseText !== undefined) data.responseText = responseText;

  if (status === "ERLEDIGT" || status === "ABGELEHNT") {
    data.completedAt = new Date();
    data.completedById = adminId;
  }

  const updated = await prisma.gdprRequest.update({
    where: { id },
    data,
    include: {
      agency: { select: { id: true, name: true } },
      user: { select: { id: true, email: true, name: true } },
      completedBy: { select: { id: true, name: true, email: true } },
    },
  });

  await createAdminAuditLog(
    prisma,
    adminId,
    `GDPR_REQUEST_${status || "UPDATE"}`,
    "GDPR_REQUEST",
    id,
    { previousStatus: existing.status, newStatus: status, type: existing.type }
  );

  // Send response email to requester when completed or rejected
  if (status === "ERLEDIGT" || status === "ABGELEHNT") {
    try {
      const email = gdprResponseEmail({
        type: existing.type,
        status,
        responseText: responseText || existing.responseText,
      });
      await sendEmail({ to: existing.requesterEmail, ...email });
    } catch (err) {
      console.error("[GDPR] Response email failed:", err);
    }
  }

  return NextResponse.json(updated);
}
