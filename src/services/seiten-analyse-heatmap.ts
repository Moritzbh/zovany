/**
 * SEITEN-ANALYSE · Heatmap einer Zielseite, live aus PostHog (nur lesend).
 *
 * Quelle ist die HogQL-Tabelle `heatmaps` (Spalten laut PostHog: session_id, distinct_id, x, y, scale_factor,
 * viewport_width, viewport_height, pointer_target_fixed, current_url, timestamp, type). PostHog speichert x, y und die
 * Fenstermaße geteilt durch `scale_factor` (16): die Höhe in CSS-Pixeln ist `y * scale_factor`, die waagerechte Lage
 * als Anteil der Fensterbreite `x / viewport_width`. Typen (live geprüft 29.09.2026): click, rageclick, deadclick,
 * mousemove, scrolldepth.
 *
 * Warum die Tabelle und nicht `GET /api/projects/{projekt}/heatmaps/`: die REST-Schnittstelle nimmt für die Seite nur
 * ein Muster (`url_pattern`, ein `*` wird dort zu „mindestens ein Zeichen“). Damit lässt sich weder die Seite ohne
 * Query treffen noch eine Ansicht `?view=…` von der Seite ohne Ansicht trennen. Die Abfrage hier trifft genau die
 * Zielseite wie `funnelSchluessel`: Host mit oder ohne www, Pfad, nur der Parameter view; UTM, fbclid und variant
 * zählen mit. Die Rechnung je Stelle ist dieselbe wie in PostHogs eigener Abfrage (heatmaps_api.py, DEFAULT_QUERY).
 * Das Recht „Query Read“ des gespeicherten Schlüssels reicht.
 *
 * Filter über die Sitzungen (seit 29.09.2026, Version 5): Anzeige und Traffic kommen aus der Einstiegs-UTM der Sitzung
 * (Tabelle `sessions`), das Ergebnis aus den Ereignissen der Sitzung. Ein Kauf zählt über `$session_id` am
 * `order_completed`, sonst über die letzte Sitzung derselben distinct_id vor dem Kauf (dieselbe Abfrage wie im Import).
 * Anders als im Import zählt hier jedes Ereignis der Sitzung, nicht nur das nach dem ersten Seitenaufruf.
 *
 * Fixierte Elemente (`pointer_target_fixed`, etwa die Sticky-Leiste) stehen getrennt: ihr y zählt ab dem oberen
 * Fensterrand, sie gehören nicht auf die Seitenhöhe.
 */

import { prisma } from "@/lib/prisma";
import { getPosthogCredentials, posthogClientAus } from "@/lib/posthog-credentials";
import { POSTHOG_HOST, sqlText, type PosthogClient } from "@/lib/posthog-api";
import { seitenIdentitaet, sprachPraefix, zerlegeSchluessel } from "@/lib/seiten-identitaet";
import { bildUrlFuer, funnelUrl, normUtm, screenshotName } from "@/services/kampagnen-board-service";
import { SCHRITT_EREIGNIS, SeitenFunnelFehler, heatmapLink, tageZwischen } from "@/services/seiten-funnel-service";
import { abfrageKaufZeiten } from "@/services/seiten-analyse-import";
import { heuteIn, istGueltigerTag, tagVerschieben } from "@/services/tagesreport-service";
import {
  HEATMAP_ART_LABEL,
  HEATMAP_BELASTBAR_AB,
  HEATMAP_HANDY_BIS,
  HEATMAP_MAX_PUNKTE,
  HEATMAP_TYP,
  ERGEBNIS_LABEL,
  type AnalyseFilter,
  type Ergebnis,
  type HeatmapAbfrage,
  type HeatmapAnsicht,
  type HeatmapArt,
  type HeatmapGeraet,
  type HeatmapPunkt,
} from "@/types/seiten-analyse";

/** Längster Zeitraum der Heatmap (PostHog hält die Daten 90 Tage) */
export const MAX_HEATMAP_TAGE = 31;
/** Klick-Arten der Tabelle „Tiefe gegen Klicks“ */
export const TABELLEN_ARTEN = ["klick", "rage", "tot"] as const;

const zahl = (x: unknown): number | null => {
  const v = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  return Number.isFinite(v) ? v : null;
};
const wahr = (x: unknown): boolean => x === true || x === 1 || x === "1" || x === "true";
const zeitpunkt = (tag: string, zone: string): string => `toDateTime(${sqlText(`${tag} 00:00:00`)}, ${sqlText(zone)})`;
const regexText = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

