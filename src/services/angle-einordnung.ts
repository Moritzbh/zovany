/**
 * KREIS · Angle-Einordnung bestehender Anzeigen.
 *
 * Jede Anzeige mit Werbung in den letzten 28 Tagen bekommt einen Angle aus dem Markenprofil (oder „sonstiges“), einen
 * Hook und ein Format. Quelle der Wahrheit ist `AnzeigenAngle`, eine Zeile je Anzeige:
 * - `vorschlag`: beim Upload aus dem Vorschlag gesetzt (siehe `kreis-service.ts`),
 * - `claude`: von hier, nur für Anzeigen, die noch keine Zeile haben,
 * - `manuell`: vom Menschen über `PUT /api/clients/[id]/angles/[adId]`.
 * Claude überschreibt nie eine vorhandene Zeile; der Mensch überschreibt alles.
 */
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { claudeJSON, isClaudeConfigured, type ClaudeImage } from "@/lib/claude";
import { SONSTIGES, SYSTEM_ANGLE_EINORDNUNG, angleKontext, userAngleEinordnung } from "@/lib/prompts/angle-einordnung";
import type { BrandProfileData } from "@/types/growth-loop";

export const ANGLE_FORMATE = ["bild", "video", "karussell", "ugc", "sonstiges"] as const;
export type AngleFormat = (typeof ANGLE_FORMATE)[number];
export type AngleQuelle = "vorschlag" | "claude" | "manuell";

const MAX_STANDARD = 40;
const MAX_BILDER = 12;
const TAGE_STANDARD = 28;

const EinordnungSchema = z.object({
  anzeigen: z.array(
    z.object({
      adId: z.string(),
      angle: z.string(),
      hook: z.string(),
      format: z.enum(ANGLE_FORMATE),
      /** 0 bis 1 */
      konfidenz: z.number(),
      begruendung: z.string(),
    }),
  ),
});
export type Einordnung = z.infer<typeof EinordnungSchema>;

// ---------- Angles aus dem Markenprofil ----------

export interface ProfilAngle {
  name: string;
  beschreibung: string | null;
  status: string | null;
}

export async function ladeProfilAngles(clientId: string): Promise<ProfilAngle[] | null> {
  const row = await prisma.brandProfile.findUnique({ where: { clientId }, select: { data: true } });
  if (!row) return null;
  const data = row.data as unknown as Partial<BrandProfileData> | null;
  const angles = Array.isArray(data?.angles) ? data.angles : [];
  return angles
    .filter((a) => a && typeof a.name === "string" && a.name.trim())
    .map((a) => ({ name: a.name.trim(), beschreibung: a.beschreibung ?? null, status: a.status ?? null }));
}

const vereinfacht = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9äöüß]+/g, " ").trim();

/**
 * Bringt einen Angle-Text auf den Namen aus dem Markenprofil: gleicher Name (ohne Groß- und Kleinschreibung) oder
 * einer enthält den anderen. Ohne Treffer bleibt der Text, wie er ist. `nurProfil` erzwingt Profil oder „sonstiges“.
 */
export function normalisiereAngle(text: string | null | undefined, profil: ProfilAngle[], nurProfil = false): string | null {
  const t = (text ?? "").trim();
  if (!t) return null;
  const v = vereinfacht(t);
  if (v === SONSTIGES) return SONSTIGES;
  const gleich = profil.find((a) => vereinfacht(a.name) === v);
  if (gleich) return gleich.name;
  const enthalten = profil.find((a) => {
    const n = vereinfacht(a.name);
    return n.length >= 4 && (v.includes(n) || (v.length >= 4 && n.includes(v)));
  });
  if (enthalten) return enthalten.name;
  return nurProfil ? SONSTIGES : t.slice(0, 120);
}

// ---------- Einordnung durch Claude ----------

export interface EinordnungErgebnis {
  eingeordnet: number;
  uebersprungen: number;
  kostenCents?: number;
  /** Warum nichts passiert ist: kein Markenprofil, kein Claude, nichts offen */
  grund?: "kein_markenprofil" | "keine_angles" | "kein_claude" | "nichts_offen";
}

