import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin, createAdminAuditLog } from "@/lib/admin-auth";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;

  const list = await prisma.contactList.findUnique({
    where: { id },
    include: {
      members: {
        include: {
          contact: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              company: true,
              contactType: true,
              status: true,
            },
          },
        },
        orderBy: { addedAt: "desc" },
      },
      _count: { select: { campaigns: true } },
    },
  });

  if (!list) {
    return NextResponse.json({ error: "Liste nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json({
    list: {
      id: list.id,
      name: list.name,
      description: list.description,
      listType: list.listType,
      filterRules: list.filterRules,
      campaignCount: list._count.campaigns,
      createdAt: list.createdAt,
    },
    members: list.members.map((m) => ({
      memberId: m.id,
      addedAt: m.addedAt,
      contact: m.contact,
    })),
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

  const existing = await prisma.contactList.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Liste nicht gefunden" }, { status: 404 });
  }

  const { name, description, listType, filterRules } = body;

  const list = await prisma.contactList.update({
    where: { id },
    data: {
      ...(name !== undefined && { name }),
      ...(description !== undefined && { description }),
      ...(listType !== undefined && { listType }),
      ...(filterRules !== undefined && {
        filterRules: JSON.stringify(filterRules),
      }),
    },
  });

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "LIST_UPDATE", "CONTACT_LIST", id, {
    updatedFields: Object.keys(body),
  });

  return NextResponse.json({ list });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;

  const existing = await prisma.contactList.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Liste nicht gefunden" }, { status: 404 });
  }

  await prisma.contactList.delete({ where: { id } });

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "LIST_DELETE", "CONTACT_LIST", id, {
    name: existing.name,
  });

  return NextResponse.json({ success: true });
}