// ─────────────────────────────── Abfragen (rein, getestet) ───────────────────────────────

/**
 * Muster (re2) für die Adresse einer Zielseite ohne Query: Protokoll, Host mit oder ohne www, Pfad kodiert oder
 * dekodiert, Schrägstrich am Ende erlaubt, danach Query oder Anker. Produktseiten zählen auch unter
 * `/collections/<sammlung>/products/<handle>` (wie `funnelSchluessel`).
 */
export function seitenMuster(key: string): string | null {
  const { host, pfad } = zerlegeSchluessel(key);
  if (!host || !host.includes(".")) return null;
  const { sprache, pfad: ohneSprache } = sprachPraefix(pfad);
  const vorn = sprache ? regexText(pfad.slice(0, pfad.length - (ohneSprache === "/" ? 0 : ohneSprache.length))).replace(/\\\/$/, "") : "";
  const rest = ohneSprache === "/" ? "" : ohneSprache;
  const kodiert = encodeURI(rest);
  const varianten = kodiert === rest ? regexText(rest) : `(?:${regexText(kodiert)}|${regexText(rest)})`;
  const sammlung = /^\/products\//.test(rest) ? "(?:\\/collections\\/[^/?#]+)?" : "";
  return `^https?:\\/\\/(?:www\\.)?${regexText(host)}${vorn}${sammlung}${varianten}\\/?(?:[?#].*)?$`;
}

/** Ausschnitt der Heatmap über die Sitzungen */
export interface HeatmapFilter {
  kennung?: string | null;
  traffic?: AnalyseFilter["traffic"];
  ergebnis?: Ergebnis;
}

export const heatmapFilterAktiv = (f: HeatmapFilter | undefined): boolean => !!f && (!!f.kennung || (f.traffic ?? "alle") !== "alle" || (f.ergebnis ?? "alle") !== "alle");

const einruecken = (sql: string, n = 8): string =>
  sql
    .split("\n")
    .map((z) => `${" ".repeat(n)}${z}`)
    .join("\n");

/**
 * Bedingungen auf `session_id` für Anzeige, Traffic und Ergebnis. Sitzungen dürfen einen Tag vor dem Zeitraum beginnen,
 * Käufe bis zum Ende des Folgetags eintreffen (wie im Import).
 */
export function sitzungsBedingungen(e: { von: string; bis: string; zone: string; filter?: HeatmapFilter }): string[] {
  const f = e.filter;
  if (!heatmapFilterAktiv(f) || !f) return [];
  const out: string[] = [];
  const ab = zeitpunkt(tagVerschieben(e.von, -1), e.zone);
  const bis = zeitpunkt(tagVerschieben(e.bis, 2), e.zone);
  const utm = f.kennung
    ? `lower(replaceRegexpAll(ifNull($entry_utm_content, ''), '\\\\s+', '')) = ${sqlText(normUtm(f.kennung))}`
    : f.traffic === "anzeigen"
      ? "notEmpty(ifNull($entry_utm_content, ''))"
      : f.traffic === "ohne"
        ? "empty(ifNull($entry_utm_content, ''))"
        : null;
  if (utm) out.push(["session_id IN (", "        SELECT session_id", "        FROM sessions", `        WHERE $start_timestamp >= ${ab}`, `            AND $start_timestamp < ${bis}`, `            AND ${utm}`, "    )"].join("\n"));
  const mitEreignis = (ereignisse: string[]): string =>
    ["session_id IN (", "        SELECT properties.$session_id", "        FROM events", `        WHERE event IN (${ereignisse.map(sqlText).join(", ")})`, `            AND timestamp >= ${ab}`, `            AND timestamp < ${bis}`, "            AND notEmpty(ifNull(properties.$session_id, ''))", "    )"].join("\n");
  const gekauft = `(${mitEreignis([SCHRITT_EREIGNIS.kauf])}\n    OR session_id IN (\n        SELECT sitzung\n        FROM (\n${einruecken(abfrageKaufZeiten(e.von, e.zone, e.bis), 12)}\n        )\n    ))`;
  const ergebnis = f.ergebnis ?? "alle";
  if (ergebnis === "gekauft") out.push(gekauft);
  else if (ergebnis === "nicht_gekauft") out.push(`NOT ${gekauft}`);
  else if (ergebnis === "abbrecher") out.push(mitEreignis([SCHRITT_EREIGNIS.kaufknopf, SCHRITT_EREIGNIS.warenkorb, SCHRITT_EREIGNIS.checkout]), `NOT ${gekauft}`);
  return out;
}

