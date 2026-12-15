import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function PUT(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  if (!agencyId) {
    return NextResponse.json(
      { error: "Keine Agentur zugeordnet" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const {
      logo,
      website,
      primaryColor,
      secondaryColor,
      accentColor,
      brandFont,
      documents,
      onboardingCompleted,
    } = body;

    // Validate website URL if provided
    if (website) {
      try {
        const url = new URL(website);
        if (url.protocol !== "http:" && url.protocol !== "https:") {
          return NextResponse.json(
            { error: "Website muss mit http:// oder https:// beginnen" },
            { status: 400 }
          );
        }
      } catch {
        return NextResponse.json(
          { error: "Ungültige Website-URL" },
          { status: 400 }
        );
      }
    }

    // Validate color format if provided
    const colorFields = { primaryColor, secondaryColor, accentColor };
    for (const [field, value] of Object.entries(colorFields)) {
      if (value && typeof value === "string" && !/^#[0-9A-Fa-f]{6}$/.test(value)) {
        return NextResponse.json(
          { error: `Ungültiges Farbformat für ${field}` },
          { status: 400 }
        );
      }
    }

    const data: Record<string, unknown> = {};
    if (logo !== undefined) data.logo = logo;
    if (website !== undefined) data.website = website;
    if (primaryColor !== undefined) data.primaryColor = primaryColor;
    if (secondaryColor !== undefined) data.secondaryColor = secondaryColor;
    if (accentColor !== undefined) data.accentColor = accentColor;
    if (brandFont !== undefined) data.brandFont = brandFont;
    if (documents !== undefined) data.documents = documents;
    if (onboardingCompleted !== undefined)
      data.onboardingCompleted = onboardingCompleted;

    const agency = await prisma.agency.update({
      where: { id: agencyId },
      data,
    });

    return NextResponse.json({ agency });
  } catch (error) {
    console.error(
      "Agency onboarding error:",
      error instanceof Error ? error.message : "Unknown error"
    );

    // Differentiate between Prisma errors and other errors
    if (
      error instanceof Error &&
      error.message.includes("Record to update not found")
    ) {
      return NextResponse.json(
        { error: "Agentur nicht gefunden" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: "Fehler beim Speichern. Bitte versuche es erneut." },
      { status: 500 }
    );
  }
}
