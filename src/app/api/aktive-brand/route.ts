import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import type { ExtendedSession } from "@/types";
import { BRAND_COOKIE, BRAND_COOKIE_MAX_AGE, brandFuerNutzer } from "@/lib/aktive-brand";

function setzeCookie(res: NextResponse, id: string) {
  res.cookies.set(BRAND_COOKIE, id, { path: "/", sameSite: "lax", maxAge: BRAND_COOKIE_MAX_AGE, secure: process.env.NODE_ENV === "production" });
  return res;
}

async function pruefe(brandId: string | null) {
  const session = await auth();
  if (!session?.user) return { error: NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 }) };
  const u = (session as ExtendedSession).user;
  const brand = brandId ? await brandFuerNutzer(brandId, { id: u.id, agencyId: u.agencyId }) : null;
  if (!brand) return { error: NextResponse.json({ error: "Brand nicht gefunden" }, { status: 404 }) };
  return { brand };
}

/**
 * Nur Pfade auf dieser Domain. Browser lesen „/\\evil.com“ wie „//evil.com“, deshalb Backslashes und
 * Steuerzeichen ablehnen und das aufgelöste Ziel gegen die eigene Herkunft prüfen.
 */
function eigenerPfad(weiter: string | null, origin: string): string {
  const fallback = "/tagesreport";
  if (!weiter || !weiter.startsWith("/") || weiter.startsWith("//") || /[\\\u0000-\u001f]/.test(weiter)) return fallback;
  try {
    const u = new URL(weiter, origin);
    return u.origin === origin ? `${u.pathname}${u.search}${u.hash}` : fallback;
  } catch {
    return fallback;
  }
}

/** POST { brandId } setzt die aktive Brand. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { brandId?: string };
  const p = await pruefe(body.brandId ?? null);
  if (p.error) return p.error;
  return setzeCookie(NextResponse.json({ ok: true, brand: p.brand }), p.brand.id);
}

/**
 * GET ?brand=<id>&weiter=/pfad setzt die aktive Brand und leitet weiter (für Links aus E-Mails,
 * Benachrichtigungen und der Shopify-Zuordnung). `weiter` nur als eigener Pfad.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const ziel = eigenerPfad(url.searchParams.get("weiter"), url.origin);
  const p = await pruefe(url.searchParams.get("brand"));
  if (p.error) return NextResponse.redirect(new URL(ziel, url));
  return setzeCookie(NextResponse.redirect(new URL(ziel, url)), p.brand.id);
}
