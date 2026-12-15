import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";

const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || "support@example.invalid";

const CATEGORY_LABELS: Record<string, string> = {
  technical: "Technisches Problem",
  billing: "Abrechnung & Credits",
  meta: "Meta-Integration",
  creatives: "Creatives & KI",
  brain: "Client Brain",
  campaigns: "Kampagnen",
  feature: "Feature-Anfrage",
  other: "Sonstiges",
};

function generateTicketNumber(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `ZV-${y}${m}-${rand}`;
}

export async function POST(request: Request) {
  try {
    const session = await auth();
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { category, subject, message, priority } = await request.json();

    if (!category || !subject || !message) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { id: true, name: true, email: true, agencyId: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const userName = user.name || user.email;
    const ticketNumber = generateTicketNumber();

    // Create ticket + first message in one transaction
    const ticket = await prisma.supportTicket.create({
      data: {
        ticketNumber,
        userId: user.id,
        agencyId: user.agencyId,
        category,
        subject,
        priority: priority || "normal",
        messages: {
          create: {
            senderType: "user",
            senderName: userName,
            senderEmail: user.email,
            body: message,
          },
        },
      },
    });

    const categoryLabel = CATEGORY_LABELS[category] || category;
    const priorityLabel = priority === "high" ? "DRINGEND" : "Normal";

    // Send notification to support team
    try {
      await sendEmail({
        to: SUPPORT_EMAIL,
        subject: `[${ticketNumber}${priority === "high" ? " - DRINGEND" : ""}] ${subject}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background: #0F172A; padding: 24px 32px; border-radius: 12px 12px 0 0;">
              <h2 style="color: #fff; margin: 0; font-size: 18px;">Neue Support-Anfrage ${ticketNumber}</h2>
            </div>
            <div style="background: #fff; padding: 32px; border: 1px solid #E2E8F0; border-top: 0; border-radius: 0 0 12px 12px;">
              <table style="width: 100%; font-size: 14px; color: #334155;">
                <tr><td style="padding: 8px 0; font-weight: 600; width: 120px;">Von:</td><td style="padding: 8px 0;">${userName} (${user.email})</td></tr>
                <tr><td style="padding: 8px 0; font-weight: 600;">Kategorie:</td><td style="padding: 8px 0;">${categoryLabel}</td></tr>
                <tr><td style="padding: 8px 0; font-weight: 600;">Priorität:</td><td style="padding: 8px 0;"><span style="display: inline-block; padding: 2px 10px; border-radius: 9999px; font-size: 12px; font-weight: 600; ${priority === "high" ? "background: #FEE2E2; color: #DC2626;" : "background: #F1F5F9; color: #64748B;"}">${priorityLabel}</span></td></tr>
              </table>
              <hr style="border: 0; border-top: 1px solid #E2E8F0; margin: 20px 0;" />
              <div style="font-size: 14px; color: #334155; line-height: 1.7; white-space: pre-wrap;">${message}</div>
            </div>
          </div>
        `,
      });
    } catch {
      // Email send failure should not block ticket creation
    }

    // Send confirmation to user
    try {
      await sendEmail({
        to: user.email,
        subject: `[${ticketNumber}] Deine Support-Anfrage: ${subject}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background: #0F172A; padding: 24px 32px; border-radius: 12px 12px 0 0;">
              <h2 style="color: #fff; margin: 0; font-size: 18px;">Zovany Support</h2>
            </div>
            <div style="background: #fff; padding: 32px; border: 1px solid #E2E8F0; border-top: 0; border-radius: 0 0 12px 12px;">
              <p style="font-size: 14px; color: #334155; margin: 0 0 16px;">Hallo ${userName},</p>
              <p style="font-size: 14px; color: #334155; margin: 0 0 16px;">vielen Dank für deine Anfrage. Wir haben sie erhalten und melden uns schnellstmöglich bei dir.</p>
              <div style="background: #F8FAFC; padding: 16px 20px; border-radius: 8px; margin: 20px 0;">
                <p style="font-size: 13px; color: #64748B; margin: 0 0 4px;"><strong>Ticket:</strong> ${ticketNumber}</p>
                <p style="font-size: 13px; color: #64748B; margin: 0 0 4px;"><strong>Betreff:</strong> ${subject}</p>
                <p style="font-size: 13px; color: #64748B; margin: 0;"><strong>Kategorie:</strong> ${categoryLabel}</p>
              </div>
              <p style="font-size: 13px; color: #94A3B8; margin: 20px 0 0;">In der Regel antworten wir innerhalb von 24 Stunden.</p>
            </div>
          </div>
        `,
      });
    } catch {
      // Email send failure should not block ticket creation
    }

    return NextResponse.json({ success: true, ticketNumber: ticket.ticketNumber });
  } catch (error) {
    console.error("Support ticket error:", error);
    return NextResponse.json(
      { error: "Failed to create support ticket" },
      { status: 500 }
    );
  }
}
