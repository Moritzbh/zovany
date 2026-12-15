/**
 * WHITEBOARD · Anzeigen-Einträge (rein, ohne React).
 *
 * Ein Eintrag ist eine Karte auf der Fläche und eine Seite in der Detailansicht, normalerweise eine Anzeige in ihrem
 * Ad Set. ABO-Tests tragen dasselbe Creative oft in vielen Ad Sets. Dort wird je Creative (gleicher `creativeKey`)
 * eine Sammelkarte daraus, und die Ad Sets, die sich Creatives teilen, stehen als ein Rahmen „ABO-Test“ auf der
 * Fläche. Ohne `creativeKey` oder bei CBO bleibt jede Anzeige eine eigene Karte in ihrem Ad Set.
 */

import type { AdSetAnsicht, AnzeigeAnsicht, BoardStatus, KampagneAnsicht } from "@/types/kampagnen-board";

export interface AboMitglied {
  s: AdSetAnsicht;
  a: AnzeigeAnsicht;
}

export interface AboGruppe {
  creativeKey: string;
  /** Alle Anzeigen mit diesem Creative, in der Reihenfolge der Ad Sets */
  mitglieder: AboMitglied[];
  /** In wie vielen Ad Sets das Creative steckt */
  anzahlSets: number;
}

export interface AnzeigeEintrag {
  /** Eindeutig auf der Fläche; bei Sammelkarten `abo:<Kampagne>:<creativeKey>`, sonst der Schlüssel der Anzeige */
  key: string;
  /** Die gezeigte Anzeige, bei Sammelkarten die erste */
  a: AnzeigeAnsicht;
  s: AdSetAnsicht | null;
  k: KampagneAnsicht | null;
  /** Bei Sammelkarten: live, wenn eine live ist, sonst pausiert, sonst geplant */
  status: BoardStatus;
  abo: AboGruppe | null;
}

export interface RahmenZeile {
  key: string;
  /** kompakt: beendete Kampagne zugeklappt, eine Reihe mit den ersten Creatives statt der Ad Sets */
  art: "adset" | "abo" | "kompakt";
  name: string;
  status: BoardStatus;
  stufe: string | null;
  sets: AdSetAnsicht[];
  eintraege: AnzeigeEintrag[];
  leerText: string | null;
  /** Kommentar-Schlüssel, nur bei einzelnen Ad Sets */
  kommentar: string | null;
  /** Nur kompakt: alle Creatives der Kampagne (je Creative ein Eintrag), zum Blättern in der Detailansicht */
  alle?: AnzeigeEintrag[];
}