/**
 * Ordnet Anzeigen mit Werbung in den letzten `tage` Tagen (Standard 28) ein, die noch keine Angle-Zeile haben,
 * nach Spend absteigend, höchstens `max` (Standard 40) je Lauf. Ein Claude-Aufruf.
 */
export async function ordneAnzeigenEin(clientId: string, opt?: { max?: number; tage?: number }): Promise<EinordnungErgebnis> {
  const max = Math.max(1, Math.min(opt?.max ?? MAX_STANDARD, 80));
  const tage = Math.max(1, opt?.tage ?? TAGE_STANDARD);
  const client = await prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { agencyId: true } });

  const seit = new Date(Date.now() - tage * 86_400_000);
  seit.setUTCHours(0, 0, 0, 0);
  const mitSpend = await prisma.metaAdInsightDay.groupBy({
    by: ["adId"],
    where: { clientId, date: { gte: seit }, spend: { gt: 0 } },
    _sum: { spend: true },
  });
  const vorhanden = new Set((await prisma.anzeigenAngle.findMany({ where: { clientId, adId: { in: mitSpend.map((m) => m.adId) } }, select: { adId: true } })).map((a) => a.adId));
  const offen = mitSpend.filter((m) => !vorhanden.has(m.adId)).sort((a, b) => (b._sum.spend ?? 0) - (a._sum.spend ?? 0));
  if (!offen.length) return { eingeordnet: 0, uebersprungen: 0, grund: "nichts_offen" };

  const profil = await ladeProfilAngles(clientId);
  if (!profil) return { eingeordnet: 0, uebersprungen: offen.length, grund: "kein_markenprofil" };
  if (!profil.length) return { eingeordnet: 0, uebersprungen: offen.length, grund: "keine_angles" };
  if (!(await isClaudeConfigured(client.agencyId))) return { eingeordnet: 0, uebersprungen: offen.length, grund: "kein_claude" };

  const auswahl = offen.slice(0, max);
  const spendVon = new Map(auswahl.map((m) => [m.adId, m._sum.spend ?? 0]));
  const ads = await prisma.metaAd.findMany({
    where: { clientId, adId: { in: auswahl.map((m) => m.adId) } },
    select: { adId: true, name: true, campaignName: true, headline: true, primaryText: true, description: true, callToAction: true, mediaType: true, imageUrl: true, thumbnailUrl: true, carousel: true },
  });
  ads.sort((a, b) => (spendVon.get(b.adId) ?? 0) - (spendVon.get(a.adId) ?? 0));
  if (!ads.length) return { eingeordnet: 0, uebersprungen: offen.length, grund: "nichts_offen" };

  const bilder: { nr: number; adId: string; url: string }[] = [];
  for (const a of ads) {
    const url = a.imageUrl || a.thumbnailUrl;
    if (url && url.startsWith("https://") && bilder.length < MAX_BILDER) bilder.push({ nr: bilder.length + 1, adId: a.adId, url });
  }
  const anzeigen = ads.map((a) => ({
    adId: a.adId,
    anzeige: a.name,
    kampagne: a.campaignName,
    format: a.mediaType,
    headline: a.headline,
    primaryText: a.primaryText?.slice(0, 900) ?? null,
    beschreibung: a.description?.slice(0, 200) ?? null,
    cta: a.callToAction,
    karussellKarten: Array.isArray(a.carousel) ? (a.carousel as { headline?: string }[]).map((k) => k.headline).filter(Boolean).slice(0, 5) : undefined,
    werbung28Tage: Math.round((spendVon.get(a.adId) ?? 0) * 100) / 100,
    bild: bilder.find((b) => b.adId === a.adId)?.nr ?? null,
  }));

  const { data, usage } = await claudeJSON(
    { agencyId: client.agencyId, clientId, operationType: "angle_einordnung" },
    {
      system: [...SYSTEM_ANGLE_EINORDNUNG, angleKontext(profil)],
      user: userAngleEinordnung(anzeigen, bilder.map(({ nr, adId }) => ({ nr, adId }))),
      images: bilder.map((b): ClaudeImage => ({ url: b.url })),
      schema: EinordnungSchema,
      effort: "low",
      maxTokens: Math.min(16_000, 1_500 + ads.length * 180),
    },
  );

  const erlaubt = new Set(ads.map((a) => a.adId));
  const gesehen = new Set<string>();
  const zeilen = data.anzeigen
    .filter((e) => erlaubt.has(e.adId) && !gesehen.has(e.adId) && gesehen.add(e.adId))
    .map((e) => ({
      clientId,
      adId: e.adId,
      angle: normalisiereAngle(e.angle, profil, true) ?? SONSTIGES,
      hook: e.hook.trim().slice(0, 200) || null,
      format: e.format,
      quelle: "claude" as const,
      konfidenz: Number.isFinite(e.konfidenz) ? Math.min(1, Math.max(0, e.konfidenz)) : null,
      begruendung: e.begruendung.trim().slice(0, 500) || null,
    }));
  // skipDuplicates: was inzwischen jemand anders gesetzt hat (Upload, Mensch), bleibt stehen
  const res = zeilen.length ? await prisma.anzeigenAngle.createMany({ data: zeilen, skipDuplicates: true }) : { count: 0 };
  return { eingeordnet: res.count, uebersprungen: offen.length - res.count, kostenCents: usage.costCents };
}

