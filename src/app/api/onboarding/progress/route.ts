import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyOnboardingEvent } from "@/lib/onboarding-notifications";

const VALID_TOUR_IDS = [
  "dashboard-welcome",
  "ai-panel-skills",
  "client-wizard-intro",
  "client-detail-intro",
  "brain-intro",
  "creatives-intro",
  "campaigns-intro",
  "performance-intro",
  "settings-intro",
];

const VALID_CHECKLIST_ITEMS = [
  "agency-branding",
  "api-keys",
  "first-client",
  "manual-brand-form",
  "first-creative",
  "feedback-given",
  "demo-call-booked",
  "team-invited",
  "meta-connected",
  "shopify-connected",
];

async function loadUserContext(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      role: true,
      agencyId: true,
      agency: {
        select: {
          id: true,
          name: true,
          subscriptionPlan: true,
          // Branding fields used for auto-detect of "agency-branding" item
          logo: true,
          primaryColor: true,
          website: true,
        },
      },
      onboardingProgress: true,
    },
  });
  return user;
}

async function ensureProgress(userId: string) {
  // Use upsert to avoid P2002 race conditions when multiple tabs / clients
  // hit the endpoint concurrently after a fresh sign-up.
  return prisma.onboardingProgress.upsert({
    where: { userId },
    update: {},
    create: { userId },
  });
}

// Server-side auto-detection of checklist items based on real DB state.
// Runs on every GET — single source of truth for "have they done it yet?".
async function detectAutoCompletedItems(
  agencyId: string,
  userId: string,
  agency: { logo: string | null; primaryColor: string | null; website: string | null; subscriptionPlan: string },
): Promise<string[]> {
  const detected: string[] = [];

  // 1. agency-branding — has the user customized any of logo / primaryColor / website?
  if (agency.logo || agency.primaryColor || agency.website) {
    detected.push("agency-branding");
  }

  // 2. api-keys (DEMO only) — at least one active credential exists
  if (agency.subscriptionPlan === "DEMO") {
    const credentialCount = await prisma.aiCredential.count({
      where: { agencyId, isActive: true },
    });
    if (credentialCount > 0) detected.push("api-keys");
  }

  // 3. first-client — agency has at least one client
  const clientCount = await prisma.client.count({ where: { agencyId } });
  if (clientCount > 0) detected.push("first-client");

  // 4. manual-brand-form (DEMO) — at least one client has a styleguide row
  if (agency.subscriptionPlan === "DEMO" && clientCount > 0) {
    const styleguideCount = await prisma.styleguide.count({
      where: { client: { agencyId } },
    });
    if (styleguideCount > 0) detected.push("manual-brand-form");
  }

  // 5. first-creative — agency has at least one generated creative
  const creativeCount = await prisma.generatedCreative.count({
    where: { batch: { client: { agencyId } } },
  });
  if (creativeCount > 0) detected.push("first-creative");

  // 6. meta-connected — at least one client with a non-revoked meta connection
  const metaConnectedCount = await prisma.metaConnection.count({
    where: { client: { agencyId } },
  });
  if (metaConnectedCount > 0) detected.push("meta-connected");

  // 6b. shopify-connected: mindestens eine Brand mit Shopify-Verbindung
  const shopifyConnectedCount = await prisma.shopifyConnection.count({
    where: { client: { agencyId } },
  });
  if (shopifyConnectedCount > 0) detected.push("shopify-connected");

  // 7. team-invited — agency has at least one team-invite created
  const inviteCount = await prisma.teamInvite.count({
    where: { agencyId },
  });
  if (inviteCount > 0) detected.push("team-invited");

  // 8. feedback-given — user has submitted feedback (UserFeedback OR TourFeedback)
  const userFeedbackCount = await prisma.userFeedback.count({ where: { userId } });
  const tourFeedbackCount = await prisma.tourFeedback.count({
    where: { userId, trigger: { in: ["post-aha", "day-seven"] } },
  });
  if (userFeedbackCount + tourFeedbackCount > 0) detected.push("feedback-given");

  return detected;
}

