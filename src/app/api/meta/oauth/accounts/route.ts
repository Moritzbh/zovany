/**
 * GET /api/meta/oauth/accounts — Return cached ad accounts after OAuth
 *
 * Returns the ad accounts and pages that were fetched during the OAuth callback.
 * Cached with 15-minute TTL, bound to clientId + userId.
 *
 * Query params:
 *   - clientId: The client whose accounts to retrieve
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getCachedAccounts } from "@/lib/meta-oauth";

export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const clientId = searchParams.get("clientId");

  if (!clientId) {
    return NextResponse.json(
      { error: "clientId ist erforderlich" },
      { status: 400 }
    );
  }

  const user = session.user as unknown as { id: string; agencyId: string };

  // Verify client belongs to agency
  const client = await prisma.client.findFirst({
    where: { id: clientId, agencyId: user.agencyId },
    select: { id: true },
  });

  if (!client) {
    return NextResponse.json(
      { error: "Kunde nicht gefunden oder kein Zugriff" },
      { status: 404 }
    );
  }

  // Get cached accounts
  const cached = await getCachedAccounts(clientId, user.id);

  if (!cached) {
    return NextResponse.json(
      { error: "Keine gecachten Accounts gefunden. Bitte erneut mit Meta verbinden." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    accounts: cached.accounts,
    pages: cached.pages,
  });
}
