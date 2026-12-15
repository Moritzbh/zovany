/**
 * AKTIVE BRAND: die eine Brand (Prisma `Client`), auf die sich die ganze App gerade bezieht.
 *
 * Gewählt wird sie oben im Brand-Switcher, gemerkt im Cookie `zv_brand` (nur die ID). Das Cookie ist eine
 * Voreinstellung, keine Berechtigung: jede API prüft weiter selbst den Zugriff (lib/brand-zugriff).
 * Zur Auswahl stehen die Brands der eigenen Agentur und die, die andere Agenturen für den Nutzer freigegeben haben.
 * Fehlt das Cookie oder zeigt es auf eine fremde oder gelöschte Brand, gilt die erste Brand.
 */

import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { rolleFuer, sichtbareBrands, type ZugriffsRolle } from "@/lib/brand-zugriff";

export const BRAND_COOKIE = "zv_brand";
export const BRAND_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export interface BrandKurz {
  id: string;
  name: string;
  website: string | null;
  logoUrl: string | null;
  /** Meta verbunden und Werbekonto gewählt */
  metaAktiv: boolean;
  /** Freigegeben von einer anderen Agentur: deren Name und die eigene Rolle; null bei Brands der eigenen Agentur */
  geteilt: { agentur: string; rolle: Exclude<ZugriffsRolle, "agentur"> } | null;
}

/** Alle Brands, die der Nutzer sehen darf: eigene Agentur zuerst (mit Meta vor ohne, dann alphabetisch), dann Freigaben. */
export async function ladeBrands(user: { id: string; agencyId: string }): Promise<BrandKurz[]> {
  const rows = await prisma.client.findMany({
    where: sichtbareBrands(user),
    select: {
      id: true,
      name: true,
      website: true,
      logoUrl: true,
      agencyId: true,
      agency: { select: { name: true } },
      metaConnection: { select: { status: true } },
      brandZugaenge: { where: { userId: user.id }, select: { rolle: true } },
    },
  });
  return rows
    .map((r) => ({
      id: r.id,
      name: r.name,
      website: r.website,
      logoUrl: r.logoUrl,
      metaAktiv: r.metaConnection?.status === "active",
      geteilt:
        r.agencyId === user.agencyId
          ? null
          : { agentur: r.agency?.name ?? "andere Agentur", rolle: r.brandZugaenge[0]?.rolle === "ansehen" ? ("ansehen" as const) : ("bearbeiten" as const) },
    }))
    .sort((a, b) => Number(!!a.geteilt) - Number(!!b.geteilt) || Number(b.metaAktiv) - Number(a.metaAktiv) || a.name.localeCompare(b.name, "de"));
}

/** Aktive Brand aus dem Cookie, geprüft gegen die Brands der Agentur. */
export async function aktiveBrandAusCookie(brands: BrandKurz[]): Promise<BrandKurz | null> {
  const id = (await cookies()).get(BRAND_COOKIE)?.value;
  return brands.find((b) => b.id === id) ?? brands[0] ?? null;
}

/** Darf der Nutzer die Brand sehen (eigene Agentur oder Freigabe)? */
export async function brandFuerNutzer(brandId: string, user: { id: string; agencyId: string }): Promise<{ id: string; name: string } | null> {
  const c = await prisma.client.findUnique({ where: { id: brandId }, select: { id: true, name: true, agencyId: true } });
  if (!c || !(await rolleFuer(user, c))) return null;
  return { id: c.id, name: c.name };
}
