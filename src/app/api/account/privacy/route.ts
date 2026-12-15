import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/account/privacy
 * Returns privacy settings for the authenticated user.
 * Creates default settings if none exist.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;

  const settings = await prisma.privacySettings.upsert({
    where: { userId },
    update: {},
    create: {
      userId,
      marketingEmails: true,
      productUpdateEmails: true,
      securityAlertEmails: true,
      aiDataProcessingConsent: true,
    },
  });

  return NextResponse.json({ settings });
}

/**
 * PUT /api/account/privacy
 * Updates privacy settings for the authenticated user.
 */
export async function PUT(request: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;

  const body = await request.json();
  const {
    marketingEmails,
    productUpdateEmails,
    securityAlertEmails,
    aiDataProcessingConsent,
  } = body;

  const settings = await prisma.privacySettings.upsert({
    where: { userId },
    update: {
      ...(typeof marketingEmails === "boolean" && { marketingEmails }),
      ...(typeof productUpdateEmails === "boolean" && { productUpdateEmails }),
      ...(typeof securityAlertEmails === "boolean" && { securityAlertEmails }),
      ...(typeof aiDataProcessingConsent === "boolean" && {
        aiDataProcessingConsent,
      }),
      consentUpdatedAt: new Date(),
    },
    create: {
      userId,
      marketingEmails: marketingEmails ?? false,
      productUpdateEmails: productUpdateEmails ?? true,
      securityAlertEmails: securityAlertEmails ?? true,
      aiDataProcessingConsent: aiDataProcessingConsent ?? true,
    },
  });

  return NextResponse.json({ settings });
}
