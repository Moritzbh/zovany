/**
 * KATALOG DER E-COM-ANLÄSSE · Termine je Land, gerechnet statt gepflegt.
 *
 * Jeder Anlass hat eine Regel, die für ein Jahr und ein Land den Termin liefert (oder nichts, wenn der Anlass dort
 * nicht gilt). Bewegliche Termine hängen an Ostern oder an einem n-ten Wochentag im Monat. Anlässe, deren Termin
 * niemand rechnen kann (Prime Day, Schulanfang, letzter Bestelltag), stehen als Vorlagen: die Brand setzt das Datum.
 *
 * Reine Funktionen ohne Datenbank, geprüft in scripts/test-event-kalender.ts.
 */
import type { AnlassVorlage } from "../types/event-kalender";

export interface Termin {
  von: string;
  bis: string;
}

export interface KatalogAnlass {
  schluessel: string;
  name: string;
  kaufanlass: string;
  /** Länder mit eigenem Termin. "*" = gilt überall (auch in Ländern ohne eigenen Katalog). */
  laender: readonly string[] | "*";
  /** Standard-Vorlauf bis zum Angebotsstart in Tagen, je Anlass von Hand änderbar */
  vorlaufTage: number;
  termin: (jahr: number, land: string) => Termin | null;
  terminHinweis?: string;
}

/** Planungswerte, keine Messwerte: große Anlässe sechs Wochen, alle anderen drei. Je Anlass änderbar. */
export const VORLAUF_GROSS = 42;
export const VORLAUF_NORMAL = 21;

// ── Datumsrechnung (alles in UTC, Tage als JJJJ-MM-TT) ──

const iso = (d: Date): string => d.toISOString().slice(0, 10);
const datum = (jahr: number, monat: number, tag: number): Date => new Date(Date.UTC(jahr, monat - 1, tag, 12));

export function plusTage(tag: string, delta: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return iso(d);
}

export function tageZwischen(von: string, bis: string): number {
  return Math.round((Date.parse(`${bis}T12:00:00Z`) - Date.parse(`${von}T12:00:00Z`)) / 86_400_000);
}

export const fest = (jahr: number, monat: number, tag: number): string => iso(datum(jahr, monat, tag));

/** n-ter Wochentag im Monat (wochentag 0 = Sonntag … 6 = Samstag), n ab 1 */
export function nterWochentag(jahr: number, monat: number, wochentag: number, n: number): string {
  const erster = datum(jahr, monat, 1);
  const versatz = (wochentag - erster.getUTCDay() + 7) % 7;
  return iso(datum(jahr, monat, 1 + versatz + (n - 1) * 7));
}

/** letzter Wochentag im Monat */
export function letzterWochentag(jahr: number, monat: number, wochentag: number): string {
  const letzter = new Date(Date.UTC(jahr, monat, 0, 12));
  const zurueck = (letzter.getUTCDay() - wochentag + 7) % 7;
  return iso(new Date(Date.UTC(jahr, monat - 1, letzter.getUTCDate() - zurueck, 12)));
}

/** Ostersonntag der Westkirche (gregorianisch, Verfahren nach Meeus, Jones und Butcher) */
export function ostersonntag(jahr: number): string {
  const a = jahr % 19;
  const b = Math.floor(jahr / 100);
  const c = jahr % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const monat = Math.floor((h + l - 7 * m + 114) / 31);
  const tag = ((h + l - 7 * m + 114) % 31) + 1;
  return fest(jahr, monat, tag);
}

/** Black Friday: der Tag nach dem vierten Donnerstag im November (Thanksgiving in den USA) */
export const thanksgiving = (jahr: number): string => nterWochentag(jahr, 11, 4, 4);
export const blackFriday = (jahr: number): string => plusTage(thanksgiving(jahr), 1);

/** Erster Advent: der vierte Sonntag vor dem 25. Dezember */
export function ersterAdvent(jahr: number): string {
  const weihnachten = datum(jahr, 12, 25);
  const bisSonntag = weihnachten.getUTCDay() === 0 ? 7 : weihnachten.getUTCDay();
  return plusTage(fest(jahr, 12, 25), -bisSonntag - 21);
}

