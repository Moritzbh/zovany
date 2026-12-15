import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin, createAdminAuditLog } from "@/lib/admin-auth";
import { getSystemLists } from "@/lib/email-lists";

export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const [systemLists, lists] = await Promise.all([
    getSystemLists(),
    prisma.contactList.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { members: true, campaigns: true } },
      },
    }),
  ]);

  return NextResponse.json({
    lists: [
      ...systemLists.map((sl) => ({
        id: sl.id,
        name: sl.name,
        description: sl.description,
        listType: sl.listType,
        memberCount: sl.memberCount,
        campaignCount: 0,
        createdAt: null,
        isSystem: true,
      })),
      ...lists.map((l) => ({
        id: l.id,
        name: l.name,
        description: l.description,
        listType: l.listType,
        filterRules: l.filterRules,
        memberCount: l._count.members,
        campaignCount: l._count.campaigns,
        createdAt: l.createdAt,
        isSystem: false,
      })),
    ],
  });
}

export async function POST(req: Request) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const body = await req.json();
  const { name, description, listType, filterRules } = body;

  if (!name || typeof name !== "string") {
    return NextResponse.json({ error: "Name ist erforderlich" }, { status: 400 });
  }

  const list = await prisma.contactList.create({
    data: {
      name,
      description: description || null,
      listType: listType || "static",
      filterRules: filterRules ? JSON.stringify(filterRules) : null,
    },
  });

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "LIST_CREATE", "CONTACT_LIST", list.id, {
    name,
    listType: listType || "static",
  });

  return NextResponse.json({ list }, { status: 201 });
}
