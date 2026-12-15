import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { setApiKey, deleteApiKey } from "@/lib/ai-credentials";
import { validateCredentialFormat, probeCredential } from "@/lib/ai-credentials-validators";
import type { AiProvider } from "@prisma/client";

const VALID_PROVIDERS: AiProvider[] = ["GEMINI_API", "VERTEX_AI", "NANOBANANA", "OPENAI", "ANTHROPIC", "KNIGHTVISION"];

function parseProvider(raw: string): AiProvider | null {
  const upper = raw.toUpperCase();
  return VALID_PROVIDERS.includes(upper as AiProvider) ? (upper as AiProvider) : null;
}

async function getAgencyIdFromSession(): Promise<string | null> {
  const session = await auth();
  if (!session?.user) return null;
  const agencyId = (session.user as unknown as { agencyId: string }).agencyId;
  return agencyId || null;
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const agencyId = await getAgencyIdFromSession();
  if (!agencyId) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { provider: rawProvider } = await params;
  const provider = parseProvider(rawProvider);
  if (!provider) {
    return NextResponse.json({ error: "Unbekannter Provider" }, { status: 400 });
  }

  const body = (await req.json()) as {
    payload?: string;
    projectId?: string;
    location?: string;
    skipProbe?: boolean;
  };

  if (typeof body.payload !== "string") {
    return NextResponse.json({ error: "payload (string) erforderlich" }, { status: 400 });
  }

  // Normalize: strip BOM + outer whitespace, so the stored credential is
  // clean for downstream JSON.parse / Authorization headers.
  const normalizedPayload = body.payload.replace(/^\uFEFF/, "").trim();

  const metadata = {
    projectId: body.projectId?.trim() || undefined,
    location: body.location?.trim() || undefined,
  };

  // 1. Format validation
  const formatCheck = validateCredentialFormat(provider, normalizedPayload, metadata);
  if (!formatCheck.ok) {
    return NextResponse.json({ error: formatCheck.error }, { status: 422 });
  }

  // 2. Optional live probe (skip for fast saves; UI usually triggers test
  //    explicitly via /test endpoint). Default: skip — keep PUT fast.
  if (!body.skipProbe) {
    const probe = await probeCredential(provider, normalizedPayload, metadata);
    if (!probe.ok) {
      return NextResponse.json({ error: probe.error, code: "PROBE_FAILED" }, { status: 422 });
    }
  }

  await setApiKey(agencyId, provider, normalizedPayload, metadata);

  // Return masked summary — never plaintext
  return NextResponse.json({
    provider,
    isActive: true,
    projectId: metadata.projectId ?? null,
    location: metadata.location ?? null,
    savedAt: new Date().toISOString(),
  });
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const agencyId = await getAgencyIdFromSession();
  if (!agencyId) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }

  const { provider: rawProvider } = await params;
  const provider = parseProvider(rawProvider);
  if (!provider) {
    return NextResponse.json({ error: "Unbekannter Provider" }, { status: 400 });
  }

  // Only delete if exists — safe no-op if not
  const existing = await prisma.aiCredential.findUnique({
    where: { agencyId_provider: { agencyId, provider } },
    select: { id: true },
  });
  if (existing) {
    await deleteApiKey(agencyId, provider);
  }
  return NextResponse.json({ ok: true });
}
