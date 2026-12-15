import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/account/sessions
 * Returns recent login activity for the authenticated user.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;

  const activities = await prisma.loginActivity.findMany({
    where: { userId },
    orderBy: { loginAt: "desc" },
    take: 20,
  });

  return NextResponse.json({ activities });
}

/**
 * DELETE /api/account/sessions
 * Signs out all other sessions by deleting all DB sessions for this user.
 */
export async function DELETE() {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as unknown as { id: string }).id;

  await prisma.session.deleteMany({
    where: { userId },
  });

  return NextResponse.json({ success: true, message: "Alle Sitzungen beendet" });
}