/** Bedingungen der Tabelle `heatmaps` für Seite, Zeitraum, Gerät und Typ, dazu der Ausschnitt über die Sitzungen */
export function heatmapBedingungen(e: { key: string; von: string; bis: string; zone: string; geraet: HeatmapGeraet; typen: string[]; filter?: HeatmapFilter }): string[] {
  const muster = seitenMuster(e.key);
  if (!muster) throw new SeitenFunnelFehler("Die Seite hat keine gültige Adresse");
  const { view } = zerlegeSchluessel(e.key);
  const ansicht = "extract(current_url, '[?&]view=([^&#]*)')";
  return [
    e.typen.length === 1 ? `type = ${sqlText(e.typen[0])}` : `type IN (${e.typen.map(sqlText).join(", ")})`,
    `timestamp >= ${zeitpunkt(e.von, e.zone)}`,
    `timestamp < ${zeitpunkt(tagVerschieben(e.bis, 1), e.zone)}`,
    `match(current_url, ${sqlText(muster)})`,
    view ? `${ansicht} IN (${[...new Set([view, encodeURIComponent(view)])].map(sqlText).join(", ")})` : `${ansicht} = ''`,
    e.geraet === "handy" ? `viewport_width * scale_factor <= ${HEATMAP_HANDY_BIS}` : `viewport_width * scale_factor > ${HEATMAP_HANDY_BIS}`,
    "viewport_width > 0",
    ...sitzungsBedingungen(e),
  ];
}

const wo = (b: string[]): string => b.map((x, i) => `${i ? "    AND " : "WHERE "}${x}`).join("\n");
type Eingabe = Parameters<typeof heatmapBedingungen>[0];

/** Stellen mit ihrer Anzahl, heißeste zuerst. Der Ursprung (0, 0) ist Rauschen und fällt weg (wie bei PostHog). */
export function abfrageHeatmapPunkte(e: Omit<Eingabe, "typen"> & { art: Exclude<HeatmapArt, "scroll"> }, anzahl = HEATMAP_MAX_PUNKTE): string {
  return [
    "SELECT",
    "    pointer_target_fixed AS fixiert,",
    "    round(x / viewport_width, 2) AS rx,",
    "    y * scale_factor AS py,",
    "    count() AS anzahl",
    "FROM heatmaps",
    wo([...heatmapBedingungen({ ...e, typen: [HEATMAP_TYP[e.art]] }), "NOT (x = 0 AND y = 0)"]),
    "GROUP BY fixiert, rx, py",
    "ORDER BY anzahl DESC, py ASC, rx ASC",
    `LIMIT ${Math.max(1, Math.min(50_000, Math.floor(anzahl) + 1))}`,
  ].join("\n");
}

/** Summen: Ereignisse auf der Seite und auf fixierten Elementen, Sitzungen, Median der Fenstermaße */
export function abfrageHeatmapSumme(e: Omit<Eingabe, "typen"> & { art: HeatmapArt }): string {
  return [
    "SELECT",
    "    countIf(NOT pointer_target_fixed) AS anzahl,",
    "    countIf(pointer_target_fixed) AS fixiert,",
    "    uniq(session_id) AS sitzungen,",
    "    round(quantile(0.5)(viewport_height * scale_factor)) AS fenster_hoehe,",
    "    round(quantile(0.5)(viewport_width * scale_factor)) AS fenster_breite",
    "FROM heatmaps",
    wo([...heatmapBedingungen({ ...e, typen: [HEATMAP_TYP[e.art]] }), ...(e.art === "scroll" ? [] : ["NOT (x = 0 AND y = 0)"])]),
    "LIMIT 1",
  ].join("\n");
}

/**
 * Ereignisse je Bildschirm und Typ: die Tiefe jedes Ereignisses geteilt durch die Fensterhöhe desselben Ereignisses
 * (beide in denselben Einheiten gespeichert). Bildschirm 1 ist der erste. Ohne fixierte Elemente.
 */
