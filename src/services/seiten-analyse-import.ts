/**
 * SEITEN-ANALYSE · Import der Tagesfakten aus PostHog nach `SeitenFaktTag` (nur lesend bei PostHog).
 *
 * Baut auf dem Seiten-Funnel auf (src/services/seiten-funnel-service.ts): gleiche Tagesgrenzen (Zeitzone der
 * Verbindung), gleiche Zählweise der Schritte (Ereignis in derselben Sitzung nach dem ersten Seitenaufruf), gleiche
 * Kauf-Zuordnung (`$session_id` am `order_completed`, sonst die letzte Sitzung derselben distinct_id vor dem Kauf),
 * gleiche Ausschlüsse (Einstieg auf localhost, 127.0.0.1, Shopify-Vorschau).
 *
 * Abfragen je Tag (alle mit LIMIT, ohne OFFSET, Zeitzone ausdrücklich, nacheinander wegen der Grenze von drei
 * gleichzeitigen Abfragen je Projekt):
 *   abfrageSitzungsFakten   je Sitzung: Einstieg, Gerät, Browser, Betriebssystem, Land, Breite (vom ersten
 *                           Seitenaufruf), Stunde, Kanal, neu oder wieder, Schritte, Zeitpunkte der Schritte,
 *                           Seitenfolge, Ausstieg, dazu die Positionen von Kaufblock und Kaufknopf (Theme, am ersten
 *                           Seitenaufruf) und die erreichte Tiefe der Einstiegsseite. Blättern über die Sitzungs-ID.
 *   abfrageKaufZeiten       Käufe ohne `$session_id` mit Zeitpunkt (Regel wie `abfrageKaeufeOhneSitzung`)
 *   abfrageKlicks           `$autocapture` (click) und `$rageclick` je Sitzung und Element
 *   abfrageKaufknopfWege    `buy_button_clicked` nach `sticky` und `weg`
 *   abfrageTempo            `$web_vitals` je Seitenaufruf
 *   abfrageBilder           `gallery_image_viewed` und `page_image_viewed` je Sitzung, Seitenaufruf und Bild (seit dem
 *                           Theme-Stand vom 29.09.2026, davor leer)
 *   abfrageBildAufrufe      `$pageview` mit `galerie_bilder` bzw. `seiten_bilder`: der Nenner, damit auch Sitzungen
 *                           zählen, die kein Bild gesehen haben
 *   abfrageCheckouts        Checkout-Schritte des Shopify Custom Pixel je `checkout_token`
 *   abfrageCheckoutSitzung  Rückfall: letzte Sitzung derselben distinct_id vor dem Checkout
 *   abfrageSitzungsEinstieg Einstiegsseite und Kennung der zugeordneten Sitzungen
 *   abfrageEreignisse       je Ereignisname Anzahl und Sitzungen am Tag
 * Die Abfragen auf Ereignisebene laufen je Abschnitt von Sitzungen (Bereich der Sitzungs-ID), bemessen an den
 * Zählern der sessions-Tabelle, damit keine Antwort die Zeilengrenze erreicht.
 *
 * Speicherung: additive Zeilen je (Tag, Art, Zielseite, Kennung, Schlüssel). Ein Import ersetzt alle Zeilen des Tages
 * in einer Transaktion. Verteilungen statt Mediane. Hilfszeilen tragen `extra.marker`:
 *   art element   `__mit_klick__` Sitzungen mit mindestens einem Klick · `__gesehen__|<seite>` Sitzungen, die die
 *                 Seite aufgerufen haben (Nenner des Anteils) · `__gekuerzt__|<seite>` weggefallene Elemente
 *   art checkout  `__alle__` alle Checkouts der Gruppe (Nenner, Umsatz, Käufe)
 *   art ereignis  `__import__` Lauf des Tages (Sitzungen, ausgeschlossene Sitzungen, Zeitzone)
 * Art `position` (seit 29.09.2026): je (Zielseite, Kennung, Gerät) die Verteilungen von Seitenhöhe, Fensterhöhe,
 * Fensterbreite, Kaufblock oben und unten, Kaufknopf oben (CSS-Pixel → Sitzungen) und der erreichten Tiefe (Prozent der
 * Seitenhöhe und CSS-Pixel → Sitzungen), dazu wie oft Block und Knopf im ersten Bildschirm lagen.
 * Arten `bilder_galerie` und `bilder_seite` (seit 29.09.2026): je (Seite des Aufrufs, Kennung der Sitzung, Gerät) die
 * Verteilung „k Bilder gesehen“ und „n Bilder vorhanden“ (Wert → Sitzungen), wie viele Sitzungen alle sahen und je
 * Bildnummer die Sitzungen, die es sahen, danach den Kaufknopf klickten, dazu Position, Dateiname und Alt-Text.
 * Art `kaufknopf_seite` gehört dem Seiten-Funnel-Import (Seiten mit Kaufknopf je Tag) und bleibt hier unberührt.
 *
 * Gruppen nach dem Ergebnis der Sitzung (seit 29.09.2026, Version 5): dieselben Fakten stehen zusätzlich nur für die
 * kleinen Gruppen `gekauft` (Sitzung mit zugeordnetem Kauf) und `abbrecher` (Kaufknopf geklickt oder Warenkorb oder
 * Checkout gestartet, kein Kauf) unter der Art `<art>#gekauft` bzw. `<art>#abbrecher`. Die Funnel-Tageszeilen der
 * beiden Gruppen stehen als `funnel#gekauft` und `funnel#abbrecher` mit allen Feldern von `SeitenFunnelTag`
 * (Schritte in den Spalten, der Rest in `extra`). `nicht_gekauft` wird nie gespeichert: die Ansicht rechnet Gesamt
 * minus `gekauft`. Checkout und Ereignisse haben keine Gruppen. Der Lauf des Tages trägt `extra.gruppen: true`.
 * Ein Kauf kann am Folgetag eintreffen: jeder Import liest bis zum Ende des Folgetags, und der Cron zieht vorgestern
 * noch einmal, damit wandert eine Sitzung von `abbrecher` nach `gekauft`.
 *
 * Nichts wird geschätzt: fehlt ein Wert, fehlt die Zeile oder das Feld ist null.
 */

import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getPosthogCredentials, posthogClientAus } from "@/lib/posthog-credentials";
import { PosthogApiError, sqlText, type PosthogClient } from "@/lib/posthog-api";
import { funnelLabel, funnelSchluessel } from "@/services/kampagnen-board-service";
import { istGueltigerTag, tagVerschieben } from "@/services/tagesreport-service";
import {
  MESS_SCHRITTE,
  SCHRITT_EREIGNIS,
  SEITENGROESSE,
  SeitenFunnelFehler,
  ART_KAUFKNOPF_SEITE,
  abfrageSchritteGemessen,
  aggregiereSitzungen,
  gemessenJeTag,
  sitzungAusZeile,
  zielseiteFuerSitzung,
  type MessSchritt,
  type SitzungRoh,
} from "@/services/seiten-funnel-service";
import {
  ART_FUNNEL_GRUPPE,
  BILD_EREIGNIS,
  CHECKOUT_SCHRITTE,
  FAKT_ARTEN,
  FAKT_GRUPPEN,
  GRUPPEN_FAKT_ARTEN,
  GRUPPEN_TRENNER,
  MAX_EINZELNE_JE_ZEILE,
  MAX_ELEMENTE_JE_TAG_UND_SEITE,
  MAX_SEITENBILDER,
  type CheckoutSchrittId,
  type ElementRolle,
  type FaktArt,
  type FaktGruppe,
  type GruppenArt,
  type SegmentArt,
  type TempoWert,
} from "@/types/seiten-analyse";

// ─────────────────────────────── Grundlagen ───────────────────────────────

type Gemessen = Record<MessSchritt, boolean>;

/** Schritte mit gemessener Zeit bis zum ersten Ereignis */
export const ZEIT_SCHRITTE = ["kaufblock", "kaufbereich", "kaufknopf", "warenkorb", "checkout"] as const;
export type ZeitSchritt = (typeof ZEIT_SCHRITTE)[number];

export const SEGMENT_ARTEN: SegmentArt[] = ["geraet", "browser", "os", "land", "stunde", "besucher", "kanal", "breite"];

/** So weit zurück gilt eine frühere Sitzung derselben distinct_id als „wieder“ */
export const BESUCHER_RUECKBLICK_TAGE = 90;
/** So weit zurück wird die Sitzung zu einem Checkout gesucht und der Beginn eines Checkouts geprüft */
export const CHECKOUT_RUECKBLICK_TAGE = 7;
/** Höchstens so viele Seitenaufrufe je Sitzung werden für Folgeseite und „Seite gesehen“ gelesen */
export const MAX_SEITEN_JE_SITZUNG = 30;
/** Zeilengrenze der Abfragen auf Ereignisebene; wird sie erreicht, ist die Antwort unvollständig und der Import bricht ab */
export const EREIGNIS_LIMIT = 50_000;
/** Ein Abschnitt von Sitzungen trägt höchstens so viele erwartete Ereignisse (Zähler der sessions-Tabelle) */
export const ABSCHNITT_GEWICHT = 20_000;
/** Länge der gelesenen Elementkette */
export const KETTE_MAX = 6000;
/** Eimer der Web Vitals: LCP und FCP 100 ms, INP 10 ms, CLS 0,01 */
export const TEMPO_EIMER: Record<TempoWert, number> = { lcp: 100, fcp: 100, inp: 10, cls: 0.01 };
export const TEMPO_WERTE: TempoWert[] = ["lcp", "inp", "cls", "fcp"];
const TEMPO_EIGENSCHAFT: Record<TempoWert, string> = {
  lcp: "$web_vitals_LCP_value",
  inp: "$web_vitals_INP_value",
  cls: "$web_vitals_CLS_value",
  fcp: "$web_vitals_FCP_value",
};
const MAX_SEITEN_ABRUFE = 20;
const TEXT_MAX = 300;
const SCHLUESSEL_MAX = 200;
/** Eigenschaften des Themes am `$pageview` einer Seite mit Kaufknopf, in dieser Reihenfolge im Tupel `position` */
export const POSITION_EIGENSCHAFTEN = ["kauf_block_oben", "kauf_block_unten", "kauf_knopf_oben", "seiten_hoehe", "fenster_hoehe", "kauf_block_im_ersten_bildschirm", "kauf_knopf_im_ersten_bildschirm", "$viewport_height"] as const;
/** Seitenhöhe wird auf so viele CSS-Pixel gerundet gespeichert, damit die Verteilung klein bleibt */
export const SEITENHOEHE_RASTER = 10;
export const OHNE_FOLGESEITE = "(keine)";
export const UNBEKANNT = "(unbekannt)";

export const MARKER = {
  mitKlick: "__mit_klick__",
  gesehen: "__gesehen__",
  gekuerzt: "__gekuerzt__",
  alle: "__alle__",
  import: "__import__",
} as const;

const clip = (s: string | null | undefined, n = TEXT_MAX): string => (s ?? "").trim().slice(0, n);
const zahl = (x: unknown): number | null => {
  const v = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  return Number.isFinite(v) ? v : null;
};
const text = (x: unknown): string | null => (typeof x === "string" && x.trim() !== "" ? x : null);
const alsDatum = (t: string): Date => new Date(`${t}T00:00:00.000Z`);
const zeitpunkt = (tag: string, zone: string): string => `toDateTime(${sqlText(`${tag} 00:00:00`)}, ${sqlText(zone)})`;
const limit = (n: number): string => `LIMIT ${Math.max(1, Math.min(50_000, Math.floor(n)))}`;
const zahlen = (x: unknown): number[] => (Array.isArray(x) ? x.map(zahl).filter((v): v is number => v !== null) : []);
const texte = (x: unknown): string[] => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string" && v !== "") : []);

// ─────────────────────────────── HogQL-Abfragen (rein) ───────────────────────────────

/**
 * Sitzungen eines Tages mit allem, was die Segmente, die Zeiten, die Wege und die Klick-Auswertung brauchen. Aufbau
 * und Schritte wie `abfrageSitzungen` im Seiten-Funnel (gleiche Spaltennamen), dazu: Gerät, Browser, Betriebssystem,
 * Land und Breite vom ersten Seitenaufruf, Stunde des Beginns in der Zone, Kanal, Ausstieg, Seitenfolge, Zeitpunkte
 * der Schritte (Unix-Sekunden) und ob dieselbe distinct_id in den 90 Tagen davor schon eine Sitzung mit Seitenaufruf
 * hatte. `position` ist ein Tupel vom ersten Seitenaufruf (`POSITION_EIGENSCHAFTEN`), damit die Werte sicher von der
 * Einstiegsseite stammen. `inhalt` ist der Anteil der Seitenhöhe, bis zu dem der untere Fensterrand kam
 * (`$prev_pageview_max_content_percentage`), `inhalt_px` dasselbe in CSS-Pixeln.
 */