const einTag = (t: string): Termin => ({ von: t, bis: t });
const DACH = ["DE", "AT", "CH"] as const;

// ── Katalog ──

export const KATALOG: readonly KatalogAnlass[] = [
  {
    schluessel: "neujahr",
    name: "Neujahr",
    kaufanlass: "Vorsätze zum Jahresstart: Gesundheit, Ordnung, Neuanfang.",
    laender: "*",
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(fest(j, 1, 1)),
  },
  {
    schluessel: "winterschlussverkauf",
    name: "Winterschlussverkauf",
    kaufanlass: "Kunden rechnen mit reduzierter Saisonware, das Lager wird für das Frühjahr frei.",
    laender: ["DE", "AT"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => {
      const start = letzterWochentag(j, 1, 1);
      return { von: start, bis: plusTage(start, 13) };
    },
    terminHinweis: "Traditioneller Termin ab dem letzten Montag im Januar. Seit 2004 nicht mehr gesetzlich geregelt, der Handel legt frei fest.",
  },
  {
    schluessel: "valentinstag",
    name: "Valentinstag",
    kaufanlass: "Geschenk für die Partnerin oder den Partner.",
    laender: "*",
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(fest(j, 2, 14)),
  },
  {
    schluessel: "presidents-day",
    name: "Presidents' Day",
    kaufanlass: "Langes Wochenende in den USA mit üblichen Sale-Aktionen.",
    laender: ["US"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(nterWochentag(j, 2, 1, 3)),
  },
  {
    schluessel: "weltfrauentag",
    name: "Weltfrauentag",
    kaufanlass: "Anlass für Aktionen rund um Frauen, in Berlin und Mecklenburg-Vorpommern Feiertag.",
    laender: "*",
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(fest(j, 3, 8)),
  },
  {
    schluessel: "ostern",
    name: "Ostern",
    kaufanlass: "Geschenke und Familienzeit über die Feiertage, Start in den Frühling.",
    laender: "*",
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => {
      const so = ostersonntag(j);
      return { von: plusTage(so, -2), bis: plusTage(so, 1) };
    },
    terminHinweis: "Karfreitag bis Ostermontag nach dem westlichen Kalender.",
  },
  {
    schluessel: "muttertag",
    name: "Muttertag",
    kaufanlass: "Geschenk für die Mutter, gekauft wird in den zwei Wochen davor.",
    laender: [...DACH, "US", "GB"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j, land) => einTag(land === "GB" ? plusTage(ostersonntag(j), -21) : nterWochentag(j, 5, 0, 2)),
    terminHinweis: "Zweiter Sonntag im Mai. In Großbritannien Mothering Sunday, drei Wochen vor Ostersonntag.",
  },
  {
    schluessel: "memorial-day",
    name: "Memorial Day",
    kaufanlass: "Langes Wochenende in den USA, gilt als Start in den Sommer.",
    laender: ["US"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(letzterWochentag(j, 5, 1)),
  },
  {
    schluessel: "vatertag",
    name: "Vatertag",
    kaufanlass: "Geschenk für den Vater.",
    laender: [...DACH, "US", "GB"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j, land) => {
      if (land === "DE") return einTag(plusTage(ostersonntag(j), 39));
      if (land === "AT") return einTag(nterWochentag(j, 6, 0, 2));
      if (land === "CH") return einTag(nterWochentag(j, 6, 0, 1));
      return einTag(nterWochentag(j, 6, 0, 3));
    },
    terminHinweis:
      "Deutschland an Christi Himmelfahrt, Österreich am zweiten Sonntag im Juni, Schweiz am ersten Sonntag im Juni, USA und Großbritannien am dritten Sonntag im Juni.",
  },
  {
    schluessel: "independence-day",
    name: "Independence Day",
    kaufanlass: "Nationalfeiertag der USA mit üblichen Sale-Aktionen.",
    laender: ["US"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(fest(j, 7, 4)),
  },
  {
    schluessel: "sommerschlussverkauf",
    name: "Sommerschlussverkauf",
    kaufanlass: "Kunden rechnen mit reduzierter Saisonware, das Lager wird für den Herbst frei.",
    laender: ["DE", "AT"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => {
      const start = letzterWochentag(j, 7, 1);
      return { von: start, bis: plusTage(start, 13) };
    },
    terminHinweis: "Traditioneller Termin ab dem letzten Montag im Juli. Seit 2004 nicht mehr gesetzlich geregelt, der Handel legt frei fest.",
  },
  {
    schluessel: "august-bank-holiday",
    name: "Summer Bank Holiday",
    kaufanlass: "Langes Wochenende in Großbritannien zum Ende des Sommers.",
    laender: ["GB"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(letzterWochentag(j, 8, 1)),
    terminHinweis: "Letzter Montag im August in England, Wales und Nordirland. Schottland feiert am ersten Montag im August.",
  },
  {
    schluessel: "labor-day",
    name: "Labor Day",
    kaufanlass: "Langes Wochenende in den USA zum Ende des Sommers.",
    laender: ["US"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(nterWochentag(j, 9, 1, 1)),
  },
  {
    schluessel: "halloween",
    name: "Halloween",
    kaufanlass: "Kostüme, Deko und Süßes, in den USA deutlich größer als im DACH-Raum.",
    laender: "*",
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(fest(j, 10, 31)),
  },
  {
    schluessel: "singles-day",
    name: "Singles' Day",
    kaufanlass: "Aus China übernommener Rabatttag, oft als erster Sale vor der Black Week genutzt.",
    laender: "*",
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(fest(j, 11, 11)),
  },
  {
    schluessel: "thanksgiving",
    name: "Thanksgiving",
    kaufanlass: "Feiertag in den USA, Auftakt des Black-Friday-Wochenendes.",
    laender: ["US"],
    vorlaufTage: VORLAUF_GROSS,
    termin: (j) => einTag(thanksgiving(j)),
  },
  {
    schluessel: "black-week",
    name: "Black Week",
    kaufanlass: "Kunden warten mit dem Kauf auf diese Woche und vergleichen Angebote.",
    laender: "*",
    vorlaufTage: VORLAUF_GROSS,
    termin: (j) => {
      const bf = blackFriday(j);
      return { von: plusTage(bf, -4), bis: plusTage(bf, 2) };
    },
    terminHinweis: "Montag bis Sonntag der Woche mit Black Friday.",
  },
  {
    schluessel: "black-friday",
    name: "Black Friday",
    kaufanlass: "Der Tag, an dem Kunden Rabatte erwarten. Wer nicht mitmacht, sollte sagen warum.",
    laender: "*",
    vorlaufTage: VORLAUF_GROSS,
    termin: (j) => einTag(blackFriday(j)),
    terminHinweis: "Der Freitag nach dem vierten Donnerstag im November.",
  },
  {
    schluessel: "cyber-monday",
    name: "Cyber Monday",
    kaufanlass: "Abschluss des Black-Friday-Wochenendes, letzter Tag vieler Angebote.",
    laender: "*",
    vorlaufTage: VORLAUF_GROSS,
    termin: (j) => einTag(plusTage(blackFriday(j), 3)),
  },
  {
    schluessel: "erster-advent",
    name: "Erster Advent",
    kaufanlass: "Start der Adventszeit und der Geschenkekäufe.",
    laender: DACH,
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(ersterAdvent(j)),
  },
  {
    schluessel: "nikolaus",
    name: "Nikolaus",
    kaufanlass: "Kleine Geschenke, vor allem für Kinder.",
    laender: DACH,
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(fest(j, 12, 6)),
  },
  {
    schluessel: "weihnachten",
    name: "Weihnachten",
    kaufanlass: "Geschenke. Entscheidend ist der letzte Bestelltag, an dem die Lieferung noch ankommt.",
    laender: "*",
    vorlaufTage: VORLAUF_GROSS,
    termin: (j, land) => (DACH.includes(land as (typeof DACH)[number]) ? { von: fest(j, 12, 24), bis: fest(j, 12, 26) } : { von: fest(j, 12, 25), bis: fest(j, 12, 25) }),
    terminHinweis: "Bescherung im DACH-Raum am 24. Dezember, in den USA und Großbritannien am 25. Dezember.",
  },
  {
    schluessel: "boxing-day",
    name: "Boxing Day",
    kaufanlass: "Start der Sales nach Weihnachten in Großbritannien.",
    laender: ["GB"],
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => einTag(fest(j, 12, 26)),
  },
  {
    schluessel: "zwischen-den-jahren",
    name: "Zwischen den Jahren",
    kaufanlass: "Geldgeschenke und Gutscheine werden eingelöst, viele haben frei.",
    laender: "*",
    vorlaufTage: VORLAUF_NORMAL,
    termin: (j) => ({ von: fest(j, 12, 27), bis: fest(j, 12, 31) }),
  },
];

/** Anlässe ohne berechenbaren Termin */
export const VORLAGEN: readonly AnlassVorlage[] = [
  {
    schluessel: "prime-day",
    name: "Amazon Prime Day",
    kaufanlass: "Kunden sind in Kauflaune und vergleichen Preise, auch außerhalb von Amazon.",
    terminHinweis: "Den Termin gibt Amazon jedes Jahr neu bekannt.",
  },
  {
    schluessel: "schulanfang",
    name: "Schulanfang",
    kaufanlass: "Ausstattung zum Start ins Schuljahr.",
    terminHinweis: "Der Termin hängt vom Bundesland oder Bundesstaat ab.",
  },
  {
    schluessel: "letzter-bestelltag",
    name: "Letzter Bestelltag vor Weihnachten",
    kaufanlass: "Echte Frist: danach kommt die Lieferung nicht mehr rechtzeitig an.",
    terminHinweis: "Der Termin hängt vom Versanddienst und vom Lager ab.",
  },
  {
    schluessel: "brand-geburtstag",
    name: "Geburtstag der Brand",
    kaufanlass: "Eigener Anlass, den kein Wettbewerber hat.",
    terminHinweis: "Gründungstag oder Tag des ersten Verkaufs.",
  },
  {
    schluessel: "lagerraeumung",
    name: "Lagerräumung",
    kaufanlass: "Alte Ware oder alte Verpackung muss raus, bevor die neue kommt.",
    terminHinweis: "Nur mit echtem Grund, zum Beispiel ein Wechsel der Charge oder des Designs.",
  },
  {
    schluessel: "produktlaunch",
    name: "Produktlaunch",
    kaufanlass: "Einführungsangebot für die ersten Käufer.",
    terminHinweis: "Tag, an dem das Produkt lieferbar ist.",
  },
];

export interface KatalogTermin {
  anlass: KatalogAnlass;
  jahr: number;
  von: string;
  bis: string;
  /** Länder des Markts, in denen der Anlass an genau diesem Termin liegt */
  laender: string[];
}

/** Gilt der Anlass in diesem Land? Länder ohne eigenen Katalog bekommen nur die internationalen Anlässe. */
function giltIn(a: KatalogAnlass, land: string): boolean {
  return a.laender === "*" || a.laender.includes(land);
}

/**
 * Alle Termine eines Jahres für die Länder des Markts. Liegt derselbe Anlass in zwei Ländern an verschiedenen Tagen
 * (Vatertag DE gegen US), entstehen zwei Einträge mit je ihren Ländern; liegt er am selben Tag, einer.
 */
export function termineFuer(jahr: number, laender: readonly string[]): KatalogTermin[] {
  const out: KatalogTermin[] = [];
  for (const a of KATALOG) {
    const jeTermin = new Map<string, KatalogTermin>();
    for (const land of laender) {
      if (!giltIn(a, land)) continue;
      const t = a.termin(jahr, land);
      if (!t) continue;
      const k = `${t.von}|${t.bis}`;
      const vorhanden = jeTermin.get(k);
      if (vorhanden) vorhanden.laender.push(land);
      else jeTermin.set(k, { anlass: a, jahr, von: t.von, bis: t.bis, laender: [land] });
    }
    out.push(...jeTermin.values());
  }
  return out.sort((x, y) => x.von.localeCompare(y.von) || x.anlass.name.localeCompare(y.anlass.name, "de"));
}
