import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyDateChange } from "@/services/notification-service";
import { sendEmail } from "@/lib/email";
import { dateChangeNotificationEmail } from "@/lib/email-templates/date-change-notification";
import { getPortalSubdomainUrl } from "@/lib/portal-subdomain";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";
import { parseAgencyLogo } from "@/lib/utils";
import type { ExtendedSession } from "@/types";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as ExtendedSession | null;
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;
  const { searchParams } = new URL(req.url);
  const month = parseInt(searchParams.get("month") ?? "");
  const year = parseInt(searchParams.get("year") ?? "");

  if (isNaN(month) || isNaN(year) || month < 1 || month > 12) {
    return NextResponse.json(
      { error: "Ungültige Monats-/Jahresangabe" },
      { status: 400 }
    );
  }

  // Verify client belongs to user's agency
  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      agencyId: session.user.agencyId,
    },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  // Date range for the full calendar grid (including overflow days from adjacent months)
  // Calculate the first visible day: the Monday on or before the 1st of the month
  const firstOfMonth = new Date(year, month - 1, 1);
  let startDayOfWeek = firstOfMonth.getDay() - 1; // Convert to Monday=0
  if (startDayOfWeek < 0) startDayOfWeek = 6; // Sunday → 6
  const startDate = new Date(year, month - 1, 1 - startDayOfWeek);

  // Calculate the last visible day: fill remaining week after end of month
  const lastOfMonth = new Date(year, month, 0);
  const totalCellsSoFar = startDayOfWeek + lastOfMonth.getDate();
  const totalCells = Math.ceil(totalCellsSoFar / 7) * 7;
  const overflowAfter = totalCells - totalCellsSoFar;
  const endDate = new Date(year, month, overflowAfter + 1); // +1 because lt (exclusive)

  const creatives = await prisma.generatedCreative.findMany({
    where: {
      OR: [
        { batch: { clientId } },          // AI-generated (batch-linked)
        { clientId, batchId: null },       // Manual uploads (direct clientId)
      ],
      scheduledDate: {
        gte: startDate,
        lt: endDate,
      },
    },
    select: {
      id: true,
      headline: true,
      primaryText: true,
      description: true,
      platform: true,
      format: true,
      imageUrl: true,
      videoUrl: true,
      thumbnailUrl: true,
      videoDuration: true,
      mediaType: true,
      callToAction: true,
      websiteUrl: true,
      displayLink: true,
      scheduledDate: true,
      status: true,
      approvalStatus: true,
      uploadStatus: true,
      lifecycleStatus: true,
      source: true,
      campaignType: true,
    },
    orderBy: {
      scheduledDate: "asc",
    },
  });

  return NextResponse.json({
    creatives: creatives.map((c) => ({
      ...c,
      scheduledDate: c.scheduledDate?.toISOString() ?? null,
    })),
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = (await auth()) as ExtendedSession | null;
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { id: clientId } = await params;

  // Verify client belongs to user's agency
  const client = await prisma.client.findFirst({
    where: {
      id: clientId,
      agencyId: session.user.agencyId,
    },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  const body = await req.json();
  const { creativeId, newDate } = body as {
    creativeId: string;
    newDate: string;
  };

  if (!creativeId || !newDate) {
    return NextResponse.json(
      { error: "creativeId und newDate erforderlich" },
      { status: 400 }
    );
  }

  // Verify the creative belongs to this client (batch-linked OR manual upload)
  const creative = await prisma.generatedCreative.findFirst({
    where: {
      id: creativeId,
      OR: [
        { batch: { clientId } },
        { clientId, batchId: null },
      ],
    },
    select: {
      id: true,
      headline: true,
      platform: true,
      scheduledDate: true,
      approvalStatus: true,
    },
  });

  if (!creative) {
    return NextResponse.json(
      { error: "Creative nicht gefunden" },
      { status: 404 }
    );
  }

  const oldDate = creative.scheduledDate;
  const wasApproved = creative.approvalStatus === "approved";

  const updated = await prisma.generatedCreative.update({
    where: { id: creativeId },
    data: { scheduledDate: new Date(newDate) },
    select: {
      id: true,
      headline: true,
      platform: true,
      format: true,
      imageUrl: true,
      videoUrl: true,
      thumbnailUrl: true,
      videoDuration: true,
      mediaType: true,
      scheduledDate: true,
      status: true,
      approvalStatus: true,
    },
  });

  // If the creative was already approved by the client and the date changed,
  // notify the client about the date change
  if (wasApproved && oldDate) {
    const oldDateStr = oldDate.toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
    const newDateStr = new Date(newDate).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });

    // Fetch client + agency info for notification context
    const clientData = await prisma.client.findUnique({
      where: { id: clientId },
      select: {
        name: true,
        agencyId: true,
        agency: { select: { name: true, logo: true, primaryColor: true } },
        portalAccess: {
          select: {
            subdomain: true,
            users: { where: { status: "active" }, select: { email: true } },
          },
        },
      },
    });

    if (clientData) {
      // 1. In-app notification for agency
      notifyDateChange({
        agencyId: clientData.agencyId,
        clientId,
        clientName: clientData.name,
        creativeHeadline: creative.headline || "Ohne Titel",
        oldDate: oldDateStr,
        newDate: newDateStr,
      }).catch((err) => console.error("[DateChange] Notification failed:", err));

      // 2. System comment on the creative's thread
      prisma.creativeComment.create({
        data: {
          creativeId,
          authorType: "system",
          authorName: "System",
          content: `Geplantes Datum wurde von ${oldDateStr} auf ${newDateStr} geändert.`,
        },
      }).catch((err) => console.error("[DateChange] Comment failed:", err));

      // 3. Email to portal users
      const portalAccess = clientData.portalAccess;
      if (CLIENT_PORTAL_ENABLED && portalAccess?.subdomain && portalAccess.users.length > 0) {
        const portalUrl = getPortalSubdomainUrl(portalAccess.subdomain);
        const emailData = dateChangeNotificationEmail({
          agencyName: clientData.agency.name,
          agencyLogo: parseAgencyLogo(clientData.agency.logo),
          primaryColor: clientData.agency.primaryColor || undefined,
          clientName: clientData.name,
          creativeHeadline: creative.headline || "Ohne Titel",
          oldDate: oldDateStr,
          newDate: newDateStr,
          platform: creative.platform || "Social Media",
          portalUrl,
        });

        for (const user of portalAccess.users) {
          sendEmail({
            to: user.email,
            subject: emailData.subject,
            html: emailData.html,
            fromName: clientData.agency.name || undefined,
          }).catch((err) => console.error("[DateChange] Email failed:", err));
        }
      }
    }
  }

  return NextResponse.json({
    creative: {
      ...updated,
      scheduledDate: updated.scheduledDate?.toISOString() ?? null,
    },
  });
}
