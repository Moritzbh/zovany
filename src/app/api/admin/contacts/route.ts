import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin, createAdminAuditLog } from "@/lib/admin-auth";

export async function GET(req: Request) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;

  const url = new URL(req.url);
  const contactType = url.searchParams.get("contactType");
  const source = url.searchParams.get("source");
  const status = url.searchParams.get("status");
  const emailVerified = url.searchParams.get("emailVerified");
  const search = url.searchParams.get("search");
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "50"), 200);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const where: any = {};
  if (contactType) where.contactType = contactType;
  if (source) where.source = source;
  if (status) where.status = status;
  if (emailVerified === "true") where.emailVerified = true;
  if (emailVerified === "false") where.emailVerified = false;
  if (search) {
    where.OR = [
      { email: { contains: search, mode: "insensitive" } },
      { firstName: { contains: search, mode: "insensitive" } },
      { lastName: { contains: search, mode: "insensitive" } },
      { company: { contains: search, mode: "insensitive" } },
    ];
  }

  const contacts = await prisma.contact.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: limit,
    include: {
      _count: { select: { lists: true, formSubmissions: true } },
    },
  });

  return NextResponse.json({
    contacts: contacts.map((c) => ({
      id: c.id,
      email: c.email,
      firstName: c.firstName,
      lastName: c.lastName,
      company: c.company,
      contactType: c.contactType,
      source: c.source,
      tags: c.tags,
      status: c.status,
      marketingConsent: c.marketingConsent,
      emailVerified: c.emailVerified,
      listCount: c._count.lists,
      submissionCount: c._count.formSubmissions,
      createdAt: c.createdAt,
    })),
  });
}

export async function POST(req: Request) {
  const { error, session } = await requirePlatformAdmin();
  if (error) return error;

  const body = await req.json();
  const { email, firstName, lastName, company, contactType, source, tags, marketingConsent } = body;

  if (!email || typeof email !== "string") {
    return NextResponse.json({ error: "E-Mail ist erforderlich" }, { status: 400 });
  }

  // Check for duplicate email
  const existing = await prisma.contact.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json({ error: "Kontakt mit dieser E-Mail existiert bereits" }, { status: 409 });
  }

  const contact = await prisma.contact.create({
    data: {
      email,
      firstName: firstName || null,
      lastName: lastName || null,
      company: company || null,
      contactType: contactType || "lead",
      source: source || "admin_manual",
      tags: tags ? JSON.stringify(tags) : null,
      marketingConsent: marketingConsent ?? false,
      consentTimestamp: marketingConsent ? new Date() : null,
      consentSource: marketingConsent ? "admin_manual" : null,
    },
  });

  const adminId = (session!.user as { id: string }).id;
  await createAdminAuditLog(prisma, adminId, "CONTACT_CREATE", "CONTACT", contact.id, {
    email,
    contactType: contactType || "lead",
  });

  return NextResponse.json({ contact }, { status: 201 });
}