function mergeCompleted(persisted: string[], detected: string[]): string[] {
  return Array.from(new Set([...persisted, ...detected]));
}

export async function GET() {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const user = await loadUserContext(session.user.email);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }
  const progress = await ensureProgress(user.id);
  const detected = await detectAutoCompletedItems(user.agencyId, user.id, {
    logo: user.agency.logo,
    primaryColor: user.agency.primaryColor,
    website: user.agency.website,
    subscriptionPlan: user.agency.subscriptionPlan,
  });
  const completedItems = mergeCompleted(progress.completedItems, detected);

  // Auto-detect aha-moment: first creative exists AND ahaReachedAt not yet set.
  let ahaReachedAt = progress.ahaReachedAt;
  if (!ahaReachedAt && detected.includes("first-creative")) {
    ahaReachedAt = new Date();
    await prisma.onboardingProgress.update({
      where: { userId: user.id },
      data: { ahaReachedAt },
    });
    // Look up the first client name for the admin notification
    const firstClient = await prisma.client.findFirst({
      where: { agencyId: user.agencyId },
      orderBy: { createdAt: "asc" },
      select: { name: true },
    });
    void notifyOnboardingEvent({
      type: "aha",
      userEmail: user.email,
      agencyName: user.agency.name,
      plan: user.agency.subscriptionPlan,
      clientName: firstClient?.name || "(unbekannt)",
    });
  }

  // ── Hints: dynamic deep-links for checklist items ──
  // `firstClientId` lets the checklist build correct hrefs like
  //   /clients/{id}?tab=analyse for manual-brand-form
  //   /clients/{id}?tab=creatives for first-creative
  // without the frontend having to fetch the client list separately.
  const firstClient = await prisma.client.findFirst({
    where: { agencyId: user.agencyId },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  return NextResponse.json({
    progress: {
      dismissedTours: progress.dismissedTours,
      completedItems,
      checklistMinimized: progress.checklistMinimized,
      ahaReachedAt,
      postAhaSurveySubmittedAt: progress.postAhaSurveySubmittedAt,
      welcomeShownAt: progress.welcomeShownAt,
      daySevenSurveyShownAt: progress.daySevenSurveyShownAt,
    },
    plan: user.agency.subscriptionPlan,
    role: user.role,
    hints: {
      firstClientId: firstClient?.id ?? null,
    },
  });
}

type PatchPayload = {
  action:
    | "dismiss-tour"
    | "reset-tour"
    | "reset-all-tours"
    | "complete-item"
    | "uncomplete-item"
    | "minimize-checklist"
    | "expand-checklist"
    | "mark-welcome-shown"
    | "mark-aha"
    | "mark-aha-survey"
    | "mark-day-seven-survey-shown";
  tourId?: string;
  itemId?: string;
  // Optional metadata for skip-notifications:
  surface?: string;
  // For aha event (so we can notify with client name):
  clientName?: string;
};

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const user = await loadUserContext(session.user.email);
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  let payload: PatchPayload;
  try {
    payload = (await req.json()) as PatchPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const progress = await ensureProgress(user.id);

  switch (payload.action) {
    case "dismiss-tour": {
      const tourId = String(payload.tourId || "").trim();
      if (!tourId || !VALID_TOUR_IDS.includes(tourId)) {
        return NextResponse.json({ error: "Invalid tourId" }, { status: 400 });
      }
      if (!progress.dismissedTours.includes(tourId)) {
        await prisma.onboardingProgress.update({
          where: { userId: user.id },
          data: { dismissedTours: { push: tourId } },
        });
        // Fire-and-forget admin notification
        void notifyOnboardingEvent({
          type: "tour-skip",
          userEmail: user.email,
          agencyName: user.agency.name,
          plan: user.agency.subscriptionPlan,
          tourId,
          surface: payload.surface || "unknown",
        });
      }
      break;
    }
    case "reset-tour": {
      const tourId = String(payload.tourId || "").trim();
      if (!tourId || !VALID_TOUR_IDS.includes(tourId)) {
        return NextResponse.json({ error: "Invalid tourId" }, { status: 400 });
      }
      const next = progress.dismissedTours.filter((t) => t !== tourId);
      if (next.length !== progress.dismissedTours.length) {
        await prisma.onboardingProgress.update({
          where: { userId: user.id },
          data: { dismissedTours: { set: next } },
        });
      }
      break;
    }
    case "reset-all-tours": {
      if (progress.dismissedTours.length > 0) {
        await prisma.onboardingProgress.update({
          where: { userId: user.id },
          data: { dismissedTours: { set: [] } },
        });
      }
      break;
    }
    case "complete-item": {
      const itemId = String(payload.itemId || "").trim();
      if (!itemId || !VALID_CHECKLIST_ITEMS.includes(itemId)) {
        return NextResponse.json({ error: "Invalid itemId" }, { status: 400 });
      }
      if (!progress.completedItems.includes(itemId)) {
        await prisma.onboardingProgress.update({
          where: { userId: user.id },
          data: { completedItems: { push: itemId } },
        });
      }
      break;
    }
    case "uncomplete-item": {
      const itemId = String(payload.itemId || "").trim();
      if (!itemId) {
        return NextResponse.json({ error: "Invalid itemId" }, { status: 400 });
      }
      const next = progress.completedItems.filter((i) => i !== itemId);
      await prisma.onboardingProgress.update({
        where: { userId: user.id },
        data: { completedItems: { set: next } },
      });
      break;
    }
    case "minimize-checklist":
    case "expand-checklist": {
      await prisma.onboardingProgress.update({
        where: { userId: user.id },
        data: { checklistMinimized: payload.action === "minimize-checklist" },
      });
      break;
    }
    case "mark-welcome-shown": {
      if (!progress.welcomeShownAt) {
        await prisma.onboardingProgress.update({
          where: { userId: user.id },
          data: { welcomeShownAt: new Date() },
        });
      }
      break;
    }
    case "mark-aha": {
      if (!progress.ahaReachedAt) {
        await prisma.onboardingProgress.update({
          where: { userId: user.id },
          data: {
            ahaReachedAt: new Date(),
            completedItems: progress.completedItems.includes("first-creative")
              ? undefined
              : { push: "first-creative" },
          },
        });
        void notifyOnboardingEvent({
          type: "aha",
          userEmail: user.email,
          agencyName: user.agency.name,
          plan: user.agency.subscriptionPlan,
          clientName: payload.clientName || "(unbekannt)",
        });
      }
      break;
    }
    case "mark-aha-survey": {
      if (!progress.postAhaSurveySubmittedAt) {
        await prisma.onboardingProgress.update({
          where: { userId: user.id },
          data: { postAhaSurveySubmittedAt: new Date() },
        });
      }
      break;
    }
    case "mark-day-seven-survey-shown": {
      if (!progress.daySevenSurveyShownAt) {
        await prisma.onboardingProgress.update({
          where: { userId: user.id },
          data: { daySevenSurveyShownAt: new Date() },
        });
      }
      break;
    }
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  const updated = await prisma.onboardingProgress.findUnique({
    where: { userId: user.id },
  });
  return NextResponse.json({
    progress: updated && {
      dismissedTours: updated.dismissedTours,
      completedItems: updated.completedItems,
      checklistMinimized: updated.checklistMinimized,
      ahaReachedAt: updated.ahaReachedAt,
      postAhaSurveySubmittedAt: updated.postAhaSurveySubmittedAt,
      welcomeShownAt: updated.welcomeShownAt,
      daySevenSurveyShownAt: updated.daySevenSurveyShownAt,
    },
  });
}
