import { NextResponse } from "next/server";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { sendEmail } from "@/lib/email";

// GET — fetch ticket detail with messages
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError } = await requirePlatformAdmin();
  if (authError) return authError;

  const { id } = await params;

  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: {
      user: { select: { name: true, email: true } },
      agency: { select: { name: true } },
      messages: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  return NextResponse.json(ticket);
}

// PATCH — update ticket status or send reply
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error: authError } = await requirePlatformAdmin();
  if (authError) return authError;

  const { id } = await params;
  const session = await auth();
  const body = await request.json();

  const ticket = await prisma.supportTicket.findUnique({
    where: { id },
    include: { user: { select: { name: true, email: true } } },
  });

  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  // Update status
  if (body.status) {
    await prisma.supportTicket.update({
      where: { id },
      data: { status: body.status },
    });
  }

  // Send reply
  if (body.reply) {
    const adminName = session?.user?.name || "Zovany Support";
    const adminEmail = session?.user?.email || "support@example.invalid";

    // Save message to DB
    await prisma.supportMessage.create({
      data: {
        ticketId: id,
        senderType: "admin",
        senderName: adminName,
        senderEmail: adminEmail,
        body: body.reply,
      },
    });

    // Auto-set status to in_progress if still open
    if (ticket.status === "open") {
      await prisma.supportTicket.update({
        where: { id },
        data: { status: "in_progress" },
      });
    }

    // Send email to user
    try {
      await sendEmail({
        to: ticket.user.email,
        subject: `[${ticket.ticketNumber}] Antwort: ${ticket.subject}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background: #0F172A; padding: 24px 32px; border-radius: 12px 12px 0 0;">
              <h2 style="color: #fff; margin: 0; font-size: 18px;">Antwort auf deine Anfrage</h2>
              <p style="color: #94A3B8; margin: 4px 0 0; font-size: 13px;">${ticket.ticketNumber} — ${ticket.subject}</p>
            </div>
            <div style="background: #fff; padding: 32px; border: 1px solid #E2E8F0; border-top: 0; border-radius: 0 0 12px 12px;">
              <p style="font-size: 14px; color: #334155; margin: 0 0 16px;">Hallo ${ticket.user.name || ""},</p>
              <div style="font-size: 14px; color: #334155; line-height: 1.7; white-space: pre-wrap;">${body.reply}</div>
              <hr style="border: 0; border-top: 1px solid #E2E8F0; margin: 24px 0;" />
              <p style="font-size: 13px; color: #94A3B8; margin: 0;">Du kannst direkt auf diese E-Mail antworten oder im Dashboard unter Support eine neue Nachricht senden.</p>
            </div>
          </div>
        `,
      });
    } catch {
      // Email failure should not block reply
    }
  }

  // Fetch updated ticket
  const updated = await prisma.supportTicket.findUnique({
    where: { id },
    include: {
      user: { select: { name: true, email: true } },
      agency: { select: { name: true } },
      messages: { orderBy: { createdAt: "asc" } },
    },
  });

  return NextResponse.json(updated);
}
