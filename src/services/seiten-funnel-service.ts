/**
 * SEITEN-FUNNEL · was die Besucher je Anzeige auf der Seite tun, aus PostHog (nur lesend).
 *
 * Gleiche Zählweise wie das ursprüngliche Python-Skript, damit Report, Skript und
 * Zovany dieselben Zahlen zeigen:
 *  · Besuch: Sitzung mit `$pageview`, zugeordnet über die UTM der Einstiegsseite (`$entry_utm_*` der sessions-Tabelle).
 *  · Ein Schritt zählt, wenn sein Ereignis in derselben Sitzung nach dem ersten Seitenaufruf liegt. Der Kauf kommt über
 *    `$session_id` am `order_completed` (Shopify Custom Pixel, `_ph_sid`); nur ohne `$session_id` gilt als Rückfall die
 *    letzte Sitzung derselben distinct_id vor dem Kauf.
 *  · Absprung: genau ein Seitenaufruf. Scrolltiefe: `$prev_pageview_max_scroll_percentage` am `$pageleave` des ersten
 *    Seitenaufrufs. Ohne Zustimmung: `$cookieless_mode` an einem Ereignis der Sitzung.
 *  · Sitzungen, die auf localhost, 127.0.0.1 oder einer Shopify-Vorschau einsteigen, sind Tests und zählen nicht.
 *  · Jeder Schritt gilt erst ab dem Tag NACH seinem ersten Ereignis im Projekt als gemessen (Suche 30 Tage zurück, in
 *    der Zeitzone der Verbindung). Am Tag des ersten Ereignisses und davor ist er null: der angebrochene Tag stünde
 *    sonst ganz im Nenner.
 *  · Quoten rechnen nur über Sitzungen, deren Einstiegsseite einen Kaufknopf hat (`hatKaufknopf`): ein `$pageview` der
 *    Seite trägt `kauf_knopf_oben`, oder auf ihr kam ein Kaufschritt-Ereignis vor, oder ihr Pfad enthält `/products/`.
 *    Gespeichert je Tag und Seite in `SeitenFaktTag` (Art `kaufknopf_seite`), geschrieben vom Seiten-Funnel-Import.
 *
 * Import (je Kunde und Tag, idempotent): HogQL-Abfragen `abfrageSchritteGemessen`, `abfrageSitzungen`,
 * `abfrageKaeufeOhneSitzung`, `abfrageKaufknopfSeiten`. Zovany summiert je (Tag, Kennung, Kampagne, Quelle, Zielseite) in `SeitenFunnelTag` und
 * hält den Lauf in `SeitenFunnelImport` fest. Ein zweiter Import desselben Tages ersetzt dessen Zeilen vollständig.
 *
 * Ansicht (`ladeSeitenFunnel`): Kennung (utm_content) bzw. Anzeigenname auf MetaAd aufgelöst, Baum Kampagne → Ad Set →
 * Anzeige, Zielseiten, „ohne Anzeige“, Signale (Zwei-Anteile-Test) und Links in PostHog.
 * Tagesreport (`ergaenzeTagesreportSeite`): jede Anzeige, jedes Ad Set, jede Kampagne und der Tag bekommen `seite`.
 *
 * Nichts wird geschätzt: fehlt PostHog, ein Schritt oder ein Tag, ist der Wert null.
 */

import { prisma } from "@/lib/prisma";
import { getPosthogCredentials, posthogClientAus } from "@/lib/posthog-credentials";
import { POSTHOG_HOST, PosthogApiError, sqlText, type PosthogClient } from "@/lib/posthog-api";
import {
  anzeigenStatus,
  funnelLabel,
  funnelSchluessel,
  funnelUrl,
  nameBeginntMit,
  normUtm,
  statusAusMeta,
  utmContentAus,
  type MetaStatus,
} from "@/services/kampagnen-board-service";
import { istGueltigerTag, loadTagesreport, tagVerschieben, REPORT_TYPE } from "@/services/tagesreport-service";
import {
  FUNNEL_SCHRITT_LABEL,
  SCHWELLE_SITZUNGEN_JE_TAG,
  type FunnelEbene,
  type FunnelZeile,
  type PosthogVerbindungAnsicht,
  type SeitenFunnelAnsicht,
  type SeitenFunnelImportErgebnis,
  type SeitenKennzahlen,
  type SeitenSignal,
  type SeitenSignalArt,
} from "@/types/seiten-funnel";
import type { Tagesreport } from "@/types/tagesreport";

// ─────────────────────────────── Grundlagen ───────────────────────────────

export class SeitenFunnelFehler extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "SeitenFunnelFehler";
  }
}

export const MESS_SCHRITTE = ["kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout", "kauf"] as const;
export type MessSchritt = (typeof MESS_SCHRITTE)[number];
type Gemessen = Record<MessSchritt, boolean>;

/** Ereignisse der Shops je Schritt (Vertrag src/types/seiten-funnel.ts) */
export const SCHRITT_EREIGNIS: Record<MessSchritt, string> = {
  kaufblock: "buy_block_viewed",
  kaufbereich: "buy_zone_viewed",
  kaufknopf: "buy_button_clicked",
  warenkorb: "added_to_cart",
  checkout: "checkout_started",
  kauf: "order_completed",
};
const SIGNAL_ART: Record<MessSchritt, SeitenSignalArt> = {
  kaufblock: "verliert_vor_kaufblock",
  kaufbereich: "verliert_vor_kaufbereich",
  kaufknopf: "kaufknopf_schwach",
  warenkorb: "warenkorb_abbruch",
  checkout: "checkout_abbruch",
  kauf: "kauf_abbruch",
};
/** Schrittnamen der Signaltexte */
const SIGNAL_LABEL: Record<MessSchritt, string> = {
  kaufblock: "Kaufblock gesehen",
  kaufbereich: "Kaufknopf im Bild",
  kaufknopf: "Kaufknopf geklickt",
  warenkorb: "Warenkorb",
  checkout: "Checkout",
  kauf: "Kauf",
};
type VorstufeSchritt = "kaufbereich" | "kaufknopf" | "warenkorb" | "checkout" | "kauf";

/** Art der Hilfszeilen in `SeitenFaktTag`: Seiten mit Kaufknopf je Tag (Vertrag FAKT_ARTEN) */
export const ART_KAUFKNOPF_SEITE = "kaufknopf_seite";
/** Ereignisse, die nur auf einer Seite mit Kaufknopf entstehen (Rückfall vor dem Theme-Stand mit Positionen) */
export const KAUFKNOPF_EREIGNISSE = ["buy_block_viewed", "buy_zone_viewed", "buy_button_clicked"] as const;

/** Sitzungen je Abfrageseite; PostHog erlaubt bis 50 000 */
export const SEITENGROESSE = 10_000;
/** Mehr Seiten je Tag gelten als Fehler (200 000 Sitzungen an einem Tag) */
const MAX_SEITEN = 20;
/** So weit vor dem Zeitraum wird nach dem ersten Ereignis eines Schritts gesucht */
export const MESS_RUECKBLICK_TAGE = 30;
/** Längste gespeicherte Texte (UTM, Zielseite); der eindeutige Index verträgt keine beliebig langen Werte */
const TEXT_MAX = 300;
/** Längster Zeitraum der Ansicht und des manuellen Imports */
export const MAX_ANSICHT_TAGE = 400;
export const MAX_IMPORT_TAGE = 31;
/** Signale: Mindestsitzungen je Seite des Vergleichs und Schwelle des p-Werts (wie das Python-Original) */
export const SIGNAL_MIN_SITZUNGEN = 30;
export const SIGNAL_P = 0.05;

const clip = (s: string | null | undefined): string => (s ?? "").trim().slice(0, TEXT_MAX);
const zahl = (x: unknown): number | null => {
  const v = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  return Number.isFinite(v) ? v : null;
};
const text = (x: unknown): string | null => (typeof x === "string" && x.trim() !== "" ? x : null);
const alsDatum = (t: string): Date => new Date(`${t}T00:00:00.000Z`);
const tagAus = (d: Date): string => d.toISOString().slice(0, 10);

/** Tage von bis bis, beide eingeschlossen */
export function tageZwischen(von: string, bis: string): string[] {
  const out: string[] = [];
  for (let t = von; t <= bis && out.length <= MAX_ANSICHT_TAGE + 1; t = tagVerschieben(t, 1)) out.push(t);
  return out;
}

// ─────────────────────────────── Zeitzone (rein, getestet) ───────────────────────────────

function versatzMs(utcMs: number, zone: string): number {
  const teile = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(teile.find((p) => p.type === t)?.value);
  const lokal = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return lokal - Math.floor(utcMs / 1000) * 1000;
}

/** Zeitpunkt (UTC, ms) von 00:00 Uhr des Tages in der Zone, Sommerzeit berücksichtigt */
export function mitternachtUtc(tag: string, zone: string): number {
  const naiv = Date.parse(`${tag}T00:00:00Z`);
  const erst = naiv - versatzMs(naiv, zone);
  return naiv - versatzMs(erst, zone);
}

// ─────────────────────────────── HogQL-Abfragen (rein, im Wortlaut in docs/SEITEN-FUNNEL.md) ───────────────────────────────

const zeitpunkt = (tag: string, zone: string): string => `toDateTime(${sqlText(`${tag} 00:00:00`)}, ${sqlText(zone)})`;

/**
 * Seit wann kommt jeder Schritt an? Je Ereignis die Anzahl und die Sekunden vom Beginn des Fensters (30 Tage vor dem
 * ersten Tag) bis zum ersten Ereignis, gesucht bis zum Beginn des letzten Tages. Ein Schritt gilt an einem Tag als
 * gemessen, wenn sein erstes Ereignis vor dem Tag ankam: der Einbautag selbst bleibt leer, weil er nur zum Teil
 * gemessen ist.
 */
export function abfrageSchritteGemessen(von: string, bis: string, zone: string): string {
  const start = zeitpunkt(tagVerschieben(von, -MESS_RUECKBLICK_TAGE), zone);
  return [
    "SELECT",
    "    event AS ereignis,",
    "    count() AS anzahl,",
    `    dateDiff('second', ${start}, min(timestamp)) AS sekunden`,
    "FROM events",
    `WHERE event IN (${Object.values(SCHRITT_EREIGNIS).map(sqlText).join(", ")})`,
    `    AND timestamp >= ${start}`,
    `    AND timestamp < ${zeitpunkt(bis, zone)}`,
    "GROUP BY event",
    "ORDER BY ereignis ASC",
    `LIMIT ${MESS_SCHRITTE.length}`,
  ].join("\n");
}

