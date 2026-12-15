import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyOnboardingEvent } from "@/lib/onboarding-notifications";

const VALID_TRIGGERS = [
  "post-aha",
  "day-seven",
  "tour-skip",
  "checklist-skip",
];

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: {
      id: true,
      email: true,
      agencyId: true,
      agency: { select: { name: true, subscriptionPlan: true } },
    },
  });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  let payload: {
    trigger?: string;
    rating?: number | null;
    comment?: string;
    context?: Record<string, unknown>;
  };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const trigger = String(payload.trigger || "").trim();
  if (!trigger || !VALID_TRIGGERS.includes(trigger)) {
    return NextResponse.json({ error: "Invalid trigger" }, { status: 400 });
  }

  let rating: number | null = null;
  if (payload.rating !== undefined && payload.rating !== null) {
    if (typeof payload.rating !== "number" || payload.rating < 1 || payload.rating > 5) {
      return NextResponse.json({ error: "Rating must be 1-5" }, { status: 400 });
    }
    rating = payload.rating;
  }

  const comment =
    typeof payload.comment === "string" && payload.comment.trim().length > 0
      ? payload.comment.trim().slice(0, 4000)
      : null;

  const context =
    payload.context && typeof payload.context === "object" ? payload.context : null;

  const feedback = await prisma.tourFeedback.create({
    data: {
      userId: user.id,
      agencyId: user.agencyId,
      trigger,
      rating,
      comment,
      context: context as never,
    },
  });

  // Side-effect: when a post-aha survey was just submitted, also flip the flag
  // on OnboardingProgress so we don't ask twice.
  if (trigger === "post-aha") {
    await prisma.onboardingProgress.upsert({
      where: { userId: user.id },
      update: { postAhaSurveySubmittedAt: new Date() },
      create: { userId: user.id, postAhaSurveySubmittedAt: new Date() },
    });
  }

  // Admin notifications by trigger type
  if (trigger === "post-aha" && rating !== null) {
    void notifyOnboardingEvent({
      type: "post-aha-survey",
      userEmail: user.email,
      agencyName: user.agency.name,
      plan: user.agency.subscriptionPlan,
      rating,
      comment: comment ?? undefined,
    });
  } else if (trigger === "day-seven" && rating !== null) {
    void notifyOnboardingEvent({
      type: "day-seven-survey",
      userEmail: user.email,
      agencyName: user.agency.name,
      plan: user.agency.subscriptionPlan,
      rating,
      comment: comment ?? undefined,
    });
  } else if (trigger === "checklist-skip") {
    const itemId = (context && typeof (context as Record<string, unknown>).itemId === "string"
      ? ((context as Record<string, unknown>).itemId as string)
      : "unknown");
    void notifyOnboardingEvent({
      type: "checklist-skip",
      userEmail: user.email,
      agencyName: user.agency.name,
      plan: user.agency.subscriptionPlan,
      itemId,
    });
  }

  return NextResponse.json({ id: feedback.id, success: true });
}
