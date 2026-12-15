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

  const contact = await prisma.contact.findUnique({
    where: { id },
    include: {
      lists: {
        include: { list: { select: { id: true, name: true } } },
      },
      formSubmissions: {
        orderBy: { createdAt: "desc" },
        take: 20,
      },
      agency: { select: { id: true, name: true } },
    },
  });

  if (!contact) {
    return NextResponse.json({ error: "Kontakt nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json({
    contact: {
      id: contact.id,
      email: contact.email,
      firstName: contact.firstName,
      lastName: contact.lastName,
      company: contact.company,
      contactType: contact.contactType,
      source: contact.source,
      tags: contact.tags,
      status: contact.status,
      marketingConsent: contact.marketingConsent,
      consentTimestamp: contact.consentTimestamp,
      notes: contact.notes,
      agencyId: contact.agencyId,
      agencyName: contact.agency?.name ?? null,
      createdAt: contact.createdAt,
      updatedAt: contact.updatedAt,
    },
    lists: contact.lists.map((m) => ({
      listId: m.list.id,
      listName: m.list.name,
      addedAt: m.addedAt,
    })),
    formSubmissions: contact.formSubmissions.map((f) => ({
      id: f.id,
      formSource: f.formSource,
      data: f.data,
      createdAt: f.createdAt,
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

  const existing = await prisma.contact.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Kontakt nicht gefunden" }, { status: 404 });
  }

  const { firstName, lastName, company, contactType, source, tags, status, marketingConsent, notes } = body;

  const contact = await prisma.contact.update({
    where: { id },
    data: {
      ...(firstName !== undefined && { firstName }),
      ...(lastName !== undefined && { lastName }),
      ...(company !== undefined && { company }),
      ...(contactType !== undefined && { contactType }),
      ...(source !== undefined && { source }),
      ...(tags !== undefined && { tags: JSON.stringify(tags) }),
      ...(status !== undefined && { status }),
      ...(notes !== undefined && { notes }),
      ...(marketingConsent !== undefined && {
        marketingConsent,
        ...(marketingConsent && !existing.marketingConsent
          ? { consentTimestamp: new Date(), consentSource: "admin_manual" }
          : {}),
        ...(!marketingConsent && existing.marketingConsent
          ? { unsubscribedAt: new Date() }
          : {}),
      }),
    },
  });

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "CONTACT_UPDATE", "CONTACT", id, {
    updatedFields: Object.keys(body),
  });

  return NextResponse.json({ contact });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const { id } = await params;

  const existing = await prisma.contact.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Kontakt nicht gefunden" }, { status: 404 });
  }

  await prisma.contact.delete({ where: { id } });

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "CONTACT_DELETE", "CONTACT", id, {
    email: existing.email,
  });

  return NextResponse.json({ success: true });
}