export function abfrageHeatmapJeBildschirm(e: Omit<Eingabe, "typen"> & { arten: readonly Exclude<HeatmapArt, "scroll">[] }): string {
  return [
    "SELECT",
    "    type AS typ,",
    "    toInt(floor(y / viewport_height)) + 1 AS bildschirm,",
    "    count() AS anzahl",
    "FROM heatmaps",
    wo([...heatmapBedingungen({ ...e, typen: e.arten.map((a) => HEATMAP_TYP[a]) }), "NOT (x = 0 AND y = 0)", "NOT pointer_target_fixed", "viewport_height > 0"]),
    "GROUP BY typ, bildschirm",
    "ORDER BY bildschirm ASC, typ ASC",
    "LIMIT 2000",
  ].join("\n");
}

/** Scrolltiefe: je Sitzung die größte Tiefe des unteren Fensterrands, in Schritten von 100 CSS-Pixeln */
export function abfrageHeatmapScroll(e: Omit<Eingabe, "typen">): string {
  return [
    "SELECT",
    "    intDiv(t, 100) * 100 AS tiefe,",
    "    count() AS sitzungen",
    "FROM (",
    "    SELECT session_id, max((y + viewport_height) * scale_factor) AS t",
    "    FROM heatmaps",
    wo(heatmapBedingungen({ ...e, typen: [HEATMAP_TYP.scroll] }))
      .split("\n")
      .map((z) => `    ${z}`)
      .join("\n"),
    "    GROUP BY session_id",
    ")",
    "GROUP BY tiefe",
    "ORDER BY tiefe ASC",
    "LIMIT 2000",
  ].join("\n");
}

// ─────────────────────────────── Umrechnung (rein, getestet) ───────────────────────────────

/** Zeilen der Punkte-Abfrage in Punkte teilen: Seite und fixierte Elemente, heißeste zuerst, x auf 0 bis 1 begrenzt */
export function heatmapPunkte(zeilen: Record<string, unknown>[], grenze = HEATMAP_MAX_PUNKTE): { punkte: HeatmapPunkt[]; fixiert: HeatmapPunkt[]; max: number; gekuerzt: boolean } {
  const punkte: HeatmapPunkt[] = [];
  const fixiert: HeatmapPunkt[] = [];
  let max = 0;
  const gelesen = zeilen.slice(0, grenze);
  for (const z of gelesen) {
    const x = zahl(z.rx);
    const y = zahl(z.py);
    const anzahl = zahl(z.anzahl);
    if (x === null || y === null || anzahl === null || anzahl <= 0 || y < 0) continue;
    const p = { x: Math.max(0, Math.min(1, x)), y: Math.round(y), anzahl: Math.round(anzahl) };
    (wahr(z.fixiert) ? fixiert : punkte).push(p);
    if (p.anzahl > max) max = p.anzahl;
  }
  const ordnung = (a: HeatmapPunkt, b: HeatmapPunkt) => b.anzahl - a.anzahl || a.y - b.y || a.x - b.x;
  return { punkte: punkte.sort(ordnung), fixiert: fixiert.sort(ordnung), max, gekuerzt: zeilen.length > grenze };
}

/** Ereignisse je Bildschirm eines Typs mit Anteil an allen Ereignissen dieses Typs, lückenlos ab Bildschirm 1 */
export function heatmapJeBildschirm(zeilen: Record<string, unknown>[], typ: string): HeatmapAnsicht["jeBildschirm"] {
  const m = new Map<number, number>();
  for (const z of zeilen) {
    const b = zahl(z.bildschirm);
    const n = zahl(z.anzahl);
    if (String(z.typ) !== typ || b === null || n === null || b < 1 || n <= 0) continue;
    m.set(Math.round(b), (m.get(Math.round(b)) ?? 0) + Math.round(n));
  }
  const summe = [...m.values()].reduce((s, n) => s + n, 0);
  const ende = Math.max(0, ...m.keys());
  return Array.from({ length: ende }, (_, i) => ({ bildschirm: i + 1, anzahl: m.get(i + 1) ?? 0, anteil: summe > 0 ? (m.get(i + 1) ?? 0) / summe : 0 }));
}

