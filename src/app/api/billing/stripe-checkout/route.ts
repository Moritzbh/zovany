import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isStripeConfigured, CREDIT_PACKAGES } from "@/lib/stripe";

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "Zahlungssystem wird eingerichtet. Bitte kontaktiere den Support." },
      { status: 503 }
    );
  }

  const { packageId } = await req.json();
  const pkg = CREDIT_PACKAGES.find((p) => p.id === packageId);
  if (!pkg) {
    return NextResponse.json({ error: "Ungültiges Paket" }, { status: 400 });
  }

  // TODO: Create Stripe Checkout Session when keys are available
  return NextResponse.json({ error: "Stripe Integration wird vorbereitet" }, { status: 503 });
}
