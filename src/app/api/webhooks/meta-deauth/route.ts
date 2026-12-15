/**
 * META DEAUTHORIZATION CALLBACK
 *
 * Endpoint that Meta calls when a user revokes app access.
 * META-DATA-002: Must handle token revocation and data deletion.
 *
 * Data handling:
 * - Tokens are immediately deleted
 * - Cached Meta data (performance metrics, Meta IDs) is cleaned up
 * - ClientBrain learnings are preserved (abstracted knowledge)
 */

import { NextResponse } from "next/server";
import { handleDeauthorization } from "@/lib/meta-token-lifecycle";
import { logMetaAction } from "@/lib/meta-audit-log";

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const signedRequest = formData.get("signed_request") as string;

    if (!signedRequest) {
      return NextResponse.json({ error: "Missing signed_request" }, { status: 400 });
    }

    const result = await handleDeauthorization(signedRequest);
    const confirmationCode = `deauth_${Date.now()}`;
    const statusUrl = `${process.env.NEXTAUTH_URL || "http://127.0.0.1:3194"}/data-deletion?code=${confirmationCode}`;

    logMetaAction({
      action: "META_DEAUTHORIZATION",
      source: "SYSTEM",
      clientId: "system",
      success: true,
      details: { clientsAffected: result.clientsAffected, dataCleanedUp: result.dataCleanedUp, confirmationCode },
    });

    console.log(`Meta Deauth: ${result.clientsAffected} Client(s) deautorisiert, ${result.dataCleanedUp} Datensätze bereinigt. Code: ${confirmationCode}`);

    return NextResponse.json({ url: statusUrl, confirmation_code: confirmationCode });
  } catch (error) {
    console.error("Meta Deauth Callback Fehler:", error);
    return NextResponse.json({ error: "Deauthorization processing failed" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const challenge = url.searchParams.get("hub.challenge");
  const verifyToken = url.searchParams.get("hub.verify_token");

  if (verifyToken === process.env.META_WEBHOOK_VERIFY_TOKEN && challenge) {
    return new Response(challenge, { status: 200 });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}