/** Scrolltiefe: Anteil der Sitzungen, deren unterer Fensterrand mindestens so tief kam */
export function heatmapScroll(zeilen: Record<string, unknown>[]): HeatmapAnsicht["scroll"] {
  const stufen = zeilen
    .map((z) => ({ tiefe: zahl(z.tiefe), sitzungen: zahl(z.sitzungen) }))
    .filter((z): z is { tiefe: number; sitzungen: number } => z.tiefe !== null && z.sitzungen !== null && z.sitzungen > 0 && z.tiefe >= 0)
    .sort((a, b) => a.tiefe - b.tiefe);
  const gesamt = stufen.reduce((s, z) => s + z.sitzungen, 0);
  let darunter = 0;
  return stufen.map((z) => {
    const bisHier = gesamt - darunter;
    darunter += z.sitzungen;
    return { tiefe: z.tiefe, sitzungen: bisHier, anteil: gesamt > 0 ? bisHier / gesamt : 0 };
  });
}

// ─────────────────────────────── Laden ───────────────────────────────

export interface HeatmapOptionen {
  fetch?: typeof fetch;
  client?: PosthogClient;
}

function zeitraum(abfrage: { von?: string; bis?: string }, zone: string): { von: string; bis: string } {
  const bis = abfrage.bis ?? heuteIn(zone);
  const von = abfrage.von ?? tagVerschieben(bis, -6);
  if (!istGueltigerTag(von) || !istGueltigerTag(bis)) throw new SeitenFunnelFehler("von und bis im Format JJJJ-MM-TT angeben");
  if (von > bis) throw new SeitenFunnelFehler("von liegt nach bis");
  if (tageZwischen(von, bis).length > MAX_HEATMAP_TAGE) throw new SeitenFunnelFehler(`Höchstens ${MAX_HEATMAP_TAGE} Tage auf einmal`);
  return { von, bis };
}

async function seiteDesKunden(clientId: string, key: string) {
  const [zeile, bild] = await Promise.all([
    prisma.seitenFunnelTag.findFirst({ where: { clientId, zielseite: key, zielseiteUrl: { not: null } }, select: { zielseiteUrl: true }, orderBy: { tag: "desc" } }),
    prisma.boardBild.findFirst({ where: { clientId, name: screenshotName(key) }, select: { id: true }, orderBy: { createdAt: "desc" } }),
  ]);
  return seitenIdentitaet(key, { url: zeile?.zielseiteUrl ?? null, bild: bild ? bildUrlFuer(clientId, bild.id) : null });
}

