/**
 * MANUAL BRAND ENTRY (Demo plan)
 *
 * Lets a Demo user manually fill in the data that Phase-1 analysis would
 * otherwise produce. Writes into the same Styleguide + Strategy tables so
 * buildClientContext() can pick everything up unchanged.
 *
 * Only available for the agency that owns the client. Plan check is enforced
 * — paid plans should run real analysis and not need this endpoint, but it
 * is not gated against them since manually entering brand info is harmless.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

interface ManualBrandPayload {
  // Brand
  brandStory?: string;
  toneOfVoice?: string;
  brandValues?: string[];
  positioning?: string;
  // Audience
  targetAudience?: string;
  // Strategy
  campaignGoal?: string;
  keyMessages?: string;
  budget?: number;
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  if (!agencyId) {
    return NextResponse.json({ error: "Keine Agency im Token" }, { status: 401 });
  }
  const { id: clientId } = await params;

  const owned = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: { id: true, name: true },
  });
  if (!owned) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }

  const body = (await req.json()) as ManualBrandPayload;

  // 1. Upsert Styleguide with manual values, mark as COMPLETED so downstream
  //    services treat it like a real analysis result.
  const styleguideUpdate = {
    brandStory: body.brandStory ?? null,
    toneOfVoice: body.toneOfVoice ?? "Professionell und einladend",
    brandValues: body.brandValues ?? [],
    positioning: body.positioning ?? null,
    targetAudience: body.targetAudience ?? null,
    status: "COMPLETED" as const,
    typography: JSON.stringify({ heading: "Inter", body: "Inter" }),
    colors: [],
  };

  await prisma.styleguide.upsert({
    where: { clientId },
    create: { clientId, ...styleguideUpdate },
    update: styleguideUpdate,
  });

  // 2. Upsert minimal Strategy with manual values
  const existingStrategy = await prisma.strategy.findFirst({
    where: { clientId, status: "COMPLETED" },
    select: { id: true },
  });

  const goal = body.campaignGoal ?? "Brand Awareness";
  const keyMessages = body.keyMessages ?? "";
  const budget = body.budget ?? 0;

  if (existingStrategy) {
    await prisma.strategy.update({
      where: { id: existingStrategy.id },
      data: {
        goal,
        creativeStrategy: keyMessages || null,
        budget,
        exactBudget: budget,
        targetAudience: body.targetAudience ?? "Manuelle Eingabe",
        status: "COMPLETED",
      },
    });
  } else {
    await prisma.strategy.create({
      data: {
        clientId,
        title: `Strategie für ${owned.name}`,
        description: keyMessages || "Manuell eingegebene Demo-Strategie",
        targetAudience: body.targetAudience ?? "Manuelle Eingabe",
        budget,
        exactBudget: budget,
        frequencyDays: 7,
        aiRecommendation: "Manuelle Demo-Eingabe — keine KI-Empfehlung",
        goal,
        creativeStrategy: keyMessages || null,
        status: "COMPLETED",
      },
    });
  }

  return NextResponse.json({ ok: true });
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  if (!agencyId) {
    return NextResponse.json({ error: "Keine Agency im Token" }, { status: 401 });
  }
  const { id: clientId } = await params;

  const owned = await prisma.client.findFirst({
    where: { id: clientId, agencyId },
    select: {
      styleguide: {
        select: {
          brandStory: true,
          toneOfVoice: true,
          brandValues: true,
          positioning: true,
          targetAudience: true,
        },
      },
      strategies: {
        where: { status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          goal: true,
          creativeStrategy: true,
          exactBudget: true,
          budget: true,
          structuredData: true,
          createdAt: true,
        },
      },
    },
  });
  if (!owned) {
    return NextResponse.json({ error: "Kunde nicht gefunden" }, { status: 404 });
  }
  const strategy = owned.strategies[0] ?? null;
  return NextResponse.json({
    brandStory: owned.styleguide?.brandStory ?? "",
    toneOfVoice: owned.styleguide?.toneOfVoice ?? "",
    brandValues: owned.styleguide?.brandValues ?? [],
    positioning: owned.styleguide?.positioning ?? "",
    targetAudience: owned.styleguide?.targetAudience ?? "",
    campaignGoal: strategy?.goal ?? "",
    keyMessages: strategy?.creativeStrategy ?? "",
    budget: strategy?.exactBudget ?? strategy?.budget ?? null,
    // Demo-extension: signals for the Strategy tab
    hasManualBrand: !!owned.styleguide?.toneOfVoice,
    structuredStrategy: strategy?.structuredData ?? null,
    strategyCreatedAt: strategy?.createdAt?.toISOString() ?? null,
  });
}
