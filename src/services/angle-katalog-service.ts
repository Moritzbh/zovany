/**
 * ANGLE-KATALOG-SERVICE: Katalog der Angles einer Brand, Zuordnung der Anzeigen und der Vorschlag dafür.
 *
 * Quelle der Wahrheit: `AngleKatalogEintrag` (eine Zeile je Angle) und `AnzeigenAngle` (eine Zeile je Anzeige, hängt
 * über den Namen am Katalog). Quellen der Zuordnung: vorschlag | claude | manuell | namen. Was der Mensch gesetzt hat
 * (`manuell`), überschreibt nur der Mensch. Jede Änderung verwirft den Zwischenspeicher der Angle-Analyse.
 */
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { claudeJSON, isClaudeConfigured, type ClaudeImage } from "@/lib/claude";
import { prisma } from "@/lib/prisma";
import { ANGLE_ANGEBOT, SYSTEM_ANGLE_KATALOG, katalogKontext, userAngleKatalog } from "@/lib/prompts/angle-katalog";
import { AngleAnalyseFehler, alsStatusHand, angleAnalyse, cacheTag, istZeitraum } from "@/services/angle-analyse-service";
import { OHNE_ANGLE, type AngleTiefe, type KatalogEingabe, type KatalogEintrag, type ZuordnungUebernahme, type ZuordnungVorschlag } from "@/types/angle-analyse";

const MAX_ANZEIGEN_CLAUDE = 150;
const MAX_BILDER = 12;
const NAME_MAX = 80;
export const NAMEN_BEGRUENDUNG = "Vorläufig nach Kampagne und Namenskürzel gruppiert, bitte prüfen.";
export const NAMEN_VORSATZ = "Vorläufig:";

/** Zwischenspeicher der Analyse verwerfen. Außerhalb einer Anfrage (Prüfskript) gibt es nichts zu verwerfen. */
function verwerfe(clientId: string): void {
  try {
    revalidateTag(cacheTag(clientId), { expire: 0 });
  } catch {
    // kein Next-Kontext
  }
}

const gleich = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const leerZuNull = (s: string | null | undefined, max: number): string | null => s?.trim().slice(0, max) || null;

function pruefeName(roh: string): string {
  const name = roh.trim().replace(/\s+/g, " ");
  if (!name) throw new AngleAnalyseFehler("Der Angle braucht einen Namen.");
  if (name.length > NAME_MAX) throw new AngleAnalyseFehler(`Der Name darf höchstens ${NAME_MAX} Zeichen haben.`);
  if (gleich(name, OHNE_ANGLE) || gleich(name, "sonstiges")) throw new AngleAnalyseFehler(`„${name}“ ist als Name vergeben, bitte einen anderen wählen.`);
  return name;
}

type Zeile = { id: string; name: string; kernaussage: string | null; avatar: string | null; produkt: string | null; statusHand: string | null; notiz: string | null; quelle: string } & AngleTiefe;

const TIEFE_FELDER = ["desire", "schmerz", "emotion", "moment", "beleg"] as const;
const TIEFE_MAX = 400;

/** Tiefe zum Schreiben: nur genannte Felder, leere Texte werden null. */
function tiefeFelder(t: Partial<AngleTiefe> | undefined): Partial<AngleTiefe> {
  const aus: Partial<AngleTiefe> = {};
  if (!t) return aus;
  for (const f of TIEFE_FELDER) if (t[f] !== undefined) aus[f] = leerZuNull(t[f], TIEFE_MAX);
  return aus;
}

const eintrag = (k: Zeile, anzeigen: number): KatalogEintrag => ({
  id: k.id,
  name: k.name,
  kernaussage: k.kernaussage,
  avatar: k.avatar,
  produkt: k.produkt,
  tiefe: { desire: k.desire, schmerz: k.schmerz, emotion: k.emotion, moment: k.moment, beleg: k.beleg },
  statusHand: alsStatusHand(k.statusHand),
  notiz: k.notiz,
  quelle: k.quelle === "claude" || k.quelle === "namen" ? k.quelle : "manuell",
  anzeigen,
});