/**
 * Seiten mit Kaufknopf an einem Tag: je Adresse die Seitenaufrufe, die `kauf_knopf_oben` tragen (Theme ab dem Stand
 * mit Positionen), und die Kaufschritt-Ereignisse auf ihr (`buy_block_viewed`, `buy_zone_viewed`,
 * `buy_button_clicked`), gruppiert nach Host, Pfad und `view` (die Teile des Zielseiten-Schlüssels). Nur Seiten mit
 * mindestens einem von beiden.
 */
export function abfrageKaufknopfSeiten(tag: string, zone: string): string {
  const kauf = KAUFKNOPF_EREIGNISSE.map(sqlText).join(", ");
  return [
    "SELECT",
    "    concat(ifNull(toString(properties.$host), ''), ifNull(toString(properties.$pathname), '')) AS seite,",
    "    extract(ifNull(toString(properties.$current_url), ''), '[?&]view=([^&#]*)') AS view,",
    "    countIf(event = '$pageview' AND properties.kauf_knopf_oben IS NOT NULL) AS mit_position,",
    `    countIf(event IN (${kauf})) AS kaufereignisse`,
    "FROM events",
    `WHERE timestamp >= ${zeitpunkt(tag, zone)}`,
    `    AND timestamp < ${zeitpunkt(tagVerschieben(tag, 1), zone)}`,
    `    AND ((event = '$pageview' AND properties.kauf_knopf_oben IS NOT NULL) OR event IN (${kauf}))`,
    "GROUP BY seite, view",
    "ORDER BY seite ASC, view ASC",
    "LIMIT 10000",
  ].join("\n");
}

/**
 * Sitzungen eines Tages (Beginn im Tag in der Zone), je Sitzung eine Zeile. Aufbau wie `sitzungen_sql` im
 * Python-Original, dazu die Sitzungs-ID für das Blättern (Keyset, OFFSET lehnt PostHog bei Personal API Keys ab).
 * Die Ereignisse einer Sitzung werden bis zum Ende des Folgetags gelesen (eine Sitzung dauert höchstens 24 Stunden).
 */
export function abfrageSitzungen(tag: string, zone: string, nach: string | null, limit = SEITENGROESSE): string {
  const start = zeitpunkt(tag, zone);
  const ende = zeitpunkt(tagVerschieben(tag, 1), zone);
  const ereignisEnde = zeitpunkt(tagVerschieben(tag, 2), zone);
  const e = SCHRITT_EREIGNIS;
  // erreicht, wenn das Ereignis in der Sitzung nach dem ersten Seitenaufruf liegt
  const schritt = (ereignis: string, alias: string) =>
    `        if(maxIf(timestamp, event = ${sqlText(ereignis)}) >= minIf(timestamp, event = '$pageview'), 1, 0) AS ${alias},`;
  return [
    "SELECT",
    "    s.session_id AS sitzung,",
    "    s.$entry_current_url AS einstieg,",
    "    s.$entry_utm_content AS utm_content,",
    "    s.$entry_utm_campaign AS utm_campaign,",
    "    s.$entry_utm_source AS utm_source,",
    "    s.$pageview_count AS seitenaufrufe,",
    "    s.$session_duration AS dauer,",
    "    e.kaufblock AS kaufblock,",
    "    e.kaufbereich AS kaufbereich,",
    "    e.kaufknopf AS kaufknopf,",
    "    e.warenkorb AS warenkorb,",
    "    e.checkout AS checkout,",
    "    e.kauf AS kauf,",
    "    e.ohne_zustimmung AS ohne_zustimmung,",
    "    if(sc.hat_scroll = 1, sc.scroll, NULL) AS scroll",
    "FROM sessions AS s",
    "INNER JOIN (",
    "    SELECT",
    "        properties.$session_id AS sid,",
    "        argMinIf(properties.$pageview_id, timestamp, event = '$pageview') AS einstieg_pv,",
    schritt(e.kaufblock, "kaufblock"),
    schritt(e.kaufbereich, "kaufbereich"),
    schritt(e.kaufknopf, "kaufknopf"),
    schritt(e.warenkorb, "warenkorb"),
    schritt(e.checkout, "checkout"),
    schritt(e.kauf, "kauf"),
    "        if(countIf(toString(properties.$cookieless_mode) IN ('true', '1')) > 0, 1, 0) AS ohne_zustimmung",
    "    FROM events",
    `    WHERE timestamp >= ${start}`,
    `        AND timestamp < ${ereignisEnde}`,
    `        AND event IN ('$pageview', ${Object.values(e).map(sqlText).join(", ")})`,
    "        AND notEmpty(ifNull(properties.$session_id, ''))",
    "    GROUP BY properties.$session_id",
    "    HAVING countIf(event = '$pageview') > 0",
    ") AS e ON e.sid = s.session_id",
    "LEFT JOIN (",
    "    SELECT",
    "        properties.$prev_pageview_id AS pv,",
    "        max(toFloat(properties.$prev_pageview_max_scroll_percentage)) AS scroll,",
    "        1 AS hat_scroll",
    "    FROM events",
    "    WHERE event = '$pageleave'",
    `        AND timestamp >= ${start}`,
    `        AND timestamp < ${ereignisEnde}`,
    "        AND notEmpty(ifNull(properties.$prev_pageview_id, ''))",
    "        AND properties.$prev_pageview_max_scroll_percentage IS NOT NULL",
    "    GROUP BY properties.$prev_pageview_id",
    ") AS sc ON sc.pv = e.einstieg_pv",
    `WHERE s.$start_timestamp >= ${start}`,
    `    AND s.$start_timestamp < ${ende}`,
    ...(nach ? [`    AND s.session_id > ${sqlText(nach)}`] : []),
    "ORDER BY s.session_id ASC",
    `LIMIT ${Math.max(1, Math.min(50_000, Math.floor(limit)))}`,
  ].join("\n");
}

/**
 * Rückfall für Käufe ohne `$session_id`: je Kauf (bis zum Ende des Folgetags) die letzte Sitzung derselben distinct_id
 * (Warenkorb-Attribut `_ph_id`) vor dem Kauf. Als Sitzung zählt eine mit Seitenaufruf im Shop außerhalb des Checkouts,
 * damit Ereignisse des Custom Pixels keine eigene Sitzung vorschieben.
 */
export function abfrageKaeufeOhneSitzung(tag: string, zone: string): string {
  const start = zeitpunkt(tag, zone);
  const ende = zeitpunkt(tagVerschieben(tag, 2), zone);
  return [
    "SELECT",
    "    k.bestellung AS bestellung,",
    "    argMaxIf(v.sid, v.beginn, v.beginn < k.zeit) AS sitzung",
    "FROM (",
    "    SELECT toString(uuid) AS bestellung, distinct_id AS person, timestamp AS zeit",
    "    FROM events",
    `    WHERE event = ${sqlText(SCHRITT_EREIGNIS.kauf)}`,
    `        AND timestamp >= ${start}`,
    `        AND timestamp < ${ende}`,
    "        AND empty(ifNull(properties.$session_id, ''))",
    ") AS k",
    "INNER JOIN (",
    "    SELECT properties.$session_id AS sid, distinct_id AS person, min(timestamp) AS beginn",
    "    FROM events",
    "    WHERE event = '$pageview'",
    `        AND timestamp >= ${start}`,
    `        AND timestamp < ${ende}`,
    "        AND notEmpty(ifNull(properties.$session_id, ''))",
    "        AND coalesce(properties.$current_url, '') NOT LIKE '%/checkouts/%'",
    "    GROUP BY properties.$session_id, distinct_id",
    ") AS v ON v.person = k.person",
    "GROUP BY k.bestellung",
    "LIMIT 10000",
  ].join("\n");
}

// ─────────────────────────────── Sitzungen zu Tageszeilen (rein, getestet) ───────────────────────────────

export interface SitzungRoh {
  sitzung: string;
  einstieg: string | null;
  utmContent: string | null;
  utmCampaign: string | null;
  utmSource: string | null;
  seitenaufrufe: number | null;
  /** Sekunden */
  dauer: number | null;
  kaufblock: boolean;
  kaufbereich: boolean;
  kaufknopf: boolean;
  warenkorb: boolean;
  checkout: boolean;
  kauf: boolean;
  ohneZustimmung: boolean;
  /** größte Scrolltiefe der Einstiegsseite in Prozent (eine Nachkommastelle), null ohne `$pageleave` */
  scroll: number | null;
}

const an = (x: unknown): boolean => (zahl(x) ?? 0) > 0 || x === true;

/** Eine Ergebniszeile von `abfrageSitzungen` lesen. */
export function sitzungAusZeile(o: Record<string, unknown>): SitzungRoh | null {
  const sitzung = text(o.sitzung);
  if (!sitzung) return null;
  const roh = zahl(o.scroll);
  const dauer = zahl(o.dauer);
  return {
    sitzung,
    einstieg: text(o.einstieg),
    utmContent: text(o.utm_content),
    utmCampaign: text(o.utm_campaign),
    utmSource: text(o.utm_source),
    seitenaufrufe: zahl(o.seitenaufrufe),
    dauer: dauer !== null && dauer >= 0 ? Math.trunc(dauer) : null,
    kaufblock: an(o.kaufblock),
    kaufbereich: an(o.kaufbereich),
    kaufknopf: an(o.kaufknopf),
    warenkorb: an(o.warenkorb),
    checkout: an(o.checkout),
    kauf: an(o.kauf),
    ohneZustimmung: an(o.ohne_zustimmung),
    // posthog-js liefert 0 bis 1; wie das Python-Original auf 0 bis 1 begrenzt, in Prozent mit einer Nachkommastelle
    scroll: roh === null ? null : Math.round(Math.max(0, Math.min(1, roh)) * 1000) / 10,
  };
}

/** Testaufrufe: Einstieg auf dem eigenen Rechner oder in einer Shopify-Vorschau */
const TEST_HOST = /^(localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1\])$|\.(localhost|test|local)$|\.shopifypreview\.com$/i;

/** Zielseite einer Sitzung, null bei Tests (localhost, 127.0.0.1, Vorschau) und ohne gültige Einstiegs-URL */
export function zielseiteFuerSitzung(einstieg: string | null): string | null {
  const k = funnelSchluessel(einstieg);
  if (!k) return null;
  const host = k.split(/[/?]/)[0];
  return TEST_HOST.test(host) ? null : k;
}

export interface TagesZeile {
  kennung: string;
  utmCampaign: string;
  utmSource: string;
  zielseite: string;
  zielseiteUrl: string | null;
  sitzungen: number;
  kaufblock: number | null;
  kaufbereich: number | null;
  kaufknopf: number | null;
  warenkorb: number | null;
  checkout: number | null;
  kauf: number | null;
  mitVorstufe: Record<VorstufeSchritt, number>;
  absprung: number;
  absprungBasis: number;
  scrollVerteilung: Record<string, number>;
  dauerVerteilung: Record<string, number>;
  ohneZustimmung: number;
}