export function abfrageSitzungsFakten(tag: string, zone: string, nach: string | null, anzahl = SEITENGROESSE): string {
  const start = zeitpunkt(tag, zone);
  const ende = zeitpunkt(tagVerschieben(tag, 1), zone);
  const ereignisEnde = zeitpunkt(tagVerschieben(tag, 2), zone);
  const e = SCHRITT_EREIGNIS;
  const schritt = (ereignis: string, alias: string) =>
    `        if(maxIf(timestamp, event = ${sqlText(ereignis)}) >= minIf(timestamp, event = '$pageview'), 1, 0) AS ${alias},`;
  const zeiten = (ereignis: string, alias: string) => `        arraySort(groupArrayIf(toUnixTimestamp(timestamp), event = ${sqlText(ereignis)})) AS ${alias},`;
  const erster = (eigenschaft: string, alias: string) => `        argMinIf(toString(properties.${eigenschaft}), timestamp, event = '$pageview') AS ${alias},`;
  return [
    "SELECT",
    "    s.session_id AS sitzung,",
    "    s.distinct_id AS person,",
    "    s.$entry_current_url AS einstieg,",
    "    s.$entry_utm_content AS utm_content,",
    "    s.$entry_utm_campaign AS utm_campaign,",
    "    s.$entry_utm_source AS utm_source,",
    "    s.$pageview_count AS seitenaufrufe,",
    "    s.$autocapture_count AS autocapture,",
    "    s.$session_duration AS dauer,",
    "    s.$channel_type AS kanal,",
    "    s.$end_current_url AS ausstieg,",
    `    toHour(toTimeZone(s.$start_timestamp, ${sqlText(zone)})) AS stunde,`,
    "    e.geraet AS geraet,",
    "    e.browser AS browser,",
    "    e.os AS os,",
    "    e.land AS land,",
    "    e.breite AS breite,",
    "    e.t0 AS t0,",
    "    e.seiten AS seiten,",
    "    e.position AS position,",
    "    e.z_kaufblock AS z_kaufblock,",
    "    e.z_kaufbereich AS z_kaufbereich,",
    "    e.z_kaufknopf AS z_kaufknopf,",
    "    e.z_warenkorb AS z_warenkorb,",
    "    e.z_checkout AS z_checkout,",
    "    e.z_kauf AS z_kauf,",
    "    e.kaufblock AS kaufblock,",
    "    e.kaufbereich AS kaufbereich,",
    "    e.kaufknopf AS kaufknopf,",
    "    e.warenkorb AS warenkorb,",
    "    e.checkout AS checkout,",
    "    e.kauf AS kauf,",
    "    e.ohne_zustimmung AS ohne_zustimmung,",
    "    if(sc.hat_scroll = 1, sc.scroll, NULL) AS scroll,",
    "    if(sc.hat_scroll = 1, sc.inhalt, NULL) AS inhalt,",
    "    if(sc.hat_scroll = 1, sc.inhalt_px, NULL) AS inhalt_px,",
    "    if(v.erste < s.$start_timestamp, 1, 0) AS wieder",
    "FROM sessions AS s",
    "INNER JOIN (",
    "    SELECT",
    "        properties.$session_id AS sid,",
    "        argMinIf(properties.$pageview_id, timestamp, event = '$pageview') AS einstieg_pv,",
    "        toUnixTimestamp(minIf(timestamp, event = '$pageview')) AS t0,",
    erster("$device_type", "geraet"),
    erster("$browser", "browser"),
    erster("$os", "os"),
    erster("$geoip_country_code", "land"),
    erster("$viewport_width", "breite"),
    `        arraySlice(arrayMap(x -> x.2, arraySort(x -> x.1, groupArrayIf(tuple(timestamp, toString(properties.$current_url)), event = '$pageview'))), 1, ${MAX_SEITEN_JE_SITZUNG}) AS seiten,`,
    `        argMinIf(tuple(${POSITION_EIGENSCHAFTEN.map((p) => `toString(properties.${p})`).join(", ")}), timestamp, event = '$pageview') AS position,`,
    zeiten(e.kaufblock, "z_kaufblock"),
    zeiten(e.kaufbereich, "z_kaufbereich"),
    zeiten(e.kaufknopf, "z_kaufknopf"),
    zeiten(e.warenkorb, "z_warenkorb"),
    zeiten(e.checkout, "z_checkout"),
    zeiten(e.kauf, "z_kauf"),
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
    "        max(toFloat(properties.$prev_pageview_max_content_percentage)) AS inhalt,",
    "        max(toFloat(properties.$prev_pageview_max_content)) AS inhalt_px,",
    "        1 AS hat_scroll",
    "    FROM events",
    "    WHERE event = '$pageleave'",
    `        AND timestamp >= ${start}`,
    `        AND timestamp < ${ereignisEnde}`,
    "        AND notEmpty(ifNull(properties.$prev_pageview_id, ''))",
    "        AND properties.$prev_pageview_max_scroll_percentage IS NOT NULL",
    "    GROUP BY properties.$prev_pageview_id",
    ") AS sc ON sc.pv = e.einstieg_pv",
    "LEFT JOIN (",
    "    SELECT distinct_id AS person, min($start_timestamp) AS erste",
    "    FROM sessions",
    `    WHERE $start_timestamp >= ${zeitpunkt(tagVerschieben(tag, -BESUCHER_RUECKBLICK_TAGE), zone)}`,
    `        AND $start_timestamp < ${ende}`,
    "        AND $pageview_count > 0",
    "    GROUP BY distinct_id",
    ") AS v ON v.person = s.distinct_id",
    `WHERE s.$start_timestamp >= ${start}`,
    `    AND s.$start_timestamp < ${ende}`,
    ...(nach ? [`    AND s.session_id > ${sqlText(nach)}`] : []),
    "ORDER BY s.session_id ASC",
    limit(anzahl),
  ].join("\n");
}

/**
 * Käufe ohne `$session_id` mit Zeitpunkt: Regel und Fenster wie `abfrageKaeufeOhneSitzung` im Seiten-Funnel (letzte
 * Sitzung derselben distinct_id vor dem Kauf, Seitenaufruf außerhalb von `/checkouts/`), dazu die Zeit des Kaufs.
 */
export function abfrageKaufZeiten(tag: string, zone: string, bisTag: string = tag): string {
  const start = zeitpunkt(tag, zone);
  const ende = zeitpunkt(tagVerschieben(bisTag, 2), zone);
  return [
    "SELECT",
    "    k.bestellung AS bestellung,",
    "    argMaxIf(v.sid, v.beginn, v.beginn < k.zeit) AS sitzung,",
    "    toUnixTimestamp(any(k.zeit)) AS zeit",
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

/** Bereich der Sitzungs-IDs eines Abschnitts (beide Grenzen eingeschlossen) */
export interface Abschnitt {
  von: string;
  bis: string;
}
const imAbschnitt = (a: Abschnitt): string => `    AND properties.$session_id >= ${sqlText(a.von)}\n    AND properties.$session_id <= ${sqlText(a.bis)}`;

/**
 * Klicks (`$autocapture` mit `$event_type` click) und Rage-Klicks je Sitzung und Element. `schmal` lässt die
 * abgeleiteten Spalten weg (Rückfall, falls PostHog sie mit einem Serverfehler ablehnt); Text und Ziel kommen dann
 * aus der Kette.
 */
export function abfrageKlicks(tag: string, zone: string, a: Abschnitt, schmal = false): string {
  return [
    "SELECT",
    "    properties.$session_id AS sitzung,",
    "    event AS ereignis,",
    "    toString(properties.$current_url) AS url,",
    `    substring(elements_chain, 1, ${KETTE_MAX}) AS kette,`,
    ...(schmal ? [] : ["    toString(properties.$el_text) AS text,", "    elements_chain_href AS href,"]),
    "    count() AS anzahl,",
    "    toUnixTimestamp(min(timestamp)) AS erst",
    "FROM events",
    `WHERE timestamp >= ${zeitpunkt(tag, zone)}`,
    `    AND timestamp < ${zeitpunkt(tagVerschieben(tag, 2), zone)}`,
    "    AND ((event = '$autocapture' AND properties.$event_type = 'click') OR event = '$rageclick')",
    imAbschnitt(a),
    `GROUP BY sitzung, ereignis, url, kette${schmal ? "" : ", text, href"}`,
    "ORDER BY sitzung ASC, erst ASC",
    limit(EREIGNIS_LIMIT),
  ].join("\n");
}

/** `buy_button_clicked` je Sitzung nach den Eigenschaften `sticky` und `weg`, mit dem Zeitpunkt des letzten Klicks. */
export function abfrageKaufknopfWege(tag: string, zone: string, a: Abschnitt): string {
  return [
    "SELECT",
    "    properties.$session_id AS sitzung,",
    "    toString(properties.sticky) AS sticky,",
    "    toString(properties.weg) AS weg,",
    "    count() AS anzahl,",
    "    toUnixTimestamp(max(timestamp)) AS letzt",
    "FROM events",
    `WHERE event = ${sqlText(SCHRITT_EREIGNIS.kaufknopf)}`,
    `    AND timestamp >= ${zeitpunkt(tag, zone)}`,
    `    AND timestamp < ${zeitpunkt(tagVerschieben(tag, 2), zone)}`,
    imAbschnitt(a),
    "GROUP BY sitzung, sticky, weg",
    "ORDER BY sitzung ASC",
    limit(EREIGNIS_LIMIT),
  ].join("\n");
}

/** `$web_vitals` je Seitenaufruf: je Wert die zuletzt gemeldete Zahl und wie oft er gemeldet wurde. */
export function abfrageTempo(tag: string, zone: string, a: Abschnitt): string {
  const wert = (w: TempoWert) => {
    const p = `properties.${TEMPO_EIGENSCHAFT[w]}`;
    return [`    argMaxIf(toFloat(${p}), timestamp, ${p} IS NOT NULL) AS ${w},`, `    countIf(${p} IS NOT NULL) AS n_${w},`];
  };
  return [
    "SELECT",
    "    properties.$session_id AS sitzung,",
    "    toString(properties.$pageview_id) AS aufruf,",
    "    any(toString(properties.$current_url)) AS url,",
    ...TEMPO_WERTE.flatMap(wert),
    "    any(toString(properties.$device_type)) AS geraet",
    "FROM events",
    "WHERE event = '$web_vitals'",
    `    AND timestamp >= ${zeitpunkt(tag, zone)}`,
    `    AND timestamp < ${zeitpunkt(tagVerschieben(tag, 2), zone)}`,
    imAbschnitt(a),
    "GROUP BY sitzung, aufruf",
    "ORDER BY sitzung ASC, aufruf ASC",
    limit(EREIGNIS_LIMIT),
  ].join("\n");
}

/**
 * Gesehene Bilder je Sitzung, Seitenaufruf und Bild: `gallery_image_viewed` (Galerie der Produktseite) und
 * `page_image_viewed` (große Bilder im Seiteninhalt). Das Theme meldet jedes Bild einmal je Seitenaufruf, sobald es
 * mindestens zur Hälfte und 0,5 s im Bild war. `erst` ist der erste Blick (Unix-Sekunden), damit „danach Kaufknopf“
 * rechnen kann.
 */
export function abfrageBilder(tag: string, zone: string, a: Abschnitt): string {
  return [
    "SELECT",
    "    properties.$session_id AS sitzung,",
    "    toString(properties.$pageview_id) AS aufruf,",
    "    event AS ereignis,",
    "    toFloat(properties.bild) AS bild,",
    "    any(toString(properties.$current_url)) AS url,",
    "    max(toFloat(properties.bilder_gesamt)) AS gesamt,",
    "    any(toString(properties.medium)) AS medium,",
    "    max(toFloat(properties.oben)) AS oben,",
    "    any(toString(properties.datei)) AS datei,",
    "    any(toString(properties.alt)) AS alt,",
    "    any(toString(properties.$device_type)) AS geraet,",
    "    toUnixTimestamp(min(timestamp)) AS erst",
    "FROM events",
    `WHERE event IN (${sqlText(BILD_EREIGNIS.galerie)}, ${sqlText(BILD_EREIGNIS.seite)})`,
    `    AND timestamp >= ${zeitpunkt(tag, zone)}`,
    `    AND timestamp < ${zeitpunkt(tagVerschieben(tag, 2), zone)}`,
    imAbschnitt(a),
    "GROUP BY sitzung, aufruf, ereignis, bild",
    "ORDER BY sitzung ASC, erst ASC",
    limit(EREIGNIS_LIMIT),
  ].join("\n");
}

/**
 * Seitenaufrufe, die die Anzahl der Bilder melden (`galerie_bilder`, `seiten_bilder` am `$pageview`). Sie sind der
 * Nenner der Bilder-Auswertung: ein Seitenaufruf mit Galerie, aber ohne Bild-Ereignis, zählt als 0 von n.
 */
export function abfrageBildAufrufe(tag: string, zone: string, a: Abschnitt): string {
  return [
    "SELECT",
    "    properties.$session_id AS sitzung,",
    "    toString(properties.$pageview_id) AS aufruf,",
    "    any(toString(properties.$current_url)) AS url,",
    "    max(toFloat(properties.galerie_bilder)) AS galerie,",
    "    max(toFloat(properties.seiten_bilder)) AS seiten,",
    "    any(toString(properties.$device_type)) AS geraet",
    "FROM events",
    "WHERE event = '$pageview'",
    "    AND (properties.galerie_bilder IS NOT NULL OR properties.seiten_bilder IS NOT NULL)",
    `    AND timestamp >= ${zeitpunkt(tag, zone)}`,
    `    AND timestamp < ${zeitpunkt(tagVerschieben(tag, 2), zone)}`,
    imAbschnitt(a),
    "GROUP BY sitzung, aufruf",
    "ORDER BY sitzung ASC, aufruf ASC",
    limit(EREIGNIS_LIMIT),
  ].join("\n");
}

const CHECKOUT_KENNZEICHEN =
  "if(notEmpty(ifNull(toString(properties.checkout_token), '')), toString(properties.checkout_token), concat('person:', distinct_id))";
const checkoutFenster = (tag: string, zone: string): string[] => [
  `    WHERE event IN (${CHECKOUT_SCHRITTE.map(sqlText).join(", ")})`,
  `        AND timestamp >= ${zeitpunkt(tagVerschieben(tag, -CHECKOUT_RUECKBLICK_TAGE), zone)}`,
  `        AND timestamp < ${zeitpunkt(tagVerschieben(tag, 2), zone)}`,
];
const checkoutAmTag = (tag: string, zone: string): string =>
  `min(timestamp) >= ${zeitpunkt(tag, zone)} AND min(timestamp) < ${zeitpunkt(tagVerschieben(tag, 1), zone)}`;

/**
 * Checkouts, deren erstes Ereignis am Tag liegt (geprüft 7 Tage zurück), gezählt je `checkout_token`, ohne Token je
 * distinct_id. Je Schritt die Anzahl der Ereignisse bis zum Ende des Folgetags, Umsatz und Währung aus dem letzten
 * `order_completed`, dazu die erste `$session_id`, falls das Pixel sie mitschickt.
 */
export function abfrageCheckouts(tag: string, zone: string): string {
  return [
    "SELECT",
    `    ${CHECKOUT_KENNZEICHEN} AS kennzeichen,`,
    "    any(distinct_id) AS person,",
    "    toUnixTimestamp(min(timestamp)) AS erst,",
    "    argMinIf(toString(properties.$session_id), timestamp, notEmpty(ifNull(toString(properties.$session_id), ''))) AS sid,",
    ...CHECKOUT_SCHRITTE.map((s) => `    countIf(event = ${sqlText(s)}) AS n_${s},`),
    "    argMaxIf(toFloat(properties.revenue), timestamp, event = 'order_completed' AND properties.revenue IS NOT NULL) AS umsatz,",
    "    argMaxIf(toString(properties.currency), timestamp, event = 'order_completed' AND properties.currency IS NOT NULL) AS waehrung",
    "FROM events",
    ...checkoutFenster(tag, zone).map((z) => z.slice(4)),
    "GROUP BY kennzeichen",
    `HAVING ${checkoutAmTag(tag, zone)}`,
    "ORDER BY kennzeichen ASC",
    "LIMIT 10000",
  ].join("\n");
}

/**
 * Rückfall für Checkouts ohne `$session_id`: die letzte Sitzung derselben distinct_id (Warenkorb-Attribut `_ph_id`)
 * vor dem ersten Ereignis des Checkouts, mit Seitenaufruf im Shop außerhalb des Checkouts (wie
 * `abfrageKaeufeOhneSitzung`), gesucht 7 Tage zurück.
 */
export function abfrageCheckoutSitzung(tag: string, zone: string): string {
  return [
    "SELECT",
    "    k.kennzeichen AS kennzeichen,",
    "    argMaxIf(v.sid, v.beginn, v.beginn < k.zeit) AS sitzung",
    "FROM (",
    `    SELECT ${CHECKOUT_KENNZEICHEN} AS kennzeichen, any(distinct_id) AS person, min(timestamp) AS zeit`,
    "    FROM events",
    ...checkoutFenster(tag, zone),
    "    GROUP BY kennzeichen",
    `    HAVING ${checkoutAmTag(tag, zone)}`,
    "        AND countIf(notEmpty(ifNull(toString(properties.$session_id), ''))) = 0",
    ") AS k",
    "INNER JOIN (",
    "    SELECT properties.$session_id AS sid, distinct_id AS person, min(timestamp) AS beginn",
    "    FROM events",
    "    WHERE event = '$pageview'",
    `        AND timestamp >= ${zeitpunkt(tagVerschieben(tag, -CHECKOUT_RUECKBLICK_TAGE), zone)}`,
    `        AND timestamp < ${zeitpunkt(tagVerschieben(tag, 1), zone)}`,
    "        AND notEmpty(ifNull(properties.$session_id, ''))",
    "        AND coalesce(properties.$current_url, '') NOT LIKE '%/checkouts/%'",
    "    GROUP BY properties.$session_id, distinct_id",
    ") AS v ON v.person = k.person",
    "GROUP BY k.kennzeichen",
    "LIMIT 10000",
  ].join("\n");
}

/** Einstiegsseite und Kennung bestimmter Sitzungen (für die Zuordnung der Checkouts). */
export function abfrageSitzungsEinstieg(tag: string, zone: string, sitzungen: string[]): string {
  return [
    "SELECT",
    "    s.session_id AS sitzung,",
    "    s.$entry_current_url AS einstieg,",
    "    s.$entry_utm_content AS utm_content",
    "FROM sessions AS s",
    `WHERE s.$start_timestamp >= ${zeitpunkt(tagVerschieben(tag, -CHECKOUT_RUECKBLICK_TAGE - 1), zone)}`,
    `    AND s.$start_timestamp < ${zeitpunkt(tagVerschieben(tag, 2), zone)}`,
    `    AND s.session_id IN (${sitzungen.map(sqlText).join(", ")})`,
    "ORDER BY s.session_id ASC",
    limit(Math.max(1, sitzungen.length)),
  ].join("\n");
}

/** Hosts, die als Test gelten (wie `zielseiteFuerSitzung`), als Muster für `match` */
const TEST_HOST_MUSTER = "^(localhost|127\\.\\d+\\.\\d+\\.\\d+|0\\.0\\.0\\.0|\\[::1\\])(:\\d+)?$|\\.(localhost|test|local)(:\\d+)?$|\\.shopifypreview\\.com$";

/** Je Ereignisname Anzahl und Sitzungen am Tag (Zeitpunkt des Ereignisses), ohne Ereignisse von Test-Hosts. */
export function abfrageEreignisse(tag: string, zone: string): string {
  return [
    "SELECT",
    "    event AS ereignis,",
    "    count() AS anzahl,",
    "    uniqIf(properties.$session_id, notEmpty(ifNull(properties.$session_id, ''))) AS sitzungen",
    "FROM events",
    `WHERE timestamp >= ${zeitpunkt(tag, zone)}`,
    `    AND timestamp < ${zeitpunkt(tagVerschieben(tag, 1), zone)}`,
    `    AND NOT match(ifNull(toString(properties.$host), ''), ${sqlText(TEST_HOST_MUSTER)})`,
    "GROUP BY event",
    "ORDER BY anzahl DESC, ereignis ASC",
    "LIMIT 500",
  ].join("\n");
}

// ─────────────────────────────── Elementkette (rein, getestet) ───────────────────────────────

export interface KettenGlied {
  tag: string;
  klassen: string[];
  id: string | null;
  text: string | null;
  href: string | null;
  ariaLabel: string | null;
  attribute: Record<string, string>;
}

/** Kette an `;` trennen, Anführungszeichen beachten (Werte können `;` enthalten). */
function teileKette(kette: string): string[] {
  const out: string[] = [];
  let teil = "";
  let inText = false;
  for (let i = 0; i < kette.length; i++) {
    const c = kette[i];
    if (c === "\\" && inText && i + 1 < kette.length) {
      teil += c + kette[++i];
      continue;
    }
    if (c === '"') inText = !inText;
    if (c === ";" && !inText) {
      if (teil) out.push(teil);
      teil = "";
      continue;
    }
    teil += c;
  }
  if (teil) out.push(teil);
  return out;
}

const ohneMaske = (s: string): string => s.replace(/\\(.)/g, "$1");
const glatt = (s: string | null | undefined, n = 120): string | null => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, n) : null;
};