/** Felder aus der Eingabe; nicht genannte Felder bleiben beim Ändern unberührt. */
function felder(e: KatalogEingabe) {
  return {
    ...(e.kernaussage !== undefined ? { kernaussage: leerZuNull(e.kernaussage, 400) } : {}),
    ...(e.avatar !== undefined ? { avatar: leerZuNull(e.avatar, 200) } : {}),
    ...(e.produkt !== undefined ? { produkt: leerZuNull(e.produkt, 200) } : {}),
    ...(e.statusHand !== undefined ? { statusHand: alsStatusHand(e.statusHand) } : {}),
    ...(e.notiz !== undefined ? { notiz: leerZuNull(e.notiz, 2000) } : {}),
    ...tiefeFelder(e.tiefe),
  };
}

// ── Katalog ──────────────────────────────────────────────────────────────────

export async function ladeKatalog(clientId: string): Promise<KatalogEintrag[]> {
  const [rows, zahl] = await Promise.all([
    prisma.angleKatalogEintrag.findMany({ where: { clientId }, orderBy: { name: "asc" } }),
    prisma.anzeigenAngle.groupBy({ by: ["angle"], where: { clientId }, _count: { _all: true } }),
  ]);
  const jeAngle = new Map<string, number>();
  for (const x of zahl) jeAngle.set(x.angle.trim().toLowerCase(), (jeAngle.get(x.angle.trim().toLowerCase()) ?? 0) + x._count._all);
  return rows.map((k) => eintrag(k, jeAngle.get(k.name.trim().toLowerCase()) ?? 0));
}

async function mitZahl(clientId: string, k: Zeile): Promise<KatalogEintrag> {
  return eintrag(k, await prisma.anzeigenAngle.count({ where: { clientId, angle: { equals: k.name, mode: "insensitive" } } }));
}

async function nameFrei(clientId: string, name: string, ausser?: string): Promise<void> {
  const da = await prisma.angleKatalogEintrag.findFirst({
    where: { clientId, name: { equals: name, mode: "insensitive" }, ...(ausser ? { NOT: { id: ausser } } : {}) },
    select: { id: true },
  });
  if (da) throw new AngleAnalyseFehler(`Den Angle „${name}“ gibt es schon.`, 409);
}

export async function legeAngleAn(clientId: string, e: KatalogEingabe, quelle: "manuell" | "claude" | "namen" = "manuell"): Promise<KatalogEintrag> {
  const name = pruefeName(e.name);
  await nameFrei(clientId, name);
  const k = await prisma.angleKatalogEintrag.create({ data: { clientId, name, quelle, ...felder(e) } });
  verwerfe(clientId);
  return mitZahl(clientId, k);
}

/** Ändert einen Eintrag. Umbenennen zieht `AnzeigenAngle.angle` dieses Kunden in derselben Transaktion mit. */
export async function aendereAngle(clientId: string, id: string, e: KatalogEingabe): Promise<KatalogEintrag> {
  const alt = await prisma.angleKatalogEintrag.findFirst({ where: { id, clientId } });
  if (!alt) throw new AngleAnalyseFehler("Angle nicht gefunden.", 404);
  const name = pruefeName(e.name);
  if (!gleich(name, alt.name)) await nameFrei(clientId, name, id);
  const [k] = await prisma.$transaction([
    // Bearbeiten von Hand macht den Eintrag zu einem des Menschen: die KI überschreibt ihn danach nicht mehr
    prisma.angleKatalogEintrag.update({ where: { id }, data: { name, ...felder(e), quelle: "manuell" } }),
    ...(name !== alt.name
      ? [prisma.anzeigenAngle.updateMany({ where: { clientId, angle: { equals: alt.name, mode: "insensitive" } }, data: { angle: name } })]
      : []),
  ]);
  verwerfe(clientId);
  return mitZahl(clientId, k as Zeile);
}

