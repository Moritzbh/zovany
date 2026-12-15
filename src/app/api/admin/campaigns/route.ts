import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin, createAdminAuditLog } from "@/lib/admin-auth";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const campaigns = await prisma.emailCampaign.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      list: { select: { id: true, name: true } },
    },
  });

  return NextResponse.json({
    campaigns: campaigns.map((c) => ({
      id: c.id,
      name: c.name,
      subject: c.subject,
      status: c.status,
      recipientCount: c.recipientCount,
      listId: c.list?.id ?? null,
      listName: c.list?.name ?? null,
      scheduledAt: c.scheduledAt,
      sentAt: c.sentAt,
      createdAt: c.createdAt,
    })),
  });
}

export async function POST(req: Request) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const body = await req.json();
  const { name, subject, previewText, content, listId } = body;

  if (!name || typeof name !== "string") {
    return NextResponse.json({ error: "Name ist erforderlich" }, { status: 400 });
  }

  // Validate listId if provided
  if (listId) {
    const list = await prisma.contactList.findUnique({ where: { id: listId } });
    if (!list) {
      return NextResponse.json({ error: "Liste nicht gefunden" }, { status: 404 });
    }
  }

  const campaign = await prisma.emailCampaign.create({
    data: {
      name,
      subject: subject || null,
      previewText: previewText || null,
      content: content || null,
      listId: listId || null,
    },
  });

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "CAMPAIGN_CREATE", "CAMPAIGN", campaign.id, {
    name,
    listId,
  });

  return NextResponse.json({ campaign }, { status: 201 });
}
