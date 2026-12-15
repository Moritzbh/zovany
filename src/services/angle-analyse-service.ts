/**
 * ANGLE-ANALYSE-SERVICE: welcher Angle trägt im gewählten Zeitraum. Regeln in `docs/ANGLE-ANALYSE.md`,
 * Vertrag in `src/types/angle-analyse.ts`.
 *
 * Aufbau:
 * - `berechneAngleAnalyse`  Rechenkern ohne Datenbank und ohne Netz (Urteil, Signale, Phase, Empfehlungen).
 * - `baueMitZugang`         liest Meta live (nur GET) und ruft den Kern; Zuordnung, Katalog und DB2 kommen von außen.
 *                           Ohne Datenbank, auch für `scripts/test-angle-analyse.ts`.
 * - `angleAnalyse`          lädt Zuordnung, Katalog, Grenzen und DB2 aus der Datenbank, eine Stunde zwischengespeichert.
 *
 * Meta-Aufrufe je Auswertung: Konto, Insights je Anzeige für Zeitraum und Vorperiode, Kontoausgaben der letzten
 * 30 Tage, dazu Status und Vorschaubild der Anzeigen, die nicht im Meta-Import liegen (Blöcke zu 50).
 */

import { unstable_cache } from "next/cache";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { isClaudeConfigured } from "@/lib/claude";
import { prisma } from "@/lib/prisma";
import { REPORT_TYPE, heuteIn, mergeSettings, tagVerschieben } from "@/services/tagesreport-service";
import { funnelAusNamen, spalteMitRolle } from "@/services/creative-matrix-auto";
import { alsWerte, ladeKopf } from "@/services/creative-matrix-service";
import { ANGLE_ANGEBOT } from "@/lib/prompts/angle-katalog";
import {
  ANALYSE_ZEITRAEUME,
  GEWINNER_MIN_KAEUFE,
  LEERE_TIEFE,
  OHNE_ANGLE,
  SIGNAL_ABSTAND,
  URTEIL_FAKTOR,
  VERGLEICH_MIN,
  VERLIERER_MIN_ANZEIGEN,
  WARENKORB_MIN,
  type AnalyseZeitraum,
  type AngleAnalyse,
  type AngleAnzeige,
  type AngleEmpfehlung,
  type AngleSignal,
  type AngleStatusHand,
  type AngleTiefe,
  type AngleUrteil,
  type AngleWerte,
  type AngleZeile,
  type EmpfehlungArt,
  type FunnelStufe,
  type KontoPhase,
  type StufeQuelle,
} from "@/types/angle-analyse";
import type { Tagesreport, TagesreportSettings } from "@/types/tagesreport";
import { metaLesen, metaUrl, MetaLeseFehler } from "@/lib/meta-lesen";
import { anzeigenSummen, ausgabenSumme, importDecktAb, type AnzeigenSumme } from "@/services/meta-daten-service";

/** Ab diesem Anteil nicht zugeordneter Ausgaben steht „zuordnen“ an erster Stelle. */
export const ZUORDNEN_AB = 0.3;
/** Ermüdung: CPA um mehr als diesen Anteil über der Vorperiode. */
export const ERMUEDUNG_ANSTIEG = 0.25;
/** Klumpen: ein Angle trägt mehr als diesen Anteil der Ausgaben. */
export const KLUMPEN_AB = 0.6;
/** Ältere Einordnung (`angle-einordnung.ts`) schreibt „sonstiges“, wenn kein Angle passt: zählt als nicht zugeordnet. */
const SONSTIGES = "sonstiges";
const MAX_NEU_TESTEN = 3;
/** Ein Angle hat eine Funnel-Stufe, wenn sie mindestens diesen Anteil seiner Ausgaben (mit Stufe) trägt, sonst gemischt. */
export const STUFE_ANTEIL = 0.6;
/** Ab so vielen Angles mit Warenkorb-Abbruch steht eine Empfehlung für das ganze Konto vorn. */
export const KONTO_ABBRUCH_AB = 3;
/** Parameter, die bestimmen, WELCHE Seite geladen wird. Alles andere (utm, fbclid, gclid …) fällt weg. */
const SEITEN_PARAMETER = ["view"];
const STUFEN: readonly FunnelStufe[] = ["TOF", "MOF", "BOF"];

export class AngleAnalyseFehler extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "AngleAnalyseFehler";
  }
}

export const cacheTag = (clientId: string) => `angle-analyse-${clientId}`;

export function istZeitraum(x: number): x is AnalyseZeitraum {
  return (ANALYSE_ZEITRAEUME as readonly number[]).includes(x);
}

// ── Eingabe des Rechenkerns ──────────────────────────────────────────────────

/** Eine Anzeige in einem Zeitraum, Käufe, Warenkorb und Umsatz im Fenster 7 Tage nach Klick. */
export interface MetaAnzeigenZeile {
  adId: string;
  name: string;
  kampagne: string;
  anzeigengruppe: string;
  ausgaben: number;
  impressionen: number;
  linkKlicks: number;
  warenkorb: number;
  kaeufe: number;
  umsatz: number;
}

export type ZuordnungQuelle = "vorschlag" | "claude" | "manuell" | "namen";

export interface ZuordnungZeile {
  adId: string;
  angle: string;
  quelle: ZuordnungQuelle;
  konfidenz: number | null;
}

/** Tiefe immer mit allen fünf Feldern, fehlende und leere als null. */
export function volleTiefe(t: Partial<AngleTiefe> | null | undefined): AngleTiefe {
  return {
    desire: t?.desire?.trim() || null,
    schmerz: t?.schmerz?.trim() || null,
    emotion: t?.emotion?.trim() || null,
    moment: t?.moment?.trim() || null,
    beleg: t?.beleg?.trim() || null,
  };
}

export interface KatalogZeile {
  id: string;
  name: string;
  kernaussage: string | null;
  avatar: string | null;
  produkt: string | null;
  /** Tiefe aus dem Katalog; fehlt sie, steht in der Zeile `LEERE_TIEFE` */
  tiefe?: Partial<AngleTiefe>;
  statusHand: AngleStatusHand | null;
}

export interface AnzeigenInfo {
  name?: string | null;
  kampagne?: string | null;
  anzeigengruppe?: string | null;
  vorschauBild?: string | null;
  aktiv?: boolean;
  /** Funnel-Stufe der Anzeige; der Rechenkern leitet nichts selbst ab */
  stufe?: FunnelStufe | null;
  stufeQuelle?: StufeQuelle | null;
  /** Zielseite ohne Tracking-Parameter, siehe `zielseiteAus` */
  zielseite?: string | null;
}

export const istStufe = (x: unknown): x is FunnelStufe => typeof x === "string" && (STUFEN as readonly string[]).includes(x);