/** Löscht den Eintrag und die Zuordnungen dieses Angles; die Anzeigen stehen danach unter „Ohne Angle“. */
export async function loescheAngle(clientId: string, id: string): Promise<void> {
  const alt = await prisma.angleKatalogEintrag.findFirst({ where: { id, clientId }, select: { name: true } });
  if (!alt) throw new AngleAnalyseFehler("Angle nicht gefunden.", 404);
  await prisma.$transaction([
    prisma.anzeigenAngle.deleteMany({ where: { clientId, angle: { equals: alt.name, mode: "insensitive" } } }),
    prisma.angleKatalogEintrag.delete({ where: { id } }),
  ]);
  verwerfe(clientId);
}

// ── Zuordnung ────────────────────────────────────────────────────────────────

/** Der Mensch setzt den Angle einer Anzeige, `null` entfernt die Zuordnung. Ein neuer Name wird in den Katalog aufgenommen. */
export async function setzeAngle(clientId: string, adId: string, angle: string | null): Promise<void> {
  if (!adId.trim()) throw new AngleAnalyseFehler("Anzeige fehlt.");
  if (angle === null || !angle.trim() || gleich(angle, OHNE_ANGLE)) {
    await prisma.anzeigenAngle.deleteMany({ where: { clientId, adId } });
    verwerfe(clientId);
    return;
  }
  const name = pruefeName(angle);
  const da = await prisma.angleKatalogEintrag.findFirst({ where: { clientId, name: { equals: name, mode: "insensitive" } }, select: { name: true } });
  const ziel = da?.name ?? name;
  await prisma.$transaction([
    ...(da ? [] : [prisma.angleKatalogEintrag.create({ data: { clientId, name, quelle: "manuell" } })]),
    prisma.anzeigenAngle.upsert({
      where: { clientId_adId: { clientId, adId } },
      create: { clientId, adId, angle: ziel, quelle: "manuell", konfidenz: null, begruendung: "Vom Menschen gesetzt" },
      update: { angle: ziel, quelle: "manuell", konfidenz: null, begruendung: "Vom Menschen gesetzt" },
    }),
  ]);
  verwerfe(clientId);
}

/**
 * Übernimmt einen bestätigten Vorschlag: Katalogeinträge anlegen oder ergänzen, Zuordnungen setzen.
 * Zeilen mit Quelle `manuell` bleiben stehen, außer die eingehende Quelle ist selbst `manuell`.
 * Tiefe eines bestehenden Eintrags: nur leere Felder werden gefüllt, außer die eingehende Quelle ist `manuell`
 * (Text von Claude überschreibt nie, was schon dasteht).
 */
