import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { topUpBalance } from "@/lib/balance-guard";

// SECURITY: Only platform admins can manually top up balances
// Normal top-ups go through Stripe webhooks (checkout.session.completed)
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const userId = (session.user as { id: string }).id;

  // Only platform admins can manually add credits
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isPlatformAdmin: true },
  });

  if (!user?.isPlatformAdmin) {
    return NextResponse.json(
      { error: "Nur Platform-Admins können manuell Credits hinzufügen." },
      { status: 403 }
    );
  }

  const agencyId = (session.user as { agencyId: string }).agencyId;
  const { amountCents } = await req.json();

  if (!amountCents || amountCents <= 0) {
    return NextResponse.json({ error: "Ungültiger Betrag" }, { status: 400 });
  }

  const newBalance = await topUpBalance(agencyId, amountCents, `Admin-Aufladung: $${(amountCents / 100).toFixed(2)}`);

  return NextResponse.json({ balanceCents: newBalance });
}