// ---------- Manuell und Liste ----------

export interface AngleZeile {
  adId: string;
  anzeige: string | null;
  kampagne: string | null;
  angle: string;
  hook: string | null;
  format: string | null;
  quelle: AngleQuelle;
  konfidenz: number | null;
  begruendung: string | null;
  vorschlagId: string | null;
  creativeId: string | null;
  bildUrl: string | null;
  aktualisiert: string;
}

/** Der Mensch setzt den Angle. Überschreibt jede Quelle. */
export async function setzeAngleManuell(clientId: string, adId: string, e: { angle: string; hook?: string | null; format?: string | null }): Promise<AngleZeile> {
  const profil = (await ladeProfilAngles(clientId)) ?? [];
  const angle = normalisiereAngle(e.angle, profil) ?? SONSTIGES;
  const format = e.format && (ANGLE_FORMATE as readonly string[]).includes(e.format) ? e.format : e.format === undefined ? undefined : null;
  const daten = {
    angle,
    quelle: "manuell",
    konfidenz: null,
    ...(e.hook !== undefined ? { hook: e.hook?.trim().slice(0, 200) || null } : {}),
    ...(format !== undefined ? { format } : {}),
  };
  await prisma.anzeigenAngle.upsert({
    where: { clientId_adId: { clientId, adId } },
    create: { clientId, adId, ...daten, begruendung: "Vom Menschen gesetzt" },
    update: daten,
  });
  const [zeile] = await ladeAngles(clientId, { adIds: [adId] });
  return zeile;
}

export async function ladeAngles(clientId: string, opt?: { adIds?: string[] }): Promise<AngleZeile[]> {
  const rows = await prisma.anzeigenAngle.findMany({ where: { clientId, ...(opt?.adIds ? { adId: { in: opt.adIds } } : {}) }, orderBy: [{ angle: "asc" }, { updatedAt: "desc" }] });
  const ads = await prisma.metaAd.findMany({ where: { clientId, adId: { in: rows.map((r) => r.adId) } }, select: { adId: true, name: true, campaignName: true, imageUrl: true, thumbnailUrl: true } });
  const adVon = new Map(ads.map((a) => [a.adId, a]));
  return rows.map((r) => {
    const a = adVon.get(r.adId);
    return {
      adId: r.adId,
      anzeige: a?.name ?? null,
      kampagne: a?.campaignName ?? null,
      angle: r.angle,
      hook: r.hook,
      format: r.format,
      quelle: r.quelle as AngleQuelle,
      konfidenz: r.konfidenz,
      begruendung: r.begruendung,
      vorschlagId: r.vorschlagId,
      creativeId: r.creativeId,
      bildUrl: a?.imageUrl ?? a?.thumbnailUrl ?? null,
      aktualisiert: r.updatedAt.toISOString(),
    };
  });
}