export async function uebernehmen(clientId: string, e: ZuordnungUebernahme): Promise<{ angles: number; anzeigen: number }> {
  const vorhanden = await prisma.angleKatalogEintrag.findMany({ where: { clientId } });
  const katalog = new Map(vorhanden.map((k) => [k.name.trim().toLowerCase(), k]));

  // Quelle eines neuen Eintrags: woher seine Anzeigen kommen
  const quelleVon = new Map<string, "manuell" | "claude" | "namen">();
  for (const a of e.anzeigen) {
    const k = a.angle.trim().toLowerCase();
    if (!quelleVon.has(k) || a.quelle !== "manuell") quelleVon.set(k, a.quelle);
  }
  const eingaben = new Map<string, KatalogEingabe>();
  for (const a of e.angles) eingaben.set(a.name.trim().toLowerCase(), { ...a, name: pruefeName(a.name) });
  for (const a of e.anzeigen) {
    const k = a.angle.trim().toLowerCase();
    if (!eingaben.has(k) && !katalog.has(k)) eingaben.set(k, { name: pruefeName(a.angle) });
  }

  const bestehend = await prisma.anzeigenAngle.findMany({
    where: { clientId, adId: { in: e.anzeigen.map((a) => a.adId) } },
    select: { adId: true, quelle: true },
  });
  const quelleBisher = new Map(bestehend.map((b) => [b.adId, b.quelle]));

  let angles = 0;
  let anzeigen = 0;
  await prisma.$transaction(async (tx) => {
    for (const [k, a] of eingaben) {
      const da = katalog.get(k);
      if (da) {
        const daten: ReturnType<typeof felder> = felder(a);
        // KI darf Einträge verbessern, die von der KI oder aus Namen stammen. Was ein Mensch angelegt oder bearbeitet hat
        // (quelle manuell), bleibt: dort füllt die KI nur leere Felder.
        if (quelleVon.get(k) !== "manuell" && da.quelle === "manuell") {
          for (const f of TIEFE_FELDER) if (da[f] !== null) delete daten[f];
          for (const f of ["kernaussage", "avatar", "produkt"] as const) if (da[f] !== null) delete (daten as Record<string, unknown>)[f];
        }
        if (Object.keys(daten).length) await tx.angleKatalogEintrag.update({ where: { id: da.id }, data: daten });
      } else {
        const neu = await tx.angleKatalogEintrag.create({ data: { clientId, name: a.name, quelle: quelleVon.get(k) ?? "manuell", ...felder(a) } });
        katalog.set(k, neu);
      }
      angles++;
    }
    const gesehen = new Set<string>();
    for (const a of e.anzeigen) {
      if (!a.adId || gesehen.has(a.adId)) continue;
      gesehen.add(a.adId);
      if (quelleBisher.get(a.adId) === "manuell" && a.quelle !== "manuell") continue;
      const angle = katalog.get(a.angle.trim().toLowerCase())?.name ?? a.angle.trim();
      const konfidenz = a.quelle === "claude" && typeof a.konfidenz === "number" ? Math.min(1, Math.max(0, a.konfidenz)) : null;
      const begruendung = a.quelle === "manuell" ? "Vom Menschen gesetzt" : a.quelle === "namen" ? NAMEN_BEGRUENDUNG : null;
      await tx.anzeigenAngle.upsert({
        where: { clientId_adId: { clientId, adId: a.adId } },
        create: { clientId, adId: a.adId, angle, quelle: a.quelle, konfidenz, begruendung },
        update: { angle, quelle: a.quelle, konfidenz, ...(begruendung ? { begruendung } : {}) },
      });
      anzeigen++;
    }
  }, { timeout: 30_000 });
  verwerfe(clientId);
  return { angles, anzeigen };
}

// ── Vorschlag ────────────────────────────────────────────────────────────────

export interface VorschlagAnzeige {
  adId: string;
  name: string;
  kampagne: string;
}

/**
 * Kürzel am Anfang des Anzeigennamens: alle Teile vor der ersten Zahl.
 * „NA-11-wasserpacks-flur“ → „NA“, „AG6-O-01-…“ → „AG6-O“, „WB-02-A-…“ → „WB“. Ohne erkennbares Kürzel null.
 */
export function namensKuerzel(name: string): string | null {
  const teile = name.trim().split(/[-_\s|·]+/).filter(Boolean);
  const kuerzel: string[] = [];
  for (const t of teile) {
    if (/^\d+$/.test(t)) return kuerzel.length ? kuerzel.join("-") : null;
    if (kuerzel.length >= 3 || !/^[A-Z][A-Z0-9]{0,4}$/.test(t)) return null;
    kuerzel.push(t);
  }
  return null;
}

/** Kampagnenname ohne Klammerzusätze, Datumsangaben und Trennzeichen am Rand. */
export function saubereKampagne(name: string): string {
  const s = name
    .replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
    .replace(/\b\d{1,2}\.\d{1,2}\.(\d{2,4})?|\b\d{4}-\d{2}-\d{2}\b/g, " ")
    .replace(/[_|]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-·:,]+|[\s\-·:,]+$/g, "")
    .trim();
  return (s || name.trim() || "Ohne Kampagne").slice(0, 48).trim();
}

