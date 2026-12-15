import { NextResponse } from "next/server";
import crypto from "crypto";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { ExtendedSession } from "@/types";
import { generateSubdomain, getPortalSubdomainUrl } from "@/lib/portal-subdomain";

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
    select: { id: true, name: true, agencyId: true, agency: { select: { name: true } }, portalAccess: { select: { id: true, subdomain: true, isActive: true } } },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  // Return existing portal access if already created
  if (client.portalAccess) {
    const portalUrl = client.portalAccess.subdomain
      ? getPortalSubdomainUrl(client.portalAccess.subdomain)
      : `${process.env.NEXT_PUBLIC_APP_URL || ""}/portal`;
    return NextResponse.json({
      subdomain: client.portalAccess.subdomain,
      portalUrl,
    });
  }

  try {
    const { email } = await req.json().catch(() => ({ email: undefined }));

    // Auto-generate white-label subdomain
    const subdomain = await generateSubdomain(client.name, client.agency.name);

    const portalAccess = await prisma.clientPortalAccess.create({
      data: {
        clientId: id,
        email: email || null,
        subdomain,
        token: crypto.randomBytes(32).toString("hex"),
      },
    });

    const portalUrl = getPortalSubdomainUrl(subdomain);

    return NextResponse.json({
      subdomain: portalAccess.subdomain,
      portalUrl,
    });
  } catch (error) {
    console.error("Portal creation error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Erstellen des Portal-Zugangs" },
      { status: 500 }
    );
  }
}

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
      id: true,
      portalAccess: {
        select: {
          id: true,
          subdomain: true,
          email: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  if (!client.portalAccess) {
    return NextResponse.json(
      { error: "Kein Portal-Zugang vorhanden" },
      { status: 404 }
    );
  }

  const portalUrl = client.portalAccess.subdomain
    ? getPortalSubdomainUrl(client.portalAccess.subdomain)
    : `${process.env.NEXT_PUBLIC_APP_URL || ""}/portal`;

  return NextResponse.json({
    ...client.portalAccess,
    portalUrl,
  });
}

export async function PUT(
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
    select: { id: true, portalAccess: { select: { id: true } } },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden" },
      { status: 404 }
    );
  }

  if (!client.portalAccess) {
    return NextResponse.json(
      { error: "Kein Portal-Zugang vorhanden" },
      { status: 404 }
    );
  }

  try {
    const body = await req.json();
    const updateData: { email?: string | null; isActive?: boolean } = {};

    if ("email" in body) {
      updateData.email = body.email || null;
    }

    if ("isActive" in body) {
      updateData.isActive = Boolean(body.isActive);
    }

    const updated = await prisma.clientPortalAccess.update({
      where: { id: client.portalAccess.id },
      data: updateData,
    });

    const portalUrl = updated.subdomain
      ? getPortalSubdomainUrl(updated.subdomain)
      : `${process.env.NEXT_PUBLIC_APP_URL || ""}/portal/${updated.token}`;

    return NextResponse.json({
      ...updated,
      portalUrl,
    });
  } catch (error) {
    console.error("Portal update error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Aktualisieren des Portal-Zugangs" },
      { status: 500 }
    );
  }
}