function hash(t: string): string {
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Text ohne Links (Textlinks tragen je Anzeige ein eigenes utm_content), Leerraum zusammengefasst, klein */
function sauber(t: string | null | undefined): string {
  return (t ?? "").replace(/https?:\/\/\S+/gi, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Ganzer Text einer Anzeige zum Vergleichen (Headline und Primary Text, ohne Links) */
export function textFingerabdruck(a: Pick<AnzeigeAnsicht, "headline" | "primaryText">): string {
  return hash(`${sauber(a.headline)}\n${sauber(a.primaryText)}`);
}

/** Kern einer Anzeige: Headline und Anfang des Primary Text (Hook), ohne Links. Gleicher Kern heißt: dieselbe Anzeige */
export const KERN_ZEICHEN = 280;
export function textKern(a: Pick<AnzeigeAnsicht, "headline" | "primaryText">): string {
  return hash(`${sauber(a.headline)}\n${sauber(a.primaryText).slice(0, KERN_ZEICHEN)}`);
}

/** Zielseite einer Anzeige als Vergleichsschlüssel */
export function zielSchluessel(a: AnzeigeAnsicht): string {
  return seitenSchluessel(a.meta?.linkUrl ?? a.zielseite?.url) ?? "";
}

/**
 * Gruppe für ABO-Sammelkarten: wirklich dieselbe Anzeige, also gleiches Creative, gleicher Text UND gleiche Zielseite.
 * Weicht eins davon ab, ist es ein Test (Funnel oder Copy) und bleibt eine eigene Karte (siehe struktur/tests.ts).
 */
export function creativeGruppe(a: AnzeigeAnsicht): string | null {
  if (!a.creativeKey) return null;
  return `${a.creativeKey}@${zielSchluessel(a)}#${textFingerabdruck(a)}`;
}

const REIHE: readonly BoardStatus[] = ["live", "pausiert", "geplant", "entwurf", "archiviert"];

/** Status einer Gruppe: der „lebendigste“ Status, den mindestens ein Mitglied hat */
export function sammelStatus(stati: BoardStatus[]): BoardStatus {
  for (const s of REIHE) if (stati.includes(s)) return s;
  return "geplant";
}

export function einzelEintrag(a: AnzeigeAnsicht, s: AdSetAnsicht | null, k: KampagneAnsicht | null): AnzeigeEintrag {
  return { key: a.key, a, s, k, status: a.status, abo: null };
}

function einzelZeile(s: AdSetAnsicht, k: KampagneAnsicht): RahmenZeile {
  return {
    key: s.key,
    art: "adset",
    name: s.name,
    status: s.status,
    stufe: s.stufe,
    sets: [s],
    eintraege: s.anzeigen.map((a) => einzelEintrag(a, s, k)),
    leerText: s.leerText,
    kommentar: s.planId ? `plan-s:${s.planId}` : s.key,
  };
}

/** Ad Sets, die über gemeinsame Creatives verbunden sind (Union-Find), in der Reihenfolge ihres ersten Ad Sets */
function verbundeneSets(sets: AdSetAnsicht[]): number[][] {
  const eltern = sets.map((_, i) => i);
  const wurzel = (i: number): number => {
    while (eltern[i] !== i) {
      eltern[i] = eltern[eltern[i]];
      i = eltern[i];
    }
    return i;
  };
  const ersterSet = new Map<string, number>();
  sets.forEach((s, i) => {
    for (const a of s.anzeigen) {
      const g = creativeGruppe(a);
      if (!g) continue;
      const j = ersterSet.get(g);
      if (j === undefined) ersterSet.set(g, i);
      else {
        const wi = wurzel(i);
        const wj = wurzel(j);
        if (wi !== wj) eltern[Math.max(wi, wj)] = Math.min(wi, wj);
      }
    }
  });
  const gruppen = new Map<number, number[]>();
  sets.forEach((_, i) => {
    const w = wurzel(i);
    gruppen.set(w, [...(gruppen.get(w) ?? []), i]);
  });
  return [...gruppen.values()];
}

function aboZeile(sets: AdSetAnsicht[], k: KampagneAnsicht): RahmenZeile {
  // Plätze in der Reihenfolge des ersten Auftretens: eine einzelne Anzeige oder ein Creative
  const plaetze: ({ art: "anzeige"; m: AboMitglied } | { art: "creative"; ck: string })[] = [];
  const jeCreative = new Map<string, AboMitglied[]>();
  for (const s of sets)
    for (const a of s.anzeigen) {
      const ck = creativeGruppe(a);
      if (!ck) {
        plaetze.push({ art: "anzeige", m: { s, a } });
        continue;
      }
      let liste = jeCreative.get(ck);
      if (!liste) {
        liste = [];
        jeCreative.set(ck, liste);
        plaetze.push({ art: "creative", ck });
      }
      liste.push({ s, a });
    }

  const eintraege: AnzeigeEintrag[] = [];
  for (const p of plaetze) {
    if (p.art === "anzeige") {
      eintraege.push(einzelEintrag(p.m.a, p.m.s, k));
      continue;
    }
    const mitglieder = jeCreative.get(p.ck)!;
    const anzahlSets = new Set(mitglieder.map((m) => m.s.key)).size;
    if (anzahlSets < 2) {
      for (const m of mitglieder) eintraege.push(einzelEintrag(m.a, m.s, k));
      continue;
    }
    const erste = mitglieder[0];
    eintraege.push({
      key: `abo:${k.key}:${p.ck}`,
      a: erste.a,
      s: erste.s,
      k,
      status: sammelStatus(mitglieder.map((m) => m.a.status)),
      // Bewertung hängt am Creative (ck:<creativeKey>), die Gruppe zusätzlich an der Zielseite
      abo: { creativeKey: erste.a.creativeKey!, mitglieder, anzahlSets },
    });
  }

  const stufen = [...new Set(sets.map((s) => s.stufe).filter((x): x is string => !!x))];
  return {
    key: `abo:${sets[0].key}`,
    art: "abo",
    name: `ABO-Test · ${sets.length} Anzeigengruppen`,
    status: sammelStatus(sets.map((s) => s.status)),
    stufe: stufen.length === 1 ? stufen[0] : null,
    sets,
    eintraege,
    leerText: null,
    kommentar: null,
  };
}

/**
 * Zeilen eines Kampagnen-Rahmens: je Ad Set eine Zeile, bei ABO fassen sich Ad Sets mit gemeinsamen Creatives zu
 * einer Zeile „ABO-Test“ zusammen (an der Stelle ihres ersten Ad Sets).
 */
export function zeilenBauen(k: KampagneAnsicht): RahmenZeile[] {
  if (k.budget.ebene !== "ABO" || k.adsets.length < 2) return k.adsets.map((s) => einzelZeile(s, k));
  return verbundeneSets(k.adsets).map((idx) => (idx.length < 2 ? einzelZeile(k.adsets[idx[0]], k) : aboZeile(idx.map((i) => k.adsets[i]), k)));
}

/** Wie viele Creatives eine zugeklappte Kampagne auf der Fläche zeigt */
export const KOMPAKT_ANZAHL = 4;

/**
 * Je Creative ein Eintrag (der erste mit diesem `creativeKey`, ABO-Sammelkarten bleiben Sammelkarten), dazu für jeden
 * Eintrag der Kampagne sein Vertreter. Einträge ohne `creativeKey` stehen für sich.
 */
export function creativeVertreter(eintraege: AnzeigeEintrag[]): { einzig: AnzeigeEintrag[]; vertreterVon: Map<string, string> } {
  const jeCreative = new Map<string, AnzeigeEintrag>();
  const einzig: AnzeigeEintrag[] = [];
  const vertreterVon = new Map<string, string>();
  for (const e of eintraege) {
    const ck = creativeGruppe(e.a);
    const v = ck ? jeCreative.get(ck) : undefined;
    if (v) {
      vertreterVon.set(e.key, v.key);
      continue;
    }
    if (ck) jeCreative.set(ck, e);
    einzig.push(e);
    vertreterVon.set(e.key, e.key);
  }
  return { einzig, vertreterVon };
}

/** Zugeklappte beendete Kampagne: eine Reihe mit den ersten Creatives, alle übrigen über die Detailansicht */
export function kompaktZeile(k: KampagneAnsicht): RahmenZeile {
  const { einzig } = creativeVertreter(zeilenBauen(k).flatMap((z) => z.eintraege));
  return {
    key: `kompakt:${k.key}`,
    art: "kompakt",
    name: einzig.length === 1 ? "1 Creative" : `${einzig.length} Creatives`,
    status: k.status,
    stufe: null,
    sets: k.adsets,
    eintraege: einzig.slice(0, KOMPAKT_ANZAHL),
    leerText: "Keine Anzeigen.",
    kommentar: null,
    alle: einzig,
  };
}

/** Alle Anzeigen einer Kampagnenliste als einzelne Einträge (Reiter Liste: dort bleibt jede Anzeige für sich) */
export function einzelEintraege(kampagnen: KampagneAnsicht[]): AnzeigeEintrag[] {
  return kampagnen.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen.map((a) => einzelEintrag(a, s, k))));
}

/**
 * Vergleichbare Form einer Zielseite: Host ohne www, Pfad dekodiert und ohne Schrägstrich am Ende, nur der
 * view-Parameter. `/collections/<sammlung>/products/<handle>` zählt wie beim Server als `/products/<handle>`.
 */
export function seitenSchluessel(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const view = u.searchParams.get("view");
    let pfad = u.pathname;
    try {
      pfad = decodeURIComponent(pfad);
    } catch {}
    pfad = pfad.replace(/^\/collections\/[^/]+(\/products\/)/i, "$1").replace(/\/+$/, "");
    return `${u.hostname.replace(/^www\./, "").toLowerCase()}${pfad.toLowerCase()}${view ? `?view=${view.toLowerCase()}` : ""}`;
  } catch {
    return url.trim().toLowerCase();
  }
}