/** Vorläufige Gruppierung ohne Claude: Kampagne plus Namenskürzel. Sagt nichts über das Argument, nur über die Ablage. */
export function vorschlagAusNamen(anzeigen: VorschlagAnzeige[], katalog: { name: string }[] = []): ZuordnungVorschlag {
  const bekannt = new Set(katalog.map((k) => k.name.trim().toLowerCase()));
  const angles = new Map<string, ZuordnungVorschlag["angles"][number]>();
  const zeilen = anzeigen.map((a) => {
    const kuerzel = namensKuerzel(a.name);
    const name = `${NAMEN_VORSATZ} ${saubereKampagne(a.kampagne)}${kuerzel ? ` · ${kuerzel}` : ""}`;
    const k = name.toLowerCase();
    if (!angles.has(k)) angles.set(k, { name, kernaussage: null, avatar: null, neu: !bekannt.has(k) });
    return { adId: a.adId, name: a.name, kampagne: a.kampagne, angle: name, konfidenz: null, begruendung: NAMEN_BEGRUENDUNG };
  });
  return { quelle: "namen", angles: [...angles.values()].sort((a, b) => a.name.localeCompare(b.name, "de")), anzeigen: zeilen };
}

const VorschlagSchema = z.object({
  angles: z.array(
    z.object({
      name: z.string(),
      kernaussage: z.string(),
      avatar: z.string().nullable(),
      desire: z.string().nullable().optional(),
      schmerz: z.string().nullable().optional(),
      emotion: z.string().nullable().optional(),
      moment: z.string().nullable().optional(),
      beleg: z.string().nullable().optional(),
    }),
  ),
  anzeigen: z.array(z.object({ adId: z.string(), angle: z.string(), konfidenz: z.number(), begruendung: z.string() })),
});

const ohneStriche = (s: string) => s.replace(/\s+[—–-]\s+/g, ", ").replace(/[—–]/g, ", ").replace(/\s+/g, " ").trim();

/**
 * Vorschlag für Katalog und Zuordnung aller Anzeigen mit Ausgaben im Zeitraum. Speichert nichts.
 * Mit Claude ein Aufruf über Texte und bis zu 12 Bilder, sonst die vorläufige Gruppierung nach Namen.
 */