/**
 * `elements_chain` von PostHog lesen. Glieder sind mit `;` getrennt, das erste ist das geklickte Element, danach die
 * Vorfahren. Ein Glied: `tag.klasse1.klasse2:attr__name="wert"…nth-child="1"nth-of-type="1"text="…"`.
 */
export function leseKette(kette: string | null | undefined): KettenGlied[] {
  if (!kette) return [];
  return teileKette(kette).map((roh) => {
    const beginn = roh.search(/:(?:attr__|attr_id=|nth-child=|nth-of-type=|text=|href=)/);
    const kopf = beginn >= 0 ? roh.slice(0, beginn) : roh.includes('="') ? roh.slice(0, roh.indexOf(":")) : roh;
    const rest = beginn >= 0 ? roh.slice(beginn + 1) : "";
    const attribute: Record<string, string> = {};
    let textWert: string | null = null;
    let hrefWert: string | null = null;
    for (const m of rest.matchAll(/([A-Za-z_][\w:.-]*)="((?:\\.|[^"\\])*)"/g)) {
      const wert = ohneMaske(m[2]);
      if (m[1] === "text") textWert = wert;
      else if (m[1] === "href") hrefWert = wert;
      else if (m[1] === "attr_id") attribute.id = attribute.id ?? wert;
      else if (m[1].startsWith("attr__")) attribute[m[1].slice(6)] = wert;
    }
    const [tag, ...kopfKlassen] = kopf.split(".");
    const klassen = attribute.class ? attribute.class.split(/\s+/).filter(Boolean) : kopfKlassen.filter(Boolean);
    return {
      tag: (tag || "").toLowerCase(),
      klassen,
      id: glatt(attribute.id, 200),
      text: glatt(textWert),
      href: text(attribute.href) ?? text(hrefWert),
      ariaLabel: glatt(attribute["aria-label"]),
      attribute,
    };
  });
}

