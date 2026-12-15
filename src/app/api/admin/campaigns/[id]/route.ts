import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin, createAdminAuditLog } from "@/lib/admin-auth";
import { sendCampaign } from "@/lib/email-sender";
import { sendEmail } from "@/lib/email";
import { campaignEmail } from "@/lib/email-templates/campaign";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;

  const campaign = await prisma.emailCampaign.findUnique({
    where: { id },
    include: {
      list: {
        select: {
          id: true,
          name: true,
          _count: { select: { members: true } },
        },
      },
    },
  });

  if (!campaign) {
    return NextResponse.json({ error: "Kampagne nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json({
    campaign: {
      id: campaign.id,
      name: campaign.name,
      subject: campaign.subject,
      previewText: campaign.previewText,
      content: campaign.content,
      status: campaign.status,
      recipientCount: campaign.recipientCount,
      listId: campaign.list?.id ?? null,
      listName: campaign.list?.name ?? null,
      listMemberCount: campaign.list?._count.members ?? 0,
      scheduledAt: campaign.scheduledAt,
      sentAt: campaign.sentAt,
      createdAt: campaign.createdAt,
      updatedAt: campaign.updatedAt,
    },
  });
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;
  const body = await req.json();

  const existing = await prisma.emailCampaign.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Kampagne nicht gefunden" }, { status: 404 });
  }

  const adminId = (session!.user as { id: string }).id;

  // Handle send action
  if (body.action === "send") {
    try {
      await sendCampaign(id);
      // Reload campaign to get updated recipientCount
      const updated = await prisma.emailCampaign.findUnique({ where: { id } });
      const recipientCount = updated?.recipientCount ?? 0;
      await createAdminAuditLog(prisma, adminId, "CAMPAIGN_SEND", "CAMPAIGN", id, {
        recipientCount,
      });
      return NextResponse.json({
        success: true,
        message: `Kampagne an ${recipientCount} Empfänger gesendet`,
        recipientCount,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Fehler beim Senden";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  // Handle test email action
  if (body.action === "test" && body.testEmail) {
    try {
      if (!existing.subject || !existing.content) {
        return NextResponse.json(
          { error: "Betreff und Inhalt sind erforderlich" },
          { status: 400 }
        );
      }

      const html = campaignEmail({
        content: existing.content,
        unsubscribeUrl: "#",
        firstName: null,
      });

      await sendEmail({
        to: body.testEmail,
        subject: `[TEST] ${existing.subject}`,
        html,
      });

      await createAdminAuditLog(prisma, adminId, "CAMPAIGN_TEST_SEND", "CAMPAIGN", id, {
        testEmail: body.testEmail,
      });

      return NextResponse.json({
        success: true,
        message: `Test-E-Mail an ${body.testEmail} gesendet`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Fehler beim Senden der Test-E-Mail";
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  // Default: update campaign fields
  const { name, subject, previewText, content, listId, status, scheduledAt } = body;

  // Validate listId if provided
  if (listId) {
    const list = await prisma.contactList.findUnique({ where: { id: listId } });
    if (!list) {
      return NextResponse.json({ error: "Liste nicht gefunden" }, { status: 404 });
    }
  }

  const campaign = await prisma.emailCampaign.update({
    where: { id },
    data: {
      ...(name !== undefined && { name }),
      ...(subject !== undefined && { subject }),
      ...(previewText !== undefined && { previewText }),
      ...(content !== undefined && { content }),
      ...(listId !== undefined && { listId }),
      ...(status !== undefined && { status }),
      ...(scheduledAt !== undefined && {
        scheduledAt: scheduledAt ? new Date(scheduledAt) : null,
      }),
    },
  });

  await createAdminAuditLog(prisma, adminId, "CAMPAIGN_UPDATE", "CAMPAIGN", id, {
    updatedFields: Object.keys(body),
  });

  return NextResponse.json({ campaign });
}