export async function vorschlag(clientId: string, tage = 30): Promise<ZuordnungVorschlag> {
  if (!istZeitraum(tage)) throw new AngleAnalyseFehler("Zeitraum muss 7, 14, 30 oder 90 Tage sein.");
  const [client, analyse, katalog] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { agencyId: true } }),
    angleAnalyse(clientId, tage),
    prisma.angleKatalogEintrag.findMany({ where: { clientId }, select: { name: true, kernaussage: true, avatar: true }, orderBy: { name: "asc" } }),
  ]);
  const laufend = analyse.zeilen
    .flatMap((z) => z.anzeigen)
    .filter((a) => a.werte.ausgaben > 0)
    .sort((a, b) => b.werte.ausgaben - a.werte.ausgaben);
  if (!laufend.length) return { quelle: "namen", angles: [], anzeigen: [] };
  const basis: VorschlagAnzeige[] = laufend.map((a) => ({ adId: a.adId, name: a.name, kampagne: a.kampagne }));
  if (!(await isClaudeConfigured(client.agencyId).catch(() => false))) return vorschlagAusNamen(basis, katalog);

  const auswahl = laufend.slice(0, MAX_ANZEIGEN_CLAUDE);
  const ads = await prisma.metaAd.findMany({
    where: { clientId, adId: { in: auswahl.map((a) => a.adId) } },
    select: { adId: true, headline: true, primaryText: true, description: true, linkUrl: true, mediaType: true, imageUrl: true, thumbnailUrl: true },
  });
  const adVon = new Map(ads.map((a) => [a.adId, a]));
  const bilder: { nr: number; adId: string; url: string }[] = [];
  for (const a of auswahl) {
    const m = adVon.get(a.adId);
    const url = m?.imageUrl || m?.thumbnailUrl || a.vorschauBild;
    if (url && url.startsWith("https://") && bilder.length < MAX_BILDER) bilder.push({ nr: bilder.length + 1, adId: a.adId, url });
  }
  const eingabe = auswahl.map((a) => {
    const m = adVon.get(a.adId);
    return {
      adId: a.adId,
      anzeige: a.name,
      kampagne: a.kampagne,
      anzeigengruppe: a.anzeigengruppe,
      headline: m?.headline ?? null,
      primaryText: m?.primaryText?.slice(0, 900) ?? null,
      beschreibung: m?.description?.slice(0, 200) ?? null,
      linkUrl: m?.linkUrl?.split("?")[0] ?? null,
      format: m?.mediaType ?? null,
      ausgaben: Math.round(a.werte.ausgaben),
      bild: bilder.find((b) => b.adId === a.adId)?.nr ?? null,
    };
  });

  const { data } = await claudeJSON(
    { agencyId: client.agencyId, clientId, operationType: "angle_einordnung" },
    {
      system: [...SYSTEM_ANGLE_KATALOG, katalogKontext(katalog)],
      user: userAngleKatalog(eingabe, bilder.map(({ nr, adId }) => ({ nr, adId }))),
      images: bilder.map((b): ClaudeImage => ({ url: b.url })),
      schema: VorschlagSchema,
      effort: "medium",
      maxTokens: Math.min(32_000, 3_000 + auswahl.length * 180),
    },
  );

  // Namen auf den bestehenden Katalog bringen, Zuordnungen nur auf Angles aus der Antwort
  const bestehend = new Map(katalog.map((k) => [k.name.trim().toLowerCase(), k.name]));
  const angles = new Map<string, ZuordnungVorschlag["angles"][number]>();
  const nimm = (roh: string, kernaussage: string | null, avatar: string | null, tiefe: Partial<AngleTiefe>) => {
    const name = ohneStriche(roh).slice(0, NAME_MAX);
    const k = name.toLowerCase();
    if (!name || gleich(name, OHNE_ANGLE) || gleich(name, "sonstiges")) return null;
    if (!angles.has(k)) angles.set(k, { name: bestehend.get(k) ?? name, kernaussage, avatar, ...(Object.keys(tiefe).length ? { tiefe } : {}), neu: !bestehend.has(k) });
    return angles.get(k)!.name;
  };
  for (const a of data.angles) {
    const tiefe: Partial<AngleTiefe> = {};
    for (const f of TIEFE_FELDER) {
      const text = a[f] ? ohneStriche(a[f]).slice(0, TIEFE_MAX) : "";
      if (text) tiefe[f] = text;
    }
    nimm(a.name, ohneStriche(a.kernaussage) || null, a.avatar ? ohneStriche(a.avatar) || null : null, tiefe);
  }

  const erlaubt = new Map(auswahl.map((a) => [a.adId, a]));
  const gesehen = new Set<string>();
  const anzeigen: ZuordnungVorschlag["anzeigen"] = [];
  for (const x of data.anzeigen) {
    const a = erlaubt.get(x.adId);
    if (!a || gesehen.has(x.adId)) continue;
    const angle = angles.get(ohneStriche(x.angle).toLowerCase())?.name ?? null;
    if (!angle) continue;
    gesehen.add(x.adId);
    anzeigen.push({
      adId: a.adId,
      name: a.name,
      kampagne: a.kampagne,
      angle,
      konfidenz: Number.isFinite(x.konfidenz) ? Math.min(1, Math.max(0, x.konfidenz)) : null,
      begruendung: ohneStriche(x.begruendung).slice(0, 500) || null,
    });
  }
  const benutzt = new Set(anzeigen.map((a) => a.angle.toLowerCase()));
  return {
    quelle: "claude",
    angles: [...angles.values()].filter((a) => benutzt.has(a.name.toLowerCase()) || !a.neu),
    anzeigen,
  };
}

export { ANGLE_ANGEBOT };