const TRACKING_PARAMETER = /^(utm_|fbclid$|gclid$|gbraid$|wbraid$|msclkid$|ttclid$|_kx$|campaign_id$|ad_id$|adset_id$|_ph_|attributes\[_ph_|mc_|_hs|igshid$|srsltid$)/i;

/** Ziel eines Links ohne Tracking-Parameter und ohne `attributes[_ph_id]` bzw. `_ph_sid`; `ohneQuery` für den Schlüssel. */
export function bereinigeHref(href: string | null | undefined): { anzeige: string | null; ohneQuery: string | null } {
  const roh = (href ?? "").trim();
  if (!roh || /^javascript:/i.test(roh)) return { anzeige: null, ohneQuery: null };
  const raute = roh.indexOf("#");
  const vorRaute = raute >= 0 ? roh.slice(0, raute) : roh;
  const anker = raute >= 0 ? roh.slice(raute) : "";
  const frage = vorRaute.indexOf("?");
  const pfad = frage >= 0 ? vorRaute.slice(0, frage) : vorRaute;
  const query = frage >= 0 ? vorRaute.slice(frage + 1) : "";
  const bleibt = query
    .split("&")
    .filter((p) => {
      if (!p) return false;
      let name = p.split("=")[0];
      try {
        name = decodeURIComponent(name);
      } catch {
        // halb kodierte Namen bleiben, wie sie sind
      }
      return !TRACKING_PARAMETER.test(name);
    })
    .join("&");
  const ohneQuery = `${pfad}${pfad ? "" : anker}` || null;
  return { anzeige: clip(`${pfad}${bleibt ? `?${bleibt}` : ""}${anker}`, 500) || null, ohneQuery: ohneQuery ? clip(ohneQuery, 500) : null };
}

const BEDIENBAR = new Set(["a", "button", "summary", "label", "input", "select", "textarea"]);
/** Shopify hängt die Vorlage an jede id (`…-template--25650104303995__main`), das macht denselben Abschnitt je Vorlage verschieden */
const ohneVorlage = (id: string): string => id.replace(/template--\d+__/g, "");

export interface ElementBeschreibung {
  key: string;
  tag: string;
  text: string | null;
  /** unterscheidendes Attribut des Bezugselements (for, name, aria-controls, id), wichtig ohne Text */
  merkmal: string | null;
  href: string | null;
  abschnitt: string | null;
  rolle: ElementRolle;
  seite: string;
}

const hatKlasse = (g: KettenGlied, muster: RegExp): boolean => g.klassen.some((k) => muster.test(k));
const hatId = (g: KettenGlied, muster: RegExp): boolean => !!g.id && muster.test(g.id);

/** Rolle eines Elements nach festen Regeln, die erste passende gilt. `glieder` beginnt beim Bezugselement. */
export function elementRolle(glieder: KettenGlied[], href: string | null, beschriftung: string | null): ElementRolle {
  const e = glieder[0];
  if (!e) return "sonst";
  const nah = glieder.slice(0, 3);
  const alle = glieder;
  if (
    nah.some((g) => "data-ha-buy" in g.attribute || g.attribute.name === "add" || hatKlasse(g, /(^|[-_])(buy|add-to-cart|addtocart)([-_]|$)/i)) ||
    (!!href && /\/cart\/(add\b|\d+:\d)/i.test(href))
  ) {
    return "kaufknopf";
  }
  const menue = alle.some(
    (g) => g.tag === "header" || g.tag === "nav" || /drawer/.test(g.tag) || hatKlasse(g, /^(header|nav|menu|drawer)([-_]|$)|menu-drawer|cart-drawer|site-(header|nav)/i) || hatId(g, /drawer|^(header|menu|nav)/i) || /drawer|^menu/i.test(g.attribute["aria-controls"] ?? ""),
  );
  if (!menue && nah.some((g) => g.tag === "summary" || g.tag === "details" || hatKlasse(g, /accordion|(^|[-_])faq([-_]|$)/i))) return "faq";
  if (
    nah.some((g) => hatKlasse(g, /thumbnail|gallery|slider|(^|[-_])gal([-_]|$)|product__media|media-gallery/i) || hatId(g, /gallery|slider|slide-/i)) ||
    (!!beschriftung && /\b(next|previous|prev|show) (image|slide)\b|in galerieansicht|in modal öffnen|nächstes bild|vorheriges bild/i.test(beschriftung))
  ) {
    return "galerie";
  }
  if (
    (e.tag === "input" || e.tag === "label" || e.tag === "select" || e.tag === "option") &&
    (alle.some((g) => /^variant-(selects|picker|radios)$/.test(g.tag) || hatKlasse(g, /variant|swatch|product-form__input/i) || hatId(g, /variant/i)) ||
      glieder.slice(0, 4).some((g) => g.tag === "fieldset" || g.attribute.role === "radiogroup"))
  ) {
    return "variante";
  }
  if (nah.some((g) => hatKlasse(g, /swatch/i))) return "variante";
  if (menue) return "menue";
  if (e.tag === "input" || e.tag === "select" || e.tag === "textarea") return "formular";
  if (e.tag === "a") return "link";
  if (e.tag === "button" || e.attribute.role === "button") return "knopf";
  if (e.tag === "img" || e.tag === "picture" || e.tag === "video") return "bild";
  return "sonst";
}

/**
 * Ein geklicktes Element beschreiben: Bezugselement ist das erste bedienbare Glied unter den ersten fünf (Klick auf
 * das Symbol in einem Knopf zählt für den Knopf), sonst das geklickte. Text aus `$el_text`, sonst aus der Kette,
 * sonst aria-label. Abschnitt ist der nächste Vorfahre `section` mit Klasse oder ein Vorfahre mit id. Der Schlüssel
 * ist ein Hash aus Seite, tag, Text, Ziel ohne Query und Abschnitt und damit über Tage stabil.
 */
export function beschreibeElement(eingabe: { kette: string | null; url: string | null; text?: string | null; href?: string | null }): ElementBeschreibung | null {
  const seite = funnelSchluessel(eingabe.url);
  const glieder = leseKette(eingabe.kette);
  if (!seite || !glieder.length) return null;
  const vorne = glieder.slice(0, 5).findIndex((g) => BEDIENBAR.has(g.tag));
  const ab = vorne >= 0 ? vorne : 0;
  const bezug = glieder[ab];
  const davor = glieder.slice(0, ab + 1);
  const beschriftung =
    glatt(eingabe.text) ??
    davor.map((g) => g.text).find((t) => !!t) ??
    bezug.ariaLabel ??
    davor.map((g) => g.ariaLabel).find((t) => !!t) ??
    glatt(bezug.attribute.title) ??
    glatt(bezug.attribute.alt) ??
    null;
  const rohHref = text(bezug.href) ?? davor.map((g) => g.href).find((h) => !!h) ?? (bezug.tag === "a" ? text(eingabe.href) : null) ?? null;
  const href = bereinigeHref(rohHref);
  let abschnitt: string | null = null;
  for (const g of glieder.slice(ab + 1)) {
    if (g.tag === "section" && g.klassen.length) {
      abschnitt = g.klassen[0];
      break;
    }
    if (g.id) {
      abschnitt = ohneVorlage(g.id);
      break;
    }
  }
  const rolle = elementRolle(glieder.slice(ab), rohHref, beschriftung);
  const roh = text(bezug.attribute.for) ?? bezug.id ?? text(bezug.attribute["aria-controls"]) ?? text(bezug.attribute.name);
  const merkmal = roh ? glatt(ohneVorlage(roh), 120) : null;
  // Schlüssel wie im Auftrag aus Seite, tag, Text, Ziel ohne Query und Abschnitt; ohne Text trennt das Merkmal gleiche Elemente
  const key = createHash("sha1")
    .update(JSON.stringify([seite, bezug.tag, beschriftung, href.ohneQuery, abschnitt, ...(beschriftung ? [] : [merkmal])]))
    .digest("hex")
    .slice(0, 16);
  return { key, tag: bezug.tag, text: beschriftung, merkmal, href: href.anzeige, abschnitt: abschnitt ? clip(abschnitt, 200) : null, rolle, seite };
}

// ─────────────────────────────── Sitzungen lesen (rein, getestet) ───────────────────────────────

export interface SitzungFakt extends SitzungRoh {
  person: string | null;
  autocapture: number;
  kanal: string | null;
  ausstieg: string | null;
  stunde: number | null;
  geraet: string | null;
  browser: string | null;
  os: string | null;
  land: string | null;
  breite: number | null;
  /** erster Seitenaufruf, Unix-Sekunden */
  t0: number | null;
  /** Seitenaufrufe in ihrer Reihenfolge (URL), höchstens MAX_SEITEN_JE_SITZUNG */
  seiten: string[];
  /** Zeitpunkte je Schritt, aufsteigend, Unix-Sekunden */
  zeiten: Record<MessSchritt, number[]>;
  wieder: boolean;
  /** Positionen vom Theme am ersten Seitenaufruf, CSS-Pixel ab Seitenanfang; null, wenn das Theme sie nicht meldet */
  position: SitzungPosition | null;
  /** Fensterhöhe des ersten Seitenaufrufs (`$viewport_height`), CSS-Pixel */
  fensterHoehe: number | null;
  /** erreichte Tiefe der Einstiegsseite in Prozent der Seitenhöhe (unterer Fensterrand), eine Nachkommastelle; null ohne `$pageleave` */
  inhalt: number | null;
  /** dasselbe in CSS-Pixeln */
  inhaltPx: number | null;
}

export interface SitzungPosition {
  blockOben: number | null;
  blockUnten: number | null;
  knopfOben: number;
  seitenHoehe: number | null;
  fensterHoehe: number | null;
  blockImErsten: boolean | null;
  knopfImErsten: boolean | null;
}

const wahr = (x: unknown): boolean | null => {
  const t = String(x ?? "").toLowerCase();
  return t === "true" || t === "1" ? true : t === "false" || t === "0" ? false : null;
};
const pixel = (x: unknown): number | null => {
  const v = zahl(x);
  return v !== null && v >= 0 && v < 1_000_000 ? Math.round(v) : null;
};

/** Tupel `position` aus `abfrageSitzungsFakten` lesen (Reihenfolge `POSITION_EIGENSCHAFTEN`) */
export function positionAusTupel(x: unknown): { position: SitzungPosition | null; fensterHoehe: number | null } {
  const t = Array.isArray(x) ? x : [];
  const knopfOben = pixel(t[2]);
  const seite = pixel(t[3]);
  const fenster = pixel(t[4]);
  const ansicht = pixel(t[7]);
  const position: SitzungPosition | null =
    knopfOben === null
      ? null
      : { blockOben: pixel(t[0]), blockUnten: pixel(t[1]), knopfOben, seitenHoehe: seite !== null && seite > 0 ? seite : null, fensterHoehe: fenster !== null && fenster > 0 ? fenster : null, blockImErsten: wahr(t[5]), knopfImErsten: wahr(t[6]) };
  const hoehe = position?.fensterHoehe ?? (ansicht !== null && ansicht > 0 ? ansicht : null);
  return { position, fensterHoehe: hoehe };
}

const leer = (s: string | null): string | null => (s === null || s === "" || s === "null" ? null : s);

/** Eine Ergebniszeile von `abfrageSitzungsFakten` lesen. */
export function sitzungFaktAusZeile(o: Record<string, unknown>): SitzungFakt | null {
  const basis = sitzungAusZeile(o);
  if (!basis) return null;
  const stunde = zahl(o.stunde);
  const breite = zahl(o.breite);
  const inhalt = zahl(o.inhalt);
  return {
    ...basis,
    ...positionAusTupel(o.position),
    inhalt: inhalt === null ? null : Math.round(Math.max(0, Math.min(1, inhalt)) * 1000) / 10,
    inhaltPx: pixel(o.inhalt_px),
    person: text(o.person),
    autocapture: Math.max(0, zahl(o.autocapture) ?? 0),
    kanal: leer(text(o.kanal)),
    ausstieg: text(o.ausstieg),
    stunde: stunde !== null && stunde >= 0 && stunde <= 23 ? Math.trunc(stunde) : null,
    geraet: leer(text(o.geraet)),
    browser: leer(text(o.browser)),
    os: leer(text(o.os)),
    land: leer(text(o.land)),
    breite: breite !== null && breite > 0 ? Math.round(breite) : null,
    t0: zahl(o.t0),
    seiten: texte(o.seiten),
    zeiten: {
      kaufblock: zahlen(o.z_kaufblock),
      kaufbereich: zahlen(o.z_kaufbereich),
      kaufknopf: zahlen(o.z_kaufknopf),
      warenkorb: zahlen(o.z_warenkorb),
      checkout: zahlen(o.z_checkout),
      kauf: zahlen(o.z_kauf),
    },
    wieder: (zahl(o.wieder) ?? 0) > 0,
  };
}

/** Klassen der Bildschirmbreite (Viewport beim ersten Seitenaufruf), Schlüssel = untere Grenze vierstellig */
export const BREITEN_KLASSEN: { ab: number; label: string }[] = [
  { ab: 0, label: "bis 359 px" },
  { ab: 360, label: "360 bis 389 px" },
  { ab: 390, label: "390 bis 429 px" },
  { ab: 430, label: "430 bis 767 px" },
  { ab: 768, label: "768 bis 1023 px" },
  { ab: 1024, label: "1024 bis 1439 px" },
  { ab: 1440, label: "ab 1440 px" },
];

export function breitenKlasse(breite: number | null): { key: string; label: string } {
  if (breite === null || !(breite > 0)) return { key: UNBEKANNT, label: "unbekannt" };
  const k = [...BREITEN_KLASSEN].reverse().find((x) => breite >= x.ab) ?? BREITEN_KLASSEN[0];
  return { key: String(k.ab).padStart(4, "0"), label: k.label };
}

let laenderNamen: Intl.DisplayNames | null = null;
function landName(code: string): string {
  try {
    laenderNamen = laenderNamen ?? new Intl.DisplayNames(["de"], { type: "region" });
    return laenderNamen.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** Browser, die in einer App laufen (Facebook, Instagram und andere): Klicks aus Anzeigen landen meist dort */
export const istInApp = (browser: string): boolean => /facebook|instagram|tiktok|snapchat|pinterest|linkedin|webview|in-?app/i.test(browser);

/** Wert einer Sitzung je Segment-Art: Schlüssel und Label */
export function segmentWert(art: SegmentArt, s: SitzungFakt): { key: string; label: string } {
  const oder = (w: string | null): { key: string; label: string } => (w ? { key: clip(w, SCHLUESSEL_MAX), label: w } : { key: UNBEKANNT, label: "unbekannt" });
  switch (art) {
    case "geraet":
      return oder(s.geraet);
    case "browser":
      return s.browser ? { key: clip(s.browser, SCHLUESSEL_MAX), label: istInApp(s.browser) ? `${s.browser} (In-App)` : s.browser } : oder(null);
    case "os":
      return oder(s.os);
    case "land":
      return s.land ? { key: s.land.toUpperCase().slice(0, 8), label: landName(s.land) } : oder(null);
    case "stunde":
      return s.stunde === null ? oder(null) : { key: String(s.stunde).padStart(2, "0"), label: `${String(s.stunde).padStart(2, "0")} Uhr` };
    case "besucher":
      // cookieless: die distinct_id wechselt täglich, ein früherer Besuch ist nicht erkennbar
      if (s.ohneZustimmung || !s.person || s.person.startsWith("cookieless_")) return { key: "unbekannt", label: "unbekannt (ohne Cookie)" };
      return s.wieder ? { key: "wieder", label: "wieder" } : { key: "neu", label: "neu" };
    case "kanal":
      return oder(s.kanal);
    case "breite":
      return breitenKlasse(s.breite);
  }
}

/** Sekunden vom ersten Seitenaufruf bis zum ersten Ereignis des Schritts danach, null ohne Ereignis */
export function zeitBis(s: SitzungFakt, schritt: MessSchritt): number | null {
  if (s.t0 === null) return null;
  const t = s.zeiten[schritt].find((z) => z >= (s.t0 as number));
  return t === undefined ? null : Math.max(0, Math.round(t - s.t0));
}

/** Zweite Seite der Sitzung: der erste Seitenaufruf nach dem Einstieg mit anderem Seitenschlüssel, sonst „(keine)“ */
export function folgeseite(s: SitzungFakt): string {
  const einstieg = funnelSchluessel(s.seiten[0] ?? s.einstieg);
  for (const u of s.seiten.slice(1)) {
    const k = funnelSchluessel(u);
    if (k && k !== einstieg) return k;
  }
  return OHNE_FOLGESEITE;
}

// ─────────────────────────────── Fakten bauen (rein, getestet) ───────────────────────────────

export interface FaktZeile {
  art: FaktArt | GruppenArt;
  zielseite: string;
  kennung: string;
  schluessel: string;
  label: string;
  sitzungen: number;
  ereignisse: number;
  kaufblock: number | null;
  kaufbereich: number | null;
  kaufknopf: number | null;
  warenkorb: number | null;
  checkout: number | null;
  kauf: number | null;
  extra: Record<string, unknown>;
}

const plus = (m: Record<string, number>, k: number | string, n = 1) => {
  m[String(k)] = (m[String(k)] ?? 0) + n;
};

class Sammler {
  private m = new Map<string, FaktZeile>();
  constructor(private gemessen: Gemessen | null) {}
  nimm(art: FaktArt, zielseite: string, kennung: string, schluessel: string, label: string, extra: () => Record<string, unknown> = () => ({})): FaktZeile {
    const z: Pick<FaktZeile, "art" | "zielseite" | "kennung" | "schluessel"> = { art, zielseite: clip(zielseite), kennung: clip(kennung), schluessel: clip(schluessel, SCHLUESSEL_MAX) };
    const key = JSON.stringify([z.art, z.zielseite, z.kennung, z.schluessel]);
    let f = this.m.get(key);
    if (!f) {
      const g = this.gemessen;
      f = {
        ...z,
        label: clip(label),
        sitzungen: 0,
        ereignisse: 0,
        kaufblock: g?.kaufblock ? 0 : null,
        kaufbereich: g?.kaufbereich ? 0 : null,
        kaufknopf: g?.kaufknopf ? 0 : null,
        warenkorb: g?.warenkorb ? 0 : null,
        checkout: g?.checkout ? 0 : null,
        kauf: g?.kauf ? 0 : null,
        extra: extra(),
      };
      this.m.set(key, f);
    }
    return f;
  }
  /** Sitzung mit ihren Schritten in die Zeile zählen */
  zaehle(f: FaktZeile, s: SitzungRoh): void {
    f.sitzungen += 1;
    for (const schritt of MESS_SCHRITTE) {
      const w = f[schritt];
      if (w !== null && s[schritt]) f[schritt] = w + 1;
    }
  }
  alle(): FaktZeile[] {
    return [...this.m.values()];
  }
}

export interface SitzungMitSeite {
  s: SitzungFakt;
  zielseite: string;
  kennung: string;
}

/** Sitzungen mit gültiger Einstiegsseite, Tests ausgeschlossen (wie im Seiten-Funnel) */
export function gueltigeSitzungen(sitzungen: SitzungFakt[]): { gueltig: SitzungMitSeite[]; ausgeschlossen: number } {
  const gueltig: SitzungMitSeite[] = [];
  let ausgeschlossen = 0;
  for (const s of sitzungen) {
    const zielseite = zielseiteFuerSitzung(s.einstieg);
    if (!zielseite) ausgeschlossen++;
    else gueltig.push({ s, zielseite: clip(zielseite), kennung: clip(s.utmContent) });
  }
  return { gueltig, ausgeschlossen };
}

export interface PositionExtra {
  /** Sitzungen mit Positionen vom Theme */
  mitPosition: number;
  blockOben: Record<string, number>;
  blockUnten: Record<string, number>;
  knopfOben: Record<string, number>;
  /** Seitenhöhe vom Theme, gerundet auf SEITENHOEHE_RASTER */
  seitenHoehe: Record<string, number>;
  /** Seitenhöhe aus `$prev_pageview_max_content` geteilt durch den Anteil (Rückfall ohne Theme-Wert), gerundet */
  seitenHoeheGerechnet: Record<string, number>;
  fensterHoehe: Record<string, number>;
  fensterBreite: Record<string, number>;
  /** erreichte Tiefe in Prozent der Seitenhöhe → Sitzungen */
  inhaltVerteilung: Record<string, number>;
  /** erreichte Tiefe in CSS-Pixeln (unterer Fensterrand), gerundet auf SEITENHOEHE_RASTER → Sitzungen */
  inhaltPxVerteilung: Record<string, number>;
  blockImErsten: number;
  blockImErstenBasis: number;
  knopfImErsten: number;
  knopfImErstenBasis: number;
  /**
   * Einzelne Sitzungen mit gemessener Tiefe: `$session_id`, Tiefe in CSS-Pixeln (null ohne Pixelwert) und in Prozent der
   * Seitenhöhe. Höchstens MAX_EINZELNE_JE_ZEILE je Zeile; die Ansicht nutzt sie nur, wenn ein Ausschnitt so wenige
   * Sitzungen hat, dass jede einzeln gezeigt wird. Seit 29.09.2026 (Version 5).
   */
  einzeln?: EinzelneTiefe[];
}

export interface EinzelneTiefe {
  id: string;
  px: number | null;
  pz: number;
}

const leerePosition = (): PositionExtra => ({
  mitPosition: 0,
  blockOben: {},
  blockUnten: {},
  knopfOben: {},
  seitenHoehe: {},
  seitenHoeheGerechnet: {},
  fensterHoehe: {},
  fensterBreite: {},
  inhaltVerteilung: {},
  inhaltPxVerteilung: {},
  blockImErsten: 0,
  blockImErstenBasis: 0,
  knopfImErsten: 0,
  knopfImErstenBasis: 0,
  einzeln: [],
});

const aufRaster = (x: number, raster: number): number => Math.round(x / raster) * raster;

/** Eine Sitzung in die Positions-Verteilungen ihres Geräts zählen */
export function zaehlePosition(x: PositionExtra, s: SitzungFakt): void {
  const p = s.position;
  if (p) {
    x.mitPosition += 1;
    if (p.blockOben !== null) plus(x.blockOben, p.blockOben);
    if (p.blockUnten !== null) plus(x.blockUnten, p.blockUnten);
    plus(x.knopfOben, p.knopfOben);
    if (p.seitenHoehe !== null) plus(x.seitenHoehe, aufRaster(p.seitenHoehe, SEITENHOEHE_RASTER));
    if (p.blockImErsten !== null) {
      x.blockImErstenBasis += 1;
      if (p.blockImErsten) x.blockImErsten += 1;
    }
    if (p.knopfImErsten !== null) {
      x.knopfImErstenBasis += 1;
      if (p.knopfImErsten) x.knopfImErsten += 1;
    }
  }
  if (s.fensterHoehe !== null) plus(x.fensterHoehe, s.fensterHoehe);
  if (s.breite !== null) plus(x.fensterBreite, s.breite);
  if (s.inhalt !== null) {
    plus(x.inhaltVerteilung, s.inhalt);
    if (s.inhaltPx !== null) plus(x.inhaltPxVerteilung, aufRaster(s.inhaltPx, SEITENHOEHE_RASTER));
    // Seitenhöhe ohne Theme-Wert: erreichte Pixel geteilt durch den erreichten Anteil
    if (s.inhaltPx !== null && s.inhaltPx > 0 && s.inhalt > 0) plus(x.seitenHoeheGerechnet, aufRaster(s.inhaltPx / (s.inhalt / 100), SEITENHOEHE_RASTER));
    const einzeln = (x.einzeln ??= []);
    if (einzeln.length < MAX_EINZELNE_JE_ZEILE) einzeln.push({ id: clip(s.sitzung, 80), px: s.inhaltPx === null ? null : aufRaster(s.inhaltPx, SEITENHOEHE_RASTER), pz: s.inhalt });
  }
}

// ─────────────────────────────── Gruppen nach dem Ergebnis (rein, getestet) ───────────────────────────────

/**
 * Gruppe einer Sitzung nach ihrem Ergebnis: `gekauft` mit zugeordnetem Kauf, `abbrecher` mit Kaufknopf-Klick, Warenkorb
 * oder Checkout ohne Kauf, sonst null (der Rest steht nur in den Gesamtzeilen). Der Kauf muss vorher zugeordnet sein
 * (auch der Rückfall über die distinct_id).
 */
export function gruppeDerSitzung(s: Pick<SitzungRoh, "kauf" | "kaufknopf" | "warenkorb" | "checkout">): FaktGruppe | null {
  if (s.kauf) return "gekauft";
  return s.kaufknopf || s.warenkorb || s.checkout ? "abbrecher" : null;
}

export const gruppenArt = (art: FaktArt | typeof ART_FUNNEL_GRUPPE, gruppe: FaktGruppe): GruppenArt => `${art}${GRUPPEN_TRENNER}${gruppe}`;

/** Art und Gruppe einer gespeicherten Art: `position#gekauft` wird zu { art: "position", gruppe: "gekauft" } */
export function teileArt(art: string): { art: string; gruppe: FaktGruppe | null } {
  const i = art.lastIndexOf(GRUPPEN_TRENNER);
  if (i < 0) return { art, gruppe: null };
  const g = art.slice(i + 1);
  return (FAKT_GRUPPEN as readonly string[]).includes(g) ? { art: art.slice(0, i), gruppe: g as FaktGruppe } : { art, gruppe: null };
}

/** Schlüssel einer Funnel-Zeile der Gruppe: Kampagne und Quelle, gekürzt und mit Hash, damit er eindeutig bleibt */
export function funnelSchluesselDerZeile(utmCampaign: string, utmSource: string): string {
  const hash = createHash("sha1").update(JSON.stringify([utmCampaign, utmSource])).digest("hex").slice(0, 12);
  return `${hash}|${clip(utmCampaign, 120)}|${clip(utmSource, 50)}`;
}

/** Funnel-Tageszeilen einer Gruppe als Fakten: Schritte in den Spalten, die übrigen Felder von `SeitenFunnelTag` in `extra` */
export function funnelFaktenDerGruppe(sitzungen: SitzungMitSeite[], gemessen: Gemessen, gruppe: FaktGruppe): FaktZeile[] {
  return aggregiereSitzungen(sitzungen.map((x) => x.s), gemessen).zeilen.map((z) => ({
    art: gruppenArt(ART_FUNNEL_GRUPPE, gruppe),
    zielseite: z.zielseite,
    kennung: z.kennung,
    schluessel: funnelSchluesselDerZeile(z.utmCampaign, z.utmSource),
    label: clip(z.utmCampaign || z.utmSource || "ohne Kampagne"),
    sitzungen: z.sitzungen,
    ereignisse: 0,
    kaufblock: z.kaufblock,
    kaufbereich: z.kaufbereich,
    kaufknopf: z.kaufknopf,
    warenkorb: z.warenkorb,
    checkout: z.checkout,
    kauf: z.kauf,
    extra: { utmCampaign: z.utmCampaign, utmSource: z.utmSource, zielseiteUrl: z.zielseiteUrl, mitVorstufe: z.mitVorstufe, absprung: z.absprung, absprungBasis: z.absprungBasis, scrollVerteilung: z.scrollVerteilung, dauerVerteilung: z.dauerVerteilung, ohneZustimmung: z.ohneZustimmung },
  }));
}

export interface GruppenEingabe {
  sitzungen: SitzungMitSeite[];
  klicks: KlickRoh[];
  wege: KaufknopfWegRoh[];
  tempo: TempoRoh[];
  bilder: BildRoh[];
  bildAufrufe: BildAufrufRoh[];
  gemessen: Gemessen;
  maxElemente?: number;
}

/**
 * Dieselben Fakten noch einmal nur für die Sitzungen der Gruppen `gekauft` und `abbrecher`, unter der Art
 * `<art>#<gruppe>`, dazu ihre Funnel-Tageszeilen. Jede Gruppe ist eine Teilmenge der Sitzungen des Tages: deshalb lässt
 * sich `nicht_gekauft` als Gesamt minus `gekauft` rechnen. Hilfszeilen „gekürzt“ entstehen für Gruppen nicht.
 */
export function faktenDerGruppen(e: GruppenEingabe): { zeilen: FaktZeile[]; sitzungen: Record<FaktGruppe, number> } {
  const zeilen: FaktZeile[] = [];
  const sitzungen = Object.fromEntries(FAKT_GRUPPEN.map((g) => [g, 0])) as Record<FaktGruppe, number>;
  const erlaubt = new Set<string>(GRUPPEN_FAKT_ARTEN);
  for (const gruppe of FAKT_GRUPPEN) {
    const teil = e.sitzungen.filter((x) => gruppeDerSitzung(x.s) === gruppe);
    sitzungen[gruppe] = teil.length;
    if (!teil.length) continue;
    const basis = [
      ...faktenAusSitzungen(teil, e.gemessen),
      ...faktenAusKlicks(e.klicks, teil, e.gemessen, e.maxElemente ?? MAX_ELEMENTE_JE_TAG_UND_SEITE).zeilen.filter((z) => z.extra.marker !== "gekuerzt"),
      ...faktenAusKaufknopfWegen(e.wege, teil, e.gemessen),
      ...faktenAusTempo(e.tempo, teil),
      ...faktenAusBildern(e.bilder, e.bildAufrufe, teil, e.gemessen),
    ];
    for (const z of basis) if (erlaubt.has(z.art)) zeilen.push({ ...z, art: gruppenArt(z.art as FaktArt, gruppe) });
    zeilen.push(...funnelFaktenDerGruppe(teil, e.gemessen, gruppe));
  }
  return { zeilen, sitzungen };
}

/** Segmente, Position, Zeit bis zum Schritt, Folgeseite und Ausstieg aus den Sitzungen eines Tages. */
export function faktenAusSitzungen(sitzungen: SitzungMitSeite[], gemessen: Gemessen): FaktZeile[] {
  const sa = new Sammler(gemessen);
  const ohneSchritte = new Sammler(null);
  const segmentExtra = () => ({ absprung: 0, absprungBasis: 0, scrollVerteilung: {}, dauerVerteilung: {}, ohneZustimmung: 0 });
  for (const { s, zielseite, kennung } of sitzungen) {
    for (const art of SEGMENT_ARTEN) {
      const w = segmentWert(art, s);
      const f = sa.nimm(art, zielseite, kennung, w.key, w.label, segmentExtra);
      sa.zaehle(f, s);
      const x = f.extra as { absprung: number; absprungBasis: number; scrollVerteilung: Record<string, number>; dauerVerteilung: Record<string, number>; ohneZustimmung: number };
      if (s.seitenaufrufe !== null) {
        x.absprungBasis += 1;
        if (s.seitenaufrufe === 1) x.absprung += 1;
      }
      if (s.scroll !== null) plus(x.scrollVerteilung, s.scroll);
      if (s.dauer !== null) plus(x.dauerVerteilung, s.dauer);
      if (s.ohneZustimmung) x.ohneZustimmung += 1;
    }
    const geraet = segmentWert("geraet", s);
    const pos = sa.nimm("position", zielseite, kennung, geraet.key, geraet.label, () => ({ ...leerePosition() }));
    sa.zaehle(pos, s);
    zaehlePosition(pos.extra as unknown as PositionExtra, s);
    for (const schritt of ZEIT_SCHRITTE) {
      if (!gemessen[schritt] || !s[schritt]) continue;
      const sek = zeitBis(s, schritt);
      if (sek === null) continue;
      const f = ohneSchritte.nimm("zeit_bis", zielseite, kennung, schritt, schritt, () => ({ verteilung: {} }));
      f.sitzungen += 1;
      f.ereignisse += 1;
      plus((f.extra as { verteilung: Record<string, number> }).verteilung, sek);
    }
    const folge = folgeseite(s);
    sa.zaehle(sa.nimm("folgeseite", zielseite, kennung, folge, folge === OHNE_FOLGESEITE ? OHNE_FOLGESEITE : funnelLabel(folge)), s);
    const aus = funnelSchluessel(s.ausstieg) ?? funnelSchluessel(s.seiten[s.seiten.length - 1]) ?? UNBEKANNT;
    sa.zaehle(sa.nimm("ausstieg", zielseite, kennung, aus, aus === UNBEKANNT ? "unbekannt" : funnelLabel(aus)), s);
  }
  return [...sa.alle(), ...ohneSchritte.alle()];
}

export interface KlickRoh {
  sitzung: string;
  ereignis: string;
  url: string | null;
  kette: string | null;
  text: string | null;
  href: string | null;
  anzahl: number;
  /** erster Klick, Unix-Sekunden */
  erst: number | null;
}

export function klickAusZeile(o: Record<string, unknown>): KlickRoh | null {
  const sitzung = text(o.sitzung);
  const ereignis = text(o.ereignis);
  if (!sitzung || !ereignis) return null;
  return { sitzung, ereignis, url: text(o.url), kette: text(o.kette), text: leer(text(o.text)), href: leer(text(o.href)), anzahl: Math.max(1, zahl(o.anzahl) ?? 1), erst: zahl(o.erst) };
}

/** Erster Zeitpunkt des Schritts nach `ab` (Unix-Sekunden) */
const danach = (zeiten: number[], ab: number | null): boolean => ab !== null && zeiten.some((z) => z >= ab);

/**
 * Klicks zu Element-Fakten: je (Einstiegsseite, Kennung, Element) die Sitzungen mit Klick, die Klicks, die
 * Rage-Klicks, die Schritte dieser Sitzungen und wie viele NACH dem ersten Klick den Kaufknopf klickten bzw. kauften.
 * Je Seite des Klicks bleiben höchstens `maxJeSeite` Elemente (nach Sitzungen), der Rest fällt weg und wird als
 * Hilfszeile `__gekuerzt__` vermerkt. Dazu die Hilfszeilen `__mit_klick__` und `__gesehen__|<seite>`.
 */
export function faktenAusKlicks(klicks: KlickRoh[], sitzungen: SitzungMitSeite[], gemessen: Gemessen, maxJeSeite = MAX_ELEMENTE_JE_TAG_UND_SEITE): { zeilen: FaktZeile[]; gekuerzt: boolean } {
  const jeSitzung = new Map(sitzungen.map((x) => [x.s.sitzung, x]));
  const sa = new Sammler(gemessen);
  const hilfe = new Sammler(null);
  // je Sitzung und Element zusammenfassen
  const jeElement = new Map<string, { x: SitzungMitSeite; e: ElementBeschreibung; klicks: number; rage: number; erst: number | null }>();
  const mitKlick = new Set<string>();
  for (const k of klicks) {
    const x = jeSitzung.get(k.sitzung);
    if (!x) continue;
    const e = beschreibeElement(k);
    if (!e || !zielseiteFuerSitzung(k.url)) continue;
    const rage = k.ereignis === "$rageclick";
    const key = `${k.sitzung}\u0000${e.key}`;
    const v = jeElement.get(key) ?? { x, e, klicks: 0, rage: 0, erst: null };
    if (rage) v.rage += k.anzahl;
    else v.klicks += k.anzahl;
    if (k.erst !== null && (v.erst === null || k.erst < v.erst)) v.erst = k.erst;
    jeElement.set(key, v);
    mitKlick.add(k.sitzung);
  }
  // Obergrenze je Seite des Klicks, nach Sitzungen über alle Einstiege und Kennungen
  const rang = new Map<string, Map<string, number>>();
  for (const v of jeElement.values()) {
    const m = rang.get(v.e.seite) ?? new Map<string, number>();
    m.set(v.e.key, (m.get(v.e.key) ?? 0) + 1);
    rang.set(v.e.seite, m);
  }
  const bleibt = new Set<string>();
  let gekuerzt = false;
  for (const [seite, m] of rang) {
    const sortiert = [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    for (const [key] of sortiert.slice(0, maxJeSeite)) bleibt.add(key);
    if (sortiert.length > maxJeSeite) {
      gekuerzt = true;
      const f = hilfe.nimm("element", "", "", `${MARKER.gekuerzt}|${seite}`, "weggefallene Elemente", () => ({ marker: "gekuerzt", seite }));
      f.ereignisse += sortiert.length - maxJeSeite;
    }
  }
  for (const v of jeElement.values()) {
    if (!bleibt.has(v.e.key)) continue;
    const { s } = v.x;
    const f = sa.nimm("element", v.x.zielseite, v.x.kennung, v.e.key, v.e.text ?? v.e.tag, () => ({
      tag: v.e.tag,
      text: v.e.text,
      merkmal: v.e.merkmal,
      href: v.e.href,
      abschnitt: v.e.abschnitt,
      seite: v.e.seite,
      rolle: v.e.rolle,
      rageKlicks: 0,
      rageSitzungen: 0,
      danachKaufknopf: gemessen.kaufknopf ? 0 : null,
      danachKauf: gemessen.kauf ? 0 : null,
    }));
    sa.zaehle(f, s);
    f.ereignisse += v.klicks;
    const x = f.extra as { rageKlicks: number; rageSitzungen: number; danachKaufknopf: number | null; danachKauf: number | null };
    x.rageKlicks += v.rage;
    if (v.rage > 0) x.rageSitzungen += 1;
    if (x.danachKaufknopf !== null && s.kaufknopf && danach(s.zeiten.kaufknopf, v.erst)) x.danachKaufknopf += 1;
    if (x.danachKauf !== null && s.kauf && danach(s.zeiten.kauf, v.erst)) x.danachKauf += 1;
  }
  for (const x of sitzungen) {
    if (mitKlick.has(x.s.sitzung)) hilfe.nimm("element", x.zielseite, x.kennung, MARKER.mitKlick, "Sitzungen mit Klick", () => ({ marker: "mit_klick" })).sitzungen += 1;
    const gesehen = new Set([x.zielseite, ...x.s.seiten.map((u) => funnelSchluessel(u)).filter((k): k is string => !!k)]);
    for (const seite of gesehen) {
      hilfe.nimm("element", x.zielseite, x.kennung, `${MARKER.gesehen}|${seite}`, "Sitzungen mit Aufruf der Seite", () => ({ marker: "gesehen", seite })).sitzungen += 1;
    }
  }
  return { zeilen: [...sa.alle(), ...hilfe.alle()], gekuerzt };
}

export interface KaufknopfWegRoh {
  sitzung: string;
  sticky: boolean;
  weg: string;
  anzahl: number;
  letzt: number | null;
}

export function kaufknopfWegAusZeile(o: Record<string, unknown>): KaufknopfWegRoh | null {
  const sitzung = text(o.sitzung);
  if (!sitzung) return null;
  const sticky = String(o.sticky ?? "").toLowerCase();
  return { sitzung, sticky: sticky === "true" || sticky === "1", weg: leer(text(o.weg)) ?? UNBEKANNT, anzahl: Math.max(1, zahl(o.anzahl) ?? 1), letzt: zahl(o.letzt) };
}

/** Name eines Wegs zum Kaufknopf aus `weg` (formular, permalink) und `sticky` */
export function kaufknopfWegName(weg: string, sticky: boolean): string {
  const art = weg === "formular" ? "Kaufformular" : weg === "permalink" ? "Direkter Kauf-Link" : weg === UNBEKANNT ? "Weg unbekannt" : weg;
  return sticky ? `Sticky-Leiste (${art})` : weg === "formular" ? "Kaufbox (Kaufformular)" : art;
}

/** `buy_button_clicked` nach Weg: Sitzungen mit Klick nach dem ersten Seitenaufruf (Regel der Schritte). */
export function faktenAusKaufknopfWegen(wege: KaufknopfWegRoh[], sitzungen: SitzungMitSeite[], gemessen: Gemessen): FaktZeile[] {
  const jeSitzung = new Map(sitzungen.map((x) => [x.s.sitzung, x]));
  const sa = new Sammler(gemessen);
  for (const w of wege) {
    const x = jeSitzung.get(w.sitzung);
    if (!x || x.s.t0 === null || w.letzt === null || w.letzt < x.s.t0) continue;
    const key = `${w.weg}|${w.sticky ? "sticky" : "fest"}`;
    const f = sa.nimm("kaufknopf_weg", x.zielseite, x.kennung, key, kaufknopfWegName(w.weg, w.sticky), () => ({ weg: w.weg, sticky: w.sticky }));
    sa.zaehle(f, x.s);
    f.ereignisse += w.anzahl;
  }
  return sa.alle();
}

export interface TempoRoh {
  sitzung: string;
  url: string | null;
  geraet: string | null;
  werte: Record<TempoWert, number | null>;
}

export function tempoAusZeile(o: Record<string, unknown>): TempoRoh | null {
  const sitzung = text(o.sitzung);
  if (!sitzung) return null;
  const wert = (w: TempoWert): number | null => {
    const v = zahl(o[w]);
    return (zahl(o[`n_${w}`]) ?? 0) > 0 && v !== null && v >= 0 ? v : null;
  };
  return { sitzung, url: text(o.url), geraet: leer(text(o.geraet)), werte: { lcp: wert("lcp"), inp: wert("inp"), cls: wert("cls"), fcp: wert("fcp") } };
}

/** Wert auf den Eimer runden (LCP und FCP 100 ms, INP 10 ms, CLS 0,01), als Schlüssel der Verteilung */
export function tempoEimer(w: TempoWert, wert: number): string {
  const schritt = TEMPO_EIMER[w];
  const n = Math.round(wert / schritt) * schritt;
  return w === "cls" ? n.toFixed(2) : String(Math.round(n));
}

/**
 * Web Vitals je Seite des Aufrufs und Gerät. `zielseite` ist hier die Seite des Aufrufs (nicht der Einstieg),
 * `kennung` die der Sitzung, Schlüssel `<seite>|<geraet>`. `ereignisse` zählt Seitenaufrufe mit mindestens einem Wert,
 * `sitzungen` die Sitzungen dazu.
 */
export function faktenAusTempo(messungen: TempoRoh[], sitzungen: SitzungMitSeite[]): FaktZeile[] {
  const jeSitzung = new Map(sitzungen.map((x) => [x.s.sitzung, x]));
  const sa = new Sammler(null);
  const gezaehlt = new Set<string>();
  for (const m of messungen) {
    const x = jeSitzung.get(m.sitzung);
    const seite = zielseiteFuerSitzung(m.url);
    if (!x || !seite || !TEMPO_WERTE.some((w) => m.werte[w] !== null)) continue;
    const geraet = m.geraet ?? x.s.geraet ?? UNBEKANNT;
    const schluessel = `${clip(seite, SCHLUESSEL_MAX - 40)}|${clip(geraet, 30)}`;
    const f = sa.nimm("tempo", seite, x.kennung, schluessel, `${funnelLabel(seite)} · ${geraet}`, () => ({ geraet, seite, lcp: {}, inp: {}, cls: {}, fcp: {} }));
    f.ereignisse += 1;
    const einmal = `${m.sitzung}\u0000${seite}\u0000${geraet}\u0000${x.kennung}`;
    if (!gezaehlt.has(einmal)) {
      gezaehlt.add(einmal);
      f.sitzungen += 1;
    }
    for (const w of TEMPO_WERTE) {
      const v = m.werte[w];
      if (v !== null) plus(f.extra[w] as Record<string, number>, tempoEimer(w, v));
    }
  }
  return sa.alle();
}

// ─────────────────────────────── Bilder (rein, getestet) ───────────────────────────────

export type BildArt = "galerie" | "seite";
/** Höchste Bildnummer, die gelesen wird (Schutz vor kaputten Werten) */
export const MAX_BILDNUMMER = 60;

export interface BildRoh {
  sitzung: string;
  art: BildArt;
  url: string | null;
  /** Nummer des Bilds, 1 bis n */
  bild: number;
  /** gemeldete Anzahl der Bilder, null wenn das Ereignis sie nicht trägt */
  gesamt: number | null;
  medium: "bild" | "video" | null;
  oben: number | null;
  datei: string | null;
  alt: string | null;
  geraet: string | null;
  /** erster Blick, Unix-Sekunden */
  erst: number | null;
}

export interface BildAufrufRoh {
  sitzung: string;
  url: string | null;
  galerie: number | null;
  seiten: number | null;
  geraet: string | null;
}

const anzahlBilder = (x: unknown): number | null => {
  const v = zahl(x);
  return v !== null && v >= 1 && v <= MAX_BILDNUMMER ? Math.round(v) : null;
};

export function bildAusZeile(o: Record<string, unknown>): BildRoh | null {
  const sitzung = text(o.sitzung);
  const ereignis = text(o.ereignis);
  const bild = anzahlBilder(o.bild);
  if (!sitzung || bild === null || (ereignis !== BILD_EREIGNIS.galerie && ereignis !== BILD_EREIGNIS.seite)) return null;
  const medium = leer(text(o.medium))?.toLowerCase() ?? null;
  return {
    sitzung,
    art: ereignis === BILD_EREIGNIS.galerie ? "galerie" : "seite",
    url: text(o.url),
    bild,
    gesamt: anzahlBilder(o.gesamt),
    medium: medium === "video" ? "video" : medium === "bild" ? "bild" : null,
    oben: pixel(o.oben),
    datei: clip(leer(text(o.datei)), 200) || null,
    alt: clip(leer(text(o.alt)), 80) || null,
    geraet: leer(text(o.geraet)),
    erst: zahl(o.erst),
  };
}

export function bildAufrufAusZeile(o: Record<string, unknown>): BildAufrufRoh | null {
  const sitzung = text(o.sitzung);
  if (!sitzung) return null;
  return { sitzung, url: text(o.url), galerie: anzahlBilder(o.galerie), seiten: anzahlBilder(o.seiten), geraet: leer(text(o.geraet)) };
}

/** `extra` einer Zeile der Arten `bilder_galerie` und `bilder_seite` */
export interface BilderExtra {
  seite: string;
  geraet: string;
  /** k gesehene Bilder → Sitzungen (0 zählt mit) */
  gesehen: Record<string, number>;
  /** n vorhandene Bilder → Sitzungen */
  gesamt: Record<string, number>;
  /** Sitzungen, die alle n Bilder gesehen haben */
  alle: number;
  jeBild: Record<string, { gesehen: number; danachKaufknopf: number | null; video: number; oben: Record<string, number>; datei: string | null; alt: string | null }>;
}

export const BILD_FAKT_ART: Record<BildArt, "bilder_galerie" | "bilder_seite"> = { galerie: "bilder_galerie", seite: "bilder_seite" };

/**
 * Bilder zu Fakten: je (Seite des Aufrufs, Kennung der Sitzung, Gerät) und Art die Sitzungen mit Seitenaufruf (Nenner)
 * und was sie gesehen haben. Eine Sitzung zählt je Seite einmal, auch bei mehreren Aufrufen derselben Seite: gesehen
 * ist ein Bild, wenn es in einem der Aufrufe gemeldet wurde, n ist die größte gemeldete Anzahl. Sitzungen, die das
 * Theme nicht kennt (kein Seitenaufruf mit Bildanzahl und kein Bild-Ereignis), stehen nicht im Nenner. Seiten auf
 * Test-Hosts und Sitzungen mit Test-Einstieg zählen nicht.
 */
export function faktenAusBildern(bilder: BildRoh[], aufrufe: BildAufrufRoh[], sitzungen: SitzungMitSeite[], gemessen: Gemessen): FaktZeile[] {
  const jeSitzung = new Map(sitzungen.map((x) => [x.s.sitzung, x]));
  interface Gruppe {
    x: SitzungMitSeite;
    art: BildArt;
    seite: string;
    geraet: string | null;
    gesamt: number;
    ereignisse: number;
    gesehen: Map<number, { erst: number | null; video: boolean; oben: number | null; datei: string | null; alt: string | null }>;
  }
  const gruppen = new Map<string, Gruppe>();
  const nimm = (sitzung: string, art: BildArt, url: string | null, geraet: string | null): Gruppe | null => {
    const x = jeSitzung.get(sitzung);
    const seite = zielseiteFuerSitzung(url);
    if (!x || !seite) return null;
    const key = `${sitzung}\u0000${art}\u0000${seite}`;
    let g = gruppen.get(key);
    if (!g) {
      g = { x, art, seite, geraet: null, gesamt: 0, ereignisse: 0, gesehen: new Map() };
      gruppen.set(key, g);
    }
    if (!g.geraet && geraet) g.geraet = geraet;
    return g;
  };
  for (const a of aufrufe) {
    for (const [art, n] of [["galerie", a.galerie], ["seite", a.seiten]] as const) {
      if (n === null) continue;
      const g = nimm(a.sitzung, art, a.url, a.geraet);
      if (g) g.gesamt = Math.max(g.gesamt, art === "seite" ? Math.min(n, MAX_SEITENBILDER) : n);
    }
  }
  for (const b of bilder) {
    const g = nimm(b.sitzung, b.art, b.url, b.geraet);
    if (!g) continue;
    g.ereignisse += 1;
    g.gesamt = Math.max(g.gesamt, b.gesamt ?? 0, b.bild);
    const alt = g.gesehen.get(b.bild);
    if (!alt) g.gesehen.set(b.bild, { erst: b.erst, video: b.medium === "video", oben: b.oben, datei: b.datei, alt: b.alt });
    else {
      if (b.erst !== null && (alt.erst === null || b.erst < alt.erst)) alt.erst = b.erst;
      alt.video = alt.video || b.medium === "video";
      alt.oben = alt.oben ?? b.oben;
      alt.datei = alt.datei ?? b.datei;
      alt.alt = alt.alt ?? b.alt;
    }
  }
  const sa = new Sammler(gemessen);
  for (const g of gruppen.values()) {
    if (g.gesamt <= 0) continue;
    const geraet = g.geraet ?? g.x.s.geraet ?? UNBEKANNT;
    const f = sa.nimm(BILD_FAKT_ART[g.art], g.seite, g.x.kennung, clip(geraet, 60), `${funnelLabel(g.seite)} · ${geraet}`, () => ({ seite: g.seite, geraet, gesehen: {}, gesamt: {}, alle: 0, jeBild: {} }) as unknown as Record<string, unknown>);
    sa.zaehle(f, g.x.s);
    f.ereignisse += g.ereignisse;
    const x = f.extra as unknown as BilderExtra;
    const k = [...g.gesehen.keys()].filter((nr) => nr <= g.gesamt).length;
    plus(x.gesehen, k);
    plus(x.gesamt, g.gesamt);
    if (k >= g.gesamt) x.alle += 1;
    for (const [nr, b] of g.gesehen) {
      const j = (x.jeBild[String(nr)] ??= { gesehen: 0, danachKaufknopf: gemessen.kaufknopf ? 0 : null, video: 0, oben: {}, datei: null, alt: null });
      j.gesehen += 1;
      if (b.video) j.video += 1;
      if (b.oben !== null) plus(j.oben, aufRaster(b.oben, SEITENHOEHE_RASTER));
      j.datei = j.datei ?? b.datei;
      j.alt = j.alt ?? b.alt;
      if (j.danachKaufknopf !== null && g.x.s.kaufknopf && danach(g.x.s.zeiten.kaufknopf, b.erst)) j.danachKaufknopf += 1;
    }
  }
  return sa.alle();
}

export interface CheckoutRoh {
  kennzeichen: string;
  person: string | null;
  sid: string | null;
  schritte: Record<CheckoutSchrittId, number>;
  umsatz: number | null;
  waehrung: string | null;
}

export function checkoutAusZeile(o: Record<string, unknown>): CheckoutRoh | null {
  const kennzeichen = text(o.kennzeichen);
  if (!kennzeichen) return null;
  const schritte = Object.fromEntries(CHECKOUT_SCHRITTE.map((s) => [s, Math.max(0, zahl(o[`n_${s}`]) ?? 0)])) as Record<CheckoutSchrittId, number>;
  const kauf = schritte.order_completed > 0;
  const umsatz = zahl(o.umsatz);
  return { kennzeichen, person: text(o.person), sid: leer(text(o.sid)), schritte, umsatz: kauf && umsatz !== null ? umsatz : null, waehrung: kauf ? leer(text(o.waehrung)) : null };
}

/**
 * Checkouts zu Fakten: je (Einstiegsseite, Kennung der zugeordneten Sitzung, Schritt) die Checkouts, die den Schritt
 * gemeldet haben (in `sitzungen`), die Ereignisse und in `extra` ob zugeordnet. Ohne Zuordnung bleiben Zielseite und
 * Kennung leer. Die Hilfszeile `__alle__` trägt alle Checkouts der Gruppe, Käufe und Umsatz je Währung. Checkouts,
 * deren Sitzung auf einer Testseite begann, zählen nicht.
 */
export function faktenAusCheckouts(checkouts: CheckoutRoh[], sitzungZu: Map<string, string>, einstieg: Map<string, { einstieg: string | null; kennung: string | null }>): FaktZeile[] {
  const sa = new Sammler(null);
  for (const c of checkouts) {
    const sid = c.sid ?? sitzungZu.get(c.kennzeichen) ?? null;
    const info = sid ? einstieg.get(sid) : undefined;
    let zielseite = "";
    let kennung = "";
    let zugeordnet = false;
    if (info) {
      const seite = zielseiteFuerSitzung(info.einstieg);
      if (!seite) continue;
      zielseite = seite;
      kennung = info.kennung ?? "";
      zugeordnet = true;
    }
    const alle = sa.nimm("checkout", zielseite, kennung, MARKER.alle, "Checkouts", () => ({ marker: "alle", zugeordnet, kaeufe: 0, umsatz: {} }));
    alle.sitzungen += 1;
    const x = alle.extra as { kaeufe: number; umsatz: Record<string, number> };
    if (c.schritte.order_completed > 0) {
      x.kaeufe += 1;
      if (c.umsatz !== null) x.umsatz[c.waehrung ?? ""] = Math.round(((x.umsatz[c.waehrung ?? ""] ?? 0) + c.umsatz) * 100) / 100;
    }
    for (const s of CHECKOUT_SCHRITTE) {
      if (c.schritte[s] <= 0) continue;
      const f = sa.nimm("checkout", zielseite, kennung, s, s, () => ({ zugeordnet }));
      f.sitzungen += 1;
      f.ereignisse += c.schritte[s];
    }
  }
  return sa.alle();
}

/** Ereignisse des Tages zu Fakten (ohne Zielseite und Kennung, Filter der Ansicht wirken hier nicht). */
export function faktenAusEreignissen(objekte: Record<string, unknown>[]): FaktZeile[] {
  const sa = new Sammler(null);
  for (const o of objekte) {
    const name = text(o.ereignis);
    if (!name) continue;
    const f = sa.nimm("ereignis", "", "", name, name);
    f.ereignisse += Math.max(0, zahl(o.anzahl) ?? 0);
    f.sitzungen += Math.max(0, zahl(o.sitzungen) ?? 0);
  }
  return sa.alle();
}

/** Sitzungen in Abschnitte teilen, bemessen an den erwarteten Ereignissen (Zähler der sessions-Tabelle). */
export function abschnitte(sitzungen: SitzungFakt[], gewicht = ABSCHNITT_GEWICHT): Abschnitt[] {
  const sortiert = [...sitzungen].sort((a, b) => (a.sitzung < b.sitzung ? -1 : a.sitzung > b.sitzung ? 1 : 0));
  const out: Abschnitt[] = [];
  let von: string | null = null;
  let bis = "";
  let summe = 0;
  for (const s of sortiert) {
    const g = s.autocapture + (s.seitenaufrufe ?? 0) + 5;
    if (von !== null && summe + g > gewicht) {
      out.push({ von, bis });
      von = null;
      summe = 0;
    }
    if (von === null) von = s.sitzung;
    bis = s.sitzung;
    summe += g;
  }
  if (von !== null) out.push({ von, bis });
  return out;
}

// ─────────────────────────────── Import ───────────────────────────────

export interface FaktenImportOptionen {
  fetch?: typeof fetch;
  seitenGroesse?: number;
  /** fertiger Client (Tests) */
  client?: PosthogClient;
  /** Obergrenze der Elemente je Seite (Tests) */
  maxElemente?: number;
  /** Gewicht je Abschnitt (Tests) */
  abschnittGewicht?: number;
}

export interface SeitenFaktenImportErgebnis {
  tag: string;
  sitzungen: number;
  ausgeschlossen: number;
  zeilen: number;
  /** Zeilen je Art, Hilfszeilen mitgezählt */
  jeArt: Record<FaktArt, number>;
  /** Elemente über der Obergrenze weggefallen */
  gekuerzt: boolean;
  checkouts: number;
  abfragen: number;
  /** Sitzungen und Zeilen je Gruppe (`<art>#gekauft`, `<art>#abbrecher`); die Zeilen zählen in `zeilen` mit, nicht in `jeArt` */
  gruppen: Record<FaktGruppe, { sitzungen: number; zeilen: number }>;
}

async function holeSitzungen(pc: PosthogClient, tag: string, zone: string, groesse: number, zaehler: { n: number }): Promise<SitzungFakt[]> {
  const sitzungen: SitzungFakt[] = [];
  let nach: string | null = null;
  for (let seite = 1; seite <= MAX_SEITEN_ABRUFE; seite++) {
    zaehler.n++;
    const r = await pc.hogql(abfrageSitzungsFakten(tag, zone, nach, groesse), `zovany: Seiten-Analyse Sitzungen ${tag} (${seite})`);
    for (const o of r.objekte) {
      const s = sitzungFaktAusZeile(o);
      if (s) sitzungen.push(s);
    }
    if (r.objekte.length < groesse) return sitzungen;
    const letzte = text(r.objekte[r.objekte.length - 1]?.sitzung);
    if (!letzte || letzte === nach) return sitzungen;
    nach = letzte;
  }
  throw new SeitenFunnelFehler(`Mehr als ${MAX_SEITEN_ABRUFE * groesse} Sitzungen an einem Tag, Import abgebrochen`, 422);
}

function pruefeVollstaendig(zeilen: number, was: string, tag: string): void {
  if (zeilen >= EREIGNIS_LIMIT) throw new SeitenFunnelFehler(`${was} am ${tag}: Antwort erreicht die Zeilengrenze (${EREIGNIS_LIMIT}), Import abgebrochen`, 422);
}

/** Klicks eines Abschnitts; lehnt PostHog die abgeleiteten Spalten ab, noch einmal nur mit der Kette. */
async function holeKlicks(pc: PosthogClient, tag: string, zone: string, a: Abschnitt, zaehler: { n: number }): Promise<KlickRoh[]> {
  let objekte: Record<string, unknown>[];
  try {
    zaehler.n++;
    objekte = (await pc.hogql(abfrageKlicks(tag, zone, a), `zovany: Seiten-Analyse Klicks ${tag}`)).objekte;
  } catch (err) {
    if (!(err instanceof PosthogApiError) || err.status === 401 || err.status === 403 || err.status === 429) throw err;
    zaehler.n++;
    objekte = (await pc.hogql(abfrageKlicks(tag, zone, a, true), `zovany: Seiten-Analyse Klicks ${tag} (nur Kette)`)).objekte;
  }
  pruefeVollstaendig(objekte.length, "Klicks", tag);
  return objekte.map(klickAusZeile).filter((k): k is KlickRoh => !!k);
}

const leereArten = (): Record<FaktArt, number> => Object.fromEntries(FAKT_ARTEN.map((a) => [a, 0])) as Record<FaktArt, number>;

/** Fakten eines Tages aus PostHog lesen und bauen, ohne zu speichern (Tests, Live-Prüfung). */
export async function leseSeitenFakten(pc: PosthogClient, tag: string, zone: string, gm: Gemessen, opt: FaktenImportOptionen = {}): Promise<{ zeilen: FaktZeile[]; ergebnis: SeitenFaktenImportErgebnis }> {
  const zaehler = { n: 0 };
  const roh = await holeSitzungen(pc, tag, zone, opt.seitenGroesse ?? SEITENGROESSE, zaehler);
  if (gm.kauf) {
    zaehler.n++;
    const k = await pc.hogql(abfrageKaufZeiten(tag, zone), `zovany: Seiten-Analyse Käufe ohne Sitzung ${tag}`);
    const jeSitzung = new Map(roh.map((s) => [s.sitzung, s]));
    for (const o of k.objekte) {
      const s = jeSitzung.get(text(o.sitzung) ?? "");
      if (!s) continue;
      s.kauf = true;
      const zeit = zahl(o.zeit);
      if (zeit !== null) s.zeiten.kauf = [...s.zeiten.kauf, zeit].sort((a, b) => a - b);
    }
  }
  const { gueltig, ausgeschlossen } = gueltigeSitzungen(roh);
  const klicks: KlickRoh[] = [];
  const wege: KaufknopfWegRoh[] = [];
  const tempo: TempoRoh[] = [];
  const bilder: BildRoh[] = [];
  const bildAufrufe: BildAufrufRoh[] = [];
  for (const a of abschnitte(gueltig.map((x) => x.s), opt.abschnittGewicht ?? ABSCHNITT_GEWICHT)) {
    klicks.push(...(await holeKlicks(pc, tag, zone, a, zaehler)));
    zaehler.n++;
    const w = await pc.hogql(abfrageKaufknopfWege(tag, zone, a), `zovany: Seiten-Analyse Kaufknopf-Wege ${tag}`);
    pruefeVollstaendig(w.objekte.length, "Kaufknopf-Wege", tag);
    wege.push(...w.objekte.map(kaufknopfWegAusZeile).filter((x): x is KaufknopfWegRoh => !!x));
    zaehler.n++;
    const t = await pc.hogql(abfrageTempo(tag, zone, a), `zovany: Seiten-Analyse Tempo ${tag}`);
    pruefeVollstaendig(t.objekte.length, "Web Vitals", tag);
    tempo.push(...t.objekte.map(tempoAusZeile).filter((x): x is TempoRoh => !!x));
    zaehler.n++;
    const b = await pc.hogql(abfrageBilder(tag, zone, a), `zovany: Seiten-Analyse Bilder ${tag}`);
    pruefeVollstaendig(b.objekte.length, "Bilder", tag);
    bilder.push(...b.objekte.map(bildAusZeile).filter((x): x is BildRoh => !!x));
    zaehler.n++;
    const ba = await pc.hogql(abfrageBildAufrufe(tag, zone, a), `zovany: Seiten-Analyse Bildaufrufe ${tag}`);
    pruefeVollstaendig(ba.objekte.length, "Seitenaufrufe mit Bildern", tag);
    bildAufrufe.push(...ba.objekte.map(bildAufrufAusZeile).filter((x): x is BildAufrufRoh => !!x));
  }
  zaehler.n++;
  const c = await pc.hogql(abfrageCheckouts(tag, zone), `zovany: Seiten-Analyse Checkouts ${tag}`);
  const checkouts = c.objekte.map(checkoutAusZeile).filter((x): x is CheckoutRoh => !!x);
  const sitzungZu = new Map<string, string>();
  if (checkouts.some((x) => !x.sid)) {
    zaehler.n++;
    const r = await pc.hogql(abfrageCheckoutSitzung(tag, zone), `zovany: Seiten-Analyse Checkout-Sitzung ${tag}`);
    for (const o of r.objekte) {
      const k = text(o.kennzeichen);
      const s = text(o.sitzung);
      if (k && s) sitzungZu.set(k, s);
    }
  }
  const einstieg = new Map<string, { einstieg: string | null; kennung: string | null }>(roh.map((s) => [s.sitzung, { einstieg: s.einstieg, kennung: s.utmContent }]));
  const fehlend = [...new Set(checkouts.map((x) => x.sid ?? sitzungZu.get(x.kennzeichen)).filter((s): s is string => !!s && !einstieg.has(s)))];
  for (let i = 0; i < fehlend.length; i += 500) {
    zaehler.n++;
    const r = await pc.hogql(abfrageSitzungsEinstieg(tag, zone, fehlend.slice(i, i + 500)), `zovany: Seiten-Analyse Checkout-Einstieg ${tag}`);
    for (const o of r.objekte) {
      const s = text(o.sitzung);
      if (s) einstieg.set(s, { einstieg: text(o.einstieg), kennung: text(o.utm_content) });
    }
  }
  zaehler.n++;
  const e = await pc.hogql(abfrageEreignisse(tag, zone), `zovany: Seiten-Analyse Ereignisse ${tag}`);

  const ausKlicks = faktenAusKlicks(klicks, gueltig, gm, opt.maxElemente ?? MAX_ELEMENTE_JE_TAG_UND_SEITE);
  const ausCheckouts = faktenAusCheckouts(checkouts, sitzungZu, einstieg);
  const lauf: FaktZeile = {
    art: "ereignis",
    zielseite: "",
    kennung: "",
    schluessel: MARKER.import,
    label: "Import",
    sitzungen: gueltig.length,
    ereignisse: 0,
    kaufblock: null,
    kaufbereich: null,
    kaufknopf: null,
    warenkorb: null,
    checkout: null,
    kauf: null,
    extra: { marker: "import", ausgeschlossen, zeitzone: zone, gekuerzt: ausKlicks.gekuerzt, gemessen: gm, gruppen: true },
  };
  const ausGruppen = faktenDerGruppen({ sitzungen: gueltig, klicks, wege, tempo, bilder, bildAufrufe, gemessen: gm, maxElemente: opt.maxElemente });
  const zeilen: FaktZeile[] = [
    ...faktenAusSitzungen(gueltig, gm),
    ...ausKlicks.zeilen,
    ...faktenAusKaufknopfWegen(wege, gueltig, gm),
    ...faktenAusTempo(tempo, gueltig),
    ...faktenAusBildern(bilder, bildAufrufe, gueltig, gm),
    ...ausCheckouts,
    ...faktenAusEreignissen(e.objekte),
    lauf,
    ...ausGruppen.zeilen,
  ];
  const jeArt = leereArten();
  const gruppen = Object.fromEntries(FAKT_GRUPPEN.map((g) => [g, { sitzungen: ausGruppen.sitzungen[g], zeilen: 0 }])) as SeitenFaktenImportErgebnis["gruppen"];
  for (const z of zeilen) {
    const t = teileArt(z.art);
    if (t.gruppe) gruppen[t.gruppe].zeilen += 1;
    else jeArt[z.art as FaktArt] += 1;
  }
  return {
    zeilen,
    ergebnis: {
      tag,
      sitzungen: gueltig.length,
      ausgeschlossen,
      zeilen: zeilen.length,
      jeArt,
      gekuerzt: ausKlicks.gekuerzt,
      checkouts: ausCheckouts.filter((z) => z.schluessel === MARKER.alle).reduce((n, z) => n + z.sitzungen, 0),
      abfragen: zaehler.n,
      gruppen,
    },
  };
}

const STAPEL = 500;

/**
 * Tagesfakten importieren, je Tag idempotent: alle Zeilen des Tages je Kunde werden in einer Transaktion ersetzt
 * (außer Art `kaufknopf_seite`, die der Seiten-Funnel-Import schreibt).
 * Wirft bei fehlender Verbindung oder PostHog-Fehler. Die Verbindung wird hier nicht angefasst (Status und letzter
 * Fehler gehören dem Seiten-Funnel-Import), damit ein Fehler der Fakten den Funnel nicht als gescheitert zeigt.
 */
export async function importiereSeitenFakten(clientId: string, tageEingabe: string[], opt: FaktenImportOptionen = {}): Promise<SeitenFaktenImportErgebnis[]> {
  const tage = [...new Set(tageEingabe)].sort();
  if (!tage.length) return [];
  if (tage.some((t) => !istGueltigerTag(t))) throw new SeitenFunnelFehler("Tag im Format JJJJ-MM-TT angeben");
  const creds = await getPosthogCredentials(clientId);
  if (!creds) throw new SeitenFunnelFehler("PostHog ist für diesen Kunden nicht verbunden", 400);
  const pc = opt.client ?? posthogClientAus(creds, opt.fetch);
  const zone = creds.zeitzone;
  const g = await pc.hogql(abfrageSchritteGemessen(tage[0], tage[tage.length - 1], zone), "zovany: Seiten-Analyse Schritte gemessen");
  const gemessen = gemessenJeTag(g.objekte, tage[0], tage, zone);
  const ergebnisse: SeitenFaktenImportErgebnis[] = [];
  for (const tag of tage) {
    const { zeilen, ergebnis } = await leseSeitenFakten(pc, tag, zone, gemessen.get(tag) as Gemessen, opt);
    const datum = alsDatum(tag);
    const daten = zeilen.map((z) => ({ clientId, tag: datum, ...z, extra: z.extra as object }));
    const stapel: (typeof daten)[] = [];
    for (let i = 0; i < daten.length; i += STAPEL) stapel.push(daten.slice(i, i + STAPEL));
    await prisma.$transaction([prisma.seitenFaktTag.deleteMany({ where: { clientId, tag: datum, art: { not: ART_KAUFKNOPF_SEITE } } }), ...stapel.map((data) => prisma.seitenFaktTag.createMany({ data }))]);
    ergebnisse.push({ ...ergebnis, abfragen: ergebnis.abfragen + (tag === tage[0] ? 1 : 0) });
  }
  return ergebnisse;
}

/**
 * Für den Tagesreport-Cron und den manuellen Import: Fakten nach dem Seiten-Funnel ziehen. Wirft nie, Fehler stehen
 * im Ergebnis, damit der Funnel-Import davon unberührt bleibt.
 */
export async function importiereFaktenSicher(clientId: string, tage: string[], opt: FaktenImportOptionen = {}): Promise<{ ok: true; tage: SeitenFaktenImportErgebnis[] } | { ok: false; error: string }> {
  try {
    return { ok: true, tage: await importiereSeitenFakten(clientId, tage, opt) };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error("[Seiten-Analyse] Import", clientId, tage.join(","), error);
    return { ok: false, error: error.slice(0, 500) };
  }
}

/**
 * Für den Tagesreport-Cron: alle verbundenen Kunden, Kunden parallel, je Kunde die Tage nacheinander. Läuft nach dem
 * Seiten-Funnel-Import (nicht daneben), damit je Projekt nie mehr als eine Abfrage gleichzeitig läuft. Wirft nie.
 */
export async function importiereFaktenFuerCron(tage: string[]): Promise<Array<{ clientId: string; tag: string; ok: boolean; sitzungen?: number; zeilen?: number; error?: string }>> {
  const conns = await prisma.posthogConnection.findMany({ select: { clientId: true } }).catch(() => []);
  const teile = await Promise.all(
    conns.map(async ({ clientId }) => {
      const r = await importiereFaktenSicher(clientId, tage);
      return r.ok ? r.tage.map((x) => ({ clientId, tag: x.tag, ok: true, sitzungen: x.sitzungen, zeilen: x.zeilen })) : tage.map((tag) => ({ clientId, tag, ok: false, error: r.error }));
    }),
  );
  return teile.flat();
}
