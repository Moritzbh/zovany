import { NextResponse } from "next/server";
import { abrechnungFuer } from "@/lib/shopify-abrechnung";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isStripeConfigured, createPortalSession } from "@/lib/stripe";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  // App-Store-Regel 1.2.1: Agenturen aus der Shopify-App zahlen nur über Shopify
  if ((await abrechnungFuer((session.user as unknown as { agencyId: string }).agencyId)).art === "shopify") {
    return NextResponse.json({ error: "Deine Abrechnung läuft über Shopify. Pakete und Guthaben buchst du hier über Shopify." }, { status: 409 });
  }

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "Zahlungssystem wird eingerichtet." },
      { status: 503 },
    );
  }

  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;

  const agency = await prisma.agency.findUnique({
    where: { id: agencyId },
    select: { stripeCustomerId: true },
  });

  if (!agency?.stripeCustomerId) {
    return NextResponse.json(
      { error: "Kein Stripe-Konto vorhanden. Bitte zuerst einen Plan wählen." },
      { status: 400 },
    );
  }

  try {
    const origin = new URL(req.url).origin;

    const portalUrl = await createPortalSession({
      customerId: agency.stripeCustomerId,
      returnUrl: `${origin}/pricing`,
    });

    return NextResponse.json({ url: portalUrl });
  } catch (error) {
    console.error("[Stripe Portal] Error:", error);
    return NextResponse.json(
      { error: "Fehler beim Öffnen des Kundenportals" },
      { status: 500 },
    );
  }
}