/** Kurze Anzeige einer URL: Host und Pfad, ohne Protokoll */
export function kurzUrl(url: string | null | undefined): string {
  if (!url) return "";
  try {
    const u = new URL(url);
    let pfad = u.pathname === "/" ? "" : u.pathname;
    try {
      pfad = decodeURIComponent(pfad);
    } catch {}
    const view = u.searchParams.get("view");
    return `${u.hostname.replace(/^www\./, "")}${pfad}${view ? `?view=${view}` : ""}`;
  } catch {
    return url;
  }
}

/** Schlüssel einer Anzeige für Bewertungen und Kommentare (Plan-Anzeigen behalten ihn, auch wenn sie live gehen) */
export function anzeigeSchluessel(a: AnzeigeAnsicht): string {
  return a.planId ? `plan-a:${a.planId}` : a.key;
}

/** Schlüssel eines Eintrags für Bewertungen und Kommentare: Sammelkarten hängen am Creative, nicht an einer ihrer Anzeigen */
export function eintragSchluessel(e: AnzeigeEintrag): string {
  return e.abo ? `ck:${e.abo.creativeKey}` : anzeigeSchluessel(e.a);
}

/** Kennung nur, wenn sie mehr sagt als der Name (bei utm_content={{ad.name}} ist sie der ganze Anzeigenname) */
export function kennungOhneName(a: AnzeigeAnsicht): string | null {
  return a.kennung && a.kennung.trim() !== a.name.trim() ? a.kennung : null;
}

/** Zähler der Anzeigen vor einer Zielseite: Creatives statt Anzeigen, wenn ABO-Tests dasselbe Creative mehrfach tragen */
export function funnelZaehler(anzeigen: { key: string; creativeKey?: string | null }[]): { zahl: number; text: string } {
  const creatives = new Set(anzeigen.map((a) => a.creativeKey ?? a.key)).size;
  if (creatives < anzeigen.length) return { zahl: creatives, text: `${creatives === 1 ? "Creative" : "Creatives"} in ${anzeigen.length} Anzeigen` };
  return { zahl: anzeigen.length, text: anzeigen.length === 1 ? "Anzeige" : "Anzeigen" };
}

/** Hook in Anführungszeichen, außer er bringt schon eigene mit (sonst stünde „„…““ da) */
export function zitat(text: string): string {
  const t = text.trim();
  return /^[„“"»«‚‘']/.test(t) ? t : `„${t}“`;
}
