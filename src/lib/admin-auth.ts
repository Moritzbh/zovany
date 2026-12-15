import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

/**
 * Require platform admin access for admin API routes.
 * Verifies admin status directly from DB on every request (not just JWT).
 * Returns the session if authorized, or a 401/403 NextResponse.
 */
export async function requirePlatformAdmin() {
  const session = await auth();

  if (!session?.user) {
    return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }), session: null };
  }

  const userId = (session.user as { id: string }).id;

  // Always verify admin status from DB — never trust JWT alone
  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { isPlatformAdmin: true },
  });

  if (!dbUser?.isPlatformAdmin) {
    return { error: NextResponse.json({ error: "Kein Admin-Zugriff" }, { status: 403 }), session: null };
  }

  return { error: null, session };
}

/**
 * Helper to create an admin audit log entry.
 */
export async function createAdminAuditLog(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  prismaClient: any,
  adminId: string,
  action: string,
  targetType: string,
  targetId?: string | null,
  details?: Record<string, unknown> | null
) {
  await prismaClient.adminAuditLog.create({
    data: {
      adminId,
      action,
      targetType,
      targetId: targetId || null,
      details: details ? JSON.stringify(details) : null,
    },
  });
}
