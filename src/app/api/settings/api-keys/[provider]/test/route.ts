/**
 * Live "Verbindung testen" — re-probes a stored credential without saving
 * a new value. Used by the UI's "Test"-Button. Updates lastTestedAt /
 * lastTestResult / lastTestError on the AiCredential row.
 *
 * Body is optional: { payload, projectId, location } to test an unsaved
 * draft, or empty body to test the currently-stored credential.
 */

import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { decryptCredential } from "@/lib/ai-credentials-crypto";
import { probeCredential } from "@/lib/ai-credentials-validators";
import type { AiProvider } from "@prisma/client";

const VALID_PROVIDERS: AiProvider[] = ["GEMINI_API", "VERTEX_AI", "NANOBANANA", "OPENAI", "ANTHROPIC", "KNIGHTVISION"];

function parseProvider(raw: string): AiProvider | null {
  const upper = raw.toUpperCase();
  return VALID_PROVIDERS.includes(upper as AiProvider) ? (upper as AiProvider) : null;
}

const TEST_RATE_LIMIT_PER_MIN = 10;

async function isRateLimited(agencyId: string): Promise<boolean> {
  const oneMinAgo = new Date(Date.now() - 60_000);
  const recentTests = await prisma.aiCredentialAccessLog.count({
    where: { agencyId, action: "test", createdAt: { gte: oneMinAgo } },
  });
  return recentTests >= TEST_RATE_LIMIT_PER_MIN;
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  if (!agencyId) {
    return NextResponse.json({ error: "Keine Agency im Token" }, { status: 400 });
  }

  const { provider: rawProvider } = await params;
  const provider = parseProvider(rawProvider);
  if (!provider) {
    return NextResponse.json({ error: "Unbekannter Provider" }, { status: 400 });
  }

  // Rate-limit: protect against using /test as a key-validation oracle.
  if (await isRateLimited(agencyId)) {
    return NextResponse.json(
      { ok: false, error: `Zu viele Tests — bitte ${TEST_RATE_LIMIT_PER_MIN} pro Minute nicht überschreiten.`, code: "RATE_LIMITED" },
      { status: 429 },
    );
  }

  let body: { payload?: string; projectId?: string; location?: string } = {};
  try {
    body = await req.json();
  } catch {
    // empty body is fine — fall back to stored value
  }

  let payload = body.payload?.trim();
  let projectId = body.projectId?.trim() || undefined;
  let location = body.location?.trim() || undefined;

  if (!payload) {
    // Test the saved credential
    const stored = await prisma.aiCredential.findUnique({
      where: { agencyId_provider: { agencyId, provider } },
    });
    if (!stored) {
      return NextResponse.json({ error: "Kein Schlüssel gespeichert" }, { status: 404 });
    }
    payload = decryptCredential(stored.encryptedPayload);
    projectId = projectId ?? stored.projectId ?? undefined;
    location = location ?? stored.location ?? undefined;
  }

  const probe = await probeCredential(provider, payload, { projectId, location });

  // Persist test result on the stored row (if any)
  await prisma.aiCredential.updateMany({
    where: { agencyId, provider },
    data: {
      lastTestedAt: new Date(),
      lastTestResult: probe.ok ? "success" : "error",
      lastTestError: probe.ok ? null : (probe.error ?? null),
    },
  });

  // Audit-log every test attempt (DSGVO + abuse detection — without this,
  // /test could be used as a free key-validation oracle without trace).
  await prisma.aiCredentialAccessLog.create({
    data: {
      agencyId,
      provider,
      action: "test",
      success: probe.ok,
      errorMessage: probe.ok ? null : (probe.error ?? null),
    },
  }).catch(() => {
    // never break the response on audit-log failure
  });

  if (!probe.ok) {
    return NextResponse.json({ ok: false, error: probe.error }, { status: 200 });
  }
  return NextResponse.json({ ok: true });
}