/** Heatmap einer Zielseite live aus PostHog */
export async function ladeHeatmap(clientId: string, abfrage: HeatmapAbfrage, opt: HeatmapOptionen = {}): Promise<HeatmapAnsicht> {
  const creds = await getPosthogCredentials(clientId);
  if (!creds) throw new SeitenFunnelFehler("PostHog ist für diesen Kunden nicht verbunden", 400);
  const zone = creds.zeitzone;
  const { von, bis } = zeitraum(abfrage, zone);
  const geraet: HeatmapGeraet = abfrage.geraet ?? "handy";
  const art: HeatmapArt = abfrage.art ?? "klick";
  const key = abfrage.seite;
  if (!seitenMuster(key)) throw new SeitenFunnelFehler("Die Seite hat keine gültige Adresse");
  const pc = opt.client ?? posthogClientAus(creds, opt.fetch);
  const filter: HeatmapFilter = { kennung: abfrage.kennung ?? null, traffic: abfrage.traffic ?? "alle", ergebnis: abfrage.ergebnis ?? "alle" };
  const gefiltert = heatmapFilterAktiv(filter);
  const e = { key, von, bis, zone, geraet, ...(gefiltert ? { filter } : {}) };
  const seite = await seiteDesKunden(clientId, key);
  const name = `zovany: Seiten-Analyse Heatmap ${HEATMAP_ART_LABEL[art]}`;

  const summeAbfrage = abfrageHeatmapSumme({ ...e, art });
  let hogql: string;
  let punkte: ReturnType<typeof heatmapPunkte> = { punkte: [], fixiert: [], max: 0, gekuerzt: false };
  let jeBildschirm: HeatmapAnsicht["jeBildschirm"] = [];
  let scroll: HeatmapAnsicht["scroll"] = [];
  let summe: Record<string, unknown> = {};
  if (art === "scroll") {
    hogql = abfrageHeatmapScroll(e);
    const [s, t] = await Promise.all([pc.hogql(summeAbfrage, `${name}, Summe`), pc.hogql(hogql, name)]);
    summe = s.objekte[0] ?? {};
    scroll = heatmapScroll(t.objekte);
  } else {
    hogql = abfrageHeatmapPunkte({ ...e, art });
    const [s, p, b] = await Promise.all([pc.hogql(summeAbfrage, `${name}, Summe`), pc.hogql(hogql, name), pc.hogql(abfrageHeatmapJeBildschirm({ ...e, arten: [art] }), `${name}, je Bildschirm`)]);
    summe = s.objekte[0] ?? {};
    punkte = heatmapPunkte(p.objekte);
    jeBildschirm = heatmapJeBildschirm(b.objekte, HEATMAP_TYP[art]);
  }
  const anzahl = Math.max(0, zahl(summe.anzahl) ?? 0);
  const anzahlFixiert = Math.max(0, zahl(summe.fixiert) ?? 0);
  const sitzungen = Math.max(0, zahl(summe.sitzungen) ?? 0);
  const fensterHoehe = zahl(summe.fenster_hoehe);
  const fensterBreite = zahl(summe.fenster_breite);
  const verbindung = { host: POSTHOG_HOST[creds.region], projekt: creds.projektId };
  const posthog = heatmapLink(verbindung, seite.url ?? funnelUrl(`https://${key}`));
  const basis = art === "scroll" ? sitzungen : anzahl + anzahlFixiert;
  return {
    seite,
    zeitraum: { von, bis, zeitzone: zone },
    geraet,
    art,
    ...(gefiltert ? { filter: { kennung: filter.kennung ?? null, traffic: filter.traffic ?? "alle", ergebnis: filter.ergebnis ?? "alle" } } : {}),
    punkte: punkte.punkte,
    fixiert: punkte.fixiert,
    anzahl: art === "scroll" ? 0 : anzahl,
    anzahlFixiert: art === "scroll" ? 0 : anzahlFixiert,
    max: punkte.max,
    sitzungen,
    gekuerzt: punkte.gekuerzt,
    belastbar: basis >= HEATMAP_BELASTBAR_AB,
    fensterHoehe: fensterHoehe !== null && fensterHoehe > 0 ? Math.round(fensterHoehe) : null,
    fensterBreite: fensterBreite !== null && fensterBreite > 0 ? Math.round(fensterBreite) : null,
    jeBildschirm,
    scroll,
    posthog,
    quelle: {
      system: "posthog",
      ereignisse: ["heatmaps"],
      regel: `Live aus der PostHog-Tabelle heatmaps, Typ ${HEATMAP_TYP[art]}. Gezählt wird jede Adresse der Zielseite (Host mit oder ohne www, Pfad, nur der Parameter view; UTM, fbclid und variant zählen mit). ${geraet === "handy" ? `Handy: Fensterbreite bis ${HEATMAP_HANDY_BIS} Pixel.` : `Desktop: Fensterbreite über ${HEATMAP_HANDY_BIS} Pixel.`} Höhe einer Stelle in CSS-Pixeln ab Seitenanfang (y mal scale_factor), waagerecht als Anteil der Fensterbreite (x geteilt durch viewport_width, auf zwei Stellen). Der Ursprung (0, 0) fällt weg. Fixierte Elemente stehen getrennt, ihre Höhe zählt ab dem oberen Fensterrand. ${art === "scroll" ? "Scrolltiefe: je Sitzung die größte Tiefe des unteren Fensterrands, in Schritten von 100 Pixeln; der Anteil zählt die Sitzungen, die mindestens so tief kamen." : `Je Bildschirm: Tiefe des Ereignisses geteilt durch seine Fensterhöhe. Geliefert werden höchstens ${HEATMAP_MAX_PUNKTE} Stellen, heißeste zuerst.`} Unter ${HEATMAP_BELASTBAR_AB} ${art === "scroll" ? "Sitzungen" : "Ereignissen"} nur Richtung. Ausschnitt: Zielseite ${key}${filterSatz(filter)}.`,
      basis: { sitzungen, ereignisse: art === "scroll" ? null : anzahl + anzahlFixiert },
      stand: null,
      links: posthog ? [{ label: "Heatmap in PostHog", url: posthog }] : [],
      hogql,
    },
  };
}

