/**
 * GET /api/meta/oauth/authorize — Generate Meta OAuth URL
 *
 * Initiates the "Connect with Meta" flow for a specific client.
 * Returns a Facebook Login dialog URL with CSRF state protection.
 *
 * Query params:
 *   - clientId: The client to connect Meta for
 *
 * Security:
 *   - Requires authenticated session
 *   - Validates client belongs to user's agency
 *   - Generates cryptographic CSRF state stored server-side
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildOAuthUrl, generateOAuthState } from "@/lib/meta-oauth";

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

  const user = session.user as unknown as {
    id: string;
    agencyId: string;
  };

  // Verify client belongs to the user's agency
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

  // Check required env vars with specific error messages
  if (!process.env.META_APP_ID || !process.env.META_APP_SECRET || !process.env.META_LOGIN_CONFIG_ID) {
    const missing: string[] = [];
    if (!process.env.META_APP_ID) missing.push("META_APP_ID");
    if (!process.env.META_APP_SECRET) missing.push("META_APP_SECRET");
    if (!process.env.META_LOGIN_CONFIG_ID) missing.push("META_LOGIN_CONFIG_ID");
    if (!process.env.TOKEN_ENCRYPTION_KEY) missing.push("TOKEN_ENCRYPTION_KEY");

    console.error(`[Meta OAuth] Fehlende Env-Variablen: ${missing.join(", ")}`);
    return NextResponse.json(
      {
        error: `Meta-Integration nicht konfiguriert. Fehlende Variablen: ${missing.join(", ")}. Bitte im Vercel Dashboard setzen.`,
        missingEnv: missing,
      },
      { status: 500 }
    );
  }

  try {
    // Generate CSRF state and store it in DB
    const state = await generateOAuthState(clientId, user.id, user.agencyId);

    // Build the Facebook Login dialog URL
    const oauthUrl = buildOAuthUrl(state);

    return NextResponse.json({ url: oauthUrl });
  } catch (error) {
    console.error("[Meta OAuth] Failed to generate authorize URL:", (error as Error).message);
    return NextResponse.json(
      { error: "Fehler beim Erstellen der Meta-Verbindung" },
      { status: 500 }
    );
  }
}
