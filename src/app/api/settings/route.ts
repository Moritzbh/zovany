import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: {
      id: true,
      name: true,
      // Agency branding fields
      logo: true,
      logoDark: true,
      website: true,
      primaryColor: true,
      secondaryColor: true,
      accentColor: true,
      brandFont: true,
      documents: true,
    },
  });

  if (!agency) {
    return NextResponse.json({ error: "Agentur nicht gefunden" }, { status: 404 });
  }

  return NextResponse.json({
    settings: {
      agencyName: agency.name,
      // Agency branding
      logo: agency.logo || null,
      logoDark: agency.logoDark || null,
      website: agency.website || "",
      primaryColor: agency.primaryColor || "",
      secondaryColor: agency.secondaryColor || "",
      accentColor: agency.accentColor || "",
      brandFont: agency.brandFont || "",
      documents: agency.documents || "[]",
    },
  });
}

export async function PUT(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  try {
    const body = await req.json();
    const {
      agencyName,
      // Agency branding fields
      logo,
      logoDark,
      website,
      primaryColor,
      secondaryColor,
      accentColor,
      brandFont,
      documents,
    } = body;

    // Build update object — only update fields that were provided
    const updateData: Record<string, string> = {};
    if (agencyName !== undefined && agencyName.trim()) updateData.name = agencyName.trim();
    if (logo !== undefined) updateData.logo = logo;
    if (logoDark !== undefined) updateData.logoDark = logoDark;
    if (website !== undefined) updateData.website = website;
    if (primaryColor !== undefined) updateData.primaryColor = primaryColor;
    if (secondaryColor !== undefined) updateData.secondaryColor = secondaryColor;
    if (accentColor !== undefined) updateData.accentColor = accentColor;
    if (brandFont !== undefined) updateData.brandFont = brandFont;
    if (documents !== undefined) updateData.documents = documents;

    await prisma.agency.update({
      where: { id: agencyId },
      data: updateData,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Settings update error:", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json(
      { error: "Fehler beim Speichern der Einstellungen" },
      { status: 500 }
    );
  }
}
