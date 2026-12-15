import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

interface ResendWebhookEvent {
  type: string;
  data: {
    email_id?: string;
    to?: string[];
    from?: string;
    subject?: string;
    created_at?: string;
  };
}

export async function POST(req: Request) {
  // Verify webhook signature using HMAC-SHA256
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
  const rawBody = await req.text();

  if (webhookSecret) {
    const signature = req.headers.get("svix-signature");
    const timestamp = req.headers.get("svix-timestamp");
    const svixId = req.headers.get("svix-id");

    if (!signature || !timestamp || !svixId) {
      return NextResponse.json({ error: "Missing webhook headers" }, { status: 401 });
    }

    // Verify timestamp is not too old (5 min tolerance)
    const timestampMs = parseInt(timestamp) * 1000;
    if (Math.abs(Date.now() - timestampMs) > 5 * 60 * 1000) {
      return NextResponse.json({ error: "Timestamp too old" }, { status: 401 });
    }

    // Verify HMAC signature
    const crypto = await import("crypto");
    const signedContent = `${svixId}.${timestamp}.${rawBody}`;
    const secret = webhookSecret.startsWith("whsec_") ? webhookSecret.slice(6) : webhookSecret;
    const secretBytes = Buffer.from(secret, "base64");
    const expectedSig = crypto.createHmac("sha256", secretBytes).update(signedContent).digest("base64");

    const signatures = signature.split(" ");
    const isValid = signatures.some((sig) => {
      const sigValue = sig.startsWith("v1,") ? sig.slice(3) : sig;
      return sigValue === expectedSig;
    });

    if (!isValid) {
      console.error("Resend Webhook: Ungültige Signatur");
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }
  }

  let event: ResendWebhookEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { type, data } = event;
  const recipientEmail = data?.to?.[0];

  if (!recipientEmail) {
    // No recipient to process, acknowledge the webhook
    return NextResponse.json({ received: true });
  }

  try {
    if (type === "email.bounced") {
      await prisma.contact.updateMany({
        where: { email: recipientEmail },
        data: { status: "bounced" },
      });
    } else if (type === "email.complained") {
      await prisma.contact.updateMany({
        where: { email: recipientEmail },
        data: {
          status: "unsubscribed",
          marketingConsent: false,
          unsubscribedAt: new Date(),
        },
      });
    }
  } catch (error) {
    console.error("Resend webhook processing error:", error);
    // Still return 200 to prevent retries for DB errors
  }

  return NextResponse.json({ received: true });
}