const plus = (m: Record<string, number>, k: number) => {
  m[String(k)] = (m[String(k)] ?? 0) + 1;
};

/**
 * Sitzungen je (Kennung, Kampagne, Quelle, Zielseite) summieren. Nicht gemessene Schritte bleiben null. Sitzungen ohne
 * gültige oder mit Test-Einstiegsseite zählen nicht (`ausgeschlossen`).
 */
export function aggregiereSitzungen(sitzungen: SitzungRoh[], gemessen: Gemessen): { zeilen: TagesZeile[]; ausgeschlossen: number } {
  const m = new Map<string, TagesZeile & { urls: Map<string, number> }>();
  let ausgeschlossen = 0;
  for (const s of sitzungen) {
    const seite = zielseiteFuerSitzung(s.einstieg);
    if (!seite) {
      ausgeschlossen++;
      continue;
    }
    const g = { kennung: clip(s.utmContent), utmCampaign: clip(s.utmCampaign), utmSource: clip(s.utmSource), zielseite: clip(seite) };
    const key = JSON.stringify([g.kennung, g.utmCampaign, g.utmSource, g.zielseite]);
    let z = m.get(key);
    if (!z) {
      z = {
        ...g,
        zielseiteUrl: null,
        sitzungen: 0,
        kaufblock: gemessen.kaufblock ? 0 : null,
        kaufbereich: gemessen.kaufbereich ? 0 : null,
        kaufknopf: gemessen.kaufknopf ? 0 : null,
        warenkorb: gemessen.warenkorb ? 0 : null,
        checkout: gemessen.checkout ? 0 : null,
        kauf: gemessen.kauf ? 0 : null,
        mitVorstufe: { kaufbereich: 0, kaufknopf: 0, warenkorb: 0, checkout: 0, kauf: 0 },
        absprung: 0,
        absprungBasis: 0,
        scrollVerteilung: {},
        dauerVerteilung: {},
        ohneZustimmung: 0,
        urls: new Map(),
      };
      m.set(key, z);
    }
    z.sitzungen += 1;
    for (const schritt of MESS_SCHRITTE) {
      const wert = z[schritt];
      if (wert !== null && s[schritt]) z[schritt] = wert + 1;
    }
    if (s.kaufblock && s.kaufbereich) z.mitVorstufe.kaufbereich += 1;
    if (s.kaufbereich && s.kaufknopf) z.mitVorstufe.kaufknopf += 1;
    if (s.kaufknopf && s.warenkorb) z.mitVorstufe.warenkorb += 1;
    if (s.warenkorb && s.checkout) z.mitVorstufe.checkout += 1;
    if (s.checkout && s.kauf) z.mitVorstufe.kauf += 1;
    if (s.seitenaufrufe !== null) {
      z.absprungBasis += 1;
      if (s.seitenaufrufe === 1) z.absprung += 1;
    }
    if (s.scroll !== null) plus(z.scrollVerteilung, s.scroll);
    if (s.dauer !== null) plus(z.dauerVerteilung, s.dauer);
    if (s.ohneZustimmung) z.ohneZustimmung += 1;
    const url = funnelUrl(s.einstieg);
    if (url) z.urls.set(url, (z.urls.get(url) ?? 0) + 1);
  }
  return { zeilen: [...m.values()].map(({ urls, ...z }) => ({ ...z, zielseiteUrl: haeufigster(urls) })), ausgeschlossen };
}

function haeufigster(m: Map<string, number>): string | null {
  let best: string | null = null;
  let n = -1;
  for (const [k, v] of m) if (k && (v > n || (v === n && best !== null && k < best))) [best, n] = [k, v];
  return best;
}

// ─────────────────────────────── Import ───────────────────────────────

export interface ImportOptionen {
  fetch?: typeof fetch;
  seitenGroesse?: number;
  /** fertiger Client (Tests) */
  client?: PosthogClient;
}

const EREIGNIS_SCHRITT = new Map<string, MessSchritt>(MESS_SCHRITTE.map((s) => [SCHRITT_EREIGNIS[s], s]));

/**
 * Welche Schritte an einem Tag gemessen sind (Ergebnis von `abfrageSchritteGemessen`, eine Zeile je Ereignis): ein
 * Schritt ab dem Tag NACH seinem ersten Ereignis. Am Tag des ersten Ereignisses und davor ist er nicht gemessen, ohne
 * Ereignis im Fenster nie.
 */
export function gemessenJeTag(zeilen: Record<string, unknown>[] | undefined, von: string, tage: string[], zone: string): Map<string, Gemessen> {
  const fensterStart = mitternachtUtc(tagVerschieben(von, -MESS_RUECKBLICK_TAGE), zone);
  const erstes = new Map<MessSchritt, number>();
  for (const z of zeilen ?? []) {
    const schritt = EREIGNIS_SCHRITT.get(text(z.ereignis) ?? "");
    const anzahl = zahl(z.anzahl) ?? 0;
    const sek = zahl(z.sekunden);
    if (schritt && anzahl > 0 && sek !== null && sek >= 0) erstes.set(schritt, fensterStart + sek * 1000);
  }
  const out = new Map<string, Gemessen>();
  for (const t of tage) {
    const beginn = mitternachtUtc(t, zone);
    out.set(t, Object.fromEntries(MESS_SCHRITTE.map((s) => [s, (erstes.get(s) ?? Infinity) < beginn])) as Gemessen);
  }
  return out;
}

// ─────────────────────────────── Seiten mit Kaufknopf (rein, getestet) ───────────────────────────────

export interface KaufknopfSeite {
  /** funnelSchluessel der Seite */
  seite: string;
  /** Seitenaufrufe mit `kauf_knopf_oben` */
  mitPosition: number;
  /** Kaufschritt-Ereignisse auf der Seite */
  kaufEreignisse: number;
}

/** Ergebnis von `abfrageKaufknopfSeiten` je Zielseiten-Schlüssel zusammenfassen, Test-Hosts fallen weg. */
export function kaufknopfSeitenAus(objekte: Record<string, unknown>[]): KaufknopfSeite[] {
  const m = new Map<string, KaufknopfSeite>();
  for (const o of objekte) {
    const seite = text(o.seite);
    if (!seite) continue;
    const view = text(o.view);
    const key = zielseiteFuerSitzung(`https://${seite}${view ? `?view=${view}` : ""}`);
    if (!key) continue;
    const k = clip(key);
    const e = m.get(k) ?? { seite: k, mitPosition: 0, kaufEreignisse: 0 };
    e.mitPosition += Math.max(0, zahl(o.mit_position) ?? 0);
    e.kaufEreignisse += Math.max(0, zahl(o.kaufereignisse) ?? 0);
    m.set(k, e);
  }
  return [...m.values()].filter((e) => e.mitPosition > 0 || e.kaufEreignisse > 0).sort((a, b) => a.seite.localeCompare(b.seite));
}

/**
 * Hat die Zielseite einen Kaufknopf? Ja, wenn sie im Zeitraum gemeldet wurde (`seiten`: Seitenaufruf mit
 * `kauf_knopf_oben` oder Kaufschritt-Ereignis auf ihr) oder ihr Pfad `/products/` enthält.
 */
export function hatKaufknopf(zielseite: string, seiten?: ReadonlySet<string> | null): boolean {
  if (!zielseite) return false;
  return !!seiten?.has(zielseite) || /\/products\//.test(zielseite.split("?")[0]);
}

/** Gemeldete Seiten mit Kaufknopf im Zeitraum (beide Tage eingeschlossen), aus `SeitenFaktTag` */
export async function ladeKaufknopfSeiten(clientId: string, von: string, bis: string): Promise<Set<string>> {
  const rows = await prisma.seitenFaktTag.findMany({
    where: { clientId, art: ART_KAUFKNOPF_SEITE, tag: { gte: alsDatum(von), lte: alsDatum(bis) } },
    select: { zielseite: true },
    distinct: ["zielseite"],
  });
  return new Set(rows.map((r) => r.zielseite));
}

async function holeSitzungen(pc: PosthogClient, tag: string, zone: string, groesse: number): Promise<SitzungRoh[]> {
  const sitzungen: SitzungRoh[] = [];
  let nach: string | null = null;
  for (let seite = 1; seite <= MAX_SEITEN; seite++) {
    const r = await pc.hogql(abfrageSitzungen(tag, zone, nach, groesse), `zovany: Seiten-Funnel Sitzungen ${tag} (${seite})`);
    for (const o of r.objekte) {
      const s = sitzungAusZeile(o);
      if (s) sitzungen.push(s);
    }
    if (r.objekte.length < groesse) return sitzungen;
    const letzte = text(r.objekte[r.objekte.length - 1]?.sitzung);
    if (!letzte || letzte === nach) return sitzungen;
    nach = letzte;
  }
  throw new SeitenFunnelFehler(`Mehr als ${MAX_SEITEN * groesse} Sitzungen an einem Tag, Import abgebrochen`, 422);
}

/**
 * Tage importieren (je Tag idempotent). Wirft bei fehlender Verbindung oder PostHog-Fehler; die Verbindung merkt sich
 * den Fehler (ohne Schlüssel).
 */