/** Der Ausschnitt in Worten, für die Zählregel */
export function filterSatz(f: HeatmapFilter | undefined): string {
  if (!heatmapFilterAktiv(f) || !f) return "";
  const teile = [
    f.kennung ? `Kennung ${f.kennung}` : f.traffic === "anzeigen" ? "nur Sitzungen mit utm_content" : f.traffic === "ohne" ? "nur Sitzungen ohne utm_content" : null,
    (f.ergebnis ?? "alle") !== "alle" ? `Ergebnis ${ERGEBNIS_LABEL[f.ergebnis ?? "alle"]} (Kauf über $session_id am order_completed, sonst die letzte Sitzung derselben distinct_id vor dem Kauf; nur mit Cookie-Zustimmung zuordenbar)` : null,
  ].filter(Boolean);
  return `, ${teile.join(", ")}`;
}

export interface HeatmapTabelle {
  seite: string;
  zeitraum: { von: string; bis: string; zeitzone: string };
  geraet: HeatmapGeraet;
  /** Ausschnitt über die Sitzungen, fehlt ohne Filter */
  filter?: HeatmapFilter;
  /** je Bildschirm die Ereignisse je Klick-Art */
  zeilen: { bildschirm: number; klick: number; rage: number; tot: number }[];
  summe: { klick: number; rage: number; tot: number };
  posthog: string | null;
  hogql: string;
}

/** Tabelle für Agenten: Tiefe in Bildschirmen gegen Klicks, Rage-Klicks und tote Klicks (eine Abfrage) */
export async function ladeHeatmapTabelle(clientId: string, abfrage: Pick<HeatmapAbfrage, "seite" | "von" | "bis" | "geraet" | "kennung" | "traffic" | "ergebnis">, opt: HeatmapOptionen = {}): Promise<HeatmapTabelle> {
  const creds = await getPosthogCredentials(clientId);
  if (!creds) throw new SeitenFunnelFehler("PostHog ist für diesen Kunden nicht verbunden", 400);
  const zone = creds.zeitzone;
  const { von, bis } = zeitraum(abfrage, zone);
  const geraet: HeatmapGeraet = abfrage.geraet ?? "handy";
  if (!seitenMuster(abfrage.seite)) throw new SeitenFunnelFehler("Die Seite hat keine gültige Adresse");
  const pc = opt.client ?? posthogClientAus(creds, opt.fetch);
  const filter: HeatmapFilter = { kennung: abfrage.kennung ?? null, traffic: abfrage.traffic ?? "alle", ergebnis: abfrage.ergebnis ?? "alle" };
  const gefiltert = heatmapFilterAktiv(filter);
  const hogql = abfrageHeatmapJeBildschirm({ key: abfrage.seite, von, bis, zone, geraet, arten: TABELLEN_ARTEN, ...(gefiltert ? { filter } : {}) });
  const r = await pc.hogql(hogql, "zovany: Seiten-Analyse Heatmap, Tiefe gegen Klicks");
  const je = Object.fromEntries(TABELLEN_ARTEN.map((a) => [a, heatmapJeBildschirm(r.objekte, HEATMAP_TYP[a])])) as Record<(typeof TABELLEN_ARTEN)[number], HeatmapAnsicht["jeBildschirm"]>;
  const ende = Math.max(0, ...TABELLEN_ARTEN.map((a) => je[a].length));
  const wert = (a: (typeof TABELLEN_ARTEN)[number], i: number) => je[a][i]?.anzahl ?? 0;
  const zeilen = Array.from({ length: ende }, (_, i) => ({ bildschirm: i + 1, klick: wert("klick", i), rage: wert("rage", i), tot: wert("tot", i) }));
  const seite = seitenIdentitaet(abfrage.seite);
  return {
    seite: abfrage.seite,
    zeitraum: { von, bis, zeitzone: zone },
    geraet,
    ...(gefiltert ? { filter } : {}),
    zeilen,
    summe: { klick: zeilen.reduce((n, z) => n + z.klick, 0), rage: zeilen.reduce((n, z) => n + z.rage, 0), tot: zeilen.reduce((n, z) => n + z.tot, 0) },
    posthog: heatmapLink({ host: POSTHOG_HOST[creds.region], projekt: creds.projektId }, seite.url),
    hogql,
  };
}