/** Zielseite einer Anzeige: Host ohne www plus Pfad, nur bestimmende Parameter (view) bleiben. null ohne lesbare Adresse. */
export function zielseiteAus(linkUrl: string | null | undefined): string | null {
  const roh = linkUrl?.trim();
  if (!roh) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(roh) ? roh : `https://${roh}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, "");
    if (!host) return null;
    const pfad = u.pathname.replace(/\/+$/, "");
    const q = SEITEN_PARAMETER.flatMap((k) => {
      const v = u.searchParams.get(k);
      return v ? [`${k}=${v}`] : [];
    });
    return `${host}${pfad}${q.length ? `?${q.join("&")}` : ""}`;
  } catch {
    return null;
  }
}

/**
 * Funnel-Stufe einer Anzeige, Reihenfolge: Creative-Matrix, dann Namen (Kampagne, Gruppe, Anzeige), dann der
 * Angebots-Angle (reine Angebots-Anzeigen sind Bottom of Funnel). Sonst unbekannt.
 */
export function stufeFuer(
  matrix: string | null | undefined,
  namen: (string | null | undefined)[],
  angle: string | null | undefined,
): { stufe: FunnelStufe | null; stufeQuelle: StufeQuelle | null } {
  const m = matrix?.trim().toUpperCase();
  if (istStufe(m)) return { stufe: m, stufeQuelle: "matrix" };
  // Reine Angebots-Anzeigen sind Bottom of Funnel, auch wenn die Zielgruppe „Broad“ heißt (Vorgabe 29.09.2026).
  // Wer es anders will, setzt die Stufe in der Creative-Matrix, die gewinnt immer.
  if (angle && angle.trim().toLowerCase() === ANGLE_ANGEBOT.toLowerCase()) return { stufe: "BOF", stufeQuelle: "angebot" };
  const n = funnelAusNamen(...namen);
  if (n) return { stufe: n, stufeQuelle: "namen" };
  return { stufe: null, stufeQuelle: null };
}

/** DB2 je Anzeige aus den Tagesreports eines Zeitraums. `tage` = Tage mit Report. */
export interface Db2Eingabe {
  tage: number;
  jeAnzeige: Record<string, number>;
}

export interface AnalyseEingabe {
  zeitraum: { tage: AnalyseZeitraum; von: string; bis: string; vorVon: string; vorBis: string };
  waehrung: string;
  grenzen: { cpaSkalieren: number; cpaHalten: number; cpaBreakEven: number };
  zeilen: MetaAnzeigenZeile[];
  vorZeilen: MetaAnzeigenZeile[];
  db2: Db2Eingabe | null;
  vorDb2?: Db2Eingabe | null;
  zuordnungen: ZuordnungZeile[];
  katalog: KatalogZeile[];
  anzeigen: Record<string, AnzeigenInfo>;
  ausgaben30: number;
  claudeBereit: boolean;
  gelesenAm?: string;
}

// ── Rechenhelfer ─────────────────────────────────────────────────────────────

const n = (x: unknown): number => {
  const v = typeof x === "string" ? parseFloat(x) : Number(x);
  return Number.isFinite(v) ? v : 0;
};
const schluessel = (s: string) => s.trim().toLowerCase();
const tausender = (x: number) => String(Math.round(Math.abs(x))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
/** Betrag auf ganze Einheiten, deutsche Schreibweise: 1.234 € */
const geld = (x: number, w: string) => `${x < 0 && Math.round(x) !== 0 ? "minus " : ""}${tausender(x)} ${w === "EUR" ? "€" : w}`;
const prozent = (anteil: number) => `${Math.round(anteil * 100)} %`;
const komma = (x: number, stellen = 2) => x.toFixed(stellen).replace(".", ",");
const mehrzahl = (zahl: number, eins: string, viele: string) => `${zahl} ${zahl === 1 ? eins : viele}`;

interface Summe {
  ausgaben: number;
  impressionen: number;
  linkKlicks: number;
  warenkorb: number;
  kaeufe: number;
  umsatz: number;
}

const leereSumme = (): Summe => ({ ausgaben: 0, impressionen: 0, linkKlicks: 0, warenkorb: 0, kaeufe: 0, umsatz: 0 });

function addiere(s: Summe, z: Summe): void {
  s.ausgaben += z.ausgaben;
  s.impressionen += z.impressionen;
  s.linkKlicks += z.linkKlicks;
  s.warenkorb += z.warenkorb;
  s.kaeufe += z.kaeufe;
  s.umsatz += z.umsatz;
}

function werteAus(s: Summe, db2: number | null, db2Tage: number): AngleWerte {
  return {
    ausgaben: s.ausgaben,
    impressionen: s.impressionen,
    linkKlicks: s.linkKlicks,
    warenkorb: s.warenkorb,
    kaeufe: s.kaeufe,
    umsatz: s.umsatz,
    ctr: s.impressionen > 0 ? (s.linkKlicks / s.impressionen) * 100 : null,
    warenkorbJeKlick: s.linkKlicks > 0 ? (s.warenkorb / s.linkKlicks) * 100 : null,
    kaufrateJeKlick: s.linkKlicks > 0 ? (s.kaeufe / s.linkKlicks) * 100 : null,
    kaufJeWarenkorb: s.warenkorb > 0 && s.kaeufe <= s.warenkorb ? (s.kaeufe / s.warenkorb) * 100 : null,
    cpa: s.kaeufe > 0 ? s.ausgaben / s.kaeufe : null,
    roas: s.ausgaben > 0 ? s.umsatz / s.ausgaben : null,
    db2,
    db2Tage,
  };
}

/** DB2 einer Gruppe von Anzeigen: Summe der Anzeigen, die in den Reports vorkommen; null, wenn keine vorkommt. */
function db2Von(adIds: string[], db2: Db2Eingabe | null | undefined): number | null {
  if (!db2 || db2.tage <= 0) return null;
  let summe = 0;
  let treffer = 0;
  for (const id of adIds) {
    const v = db2.jeAnzeige[id];
    if (typeof v === "number" && Number.isFinite(v)) {
      summe += v;
      treffer++;
    }
  }
  return treffer > 0 ? summe : null;
}

/**
 * Urteil nach den Grenzen des Vertrags. `minAnzeigen` = 1 auf Anzeigenebene (dort gibt es die Mindestzahl nicht).
 */
export function urteilFuer(
  w: { ausgaben: number; kaeufe: number; cpa: number | null },
  grenzen: { cpaHalten: number; cpaBreakEven: number },
  anzeigenMitAusgaben: number,
  minAnzeigen = VERLIERER_MIN_ANZEIGEN,
): AngleUrteil {
  if (w.ausgaben <= 0) return "ungetestet";
  const urteilAb = URTEIL_FAKTOR * grenzen.cpaBreakEven;
  if (w.ausgaben < urteilAb) return "zu_frueh";
  if (w.cpa !== null && w.cpa <= grenzen.cpaHalten && w.kaeufe >= GEWINNER_MIN_KAEUFE) return "gewinner";
  if (w.cpa !== null && w.cpa <= grenzen.cpaBreakEven) return "knapp";
  return anzeigenMitAusgaben >= minAnzeigen ? "verlierer" : "zu_frueh";
}

// ── Rechenkern ───────────────────────────────────────────────────────────────

interface Gruppe {
  angle: string;
  katalog: KatalogZeile | null;
  adIds: Set<string>;
}

export function berechneAngleAnalyse(e: AnalyseEingabe): AngleAnalyse {
  const w = e.waehrung || "EUR";
  const grenzen = { ...e.grenzen, urteilAb: URTEIL_FAKTOR * e.grenzen.cpaBreakEven };

  // Zeilen je Anzeige zusammenführen (Meta liefert je Anzeige eine Zeile, doppelte werden addiert)
  const sammle = (zeilen: MetaAnzeigenZeile[]) => {
    const m = new Map<string, MetaAnzeigenZeile>();
    for (const z of zeilen) {
      if (!z.adId) continue;
      const b = m.get(z.adId);
      if (b) addiere(b, z);
      else m.set(z.adId, { ...z });
    }
    return m;
  };
  const jetzt = sammle(e.zeilen);
  const vorher = sammle(e.vorZeilen);

  const katalogVon = new Map(e.katalog.map((k) => [schluessel(k.name), k]));
  const zuordnungVon = new Map<string, ZuordnungZeile>();
  for (const z of e.zuordnungen) {
    const name = z.angle?.trim();
    if (!z.adId || !name || schluessel(name) === SONSTIGES || schluessel(name) === schluessel(OHNE_ANGLE)) continue;
    zuordnungVon.set(z.adId, { ...z, angle: katalogVon.get(schluessel(name))?.name ?? name });
  }

  const gruppen = new Map<string, Gruppe>();
  const gruppe = (angle: string): Gruppe => {
    const k = schluessel(angle);
    let g = gruppen.get(k);
    if (!g) {
      g = { angle, katalog: katalogVon.get(k) ?? null, adIds: new Set() };
      gruppen.set(k, g);
    }
    return g;
  };
  for (const k of e.katalog) gruppe(k.name);
  for (const adId of new Set([...jetzt.keys(), ...vorher.keys()])) {
    gruppe(zuordnungVon.get(adId)?.angle ?? OHNE_ANGLE).adIds.add(adId);
  }

  const kontoSumme = leereSumme();
  for (const z of jetzt.values()) addiere(kontoSumme, z);
  const konto = werteAus(kontoSumme, db2Von([...jetzt.keys()], e.db2), e.db2?.tage ?? 0);

  // Erster Durchgang: Werte, Urteil, Funnel-Stufe und Zielseite je Angle. Die Signale brauchen die Vergleichswerte
  // über alle Angles und kommen deshalb erst danach.
  interface Roh {
    g: Gruppe;
    ohne: boolean;
    anzeigen: AngleAnzeige[];
    werte: AngleWerte;
    vorperiode: AngleWerte | null;
    urteil: AngleUrteil;
    stufe: FunnelStufe | "gemischt" | null;
    zielseite: string | null;
    anteilAusgaben: number;
    trefferquote: number | null;
  }
  const roh: Roh[] = [];
  for (const g of gruppen.values()) {
    const ohne = schluessel(g.angle) === schluessel(OHNE_ANGLE);
    const ids = [...g.adIds];
    const anzeigen: AngleAnzeige[] = ids
      .filter((id) => (jetzt.get(id)?.ausgaben ?? 0) > 0)
      .map((id) => {
        const z = jetzt.get(id)!;
        const info = e.anzeigen[id];
        const werte = werteAus(z, db2Von([id], e.db2), e.db2?.tage ?? 0);
        const u = urteilFuer(werte, grenzen, 1, 1);
        const zu = zuordnungVon.get(id);
        const stufe = istStufe(info?.stufe) ? info.stufe : null;
        return {
          adId: id,
          name: info?.name || z.name || id,
          kampagne: info?.kampagne || z.kampagne || "",
          anzeigengruppe: info?.anzeigengruppe || z.anzeigengruppe || "",
          vorschauBild: info?.vorschauBild ?? null,
          aktiv: info?.aktiv ?? false,
          stufe,
          stufeQuelle: stufe ? info?.stufeQuelle ?? null : null,
          zielseite: info?.zielseite?.trim() || null,
          werte,
          urteil: u === "ungetestet" ? "zu_frueh" : u,
          zuordnung: zu ? { quelle: zu.quelle, konfidenz: zu.konfidenz } : null,
        };
      })
      .sort((a, b) => b.werte.ausgaben - a.werte.ausgaben);
    if (ohne && anzeigen.length === 0) continue;
    // Angles ohne Katalogeintrag, die nur in der Vorperiode liefen, gehören nicht in die Liste
    if (!g.katalog && anzeigen.length === 0) continue;

    const summe = leereSumme();
    for (const a of anzeigen) addiere(summe, a.werte);
    const werte = werteAus(summe, db2Von(anzeigen.map((a) => a.adId), e.db2), e.db2?.tage ?? 0);

    const vorSumme = leereSumme();
    const vorIds = ids.filter((id) => (vorher.get(id)?.ausgaben ?? 0) > 0);
    for (const id of vorIds) addiere(vorSumme, vorher.get(id)!);
    const vorperiode = vorSumme.ausgaben > 0 ? werteAus(vorSumme, db2Von(vorIds, e.vorDb2), e.vorDb2?.tage ?? 0) : null;

    const beurteilbar = anzeigen.filter((a) => a.werte.ausgaben >= grenzen.urteilAb);
    const treffer = beurteilbar.filter((a) => a.urteil === "gewinner" || a.urteil === "knapp");
    roh.push({
      g,
      ohne,
      anzeigen,
      werte,
      vorperiode,
      urteil: ohne ? "zu_frueh" : urteilFuer(werte, grenzen, anzeigen.length),
      stufe: ohne ? null : stufeDesAngles(anzeigen),
      zielseite: staerkste(anzeigen, (a) => a.zielseite),
      anteilAusgaben: konto.ausgaben > 0 ? werte.ausgaben / konto.ausgaben : 0,
      trefferquote: beurteilbar.length > 0 ? treffer.length / beurteilbar.length : null,
    });
  }

  // Vergleichswerte: Median je Funnel-Stufe über die Angles dieser Stufe, die die Urteilsschwelle erreicht haben.
  // Über Stufen hinweg wird nie verglichen. Unter VERGLEICH_MIN Angles gibt es keinen Wert und damit kein Signal.
  const zahlen = (xs: (number | null)[]) => xs.filter((x): x is number => x !== null);
  const vergleich: AngleAnalyse["vergleich"] = { jeStufe: {}, kaufJeWarenkorb: null };
  const echteRoh = roh.filter((r) => !r.ohne);
  for (const st of STUFEN) {
    const partner = echteRoh.filter((r) => r.stufe === st && r.werte.ausgaben >= grenzen.urteilAb);
    if (partner.length === 0) continue;
    const genug = partner.length >= VERGLEICH_MIN;
    vergleich.jeStufe[st] = {
      ctr: genug ? median(zahlen(partner.map((r) => r.werte.ctr))) : null,
      warenkorbJeKlick: genug ? median(zahlen(partner.map((r) => r.werte.warenkorbJeKlick))) : null,
      kaufrateJeKlick: genug ? median(zahlen(partner.map((r) => r.werte.kaufrateJeKlick))) : null,
      angles: partner.length,
    };
  }
  const mitWarenkorb = zahlen(echteRoh.filter((r) => r.werte.warenkorb >= WARENKORB_MIN).map((r) => r.werte.kaufJeWarenkorb));
  const warenkorbAusAngles = mitWarenkorb.length >= VERGLEICH_MIN;
  vergleich.kaufJeWarenkorb = warenkorbAusAngles ? median(mitWarenkorb) : konto.warenkorb >= WARENKORB_MIN ? konto.kaufJeWarenkorb : null;
  const warenkorbBasis = warenkorbAusAngles ? "im Mittel der Angles" : "im Konto";

  const zeilen: AngleZeile[] = [];
  for (const r of roh) {
    const { g, ohne, anzeigen, werte, vorperiode, urteil, anteilAusgaben } = r;
    const signale: AngleSignal[] = [];
    const signalBelege: AngleZeile["signalBelege"] = {};
    if (!ohne && werte.ausgaben > 0) {
      const schwelle = werte.ausgaben >= grenzen.urteilAb;
      const ueberBreakEven = werte.cpa === null || werte.cpa > grenzen.cpaBreakEven;
      const klarUnter = (eigen: number | null, v: number | null): boolean => eigen !== null && v !== null && v > 0 && eigen <= v * (1 - SIGNAL_ABSTAND);

      // Warenkorb-Abbruch gilt für jeden Angle, auch bei gutem CPA: er betrifft alles, was dahinter kommt
      if (werte.warenkorb >= WARENKORB_MIN && klarUnter(werte.kaufJeWarenkorb, vergleich.kaufJeWarenkorb)) {
        signale.push("warenkorb_bricht_ab");
        signalBelege.warenkorb_bricht_ab = `Kauf je Warenkorb ${komma(werte.kaufJeWarenkorb!, 0)} % gegen ${komma(vergleich.kaufJeWarenkorb!, 0)} % ${warenkorbBasis}, bei ${mehrzahl(werte.warenkorb, "Warenkorb", "Warenkörben")}.`;
      }
      const lueckenhaft = werte.kaeufe > werte.warenkorb && werte.kaeufe >= MESSUNG_MIN_KAEUFE;

      const v = r.stufe && r.stufe !== "gemischt" ? vergleich.jeStufe[r.stufe] : undefined;
      if (schwelle && ueberBreakEven && v && r.stufe && r.stufe !== "gemischt" && werte.ctr !== null && v.ctr !== null) {
        const gruppeName = `im Mittel der ${STUFE_LANG[r.stufe].replace(/ /g, "-")}-Angles`;
        const kaufHaelt = v.kaufrateJeKlick !== null
          ? werte.kaufrateJeKlick !== null && werte.kaufrateJeKlick >= v.kaufrateJeKlick
          : werte.kaufrateJeKlick !== null && werte.kaufrateJeKlick > 0;
        if (klarUnter(werte.ctr, v.ctr) && kaufHaelt) {
          signale.push("anzeige_zieht_nicht");
          signalBelege.anzeige_zieht_nicht = `Klickrate ${komma(werte.ctr, 1)} % gegen ${komma(v.ctr, 1)} % ${gruppeName}, Kauf je Klick ${komma(werte.kaufrateJeKlick!)} %${v.kaufrateJeKlick !== null ? ` gegen ${komma(v.kaufrateJeKlick)} %` : ""}.`;
        }
        if (werte.ctr >= v.ctr && !lueckenhaft && werte.warenkorbJeKlick !== null) {
          // Gleiches mit Gleichem: andere Anzeigen derselben Stufe, die auf dieselbe Seite führen
          const nachbarn = r.zielseite
            ? zahlen(
                roh
                  .filter((x) => x !== r)
                  .flatMap((x) => x.anzeigen)
                  .filter((a) => a.zielseite === r.zielseite && a.stufe === r.stufe && a.werte.linkKlicks > 0)
                  .map((a) => a.werte.warenkorbJeKlick),
              )
            : [];
          const ausSeite = nachbarn.length >= VERGLEICH_MIN;
          const soll = ausSeite ? median(nachbarn) : v.warenkorbJeKlick;
          if (klarUnter(werte.warenkorbJeKlick, soll)) {
            signale.push("seite_loest_nicht_ein");
            const basis = ausSeite ? `im Mittel von ${nachbarn.length} Anzeigen mit derselben Zielseite` : gruppeName;
            signalBelege.seite_loest_nicht_ein = `Warenkorb je Klick ${komma(werte.warenkorbJeKlick, 1)} % gegen ${komma(soll!, 1)} % ${basis}, Klickrate ${komma(werte.ctr, 1)} % gegen ${komma(v.ctr, 1)} % ${gruppeName}.`;
          }
        }
      }
      if (lueckenhaft) {
        signale.push("messung_lueckenhaft");
        signalBelege.messung_lueckenhaft = `${mehrzahl(werte.kaeufe, "Kauf", "Käufe")} bei ${mehrzahl(werte.warenkorb, "Warenkorb", "Warenkörben")}: der Warenkorb wird auf dieser Strecke nicht sauber gemessen.`;
      }

      const adGewinner = anzeigen.filter((a) => a.urteil === "gewinner");
      if (urteil !== "gewinner" && anzeigen.length >= 2 && adGewinner.length === 1) signale.push("ausreisser");
      if (vorperiode && vorperiode.cpa !== null && werte.ausgaben >= vorperiode.ausgaben) {
        const grenze = vorperiode.cpa * (1 + ERMUEDUNG_ANSTIEG);
        // Ohne Kauf gilt: mehr ausgegeben als der erhöhte CPA der Vorperiode, ohne dass ein Kauf kam
        if (werte.cpa !== null ? werte.cpa > grenze : werte.ausgaben > grenze) signale.push("ermuedung");
      }
      if (anteilAusgaben > KLUMPEN_AB) signale.push("klumpen");
      if (anzeigen.length === 1) signale.push("eine_anzeige");
    }

    zeilen.push({
      angle: ohne ? OHNE_ANGLE : g.katalog?.name ?? g.angle,
      katalogId: g.katalog?.id ?? null,
      kernaussage: g.katalog?.kernaussage ?? null,
      avatar: g.katalog?.avatar ?? null,
      produkt: g.katalog?.produkt ?? null,
      tiefe: ohne ? { ...LEERE_TIEFE } : volleTiefe(g.katalog?.tiefe),
      statusHand: g.katalog?.statusHand ?? null,
      urteil,
      stufe: r.stufe,
      signale,
      signalBelege,
      begruendung: ohne
        ? `${mehrzahl(anzeigen.length, "Anzeige", "Anzeigen")} mit ${geld(werte.ausgaben, w)} ohne Angle, dafür gibt es kein Urteil.`
        : `${begruendung(urteil, werte, anzeigen.length, grenzen, w)}${r.stufe ? ` ${STUFE_SATZ[r.stufe]}` : ""}`,
      anteilAusgaben,
      anzeigenMitAusgaben: anzeigen.length,
      trefferquote: r.trefferquote,
      werte,
      vorperiode,
      anzeigen,
    });
  }

  const rangUrteil: Record<AngleUrteil, number> = { gewinner: 0, knapp: 1, verlierer: 2, zu_frueh: 3, ungetestet: 4 };
  zeilen.sort((a, b) => {
    const ao = a.angle === OHNE_ANGLE ? 1 : 0;
    const bo = b.angle === OHNE_ANGLE ? 1 : 0;
    if (ao !== bo) return ao - bo;
    return rangUrteil[a.urteil] - rangUrteil[b.urteil] || b.werte.ausgaben - a.werte.ausgaben || a.angle.localeCompare(b.angle, "de");
  });

  const echte = zeilen.filter((z) => z.angle !== OHNE_ANGLE);
  const gewinner = echte.filter((z) => z.urteil === "gewinner");
  const aufGewinnern = gewinner.reduce((s, z) => s + z.werte.ausgaben, 0);
  const anteilAufGewinnern = konto.ausgaben > 0 ? aufGewinnern / konto.ausgaben : 0;
  const ohneZeile = zeilen.find((z) => z.angle === OHNE_ANGLE);
  const anteilOhneAngle = konto.ausgaben > 0 ? (ohneZeile?.werte.ausgaben ?? 0) / konto.ausgaben : 0;
  const phase: KontoPhase = gewinner.length === 0 ? "testen" : anteilAufGewinnern >= 0.5 ? "skalieren" : "bestaetigen";

  let phaseBegruendung: string;
  if (konto.ausgaben <= 0) {
    phaseBegruendung = "Im Zeitraum gab es keine Ausgaben, deshalb ist noch kein Angle Gewinner.";
  } else if (phase === "testen") {
    const mitUrteil = echte.filter((z) => z.werte.ausgaben >= grenzen.urteilAb).length;
    phaseBegruendung = `Kein Angle ist Gewinner: ${mitUrteil} von ${echte.filter((z) => z.werte.ausgaben > 0).length} Angles mit Ausgaben haben die Schwelle von ${geld(grenzen.urteilAb, w)} erreicht, keiner davon liegt bei höchstens ${geld(e.grenzen.cpaHalten, w)} je Kauf.`;
  } else {
    phaseBegruendung = `${mehrzahl(gewinner.length, "Gewinner trägt", "Gewinner tragen")} ${geld(aufGewinnern, w)} von ${geld(konto.ausgaben, w)}, das sind ${prozent(anteilAufGewinnern)} der Ausgaben und damit ${phase === "skalieren" ? "mindestens" : "weniger als"} die Hälfte.`;
  }

  return {
    zeitraum: e.zeitraum,
    waehrung: w,
    grenzen,
    phase,
    phaseBegruendung,
    ausgaben30: e.ausgaben30,
    konto,
    vergleich,
    zeilen,
    ungetestet: echte.filter((z) => z.urteil === "ungetestet").length,
    gewinner: gewinner.length,
    anteilAufGewinnern,
    anteilOhneAngle,
    empfehlungen: empfehlungen(zeilen, phase, anteilOhneAngle, konto, grenzen, w),
    claudeBereit: e.claudeBereit,
    gelesenAm: e.gelesenAm ?? new Date().toISOString(),
  };
}

/** Median; unter `min` Werten gibt es keinen. */
function median(xs: number[], min = VERGLEICH_MIN): number | null {
  const s = xs.slice().sort((a, b) => a - b);
  if (s.length < min || s.length === 0) return null;
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

/** Messung gilt erst ab so vielen Käufen als lückenhaft (einzelne Käufe ohne Warenkorb kommen immer vor). */
export const MESSUNG_MIN_KAEUFE = 3;

export const STUFE_LANG: Record<FunnelStufe, string> = { TOF: "Top of Funnel", MOF: "Middle of Funnel", BOF: "Bottom of Funnel" };

/** Satz zur Funnel-Stufe am Ende der Begründung: was auf dieser Stufe Bauart ist und deshalb kein Befund. */
const STUFE_SATZ: Record<FunnelStufe | "gemischt", string> = {
  BOF: "Bottom of Funnel: wenige, teure, qualifizierte Klicks sind hier die Bauart, kein Befund.",
  TOF: "Top of Funnel: günstige Klicks, niedrigere Kaufrate je Klick sind hier die Bauart.",
  MOF: "Mitte des Funnels: warmes Publikum, Klickzahlen nur mit anderen Angles dieser Stufe vergleichen.",
  gemischt: "Funnel-Stufe gemischt: keine Stufe trägt 60 % der Ausgaben, deshalb gibt es keinen Vergleich der Klickzahlen.",
};

/** Der Wert, auf dem die meisten Ausgaben liegen; null, wenn keine Anzeige einen Wert hat. */
function staerkste<T extends string>(anzeigen: AngleAnzeige[], wert: (a: AngleAnzeige) => T | null): T | null {
  const summe = new Map<T, number>();
  for (const a of anzeigen) {
    const k = wert(a);
    if (k) summe.set(k, (summe.get(k) ?? 0) + a.werte.ausgaben);
  }
  let best: T | null = null;
  for (const [k, v] of summe) if (best === null || v > (summe.get(best) ?? 0)) best = k;
  return best;
}

function stufeDesAngles(anzeigen: AngleAnzeige[]): FunnelStufe | "gemischt" | null {
  const mit = anzeigen.filter((a) => a.stufe);
  if (mit.length === 0) return null;
  const gesamt = mit.reduce((s, a) => s + a.werte.ausgaben, 0);
  const vorn = staerkste(mit, (a) => a.stufe);
  if (!vorn || gesamt <= 0) return null;
  const anteil = mit.filter((a) => a.stufe === vorn).reduce((s, a) => s + a.werte.ausgaben, 0) / gesamt;
  return anteil >= STUFE_ANTEIL ? vorn : "gemischt";
}

function begruendung(
  urteil: AngleUrteil,
  werte: AngleWerte,
  anzeigen: number,
  g: { cpaHalten: number; cpaBreakEven: number; urteilAb: number },
  w: string,
): string {
  const schwelle = `${geld(werte.ausgaben, w)} von ${geld(g.urteilAb, w)} Schwelle`;
  const kaeufe = werte.cpa !== null ? `${mehrzahl(werte.kaeufe, "Kauf", "Käufe")} zu ${geld(werte.cpa, w)}` : "kein Kauf";
  switch (urteil) {
    case "ungetestet":
      return "Steht im Katalog, hatte im Zeitraum keine Ausgaben.";
    case "gewinner":
      return `${schwelle}, ${kaeufe}, Grenze zum Halten ${geld(g.cpaHalten, w)}.`;
    case "knapp":
      return `${schwelle}, ${kaeufe}, über ${geld(g.cpaHalten, w)} zum Halten, aber unter Break-even ${geld(g.cpaBreakEven, w)}.`;
    case "verlierer":
      return `${schwelle}, ${kaeufe}, Break-even ${geld(g.cpaBreakEven, w)}, geprüft mit ${mehrzahl(anzeigen, "Anzeige", "Anzeigen")}.`;
    case "zu_frueh":
      if (werte.ausgaben < g.urteilAb) return `${schwelle}, ${kaeufe}: für ein Urteil fehlen noch ${geld(g.urteilAb - werte.ausgaben, w)}.`;
      return `${schwelle}, ${kaeufe}, aber erst eine Anzeige gelaufen: das sagt mehr über die Umsetzung als über den Angle.`;
  }
}

function empfehlungen(
  zeilen: AngleZeile[],
  phase: KontoPhase,
  anteilOhneAngle: number,
  konto: AngleWerte,
  g: { cpaHalten: number; cpaBreakEven: number; urteilAb: number },
  w: string,
): AngleEmpfehlung[] {
  type Roh = Omit<AngleEmpfehlung, "rang">;
  const echte = zeilen.filter((z) => z.angle !== OHNE_ANGLE);
  const ohne = zeilen.find((z) => z.angle === OHNE_ANGLE);
  const nachAusgaben = (a: AngleZeile, b: AngleZeile) => b.werte.ausgaben - a.werte.ausgaben;
  const cpaText = (z: AngleZeile) => (z.werte.cpa !== null ? `${mehrzahl(z.werte.kaeufe, "Kauf", "Käufe")} zu ${geld(z.werte.cpa, w)}` : "kein Kauf");

  const zuordnen: Roh[] = ohne && anteilOhneAngle > 0
    ? [{
        art: "zuordnen",
        angle: null,
        text: anteilOhneAngle > ZUORDNEN_AB
          ? "Zuerst die Anzeigen ohne Angle zuordnen, vorher ist die Auswertung blind."
          : "Die restlichen Anzeigen ohne Angle zuordnen, damit die Auswertung vollständig ist.",
        beleg: `${mehrzahl(ohne.anzeigenMitAusgaben, "Anzeige", "Anzeigen")} mit ${geld(ohne.werte.ausgaben, w)} haben keinen Angle, das sind ${prozent(anteilOhneAngle)} der Ausgaben.`,
      }]
    : [];

  const iterieren: Roh[] = [];
  for (const z of echte.filter((x) => x.urteil === "gewinner" && x.statusHand !== "pausiert" && x.statusHand !== "ausgereizt").sort(nachAusgaben)) {
    const muede = z.signale.includes("ermuedung") && z.vorperiode?.cpa != null;
    const eine = z.signale.includes("eine_anzeige");
    iterieren.push({
      art: "iterieren",
      angle: z.angle,
      text: eine
        ? `Angle „${z.angle}“ mit weiteren Anzeigen bestätigen, bisher trägt ihn nur eine.`
        : muede
          ? `Angle „${z.angle}“ mit frischen Umsetzungen weiterführen, die bisherigen werden teurer.`
          : `Angle „${z.angle}“ mit weiteren Umsetzungen ausbauen, das Argument trägt.`,
      beleg: `${geld(z.werte.ausgaben, w)} Ausgaben, ${cpaText(z)}, Grenze zum Halten ${geld(g.cpaHalten, w)}${muede ? `, in der Vorperiode ${geld(z.vorperiode!.cpa!, w)} je Kauf` : ""}.`,
    });
  }
  for (const z of echte.filter((x) => x.signale.includes("ausreisser")).sort(nachAusgaben)) {
    const a = z.anzeigen.find((x) => x.urteil === "gewinner");
    if (!a) continue;
    iterieren.push({
      art: "iterieren",
      angle: z.angle,
      text: `Im Angle „${z.angle}“ trägt genau eine Anzeige: deren Umsetzung als Vorlage für weitere Anzeigen dieses Angles nehmen.`,
      beleg: `„${a.name}“: ${mehrzahl(a.werte.kaeufe, "Kauf", "Käufe")} zu ${geld(a.werte.cpa ?? 0, w)}, der Angle insgesamt ${cpaText(z)} bei ${geld(z.werte.ausgaben, w)}.`,
    });
  }

  // Schwache Klickrate bei haltender Kaufrate: die Seite verkauft, die Anzeige holt zu wenige Klicks
  for (const z of echte.filter((x) => x.signale.includes("anzeige_zieht_nicht") && x.statusHand !== "pausiert").sort(nachAusgaben)) {
    iterieren.push({
      art: "iterieren",
      angle: z.angle,
      text: `Für Angle „${z.angle}“ neue Einstiege und Motive testen: wer klickt, kauft, aber zu wenige klicken.`,
      beleg: z.signalBelege.anzeige_zieht_nicht ?? "",
    });
  }

  // Warenkorb-Abbruch steht vor allem anderen: er bremst jede Anzeige, die dahinter Klicks holt
  const mitAbbruch = echte.filter((z) => z.signale.includes("warenkorb_bricht_ab")).sort(nachAusgaben);
  const abbruch: Roh[] = [];
  if (mitAbbruch.length >= KONTO_ABBRUCH_AB) {
    const koerbe = mitAbbruch.reduce((s, z) => s + z.werte.warenkorb, 0);
    const kaeufe = mitAbbruch.reduce((s, z) => s + z.werte.kaeufe, 0);
    abbruch.push({
      art: "pruefen",
      angle: null,
      text: "Warenkorb und Checkout zuerst prüfen: im ganzen Konto wird ein überdurchschnittlicher Teil der Warenkörbe nicht gekauft.",
      beleg: `${mitAbbruch.length} Angles betroffen (${mitAbbruch.map((z) => `„${z.angle}“`).join(", ")}): zusammen ${mehrzahl(kaeufe, "Kauf", "Käufe")} bei ${mehrzahl(koerbe, "Warenkorb", "Warenkörben")}.`,
    });
  }
  for (const z of mitAbbruch) {
    abbruch.push({
      art: "pruefen",
      angle: z.angle,
      text: `Warenkorb und Checkout prüfen: bei Angle „${z.angle}“ wird ein überdurchschnittlicher Teil der Warenkörbe nicht gekauft.`,
      beleg: z.signalBelege.warenkorb_bricht_ab ?? "",
    });
  }

  const pruefen: Roh[] = echte
    .filter((z) => z.signale.includes("seite_loest_nicht_ein"))
    .sort(nachAusgaben)
    .map((z) => {
      const seite = staerkste(z.anzeigen, (a) => a.zielseite);
      return {
        art: "pruefen" as const,
        angle: z.angle,
        text: `Zielseite von Angle „${z.angle}“ prüfen: die Anzeige holt Klicks, die Seite löst das Versprechen nicht ein.`,
        beleg: `${z.signalBelege.seite_loest_nicht_ein ?? ""}${seite ? ` Zielseite: ${seite}` : ""}`.trim(),
      };
    });

  // Wo eine Funnel-Stufe als Ursache benannt ist, wird erst dort angesetzt und nicht gestoppt
  const geprueft = new Set(
    echte.filter((z) => z.signale.some((x) => x === "anzeige_zieht_nicht" || x === "seite_loest_nicht_ein" || x === "warenkorb_bricht_ab")).map((z) => z.angle),
  );
  const stoppen: Roh[] = echte
    .filter((z) => z.urteil === "verlierer" && z.statusHand !== "pausiert" && !z.signale.includes("ausreisser") && !geprueft.has(z.angle))
    .sort(nachAusgaben)
    .map((z) => ({
      art: "stoppen" as const,
      angle: z.angle,
      text: `Angle „${z.angle}“ stoppen und das Budget auf tragende oder neue Angles legen.`,
      beleg: `${geld(z.werte.ausgaben, w)} über ${mehrzahl(z.anzeigenMitAusgaben, "Anzeige", "Anzeigen")}, ${cpaText(z)}, Break-even ${geld(g.cpaBreakEven, w)}.`,
    }));

  const entlasten: Roh[] = echte
    .filter((z) => z.signale.includes("klumpen"))
    .map((z) => ({
      art: "entlasten" as const,
      angle: z.angle,
      text: `Das Konto hängt an „${z.angle}“: einen zweiten Angle aufbauen, damit nicht alles an einem Argument liegt.`,
      beleg: `${prozent(z.anteilAusgaben)} der Ausgaben (${geld(z.werte.ausgaben, w)} von ${geld(konto.ausgaben, w)}) liegen auf diesem Angle.`,
    }));

  const offen = echte.filter((z) => z.urteil === "ungetestet" && !z.statusHand);
  const testAnteil = phase === "skalieren" ? " Einen festen Testanteil behalten, damit der nächste Gewinner bereitsteht." : "";
  const neuTesten: Roh[] = offen.slice(0, MAX_NEU_TESTEN).map((z) => ({
    art: "neu_testen" as const,
    angle: z.angle,
    text: `Angle „${z.angle}“ testen, er steht im Katalog und lief im Zeitraum nicht.${testAnteil}`,
    beleg: `Keine Ausgaben im Zeitraum${z.kernaussage ? `, Kernaussage: ${z.kernaussage.replace(/[.\s]+$/, "")}` : ""}.`,
  }));
  if (offen.length > MAX_NEU_TESTEN) {
    neuTesten.push({
      art: "neu_testen",
      angle: null,
      text: `Danach die übrigen ${offen.length - MAX_NEU_TESTEN} ungetesteten Angles aus dem Katalog einplanen.`,
      beleg: `${offen.length} Angles im Katalog hatten im Zeitraum keine Ausgaben.`,
    });
  }
  if (offen.length === 0 && konto.ausgaben > 0) {
    const gew = echte.filter((z) => z.urteil === "gewinner").length;
    neuTesten.push({
      art: "neu_testen",
      angle: null,
      text: phase === "skalieren"
        ? "Neue Angles in den Katalog aufnehmen und einen festen Testanteil behalten, damit der nächste Gewinner bereitsteht."
        : "Neue Angles in den Katalog aufnehmen und testen, im Katalog ist kein ungetesteter Angle mehr.",
      beleg: `${mehrzahl(echte.length, "Angle", "Angles")} im Blick, davon ${gew} Gewinner, kein Angle im Katalog ist ungetestet.`,
    });
  }

  const gruppen: Record<Exclude<EmpfehlungArt, "zuordnen">, Roh[]> = { iterieren, pruefen, stoppen, entlasten, neu_testen: neuTesten };
  const folge: Exclude<EmpfehlungArt, "zuordnen">[] =
    phase === "testen"
      ? ["neu_testen", "iterieren", "pruefen", "stoppen", "entlasten"]
      : ["iterieren", "pruefen", "stoppen", "entlasten", "neu_testen"];
  const blind = anteilOhneAngle > ZUORDNEN_AB;
  const liste = [...(blind ? zuordnen : []), ...abbruch, ...folge.flatMap((a) => gruppen[a]), ...(blind ? [] : zuordnen)];
  return liste.map((r, i) => ({ ...r, rang: i + 1 }));
}

// ── Meta lesen (nur GET) ─────────────────────────────────────────────────────

type Json = Record<string, unknown>;

interface MetaAction {
  action_type: string;
  value?: string;
  "7d_click"?: string;
}

interface InsightZeile {
  campaign_name?: string;
  adset_name?: string;
  ad_id?: string;
  ad_name?: string;
  spend?: string;
  impressions?: string;
  inline_link_clicks?: string;
  actions?: MetaAction[];
  action_values?: MetaAction[];
}

const str = (x: unknown): string | null => (typeof x === "string" && x.trim().length > 0 ? x : null);
const obj = (x: unknown): Json | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null);
const arr = (x: unknown): Json[] => (Array.isArray(x) ? (x.filter((el) => el && typeof el === "object") as Json[]) : []);

/** Erster vorhandener Aktionstyp gewinnt (Meta meldet dieselbe Aktion teils unter mehreren Namen). */
const AKTION = {
  kauf: ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase"],
  warenkorb: ["add_to_cart", "omni_add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"],
};

/** Wert im Fenster 7 Tage nach Klick. Fehlt das Feld, gab es in diesem Fenster nichts. */
function klick7(list: MetaAction[] | undefined, typen: string[]): number {
  for (const t of typen) {
    const hit = list?.find((a) => a.action_type === t);
    if (hit) return n(hit["7d_click"]);
  }
  return 0;
}

export function zeileAusInsight(z: InsightZeile): MetaAnzeigenZeile {
  return {
    adId: z.ad_id ?? "",
    name: z.ad_name ?? "",
    kampagne: z.campaign_name ?? "",
    anzeigengruppe: z.adset_name ?? "",
    ausgaben: n(z.spend),
    impressionen: n(z.impressions),
    linkKlicks: n(z.inline_link_clicks),
    warenkorb: klick7(z.actions, AKTION.warenkorb),
    kaeufe: klick7(z.actions, AKTION.kauf),
    umsatz: klick7(z.action_values, AKTION.kauf),
  };
}

class Graph {
  constructor(private token: string) {}

  /** Über den gemeinsamen Lesezugriff: Token im Header, Backoff auf Metas Limits, Bremse bei hoher Auslastung. */
  private async hole(url: string): Promise<Json> {
    try {
      return (await metaLesen(url, this.token)) as Json;
    } catch (err) {
      if (err instanceof MetaLeseFehler) throw new AngleAnalyseFehler(err.message, err.gedrosselt ? 429 : err.code === 0 ? 504 : 502);
      throw err;
    }
  }

  private url(pfad: string, p: Record<string, string>): string {
    return metaUrl(pfad, p);
  }

  get(pfad: string, p: Record<string, string> = {}): Promise<Json> {
    return this.hole(this.url(pfad, p));
  }

  async alle<T = Json>(pfad: string, p: Record<string, string>): Promise<T[]> {
    const out: T[] = [];
    let url: string | null = this.url(pfad, { limit: "500", ...p });
    for (let seite = 0; url && seite < 40; seite++) {
      const body = await this.hole(url);
      out.push(...(arr(body.data) as T[]));
      url = str(obj(body.paging)?.next);
    }
    return out;
  }

  /** Mehrere Objekte in einem Aufruf (`?ids=`), in Blöcken zu 50. */
  async objekte(ids: string[], fields: string): Promise<Record<string, Json>> {
    const out: Record<string, Json> = {};
    for (let i = 0; i < ids.length; i += 50) {
      const body = await this.get("", { ids: ids.slice(i, i + 50).join(","), fields });
      for (const [k, v] of Object.entries(body)) {
        const o = obj(v);
        if (o) out[k] = o;
      }
    }
    return out;
  }
}

export interface Zeitraeume {
  tage: AnalyseZeitraum;
  von: string;
  bis: string;
  vorVon: string;
  vorBis: string;
  von30: string;
}

/** Zeitraum endet gestern (der laufende Tag ist unvollständig), die Vorperiode ist gleich lang und liegt direkt davor. */
export function zeitraeume(tage: AnalyseZeitraum, heute: string): Zeitraeume {
  const bis = tagVerschieben(heute, -1);
  const von = tagVerschieben(heute, -tage);
  return { tage, von, bis, vorVon: tagVerschieben(von, -tage), vorBis: tagVerschieben(von, -1), von30: tagVerschieben(heute, -30) };
}

export interface MetaLesung {
  waehrung: string;
  zeitraum: Zeitraeume;
  zeilen: MetaAnzeigenZeile[];
  vorZeilen: MetaAnzeigenZeile[];
  ausgaben30: number;
}

export async function leseMeta(
  creds: { accessToken: string; adAccountId: string },
  tage: AnalyseZeitraum,
  heute: string,
): Promise<MetaLesung & { graph: Graph }> {
  const act = creds.adAccountId.startsWith("act_") ? creds.adAccountId : `act_${creds.adAccountId}`;
  const g = new Graph(creds.accessToken);
  const z = zeitraeume(tage, heute);
  const fenster = JSON.stringify(["7d_click"]);
  const felder = "campaign_name,adset_name,ad_id,ad_name,spend,impressions,inline_link_clicks,actions,action_values";
  const bereich = (since: string, until: string) => JSON.stringify({ since, until });
  const jeAnzeige = (since: string, until: string) =>
    g.alle<InsightZeile>(`${act}/insights`, { level: "ad", time_range: bereich(since, until), fields: felder, action_attribution_windows: fenster });

  const [konto, jetzt, vorher, dreissig] = await Promise.all([
    g.get(act, { fields: "currency" }),
    jeAnzeige(z.von, z.bis),
    jeAnzeige(z.vorVon, z.vorBis),
    tage === 30 ? Promise.resolve(null) : g.alle<InsightZeile>(`${act}/insights`, { level: "account", time_range: bereich(z.von30, z.bis), fields: "spend" }),
  ]);
  const zeilen = jetzt.map(zeileAusInsight).filter((x) => x.adId);
  return {
    graph: g,
    waehrung: str(konto.currency) ?? "EUR",
    zeitraum: z,
    zeilen,
    vorZeilen: vorher.map(zeileAusInsight).filter((x) => x.adId),
    ausgaben30: dreissig ? dreissig.reduce((s, x) => s + n(x.spend), 0) : zeilen.reduce((s, x) => s + x.ausgaben, 0),
  };
}

/** Ziel-URL aus dem Creative: Link der Anzeige, bei Video der Button, bei flexiblen Anzeigen die erste Adresse. */
function linkAusCreative(c: Json | null): string | null {
  const oss = obj(c?.object_story_spec);
  const video = obj(obj(obj(oss?.video_data)?.call_to_action)?.value);
  const feed = arr(obj(c?.asset_feed_spec)?.link_urls)[0];
  return str(obj(oss?.link_data)?.link) ?? str(video?.link) ?? str(feed?.website_url) ?? null;
}

export interface AnalyseExtras {
  zuordnungen?: ZuordnungZeile[];
  /** Zuordnung erst nach dem Lesen bilden, z. B. Gruppierung nach Namen im Prüfskript */
  zuordnungAus?: (zeilen: MetaAnzeigenZeile[]) => { zuordnungen: ZuordnungZeile[]; katalog: KatalogZeile[] };
  katalog?: KatalogZeile[];
  anzeigen?: Record<string, AnzeigenInfo>;
  grenzen?: Partial<Pick<TagesreportSettings, "cpaSkalieren" | "cpaHalten" | "cpaBreakEven" | "zeitzone" | "waehrung">>;
  db2?: (z: Zeitraeume) => Promise<{ db2: Db2Eingabe | null; vorDb2: Db2Eingabe | null }>;
  claudeBereit?: boolean;
  /** Heute als JJJJ-MM-TT in der Zeitzone des Kontos */
  heute?: string;
  /** Zahlen aus der Datenbank statt live; null heißt: Import deckt den Zeitraum nicht ab, dann live lesen */
  lesung?: (z: Zeitraeume) => Promise<MetaLesung | null>;
}

/**
 * CPA-Grenzen aus dem Kostenmodell. Seit Stufe 2 (03.10.2026) gibt es keine Alpenquell-Standardwerte mehr: fehlen die
 * Grenzen beim Kunden, kann die Analyse nicht urteilen und sagt das, statt mit fremden Zahlen zu rechnen.
 */
export function grenzenAusSettings(s: TagesreportSettings): { cpaSkalieren: number; cpaHalten: number; cpaBreakEven: number } {
  if (s.cpaSkalieren === null || s.cpaHalten === null || s.cpaBreakEven === null) {
    throw new AngleAnalyseFehler("Im Kostenmodell des Kunden fehlen die CPA-Grenzen (skalieren, halten, Break-even). Unter Brand, Kostenmodell eintragen, dann urteilt die Angle-Analyse.");
  }
  return { cpaSkalieren: s.cpaSkalieren, cpaHalten: s.cpaHalten, cpaBreakEven: s.cpaBreakEven };
}

/** Kern ohne Datenbank, auch für Prüfskripte (`scripts/test-angle-analyse.ts`). Liest Meta nur mit GET. */
export async function baueMitZugang(
  creds: { accessToken: string; adAccountId: string },
  tage: number,
  extras: AnalyseExtras = {},
): Promise<AngleAnalyse> {
  if (!istZeitraum(tage)) throw new AngleAnalyseFehler(`Zeitraum muss ${ANALYSE_ZEITRAEUME.join(", ")} Tage sein.`);
  const s = mergeSettings(extras.grenzen ?? null);
  const grenzen = grenzenAusSettings(s);
  const heute = extras.heute ?? heuteIn(s.zeitzone);
  const ausDb = extras.lesung
    ? await extras.lesung(zeitraeume(tage, heute)).catch((e) => {
        console.warn(`[AngleAnalyse] Datenbank-Lesung fehlgeschlagen, lese live: ${e instanceof Error ? e.message : e}`);
        return null;
      })
    : null;
  const m: MetaLesung & { graph: Graph | null } = ausDb ? { ...ausDb, graph: null } : await leseMeta(creds, tage, heute);

  // Status und Vorschaubild für Anzeigen mit Ausgaben, die der Meta-Import nicht kennt
  const anzeigen: Record<string, AnzeigenInfo> = { ...(extras.anzeigen ?? {}) };
  const fehlend = m.zeilen.filter((z) => z.ausgaben > 0 && !anzeigen[z.adId]).map((z) => z.adId);
  if (fehlend.length && m.graph) {
    const graph = m.graph;
    // Mit Ziel-URL; verweigert Meta die Felder, ein zweiter Versuch ohne
    const objekte = await graph
      .objekte(fehlend, "effective_status,creative{thumbnail_url,image_url,object_story_spec,asset_feed_spec}")
      .catch(() => graph.objekte(fehlend, "effective_status,creative{thumbnail_url,image_url}"))
      .catch(() => ({}) as Record<string, Json>);
    for (const id of fehlend) {
      const o = objekte[id];
      if (!o) continue;
      const c = obj(o.creative);
      anzeigen[id] = { vorschauBild: str(c?.image_url) ?? str(c?.thumbnail_url), aktiv: str(o.effective_status) === "ACTIVE", zielseite: zielseiteAus(linkAusCreative(c)) };
    }
  }

  const aus = extras.zuordnungAus?.(m.zeilen);
  // Funnel-Stufe: was von außen kommt (Creative-Matrix) bleibt, sonst Namen, sonst der Angebots-Angle
  const angleVon = new Map((aus?.zuordnungen ?? extras.zuordnungen ?? []).map((z) => [z.adId, z.angle]));
  for (const z of m.zeilen) {
    if (z.ausgaben <= 0) continue;
    const info = anzeigen[z.adId] ?? {};
    if (istStufe(info.stufe)) continue;
    anzeigen[z.adId] = {
      ...info,
      ...stufeFuer(null, [info.kampagne || z.kampagne, info.anzeigengruppe || z.anzeigengruppe, info.name || z.name], angleVon.get(z.adId)),
    };
  }
  const db = (await extras.db2?.(m.zeitraum)) ?? { db2: null, vorDb2: null };
  const { von30: _von30, ...zeitraum } = m.zeitraum;
  void _von30;
  return berechneAngleAnalyse({
    zeitraum,
    waehrung: m.waehrung,
    grenzen,
    zeilen: m.zeilen,
    vorZeilen: m.vorZeilen,
    db2: db.db2,
    vorDb2: db.vorDb2,
    zuordnungen: aus?.zuordnungen ?? extras.zuordnungen ?? [],
    katalog: aus?.katalog ?? extras.katalog ?? [],
    anzeigen,
    ausgaben30: m.ausgaben30,
    claudeBereit: extras.claudeBereit ?? false,
  });
}

// ── Datenbank: Grenzen, DB2, Zuordnung, Katalog ──────────────────────────────

/** Kostenmodell wie im Tagesreport: eigene Einstellungen der Verbindung, sonst die des letzten Reports, sonst Standard. */
export async function ladeEinstellungen(clientId: string): Promise<TagesreportSettings> {
  const [venonConn, shopConn, letzter] = await Promise.all([
    prisma.venonConnection.findUnique({ where: { clientId }, select: { status: true, settings: true } }),
    prisma.shopifyConnection.findUnique({ where: { clientId }, select: { settings: true, timezone: true, currency: true } }),
    prisma.dailyReport.findFirst({ where: { clientId, reportType: REPORT_TYPE }, orderBy: { date: "desc" }, select: { keyMetrics: true } }),
  ]);
  const eigene = (venonConn?.status === "active" ? venonConn.settings : shopConn?.settings) as Partial<TagesreportSettings> | null;
  const reportSettings = (letzter?.keyMetrics as unknown as Tagesreport | null)?.settings ?? null;
  return mergeSettings({
    ...(reportSettings ?? {}),
    ...(eigene ?? {}),
    zeitzone: eigene?.zeitzone || reportSettings?.zeitzone || shopConn?.timezone || undefined,
    waehrung: eigene?.waehrung || reportSettings?.waehrung || shopConn?.currency || undefined,
  });
}

/**
 * DB2 je Anzeige aus Tagesreports: Summe `ads[].db1` minus `ads[].spend` über die Tage mit Report.
 * Ein Tag zählt nur, wenn der Report Anzeigen mit DB1 trägt (ältere Reports haben das Feld nicht).
 */
export function db2AusReports(reports: Array<Pick<Tagesreport, "ads">>): Db2Eingabe | null {
  const jeAnzeige: Record<string, number> = {};
  let tage = 0;
  for (const r of reports) {
    const ads = (r.ads ?? []).filter((a) => a.adId);
    if (!ads.some((a) => typeof a.db1 === "number")) continue;
    tage++;
    for (const a of ads) jeAnzeige[a.adId] = (jeAnzeige[a.adId] ?? 0) + n(a.db1) - n(a.spend);
  }
  return tage > 0 ? { tage, jeAnzeige } : null;
}

async function ladeDb2(clientId: string, von: string, bis: string): Promise<Db2Eingabe | null> {
  const rows = await prisma.dailyReport.findMany({
    where: { clientId, reportType: REPORT_TYPE, date: { gte: new Date(`${von}T00:00:00.000Z`), lte: new Date(`${bis}T00:00:00.000Z`) } },
    select: { keyMetrics: true },
  });
  return db2AusReports(rows.map((r) => r.keyMetrics as unknown as Tagesreport | null).filter((r): r is Tagesreport => !!r));
}

const QUELLEN: readonly string[] = ["vorschlag", "claude", "manuell", "namen"];
const STATUS: readonly string[] = ["gewinner", "verlierer", "ausgereizt", "pausiert"];
export const alsStatusHand = (s: string | null | undefined): AngleStatusHand | null => (s && STATUS.includes(s) ? (s as AngleStatusHand) : null);

/**
 * Dieselbe Lesung wie leseMeta, aber aus MetaAdInsightDay (Meta-Import). null, wenn der Import den Zeitraum samt
 * Vorperiode nicht abdeckt. Zählweise wie live: Käufe, Warenkörbe und Umsatz im Fenster 7 Tage nach Klick.
 */
async function leseAusDatenbank(clientId: string, z: Zeitraeume, waehrungEinstellung?: string | null): Promise<MetaLesung | null> {
  if (!(await importDecktAb(clientId, z.vorVon, z.bis))) return null;
  const [jetzt, vorher, ausgaben30, verbindung] = await Promise.all([
    anzeigenSummen(clientId, z.von, z.bis),
    anzeigenSummen(clientId, z.vorVon, z.vorBis),
    ausgabenSumme(clientId, z.von30, z.bis),
    prisma.metaConnection.findUnique({ where: { clientId }, select: { currency: true } }),
  ]);
  const alsZeile = (a: AnzeigenSumme): MetaAnzeigenZeile =>
    zeileAusInsight({
      campaign_name: a.kampagne,
      adset_name: a.anzeigengruppe,
      ad_id: a.adId,
      ad_name: a.name,
      spend: String(a.summe.spend),
      impressions: String(a.summe.impressions),
      inline_link_clicks: String(a.summe.linkClicks),
      actions: [
        { action_type: "purchase", "7d_click": String(a.summe.purchases) },
        { action_type: "add_to_cart", "7d_click": String(a.summe.addToCart) },
      ],
      action_values: [{ action_type: "purchase", "7d_click": String(a.summe.purchaseValue) }],
    });
  return {
    waehrung: verbindung?.currency ?? waehrungEinstellung ?? "EUR",
    zeitraum: z,
    zeilen: jetzt.map(alsZeile),
    vorZeilen: vorher.map(alsZeile),
    ausgaben30,
  };
}

async function baue(clientId: string, tage: AnalyseZeitraum): Promise<AngleAnalyse> {
  const creds = await getMetaCredentials(clientId);
  if (!creds?.accessToken || !creds.adAccountId) throw new AngleAnalyseFehler("Meta ist für diesen Kunden nicht verbunden.", 409);
  const [client, settings, zuordnungen, katalog, metaAds, matrixKopf, matrixZeilen] = await Promise.all([
    prisma.client.findUniqueOrThrow({ where: { id: clientId }, select: { agencyId: true } }),
    ladeEinstellungen(clientId),
    prisma.anzeigenAngle.findMany({ where: { clientId }, select: { adId: true, angle: true, quelle: true, konfidenz: true } }),
    prisma.angleKatalogEintrag.findMany({ where: { clientId }, orderBy: { name: "asc" } }),
    prisma.metaAd.findMany({
      where: { clientId },
      select: { adId: true, name: true, campaignName: true, adsetName: true, thumbnailUrl: true, imageUrl: true, effectiveStatus: true, linkUrl: true },
    }),
    ladeKopf(clientId),
    prisma.creativeMatrixZeile.findMany({ where: { clientId, adId: { not: null } }, select: { adId: true, werte: true } }),
  ]);
  // Funnel-Stufe aus der Creative-Matrix: gespeichert ist die ID der Option, gebraucht wird ihr Wert (TOF, MOF, BOF)
  const funnelSpalte = spalteMitRolle(matrixKopf.spalten, "funnel");
  const matrixStufe = new Map<string, FunnelStufe>();
  if (funnelSpalte) {
    for (const z of matrixZeilen) {
      const roh = alsWerte(z.werte)[funnelSpalte.id];
      const wert = (funnelSpalte.optionen?.find((o) => o.id === roh)?.wert ?? (typeof roh === "string" ? roh : "")).trim().toUpperCase();
      if (z.adId && istStufe(wert)) matrixStufe.set(z.adId, wert);
    }
  }
  const angleVon = new Map(zuordnungen.map((z) => [z.adId, z.angle]));
  const claudeBereit = await isClaudeConfigured(client.agencyId).catch(() => false);
  return baueMitZugang(creds, tage, {
    lesung: (z) => leseAusDatenbank(clientId, z, settings.waehrung),
    grenzen: settings,
    heute: heuteIn(settings.zeitzone),
    claudeBereit,
    zuordnungen: zuordnungen.map((z) => ({
      adId: z.adId,
      angle: z.angle,
      quelle: (QUELLEN.includes(z.quelle) ? z.quelle : "manuell") as ZuordnungQuelle,
      konfidenz: z.konfidenz,
    })),
    katalog: katalog.map((k) => ({ id: k.id, name: k.name, kernaussage: k.kernaussage, avatar: k.avatar, produkt: k.produkt, tiefe: { desire: k.desire, schmerz: k.schmerz, emotion: k.emotion, moment: k.moment, beleg: k.beleg }, statusHand: alsStatusHand(k.statusHand) })),
    anzeigen: Object.fromEntries(
      metaAds.map((a) => [
        a.adId,
        {
          name: a.name,
          kampagne: a.campaignName,
          anzeigengruppe: a.adsetName,
          vorschauBild: a.imageUrl ?? a.thumbnailUrl ?? null,
          aktiv: a.effectiveStatus === "ACTIVE",
          zielseite: zielseiteAus(a.linkUrl),
          ...stufeFuer(matrixStufe.get(a.adId), [a.campaignName, a.adsetName, a.name], angleVon.get(a.adId)),
        },
      ]),
    ),
    db2: async (z) => {
      const [db2, vorDb2] = await Promise.all([ladeDb2(clientId, z.von, z.bis), ladeDb2(clientId, z.vorVon, z.vorBis)]);
      return { db2, vorDb2 };
    },
  });
}

/** Analyse eines Zeitraums; eine Stunde je Kunde und Zeitraum zwischengespeichert, `neu` liest frisch. */
export function angleAnalyse(clientId: string, tage: number, neu = false): Promise<AngleAnalyse> {
  if (!istZeitraum(tage)) return Promise.reject(new AngleAnalyseFehler(`Zeitraum muss ${ANALYSE_ZEITRAEUME.join(", ")} Tage sein.`));
  if (neu) return baue(clientId, tage);
  return unstable_cache(() => baue(clientId, tage), ["angle-analyse-v2", clientId, String(tage)], {
    revalidate: 3600,
    tags: [cacheTag(clientId)],
  })();
}