export async function importiereSeitenFunnel(clientId: string, tageEingabe: string[], opt: ImportOptionen = {}): Promise<SeitenFunnelImportErgebnis[]> {
  const tage = [...new Set(tageEingabe)].sort();
  if (!tage.length) return [];
  if (tage.some((t) => !istGueltigerTag(t))) throw new SeitenFunnelFehler("Tag im Format JJJJ-MM-TT angeben");
  const creds = await getPosthogCredentials(clientId);
  if (!creds) throw new SeitenFunnelFehler("PostHog ist für diesen Kunden nicht verbunden", 400);
  const pc = opt.client ?? posthogClientAus(creds, opt.fetch);
  const zone = creds.zeitzone;
  const groesse = opt.seitenGroesse ?? SEITENGROESSE;
  const ergebnisse: SeitenFunnelImportErgebnis[] = [];
  try {
    const g = await pc.hogql(abfrageSchritteGemessen(tage[0], tage[tage.length - 1], zone), "zovany: Seiten-Funnel Schritte gemessen");
    const gemessen = gemessenJeTag(g.objekte, tage[0], tage, zone);
    for (const tag of tage) {
      const gm = gemessen.get(tag) as Gemessen;
      const sitzungen = await holeSitzungen(pc, tag, zone, groesse);
      if (gm.kauf) {
        const k = await pc.hogql(abfrageKaeufeOhneSitzung(tag, zone), `zovany: Seiten-Funnel Käufe ohne Sitzung ${tag}`);
        const rueckfall = new Set(k.objekte.map((o) => text(o.sitzung)).filter((x): x is string => !!x));
        for (const s of sitzungen) if (rueckfall.has(s.sitzung)) s.kauf = true;
      }
      const { zeilen, ausgeschlossen } = aggregiereSitzungen(sitzungen, gm);
      const gezaehlt = zeilen.reduce((n, z) => n + z.sitzungen, 0);
      const kaeufe = gm.kauf ? zeilen.reduce((n, z) => n + (z.kauf ?? 0), 0) : 0;
      const ks = await pc.hogql(abfrageKaufknopfSeiten(tag, zone), `zovany: Seiten-Funnel Kaufknopf-Seiten ${tag}`);
      const kaufknopfSeiten = kaufknopfSeitenAus(ks.objekte);
      const datum = alsDatum(tag);
      await prisma.$transaction([
        prisma.seitenFaktTag.deleteMany({ where: { clientId, tag: datum, art: ART_KAUFKNOPF_SEITE } }),
        prisma.seitenFaktTag.createMany({
          data: kaufknopfSeiten.map((k) => ({
            clientId,
            tag: datum,
            art: ART_KAUFKNOPF_SEITE,
            zielseite: k.seite,
            kennung: "",
            schluessel: k.seite.slice(0, 200),
            label: funnelLabel(k.seite).slice(0, TEXT_MAX),
            ereignisse: k.mitPosition + k.kaufEreignisse,
            extra: { marker: "kaufknopf_seite", mitPosition: k.mitPosition, kaufEreignisse: k.kaufEreignisse },
          })),
        }),
        prisma.seitenFunnelTag.deleteMany({ where: { clientId, tag: datum } }),
        prisma.seitenFunnelTag.createMany({ data: zeilen.map((z) => ({ clientId, tag: datum, ...z })) }),
        prisma.seitenFunnelImport.upsert({
          where: { clientId_tag: { clientId, tag: datum } },
          create: { clientId, tag: datum, zeitzone: zone, sitzungen: gezaehlt, zeilen: zeilen.length, gemessen: gm, kaeufe },
          update: { zeitzone: zone, sitzungen: gezaehlt, zeilen: zeilen.length, gemessen: gm, kaeufe, importiertAm: new Date() },
        }),
      ]);
      ergebnisse.push({ tag, sitzungen: gezaehlt, zeilen: zeilen.length, kaeufe, gemessen: gm, ausgeschlossen });
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const auth = err instanceof PosthogApiError && (err.status === 401 || err.status === 403);
    await prisma.posthogConnection
      .update({ where: { clientId }, data: { lastError: msg.slice(0, 500), ...(auth ? { status: "error" } : {}) } })
      .catch(() => {});
    throw err;
  }
  await prisma.posthogConnection.update({ where: { clientId }, data: { lastSyncAt: new Date(), lastError: null, status: "active" } }).catch(() => {});
  return ergebnisse;
}

// ─────────────────────────────── Zuordnung Kennung → Anzeige ───────────────────────────────

interface AdInfo {
  adId: string;
  name: string;
  adsetId: string;
  campaignId: string;
  status: MetaStatus;
  erstellt: number;
  utm: string;
}

export interface ZuordnungsKontext {
  ads: AdInfo[];
  jeAdId: Map<string, AdInfo>;
  jeUtm: Map<string, AdInfo[]>;
  jeName: Map<string, AdInfo[]>;
  kampagnen: Map<string, { name: string; status: MetaStatus | null }>;
  adsets: Map<string, { name: string; campaignId: string; status: MetaStatus | null }>;
  /** Kampagnen mit mindestens einer Anzeige, für den Rückfall über utm_campaign */
  kampagnenMitAnzeigen: string[];
}

export type FunnelZuordnung =
  | { art: "anzeige"; adId: string; adsetId: string; campaignId: string }
  | { art: "kampagne"; campaignId: string }
  | { art: "unzugeordnet" }
  | { art: "ohne" };

const RANG: Record<MetaStatus, number> = { live: 0, pausiert: 1, archiviert: 2 };
const schlechter = (a: MetaStatus | null, b: MetaStatus | null): MetaStatus | null => {
  if (!a) return b;
  if (!b) return a;
  return RANG[a] >= RANG[b] ? a : b;
};

/** MetaAd, MetaAdSet und MetaCampaign laden (nur Datenbank, nie Meta). */
export async function ladeKontext(clientId: string): Promise<ZuordnungsKontext> {
  const [adsDb, kampDb, setsDb] = await Promise.all([
    prisma.metaAd.findMany({
      where: { clientId },
      select: { adId: true, name: true, adsetId: true, adsetName: true, campaignId: true, campaignName: true, status: true, effectiveStatus: true, urlTags: true, linkUrl: true, createdTime: true },
    }),
    prisma.metaCampaign.findMany({ where: { clientId }, select: { campaignId: true, name: true, status: true, effectiveStatus: true } }),
    prisma.metaAdSet.findMany({ where: { clientId }, select: { adsetId: true, campaignId: true, name: true, status: true, effectiveStatus: true } }),
  ]);
  const kampagnen = new Map<string, { name: string; status: MetaStatus | null }>();
  for (const a of adsDb) if (!kampagnen.has(a.campaignId)) kampagnen.set(a.campaignId, { name: a.campaignName, status: null });
  for (const k of kampDb) kampagnen.set(k.campaignId, { name: k.name, status: statusAusMeta(k.effectiveStatus, k.status) });
  const adsets = new Map<string, { name: string; campaignId: string; status: MetaStatus | null }>();
  for (const a of adsDb) if (!adsets.has(a.adsetId)) adsets.set(a.adsetId, { name: a.adsetName, campaignId: a.campaignId, status: null });
  for (const s of setsDb) adsets.set(s.adsetId, { name: s.name, campaignId: s.campaignId, status: statusAusMeta(s.effectiveStatus, s.status) });
  const ads: AdInfo[] = adsDb.map((a) => ({
    adId: a.adId,
    name: a.name,
    adsetId: a.adsetId,
    campaignId: a.campaignId,
    status: anzeigenStatus(a, schlechter(adsets.get(a.adsetId)?.status ?? null, kampagnen.get(a.campaignId)?.status ?? null)),
    erstellt: a.createdTime ? a.createdTime.getTime() : Number.MAX_SAFE_INTEGER,
    utm: normUtm(utmContentAus(a.urlTags, a.linkUrl, a)),
  }));
  const jeUtm = new Map<string, AdInfo[]>();
  const jeName = new Map<string, AdInfo[]>();
  const jeAdId = new Map<string, AdInfo>();
  for (const a of ads) {
    jeAdId.set(a.adId, a);
    if (a.utm) jeUtm.set(a.utm, [...(jeUtm.get(a.utm) ?? []), a]);
    const n = normUtm(a.name);
    if (n) jeName.set(n, [...(jeName.get(n) ?? []), a]);
  }
  return { ads, jeAdId, jeUtm, jeName, kampagnen, adsets, kampagnenMitAnzeigen: [...new Set(ads.map((a) => a.campaignId))] };
}

/** Wie das Board und das Python-Original: live vor pausiert vor archiviert, dann die zuerst angelegte */
const ersteAnzeige = (liste: AdInfo[]): AdInfo | null =>
  liste.length ? [...liste].sort((a, b) => RANG[a.status] - RANG[b.status] || a.erstellt - b.erstellt)[0] : null;

/** Nur Buchstaben und Ziffern, klein (wie `_norm_name` im Python-Original) */
const alnum = (s: string | null | undefined): string => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Rückfall über utm_campaign wie `_kampagne_zu` im Python-Original: gleicher Name, Name endet auf den Wert, Name enthält
 * den Wert (nur Buchstaben und Ziffern). Die erste Stufe mit genau einer Kampagne gilt; hat sie mehrere, bleibt es offen.
 */
export function kampagneZu(k: ZuordnungsKontext, utmCampaign: string | null | undefined): string | null {
  const w = alnum(utmCampaign);
  if (!w) return null;
  for (const passt of [(n: string) => n === w, (n: string) => n.endsWith(w), (n: string) => n.includes(w)]) {
    const treffer = k.kampagnenMitAnzeigen.filter((id) => passt(alnum(k.kampagnen.get(id)?.name)));
    if (treffer.length === 1) return treffer[0];
    if (treffer.length) return null;
  }
  return null;
}

/**
 * Kennung (utm_content) einer Sitzung auf die Anzeige auflösen, Reihenfolge wie Board und Python-Original:
 *  1 utm_content der Anzeige (url_tags oder Ziel-URL, `{{ad.name}}` und `{{ad.id}}` aufgelöst), ohne Groß/Klein
 *  2 Anzeigenname gleich der Kennung (Alpenquell `utm_content={{ad.name}}`, falls die url_tags fehlen)
 *  3 Anzeigenname beginnt mit der Kennung („HE-02 · …“)
 * Mehrere Treffer: live vor pausiert vor archiviert, dann die zuerst angelegte. Ohne Treffer ordnet utm_campaign
 * wenigstens die Kampagne zu.
 */
export function ordneZu(k: ZuordnungsKontext, kennung: string, utmCampaign: string): FunnelZuordnung {
  const roh = kennung.trim();
  if (!roh) return { art: "ohne" };
  const n = normUtm(roh);
  const ad =
    ersteAnzeige(k.jeUtm.get(n) ?? []) ??
    ersteAnzeige(k.jeName.get(n) ?? []) ??
    ersteAnzeige(k.ads.filter((a) => nameBeginntMit(a.name, roh))) ??
    k.jeAdId.get(roh) ??
    null;
  if (ad) return { art: "anzeige", adId: ad.adId, adsetId: ad.adsetId, campaignId: ad.campaignId };
  const kamp = kampagneZu(k, utmCampaign);
  return kamp ? { art: "kampagne", campaignId: kamp } : { art: "unzugeordnet" };
}

// ─────────────────────────────── Summen und Kennzahlen (rein, getestet) ───────────────────────────────

export interface Akku {
  sitzungen: number;
  /** Sitzungen, deren Einstiegsseite einen Kaufknopf hat */
  mitKaufknopf: number;
  /** Sitzungen mit dem Schritt über alle Einstiegsseiten, an Tagen, an denen er gemessen wurde (Anzeige `schritte`) */
  alle: Record<MessSchritt, number>;
  /** Zähler der Quote: Sitzungen mit dem Schritt, Einstieg auf einer Seite mit Kaufknopf, Tage mit Messung */
  wert: Record<MessSchritt, number>;
  /** Nenner der Quote: Sitzungen mit Einstieg auf einer Seite mit Kaufknopf an den Tagen, an denen der Schritt gemessen wurde */
  basis: Record<MessSchritt, number>;
  gemessen: Set<MessSchritt>;
  absprung: number;
  absprungBasis: number;
  scroll: Map<number, number>;
  dauer: Map<number, number>;
  ohneZustimmung: number;
  kennungen: Map<string, number>;
  zielseiten: Map<string, number>;
  zielUrls: Map<string, string>;
}

export function neuerAkku(gemessen?: Partial<Gemessen> | null): Akku {
  const null5 = () => ({ kaufblock: 0, kaufbereich: 0, kaufknopf: 0, warenkorb: 0, checkout: 0, kauf: 0 });
  const a: Akku = {
    sitzungen: 0,
    mitKaufknopf: 0,
    alle: null5(),
    wert: null5(),
    basis: null5(),
    gemessen: new Set(),
    absprung: 0,
    absprungBasis: 0,
    scroll: new Map(),
    dauer: new Map(),
    ohneZustimmung: 0,
    kennungen: new Map(),
    zielseiten: new Map(),
    zielUrls: new Map(),
  };
  if (gemessen) for (const s of MESS_SCHRITTE) if (gemessen[s]) a.gemessen.add(s);
  return a;
}

const addMap = <K>(ziel: Map<K, number>, k: K, n: number) => ziel.set(k, (ziel.get(k) ?? 0) + n);

export interface GespeicherteZeile {
  tag: string;
  kennung: string;
  utmCampaign: string;
  utmSource: string;
  zielseite: string;
  zielseiteUrl: string | null;
  sitzungen: number;
  /** fehlt in Zeilen von vor dem 29.09.2026: nicht gemessen */
  kaufblock?: number | null;
  kaufbereich: number | null;
  kaufknopf: number | null;
  warenkorb: number | null;
  checkout: number | null;
  kauf: number | null;
  absprung: number;
  absprungBasis: number;
  scrollVerteilung: unknown;
  dauerVerteilung: unknown;
  ohneZustimmung: number;
}

function verteilung(j: unknown): [number, number][] {
  const o = j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : {};
  return Object.entries(o)
    .map(([k, v]) => [Number(k), zahl(v) ?? 0] as [number, number])
    .filter(([k, v]) => Number.isFinite(k) && v > 0);
}

/**
 * Eine gespeicherte Tageszeile in den Akku zählen. `seiten` sind die im Zeitraum gemeldeten Seiten mit Kaufknopf
 * (`ladeKaufknopfSeiten`); nur Zeilen, deren Zielseite einen Kaufknopf hat, zählen in Zähler und Nenner der Quote.
 */
export function addiere(a: Akku, z: GespeicherteZeile, seiten?: ReadonlySet<string> | null): void {
  a.sitzungen += z.sitzungen;
  const kk = hatKaufknopf(z.zielseite, seiten);
  if (kk) a.mitKaufknopf += z.sitzungen;
  for (const s of MESS_SCHRITTE) {
    const w = z[s];
    if (w === null || w === undefined) continue;
    a.gemessen.add(s);
    a.alle[s] += w;
    if (!kk) continue;
    a.wert[s] += w;
    a.basis[s] += z.sitzungen;
  }
  a.absprung += z.absprung;
  a.absprungBasis += z.absprungBasis;
  for (const [k, v] of verteilung(z.scrollVerteilung)) addMap(a.scroll, k, v);
  for (const [k, v] of verteilung(z.dauerVerteilung)) addMap(a.dauer, k, v);
  a.ohneZustimmung += z.ohneZustimmung;
  if (z.kennung) addMap(a.kennungen, z.kennung, z.sitzungen);
  if (z.zielseite) {
    addMap(a.zielseiten, z.zielseite, z.sitzungen);
    if (z.zielseiteUrl && !a.zielUrls.has(z.zielseite)) a.zielUrls.set(z.zielseite, z.zielseiteUrl);
  }
}

/** Zähler von a ohne b (Vergleichsgruppe „der Rest“ für die Signale; nur Sitzungen und Schritte) */
export function ohne(a: Akku, b: Akku): Akku {
  const r = neuerAkku();
  r.sitzungen = a.sitzungen - b.sitzungen;
  r.mitKaufknopf = a.mitKaufknopf - b.mitKaufknopf;
  for (const s of MESS_SCHRITTE) {
    r.alle[s] = a.alle[s] - b.alle[s];
    r.wert[s] = a.wert[s] - b.wert[s];
    r.basis[s] = a.basis[s] - b.basis[s];
  }
  r.gemessen = new Set(a.gemessen);
  return r;
}

/** Median einer Verteilung (Wert → Anzahl); bei gerader Anzahl das Mittel der beiden mittleren Werte. */
export function median(m: Map<number, number>): number | null {
  const werte = [...m.entries()].filter(([, n]) => n > 0).sort((x, y) => x[0] - y[0]);
  const gesamt = werte.reduce((s, [, n]) => s + n, 0);
  if (!gesamt) return null;
  const bei = (pos: number): number => {
    let kum = 0;
    for (const [w, n] of werte) {
      kum += n;
      if (kum >= pos) return w;
    }
    return werte[werte.length - 1][0];
  };
  const wert = gesamt % 2 === 1 ? bei((gesamt + 1) / 2) : (bei(gesamt / 2) + bei(gesamt / 2 + 1)) / 2;
  // auf eine Nachkommastelle, sonst bleibt Gleitkomma-Rest stehen (12,600000000000001 %)
  return Math.round(wert * 10) / 10;
}

export function kennzahlen(a: Akku): SeitenKennzahlen {
  const schritt = (s: MessSchritt): number | null => (a.gemessen.has(s) ? a.alle[s] : null);
  const quote = (s: MessSchritt): number | null => (a.gemessen.has(s) && a.basis[s] > 0 ? a.wert[s] / a.basis[s] : null);
  return {
    sitzungen: a.sitzungen,
    besucheMitKaufknopf: a.mitKaufknopf,
    schritte: {
      besuch: a.sitzungen,
      kaufblock: schritt("kaufblock"),
      kaufbereich: schritt("kaufbereich"),
      kaufknopf: schritt("kaufknopf"),
      warenkorb: schritt("warenkorb"),
      checkout: schritt("checkout"),
      kauf: schritt("kauf"),
    },
    quoten: {
      kaufblock: quote("kaufblock"),
      kaufbereich: quote("kaufbereich"),
      kaufknopf: quote("kaufknopf"),
      warenkorb: quote("warenkorb"),
      checkout: quote("checkout"),
      kauf: quote("kauf"),
    },
    absprung: a.absprungBasis > 0 ? a.absprung / a.absprungBasis : null,
    scrollMedian: median(a.scroll),
    dauerMedian: median(a.dauer),
    ohneZustimmung: a.ohneZustimmung,
  };
}

/**
 * Schritte nur der Sitzungen, deren Einstiegsseite einen Kaufknopf hat: Besuch ist ihre Anzahl, jeder Schritt der
 * Zähler seiner Quote. Grundlage für den größten Abbruch, damit Seiten ohne Kaufknopf ihn nicht aufblähen.
 */
export function schritteMitKaufknopf(a: Akku): SeitenKennzahlen["schritte"] {
  const schritt = (s: MessSchritt): number | null => (a.gemessen.has(s) ? a.wert[s] : null);
  return {
    besuch: a.mitKaufknopf,
    kaufblock: schritt("kaufblock"),
    kaufbereich: schritt("kaufbereich"),
    kaufknopf: schritt("kaufknopf"),
    warenkorb: schritt("warenkorb"),
    checkout: schritt("checkout"),
    kauf: schritt("kauf"),
  };
}

// ─────────────────────────────── Signale (rein, getestet) ───────────────────────────────

/** Komplementäre Fehlerfunktion, Numerical Recipes erfcc (relativer Fehler unter 1,2e-7) */
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

/** Standardnormalverteilung Φ(z) */
export function normalVerteilung(z: number): number {
  return 1 - erfc(z / Math.SQRT2) / 2;
}

/** Zwei-Anteile-Test (gepoolt, zweiseitig): x1 von n1 gegen x2 von n2. null, wenn nicht rechenbar (keine Streuung). */
export function zweiAnteileTest(x1: number, n1: number, x2: number, n2: number): { z: number; p: number } | null {
  if (n1 <= 0 || n2 <= 0 || x1 < 0 || x2 < 0 || x1 > n1 || x2 > n2) return null;
  const p = (x1 + x2) / (n1 + n2);
  const se = Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
  if (!(se > 0)) return null;
  const z = (x1 / n1 - x2 / n2) / se;
  return { z, p: erfc(Math.abs(z) / Math.SQRT2) };
}

export const prozent = (x: number): string => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const pText = (p: number): string => (p < 0.001 ? "p < 0,001" : `p = ${p.toFixed(3).replace(".", ",")}`);

/** Zielseite ohne Host für Texte: Pfad und view */
export const seiteKurz = (schluessel: string): string => {
  const i = schluessel.search(/[/?]/);
  return i >= 0 ? schluessel.slice(i) : schluessel;
};

type Beleg = SeitenSignal["beleg"] & { schritt: MessSchritt };

/**
 * Erster Schritt, dessen Quote je Besuch einer Seite mit Kaufknopf signifikant unter der Vergleichsgruppe liegt (beide
 * mindestens 30 solche Sitzungen an den Tagen mit Messung).
 */
export function ersterTieferSchritt(a: Akku, b: Akku): Beleg | null {
  for (const s of MESS_SCHRITTE) {
    if (!a.gemessen.has(s) || !b.gemessen.has(s) || a.basis[s] < SIGNAL_MIN_SITZUNGEN || b.basis[s] < SIGNAL_MIN_SITZUNGEN) continue;
    const t = zweiAnteileTest(a.wert[s], a.basis[s], b.wert[s], b.basis[s]);
    const q1 = a.wert[s] / a.basis[s];
    const q2 = b.wert[s] / b.basis[s];
    if (t && q1 < q2 && t.p < SIGNAL_P) return { schritt: s, quote: q1, vergleich: q2, sitzungen: a.basis[s], sitzungenVergleich: b.basis[s], p: t.p };
  }
  return null;
}

export interface SignalSeite {
  /** funnelSchluessel */
  key: string;
  /** Anzeigen-Traffic (Sitzungen mit utm_content) auf der Seite */
  akku: Akku;
  /** je Anzeige (Meta-ID) bzw. je Kennung ohne Anzeige (`kennung:<kennung>`) */
  anzeigen: { key: string; name: string; akku: Akku }[];
}

/**
 * Signale wie das Python-Original: nur Anzeigen-Traffic (Sitzungen mit utm_content), Zwei-Anteile-Test zweiseitig,
 * p < 0,05, beide Seiten mindestens 30 Sitzungen, Quoten je Besuch einer Seite mit Kaufknopf, je Seite bzw. Anzeige
 * nur der erste auffällige Schritt (die späteren folgen daraus). Zielseiten ohne Kaufknopf haben keine Quote und
 * bekommen kein Signal.
 *  seite    die Zielseite gegen den Anzeigen-Traffic aller anderen Zielseiten
 *  anzeige  die Anzeige gegen den übrigen Anzeigen-Traffic derselben Zielseite
 */
export function berechneSignale(seiten: SignalSeite[], gesamt: Akku): SeitenSignal[] {
  const out: SeitenSignal[] = [];
  const beleg = (b: Beleg): SeitenSignal["beleg"] => ({ quote: b.quote, vergleich: b.vergleich, sitzungen: b.sitzungen, sitzungenVergleich: b.sitzungenVergleich, p: b.p });
  for (const s of [...seiten].sort((a, b) => a.key.localeCompare(b.key))) {
    const kurz = seiteKurz(s.key);
    const b = ersterTieferSchritt(s.akku, ohne(gesamt, s.akku));
    if (b) {
      out.push({
        art: SIGNAL_ART[b.schritt],
        ursache: "seite",
        ebene: "zielseite",
        key: s.key,
        name: kurz,
        zielseite: s.key,
        schritt: b.schritt,
        text: `${kurz}: ${SIGNAL_LABEL[b.schritt]} je Besuch einer Seite mit Kaufknopf ${prozent(b.quote)} gegen ${prozent(b.vergleich)} auf den übrigen Zielseiten (${b.sitzungen} gegen ${b.sitzungenVergleich} Sitzungen, ${pText(b.p)}). Ganze Seite tief: Seite oder Angebot reparieren.`,
        beleg: beleg(b),
      });
    }
    for (const ad of [...s.anzeigen].sort((x, y) => x.key.localeCompare(y.key))) {
      const ba = ersterTieferSchritt(ad.akku, ohne(s.akku, ad.akku));
      if (!ba) continue;
      out.push({
        art: SIGNAL_ART[ba.schritt],
        ursache: "anzeige",
        ebene: "anzeige",
        key: ad.key,
        name: ad.name,
        zielseite: s.key,
        schritt: ba.schritt,
        text: `${ad.name} auf ${kurz}: ${SIGNAL_LABEL[ba.schritt]} je Besuch einer Seite mit Kaufknopf ${prozent(ba.quote)} gegen ${prozent(ba.vergleich)} beim übrigen Anzeigen-Traffic derselben Seite (${ba.sitzungen} gegen ${ba.sitzungenVergleich} Sitzungen, ${pText(ba.p)}). Der übrige Traffic derselben Seite kommt weiter, diese Anzeige bringt anderen Traffic: Hook und Versprechen gegen die Seite prüfen.`,
        beleg: beleg(ba),
      });
    }
  }
  return out;
}

// ─────────────────────────────── Links in PostHog (rein, getestet) ───────────────────────────────

interface Verbindung {
  host: string;
  projekt: string;
}

/**
 * Heatmap der Zielseite, Format wie PostHogs eigener Knopf in Web Analytics (HeatmapButton.tsx):
 * `/project/<id>/heatmaps/new?pageURL=<Seite>&dataUrl=<Muster>`. Gelesen werden `pageURL` und `dataUrl`
 * (heatmapsBrowserLogic.ts, urlToAction); ein `*` im Muster steht für beliebige Zeichen (heatmapUrlMatch.ts), damit
 * zählen Aufrufe mit UTM und fbclid mit.
 */
export function heatmapLink(v: Verbindung | null, zielUrl: string | null): string | null {
  if (!v || !zielUrl) return null;
  let u: URL;
  try {
    u = new URL(zielUrl);
  } catch {
    return null;
  }
  const basis = `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  const view = u.searchParams.get("view");
  const muster = view ? `${basis}*view=${encodeURIComponent(view)}*` : `${basis}*`;
  return `${v.host}/project/${v.projekt}/heatmaps/new?pageURL=${encodeURIComponent(zielUrl)}&dataUrl=${encodeURIComponent(muster)}`;
}

type AufnahmeFilter = { key: string; type: "session"; operator: "exact" | "icontains" | "is_not_set"; value: string[] | string | null };

/** Filter auf die Einstiegsseite (Sitzungs-Eigenschaften, wie PostHogs ReplayButton für „Initial page“) */
export function seitenFilter(zielseite: string | null): AufnahmeFilter[] {
  if (!zielseite) return [];
  const [ohneView, view] = zielseite.split("?view=");
  const i = ohneView.indexOf("/");
  const pfad = i >= 0 ? ohneView.slice(i) : "/";
  const out: AufnahmeFilter[] = [
    pfad === "/"
      ? { key: "$entry_pathname", type: "session", operator: "exact", value: ["/"] }
      : { key: "$entry_pathname", type: "session", operator: "icontains", value: pfad },
  ];
  if (view) out.push({ key: "$entry_current_url", type: "session", operator: "icontains", value: `view=${decodeURIComponent(view)}` });
  return out;
}

/**
 * Aufnahmen gefiltert, Format aus PostHogs Replay-Manifest: `/project/<id>/replay/home?filters=<JSON>` (kea-router
 * kodiert Objekte als JSON), Filter wie im ReplayButton von Web Analytics: `filter_group` AND mit Sitzungs-Eigenschaften.
 */
export function aufnahmenLink(v: Verbindung | null, von: string, bis: string, filter: AufnahmeFilter[]): string | null {
  if (!v) return null;
  const filters = {
    date_from: von,
    date_to: bis,
    filter_test_accounts: false,
    ...(filter.length ? { filter_group: { type: "AND", values: [{ type: "AND", values: filter }] } } : {}),
  };
  return `${v.host}/project/${v.projekt}/replay/home?filters=${encodeURIComponent(JSON.stringify(filters))}`;
}

const kennungFilter = (kennungen: string[]): AufnahmeFilter[] =>
  kennungen.length ? [{ key: "$entry_utm_content", type: "session", operator: "exact", value: kennungen }] : [];
const OHNE_UTM: AufnahmeFilter = { key: "$entry_utm_content", type: "session", operator: "is_not_set", value: null };

// ─────────────────────────────── Ansicht ───────────────────────────────

const topKeys = (m: Map<string, number>, n: number): string[] =>
  [...m.entries()].filter(([k, v]) => k && v > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([k]) => k);

interface Knoten {
  ebene: FunnelEbene;
  key: string;
  name: string;
  status: MetaStatus | null;
  akku: Akku;
  kinder: Map<string, Knoten>;
  /** Kennung zeigen (Anzeigen und Kennungen ohne Anzeige) */
  mitKennung: boolean;
  /** Zielseite fest (Zielseiten-Ansicht), wirkt auf Links */
  seite?: string | null;
  /** eigene Aufnahmen-Filter (ohne Anzeige) */
  filter?: AufnahmeFilter[];
}

function knoten(ebene: FunnelEbene, key: string, name: string, status: MetaStatus | null, mitKennung = false): Knoten {
  return { ebene, key, name, status, akku: neuerAkku(), kinder: new Map(), mitKennung };
}
function kind(eltern: Knoten, ebene: FunnelEbene, key: string, name: string, status: MetaStatus | null, mitKennung = false): Knoten {
  let k = eltern.kinder.get(key);
  if (!k) {
    k = knoten(ebene, key, name, status, mitKennung);
    eltern.kinder.set(key, k);
  }
  return k;
}

interface Umgebung {
  verbindung: Verbindung | null;
  von: string;
  bis: string;
  /** Nenner der Schwelle: Tage ab dem ersten Tag mit Sitzungen */
  tage: number;
}

function alsZeile(k: Knoten, u: Umgebung): FunnelZeile {
  const kinder = [...k.kinder.values()].map((c) => alsZeile(c, u)).sort((a, b) => b.sitzungen - a.sitzungen || a.name.localeCompare(b.name));
  const zielseite = k.seite !== undefined ? k.seite : topKeys(k.akku.zielseiten, 1)[0] ?? null;
  const kennungen = topKeys(k.akku.kennungen, 25);
  const zielUrl = zielseite ? k.akku.zielUrls.get(zielseite) ?? funnelUrl(zielseite) : null;
  let aufnahmen: string | null;
  if (k.filter) aufnahmen = aufnahmenLink(u.verbindung, u.von, u.bis, k.filter);
  else if (k.ebene === "summe") aufnahmen = aufnahmenLink(u.verbindung, u.von, u.bis, []);
  else if (k.ebene === "zielseite") aufnahmen = aufnahmenLink(u.verbindung, u.von, u.bis, seitenFilter(zielseite));
  else if (kennungen.length) aufnahmen = aufnahmenLink(u.verbindung, u.von, u.bis, [...kennungFilter(kennungen), ...(k.seite ? seitenFilter(k.seite) : [])]);
  else aufnahmen = null;
  return {
    ...kennzahlen(k.akku),
    ebene: k.ebene,
    key: k.key,
    name: k.name,
    kennung: k.mitKennung ? kennungen[0] ?? null : null,
    zielseite,
    status: k.status,
    genug: u.tage > 0 && k.akku.sitzungen / u.tage >= SCHWELLE_SITZUNGEN_JE_TAG,
    links: { heatmap: k.ebene === "summe" ? null : heatmapLink(u.verbindung, zielUrl), aufnahmen },
    kinder,
  };
}

/** importStatus: "ok" letzter Import fehlerfrei, "fehler" letzter Versuch gescheitert (importFehler), "nie" noch kein Import */
export function verbindungAnsicht(
  conn: { region: string; projectId: string; zeitzone: string; status: string; lastError: string | null; lastSyncAt: Date | null } | null,
): PosthogVerbindungAnsicht {
  if (!conn) return { verbunden: false, region: null, projektId: null, uiHost: null, zeitzone: null, letzterImport: null, importStatus: null, importFehler: null };
  const region = conn.region === "us" ? "us" : "eu";
  return {
    verbunden: true,
    region,
    projektId: conn.projectId,
    uiHost: POSTHOG_HOST[region],
    zeitzone: conn.zeitzone,
    letzterImport: conn.lastSyncAt ? conn.lastSyncAt.toISOString() : null,
    importStatus: conn.lastError || conn.status === "error" ? "fehler" : conn.lastSyncAt ? "ok" : "nie",
    importFehler: conn.lastError,
  };
}

function pruefeZeitraum(von: string, bis: string): number {
  if (!istGueltigerTag(von) || !istGueltigerTag(bis)) throw new SeitenFunnelFehler("von und bis im Format JJJJ-MM-TT angeben");
  if (von > bis) throw new SeitenFunnelFehler("von liegt nach bis");
  const tage = tageZwischen(von, bis).length;
  if (tage > MAX_ANSICHT_TAGE) throw new SeitenFunnelFehler(`Höchstens ${MAX_ANSICHT_TAGE} Tage auf einmal`);
  return tage;
}

const zeileSelect = {
  tag: true,
  kennung: true,
  utmCampaign: true,
  utmSource: true,
  zielseite: true,
  zielseiteUrl: true,
  sitzungen: true,
  kaufblock: true,
  kaufbereich: true,
  kaufknopf: true,
  warenkorb: true,
  checkout: true,
  kauf: true,
  absprung: true,
  absprungBasis: true,
  scrollVerteilung: true,
  dauerVerteilung: true,
  ohneZustimmung: true,
} as const;

async function ladeZeilen(clientId: string, von: string, bis: string): Promise<GespeicherteZeile[]> {
  const rows = await prisma.seitenFunnelTag.findMany({ where: { clientId, tag: { gte: alsDatum(von), lte: alsDatum(bis) } }, select: zeileSelect });
  return rows.map((r) => ({ ...r, tag: tagAus(r.tag) }));
}

/** Ergänzt 29.09.2026 für die Seiten-Analyse: nur die Tageszeilen zählen, die der Filter durchlässt (Zielseite, Kennung) */
export interface SeitenFunnelOptionen {
  filter?: (z: GespeicherteZeile) => boolean;
  /** schon geladene Seiten mit Kaufknopf des Zeitraums (sonst lädt die Ansicht sie selbst) */
  kaufknopfSeiten?: ReadonlySet<string>;
}

/** Was der Seiten-Funnel aus der Datenbank braucht; schon geladen rechnet `baueSeitenFunnel` ohne weiteren Zugriff */
export interface SeitenFunnelDaten {
  conn: { region: string; projectId: string; zeitzone: string; status: string; lastError: string | null; lastSyncAt: Date | null } | null;
  /** Tageszeilen des Zeitraums, ungefiltert */
  zeilen: GespeicherteZeile[];
  /** Import-Läufe des Zeitraums, nach Tag aufsteigend */
  importe: { tag: Date; sitzungen: number }[];
  ctx: ZuordnungsKontext;
  kaufknopfSeiten: ReadonlySet<string>;
}

/**
 * Seiten-Funnel eines Kunden im Zeitraum (beide Tage eingeschlossen), nur aus der Datenbank. Ohne Verbindung sind die
 * Links null, gespeicherte Tage bleiben sichtbar. Mit `opt.filter` zählt nur der Ausschnitt; `tage` (Nenner der
 * Schwelle) bleibt der des ganzen Kunden.
 */
export async function ladeSeitenFunnel(clientId: string, von: string, bis: string, opt: SeitenFunnelOptionen = {}): Promise<SeitenFunnelAnsicht> {
  pruefeZeitraum(von, bis);
  const [conn, zeilen, importe, ctx, kaufknopfSeiten] = await Promise.all([
    prisma.posthogConnection.findUnique({ where: { clientId }, select: { region: true, projectId: true, zeitzone: true, status: true, lastError: true, lastSyncAt: true } }),
    ladeZeilen(clientId, von, bis),
    prisma.seitenFunnelImport.findMany({ where: { clientId, tag: { gte: alsDatum(von), lte: alsDatum(bis) } }, select: { tag: true, sitzungen: true }, orderBy: { tag: "asc" } }),
    ladeKontext(clientId),
    opt.kaufknopfSeiten ? Promise.resolve(opt.kaufknopfSeiten) : ladeKaufknopfSeiten(clientId, von, bis),
  ]);
  return baueSeitenFunnel({ conn, zeilen, importe, ctx, kaufknopfSeiten }, von, bis, opt);
}

/**
 * Derselbe Seiten-Funnel aus schon geladenen Daten (rein). Die Seiten-Analyse rechnet damit je Zielseite, ohne die
 * Datenbank noch einmal zu fragen. Ergänzt 29.09.2026.
 */
export function baueSeitenFunnel(daten: SeitenFunnelDaten, von: string, bis: string, opt: Pick<SeitenFunnelOptionen, "filter"> = {}): SeitenFunnelAnsicht {
  const tageAnzahl = pruefeZeitraum(von, bis);
  const { conn, importe, ctx } = daten;
  const kk = daten.kaufknopfSeiten;
  const zeilen = opt.filter ? daten.zeilen.filter(opt.filter) : daten.zeilen;
  // Nenner der Schwelle: importierte Tage ab dem ersten Tag mit Sitzungen (Tage vor dem Einbau zählen nicht)
  const erster = importe.findIndex((i) => i.sitzungen > 0);
  const tage = erster < 0 ? [] : importe.slice(erster).map((i) => ({ tag: tagAus(i.tag), sitzungen: i.sitzungen }));
  const umgebung: Umgebung = {
    verbindung: conn ? { host: POSTHOG_HOST[conn.region === "us" ? "us" : "eu"], projekt: conn.projectId } : null,
    von,
    bis,
    tage: tage.length,
  };

  const summe = knoten("summe", "summe", "Alle Sitzungen", null);
  const kampagnen = new Map<string, Knoten>();
  const seiten = new Map<string, Knoten>();
  const werbung = new Map<string, { akku: Akku; anzeigen: Map<string, { name: string; akku: Akku }> }>();
  const werbungGesamt = neuerAkku();
  const ohneKnoten = knoten("ohne_anzeige", "ohne_anzeige", "Ohne Anzeige (organisch, direkt, Mail)", null);
  const unzu = knoten("ohne_anzeige", "unzugeordnet", "UTM ohne passende Meta-Anzeige", null);
  const cache = new Map<string, FunnelZuordnung>();

  for (const z of zeilen) {
    addiere(summe.akku, z, kk);
    const ck = JSON.stringify([z.kennung, z.utmCampaign]);
    let zu = cache.get(ck);
    if (!zu) {
      zu = ordneZu(ctx, z.kennung, z.utmCampaign);
      cache.set(ck, zu);
    }
    let seite = seiten.get(z.zielseite);
    if (!seite) {
      seite = knoten("zielseite", z.zielseite || "ohne_zielseite", z.zielseite ? funnelLabel(z.zielseite) : "Ohne gültige Einstiegsseite", null);
      seite.seite = z.zielseite || null;
      seiten.set(z.zielseite, seite);
    }
    addiere(seite.akku, z, kk);

    if (zu.art === "ohne") {
      addiere(ohneKnoten.akku, z, kk);
      const q = z.utmSource || "(ohne Quelle)";
      const qk = kind(ohneKnoten, "ohne_anzeige", `quelle:${q}`, q, null);
      qk.filter = z.utmSource ? [{ key: "$entry_utm_source", type: "session", operator: "exact", value: [z.utmSource] }, OHNE_UTM] : [OHNE_UTM];
      addiere(qk.akku, z, kk);
      const sk = kind(seite, "ohne_anzeige", "ohne_anzeige", "Ohne Anzeige", null);
      sk.seite = seite.seite;
      sk.filter = [OHNE_UTM, ...seitenFilter(seite.seite ?? null)];
      addiere(sk.akku, z, kk);
      continue;
    }

    // Anzeigen-Traffic (Sitzungen mit utm_content) für die Signale, wie das Python-Original
    let w = werbung.get(z.zielseite);
    if (!w) {
      w = { akku: neuerAkku(), anzeigen: new Map() };
      werbung.set(z.zielseite, w);
    }
    addiere(w.akku, z, kk);
    addiere(werbungGesamt, z, kk);
    const sigKey = zu.art === "anzeige" ? zu.adId : `kennung:${normUtm(z.kennung)}`;
    const sigName = zu.art === "anzeige" ? ctx.jeAdId.get(zu.adId)?.name ?? zu.adId : z.kennung;
    const e = w.anzeigen.get(sigKey) ?? { name: sigName, akku: neuerAkku() };
    addiere(e.akku, z, kk);
    w.anzeigen.set(sigKey, e);

    if (zu.art === "unzugeordnet") {
      addiere(unzu.akku, z, kk);
      addiere(kind(unzu, "ohne_anzeige", `utm:${z.kennung}`, z.kennung, null, true).akku, z, kk);
      const sk = kind(seite, "ohne_anzeige", "unzugeordnet", "UTM ohne passende Meta-Anzeige", null, true);
      sk.seite = seite.seite;
      addiere(sk.akku, z, kk);
      continue;
    }

    // Meta: Kampagne → Ad Set → Anzeige (ohne Anzeige, nur über utm_campaign: bei der Kampagne)
    const kInfo = ctx.kampagnen.get(zu.campaignId);
    let kamp = kampagnen.get(zu.campaignId);
    if (!kamp) {
      kamp = knoten("kampagne", zu.campaignId, kInfo?.name ?? zu.campaignId, kInfo?.status ?? null);
      kampagnen.set(zu.campaignId, kamp);
    }
    addiere(kamp.akku, z, kk);
    let blatt: Knoten = kamp;
    if (zu.art === "anzeige") {
      const sInfo = ctx.adsets.get(zu.adsetId);
      const set = kind(kamp, "adset", zu.adsetId, sInfo?.name ?? zu.adsetId, schlechter(sInfo?.status ?? null, kInfo?.status ?? null));
      addiere(set.akku, z, kk);
      const ad = ctx.jeAdId.get(zu.adId) as AdInfo;
      blatt = kind(set, "anzeige", zu.adId, ad.name, ad.status, true);
      addiere(blatt.akku, z, kk);
    }
    const sk = kind(seite, blatt.ebene, blatt.key, blatt.name, blatt.status, blatt.ebene === "anzeige");
    sk.seite = seite.seite;
    addiere(sk.akku, z, kk);
  }

  const signale = berechneSignale(
    [...werbung.entries()]
      .filter(([k]) => !!k)
      .map(([k, w]) => ({ key: k, akku: w.akku, anzeigen: [...w.anzeigen.entries()].map(([key, e]) => ({ key, name: e.name, akku: e.akku })) })),
    werbungGesamt,
  );

  return {
    verbindung: verbindungAnsicht(conn),
    zeitraum: { von, bis, tage: tageAnzahl },
    schwelleSitzungenJeTag: SCHWELLE_SITZUNGEN_JE_TAG,
    summe: alsZeile(summe, umgebung),
    baum: [...kampagnen.values()].map((k) => alsZeile(k, umgebung)).sort((a, b) => b.sitzungen - a.sitzungen || a.name.localeCompare(b.name)),
    zielseiten: [...seiten.values()].map((s) => alsZeile(s, umgebung)).sort((a, b) => b.sitzungen - a.sitzungen || a.name.localeCompare(b.name)),
    ohneAnzeige: ohneKnoten.akku.sitzungen > 0 ? alsZeile(ohneKnoten, umgebung) : null,
    unzugeordnet: unzu.akku.sitzungen > 0 ? alsZeile(unzu, umgebung) : null,
    signale,
    tage,
  };
}

// ─────────────────────────────── Tagesreport ───────────────────────────────

/**
 * Tagesreport um `seite` ergänzen (Anzeigen, Ad Sets, Kampagnen, Tag). Zuordnung und Quoten wie in der Ansicht (je
 * Besuch einer Seite mit Kaufknopf, Seiten mit Kaufknopf des Tages). Ohne
 * PostHog-Verbindung oder ohne Import des Tages bleibt alles null. Anzeigen ohne Sitzung an einem importierten Tag
 * bekommen 0 Sitzungen. Bestehende Zahlen des Reports bleiben unberührt.
 */
export async function ergaenzeTagesreportSeite(clientId: string, report: Tagesreport): Promise<{ angereichert: number }> {
  const leer = () => {
    for (const a of report.ads) a.seite = null;
    for (const g of report.adsets) g.seite = null;
    for (const g of report.kampagnen) g.seite = null;
    report.seite = null;
    return { angereichert: 0 };
  };
  const conn = await prisma.posthogConnection.findUnique({ where: { clientId }, select: { id: true } });
  if (!conn) return leer();
  const imp = await prisma.seitenFunnelImport.findUnique({ where: { clientId_tag: { clientId, tag: alsDatum(report.tag) } }, select: { gemessen: true } });
  if (!imp) return leer();
  const gemessen = (imp.gemessen && typeof imp.gemessen === "object" ? imp.gemessen : {}) as Partial<Gemessen>;
  const [zeilen, ctx, kk] = await Promise.all([ladeZeilen(clientId, report.tag, report.tag), ladeKontext(clientId), ladeKaufknopfSeiten(clientId, report.tag, report.tag)]);
  const jeAd = new Map<string, Akku>();
  const jeSet = new Map<string, Akku>();
  const jeKamp = new Map<string, Akku>();
  const gesamt = neuerAkku(gemessen);
  const nimm = (m: Map<string, Akku>, k: string) => {
    let a = m.get(k);
    if (!a) {
      a = neuerAkku(gemessen);
      m.set(k, a);
    }
    return a;
  };
  for (const z of zeilen) {
    const zu = ordneZu(ctx, z.kennung, z.utmCampaign);
    if (zu.art === "ohne" || zu.art === "unzugeordnet") continue;
    addiere(gesamt, z, kk);
    addiere(nimm(jeKamp, ctx.kampagnen.get(zu.campaignId)?.name ?? zu.campaignId), z, kk);
    if (zu.art === "anzeige") {
      addiere(nimm(jeSet, ctx.adsets.get(zu.adsetId)?.name ?? zu.adsetId), z, kk);
      addiere(nimm(jeAd, zu.adId), z, kk);
    }
  }
  let n = 0;
  for (const a of report.ads) {
    a.seite = kennzahlen(jeAd.get(a.adId) ?? neuerAkku(gemessen));
    if (a.seite.sitzungen > 0) n++;
  }
  for (const g of report.adsets) g.seite = kennzahlen(jeSet.get(g.name) ?? neuerAkku(gemessen));
  for (const g of report.kampagnen) g.seite = kennzahlen(jeKamp.get(g.name) ?? neuerAkku(gemessen));
  report.seite = kennzahlen(gesamt);
  return { angereichert: n };
}

/** Gespeicherten Report eines Tages nachträglich ergänzen (Cron, nach dem Import). Nur `seite` ändert sich. */
export async function ergaenzeGespeichertenReport(clientId: string, tag: string): Promise<boolean> {
  const report = await loadTagesreport(clientId, tag);
  if (!report) return false;
  await ergaenzeTagesreportSeite(clientId, report);
  await prisma.dailyReport.update({
    where: { clientId_date_reportType: { clientId, date: alsDatum(tag), reportType: REPORT_TYPE } },
    data: { keyMetrics: report as unknown as object },
  });
  return true;
}

/**
 * Für den Tagesreport-Cron: alle verbundenen Kunden, je Kunde die Tage nacheinander (PostHog erlaubt drei Abfragen
 * gleichzeitig je Projekt), Kunden parallel. Wirft nie; Fehler stehen im Ergebnis und an der Verbindung.
 */
export async function importiereFuerCron(tage: string[]): Promise<Array<{ clientId: string; tag: string; ok: boolean; sitzungen?: number; error?: string }>> {
  const conns = await prisma.posthogConnection.findMany({ select: { clientId: true } });
  const teile = await Promise.all(
    conns.map(async ({ clientId }) => {
      try {
        const r = await importiereSeitenFunnel(clientId, tage);
        return r.map((x) => ({ clientId, tag: x.tag, ok: true, sitzungen: x.sitzungen }));
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        return tage.map((tag) => ({ clientId, tag, ok: false, error }));
      }
    }),
  );
  return teile.flat();
}

// ─────────────────────────────── Zugriff ───────────────────────────────

/** Angemeldet und der Kunde gehört zur eigenen Agentur (Routen). */
export async function kundeFuerNutzer(
  clientId: string,
  nutzer: { agencyId?: string | null; id?: string | null } | null | undefined,
): Promise<{ ok: true; client: { id: string; name: string; agencyId: string }; userId: string | null } | { ok: false; status: 401 | 404; error: string }> {
  if (!nutzer?.agencyId) return { ok: false, status: 401, error: "Nicht autorisiert" };
  const client = await prisma.client.findFirst({ where: { id: clientId, agencyId: nutzer.agencyId }, select: { id: true, name: true, agencyId: true } });
  if (!client) return { ok: false, status: 404, error: "Kunde nicht gefunden oder kein Zugriff" };
  return { ok: true, client, userId: nutzer.id ?? null };
}

// ─────────────────────────────── Markdown für Claude ───────────────────────────────

const pz = (x: number | null): string => (x === null ? "" : prozent(x));
const dz = (x: number): string => String(x).replace(".", ",");
const zelle = (z: FunnelZeile, s: keyof FunnelZeile["quoten"]): string => {
  const w = z.schritte[s] ?? null;
  if (w === null) return "";
  return z.sitzungen > 0 && z.besucheMitKaufknopf === 0 ? `${w} · kein Kaufknopf` : `${w} · ${pz(z.quoten[s] ?? null)}`;
};

function zeileMd(z: FunnelZeile, tiefe: number): string {
  const name = `${"  ".repeat(tiefe)}${tiefe ? "└ " : ""}${z.name.replace(/\|/g, "/")}${z.kennung && z.kennung !== z.name ? ` (${z.kennung.replace(/\|/g, "/")})` : ""}`;
  return `| ${name} | ${z.status ?? ""} | ${z.sitzungen} | ${z.besucheMitKaufknopf ?? ""} | ${zelle(z, "kaufblock")} | ${zelle(z, "kaufbereich")} | ${zelle(z, "kaufknopf")} | ${zelle(z, "warenkorb")} | ${zelle(z, "checkout")} | ${zelle(z, "kauf")} | ${pz(z.absprung)} | ${z.scrollMedian === null ? "" : `${dz(z.scrollMedian)} %`} | ${z.dauerMedian === null ? "" : `${dz(z.dauerMedian)} s`} | ${z.ohneZustimmung} |`;
}

function tabelle(titel: string, zeilen: FunnelZeile[], tiefeMax: number): string[] {
  const kopf = [
    `### ${titel}`,
    "",
    `| Name | Status | Sitzungen | davon Seite mit Kaufknopf | ${FUNNEL_SCHRITT_LABEL.kaufblock} | ${FUNNEL_SCHRITT_LABEL.kaufbereich} | ${FUNNEL_SCHRITT_LABEL.kaufknopf} | ${FUNNEL_SCHRITT_LABEL.warenkorb} | ${FUNNEL_SCHRITT_LABEL.checkout} | ${FUNNEL_SCHRITT_LABEL.kauf} | Absprung | Scroll (Median) | Dauer (Median) | ohne Zustimmung |`,
    "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ];
  const out: string[] = [];
  const lauf = (z: FunnelZeile, t: number) => {
    out.push(zeileMd(z, t));
    if (t < tiefeMax) for (const k of z.kinder) lauf(k, t + 1);
  };
  for (const z of zeilen) lauf(z, 0);
  return [...kopf, ...(out.length ? out : ["| (keine Sitzungen) ||||||||||||||"]), ""];
}

/** Ansicht als Markdown: Summe, Baum, Zielseiten, ohne Anzeige, Signale. Zellen: Sitzungen · Anteil je Besuch einer Seite mit Kaufknopf. */
export function seitenFunnelMarkdown(a: SeitenFunnelAnsicht, kunde?: string): string {
  const v = a.verbindung;
  const mittel = a.tage.length ? Math.round(a.summe.sitzungen / a.tage.length) : null;
  const zeilen: string[] = [
    `## Seiten-Funnel${kunde ? ` ${kunde}` : ""}, ${a.zeitraum.von} bis ${a.zeitraum.bis} (${a.zeitraum.tage} Tage)`,
    "",
    v.verbunden
      ? `PostHog Projekt ${v.projektId} (${v.region}), Zeitzone ${v.zeitzone ?? "Europe/Berlin"}, Import ${v.importStatus ?? ""}, letzter ${v.letzterImport ?? "nie"}${v.importFehler ? `, Fehler: ${v.importFehler}` : ""}.`
      : "PostHog ist nicht verbunden.",
    `Sitzungen: ${a.summe.sitzungen} an ${a.tage.length} Tagen mit Daten${mittel === null ? "" : `, im Mittel ${mittel} am Tag`}. Schwelle ${a.schwelleSitzungenJeTag} am Tag: ${a.summe.genug ? "erreicht" : "nicht erreicht, die Zahlen sind Tendenz"}.`,
    "Zellen: Sitzungen, die den Schritt erreicht haben · Anteil je Besuch einer Seite mit Kaufknopf. Leer heißt nicht gemessen, ein Schritt zählt erst ab dem Tag nach seinem ersten Ereignis. „kein Kaufknopf“ heißt: die Einstiegsseite hat keinen, deshalb keine Quote.",
    "",
    ...tabelle("Summe (alle Sitzungen, auch ohne Anzeige)", [a.summe], 0),
    ...tabelle("Kampagne, Ad Set, Anzeige", a.baum, 2),
    ...tabelle("Zielseiten (Kinder: Anzeigen, die dorthin führen)", a.zielseiten, 1),
    ...tabelle("Ohne Anzeige und UTM ohne Meta-Anzeige", [...(a.ohneAnzeige ? [a.ohneAnzeige] : []), ...(a.unzugeordnet ? [a.unzugeordnet] : [])], 1),
    "### Hinweise für die weiche Lesung (Zwei-Anteile-Test, p < 0,05, je Seite mindestens 30 Sitzungen)",
    "",
    ...(a.signale.length ? a.signale.map((s) => `- **${s.ursache === "seite" ? "Seite" : "Anzeige"}:** ${s.text}`) : ["- keine"]),
    "",
    "Ein Hinweis entscheidet über reparieren, nie über abschalten.",
    "",
  ];
  return zeilen.join("\n");
}
