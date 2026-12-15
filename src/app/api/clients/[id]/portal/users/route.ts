import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { portalInvitationEmail } from "@/lib/email-templates/portal-invitation";
import { getPortalSubdomainUrl } from "@/lib/portal-subdomain";
import { pickAgencyLogo } from "@/lib/utils";
import type { ExtendedSession } from "@/types";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session as ExtendedSession).user.agencyId;
  const { id } = await params;

  const client = await prisma.client.findFirst({
    where: { id, agencyId },
    select: {
      portalAccess: {
        select: {
          id: true,
          users: {
            select: {
              id: true,
              email: true,
              name: true,
              status: true,
              createdAt: true,
            },
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });

  if (!client?.portalAccess) {
    return NextResponse.json({ error: "Kein Portal vorhanden" }, { status: 404 });
  }

  return NextResponse.json({ users: client.portalAccess.users });
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session as ExtendedSession).user.agencyId;
  const { id } = await params;

  const client = await prisma.client.findFirst({
    where: { id, agencyId },
    select: {
      name: true,
      portalAccess: { select: { id: true, subdomain: true } },
      agency: { select: { name: true, logo: true, logoDark: true, primaryColor: true } },
    },
  });

  if (!client?.portalAccess) {
    return NextResponse.json({ error: "Kein Portal vorhanden" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { email, name } = body;

    if (!email || typeof email !== "string") {
      return NextResponse.json({ error: "E-Mail erforderlich" }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check for existing user with same email
    const existing = await prisma.portalUser.findUnique({
      where: {
        portalAccessId_email: {
          portalAccessId: client.portalAccess.id,
          email: normalizedEmail,
        },
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: "Ein Nutzer mit dieser E-Mail existiert bereits" },
        { status: 409 }
      );
    }

    const user = await prisma.portalUser.create({
      data: {
        portalAccessId: client.portalAccess.id,
        email: normalizedEmail,
        name: name || null,
        status: "invited",
      },
      select: {
        id: true,
        email: true,
        name: true,
        status: true,
        createdAt: true,
      },
    });

    // Send invitation email
    try {
      const portalUrl = client.portalAccess.subdomain
        ? getPortalSubdomainUrl(client.portalAccess.subdomain)
        : `${process.env.NEXT_PUBLIC_APP_URL || ""}/portal`;

      const { subject, html } = portalInvitationEmail({
        agencyName: client.agency.name,
        agencyLogo: pickAgencyLogo(client.agency.logo, client.agency.logoDark, "light")?.src || null,
        primaryColor: client.agency.primaryColor || undefined,
        portalUrl,
        clientName: client.name,
      });

      await sendEmail({ to: normalizedEmail, subject, html, fromName: client.agency.name });
    } catch (emailErr) {
      console.error("[portal-invitation-email] Non-critical error:", emailErr instanceof Error ? emailErr.message : "Unknown");
    }

    return NextResponse.json({ user });
  } catch (error) {
    console.error("Portal user creation error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Einladen" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session as ExtendedSession).user.agencyId;
  const { id } = await params;

  const client = await prisma.client.findFirst({
    where: { id, agencyId },
    select: { portalAccess: { select: { id: true } } },
  });

  if (!client?.portalAccess) {
    return NextResponse.json({ error: "Kein Portal vorhanden" }, { status: 404 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ error: "userId erforderlich" }, { status: 400 });
    }

    // Verify user belongs to this portal
    const user = await prisma.portalUser.findFirst({
      where: {
        id: userId,
        portalAccessId: client.portalAccess.id,
      },
    });

    if (!user) {
      return NextResponse.json({ error: "Nutzer nicht gefunden" }, { status: 404 });
    }

    await prisma.portalUser.delete({ where: { id: userId } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Portal user deletion error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Löschen" },
      { status: 500 }
    );
  }
}
