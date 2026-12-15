import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";

/**
 * POST /api/account/sessions/track
 * Tracks login activity with IP and user agent.
 * Called by client after successful sign-in.
 */
export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;
  const headersList = await headers();
  const userAgent = headersList.get("user-agent") || undefined;
  const forwarded = headersList.get("x-forwarded-for");
  const ipAddress = forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || undefined;

  // Parse device from user agent
  let device = "Unbekannt";
  if (userAgent) {
    if (/Mobile|Android|iPhone|iPad/i.test(userAgent)) {
      device = "Mobil";
    } else if (/Mac/i.test(userAgent)) {
      device = "Mac";
    } else if (/Windows/i.test(userAgent)) {
      device = "Windows";
    } else if (/Linux/i.test(userAgent)) {
      device = "Linux";
    } else {
      device = "Web";
    }
  }

  // Update the most recent login activity (created by signIn event) with details
  const recentActivity = await prisma.loginActivity.findFirst({
    where: { userId },
    orderBy: { loginAt: "desc" },
  });

  if (recentActivity) {
    await prisma.loginActivity.update({
      where: { id: recentActivity.id },
      data: { ipAddress, userAgent, device },
    });
  } else {
    await prisma.loginActivity.create({
      data: { userId, ipAddress, userAgent, device },
    });
  }

  return NextResponse.json({ success: true });
}
