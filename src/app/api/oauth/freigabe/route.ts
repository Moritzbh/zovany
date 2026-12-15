import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { basisUrl, sha256, zufall } from "@/lib/oauth";
import { pruefeFreigabe } from "@/lib/oauth-freigabe";
import type { ExtendedSession } from "@/types";

/**
 * POST /api/oauth/freigabe, Body `{ anfrage, entscheidung }` (von den Knöpfen der Freigabeseite).
 * Antwort immer `{ weiter }`: die Adresse, zu der der Browser navigiert. „Erlauben“ legt einen Einmal-Code an
 * (10 Minuten) und gibt die Rücksprungadresse von Claude mit code und state zurück, „Ablehnen“ die mit
 * error=access_denied, ohne Anmeldung den Login. JSON statt Formular-Weiterleitung, weil die CSP (form-action 'self')
 * eine Formular-Weiterleitung zu Claude blockiert.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { anfrage?: unknown; entscheidung?: unknown } | null;
  const p = new URLSearchParams(typeof body?.anfrage === "string" ? body.anfrage : "");
  const pr = await pruefeFreigabe(p);
  if (!pr.ok) return pr.zurueck ? NextResponse.json({ weiter: pr.zurueck }) : NextResponse.json({ error: pr.fehler, error_description: pr.meldung }, { status: 400 });

  const session = await auth();
  if (!session?.user) return NextResponse.json({ weiter: `${basisUrl(req)}/login?callbackUrl=${encodeURIComponent(`/oauth/freigabe?${p.toString()}`)}` });
  const user = (session as ExtendedSession).user;

  const ziel = new URL(pr.anfrage.redirectUri);
  if (pr.anfrage.state) ziel.searchParams.set("state", pr.anfrage.state);
  if (body?.entscheidung !== "erlauben") {
    ziel.searchParams.set("error", "access_denied");
    return NextResponse.json({ weiter: ziel.toString() });
  }
  const code = zufall(32);
  await prisma.oAuthCode.create({
    data: {
      codeHash: sha256(code),
      clientId: pr.anfrage.clientId,
      agencyId: user.agencyId,
      userName: (user.name ?? "").trim() || user.email || null,
      redirectUri: pr.anfrage.redirectUri,
      codeChallenge: pr.anfrage.codeChallenge,
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });
  ziel.searchParams.set("code", code);
  return NextResponse.json({ weiter: ziel.toString() }, { headers: { "Cache-Control": "no-store" } });
}
