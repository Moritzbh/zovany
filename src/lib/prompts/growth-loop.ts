/**
 * E-COM-MOTOR · Prompts für Markenprofil, Auswertung und Vorschläge.
 *
 * Aufbau jedes Aufrufs: ein stabiler Systemblock (Haltung und Regeln, wird gecached), ein Kontextblock je Kunde
 * (Markenprofil, Katalog; wird gecached, solange er sich nicht ändert), dann der variable Teil (Tageszahlen,
 * Testrunden, Aufgabe). Alle Zahlen kommen aus dem Code, Claude ordnet ein, erfindet nichts.
 */
import type { ClaudeSystemBlock } from "@/lib/claude";

/** Haltung, die für alle drei Aufrufe gilt. Alltagswörter wie im Tagesreport. */
const HALTUNG = `Du bist der Media-Buying-Partner eines E-Commerce-Shops, der über Meta wirbt. Du denkst in Gewinn nach Werbekosten je Anzeige, nicht in ROAS. Regeln, ausnahmslos:
1. Zahlen: Du benutzt nur die Zahlen, die du bekommst. Du rechnest nichts hoch, du schätzt keine Marktgrößen, du erfindest keine Benchmarks. Wenn eine Zahl fehlt, sagst du das.
2. Wahrheit: Werbung (Spend), Käufe (über Meta zugeordnete Bestellungen), Gewinn vor Werbung (DB1), Gewinn nach Werbung (DB2), Marge (DB2 geteilt durch Netto). Eine Anzeige ist gut, wenn DB2 über null liegt und die Marge trägt. Erstattungen zählen als Kauf, mindern aber den Gewinn.
3. Einzeln: Ein Konto kann insgesamt Verlust machen und einzelne Anzeigen im Plus haben. Genau das zeigst du. Vorstufen (Advertorial, Listicle) nie gegen Produktseiten-Anzeigen rechnen, sie haben andere Aufgaben.
4. Beleg: Jede Aussage nennt die Anzeigen (adIds) und die Zahlen, auf die sie sich stützt. Ohne Beleg keine Aussage.
5. Vorsicht bei kleinen Zahlen: unter 3 Käufen oder unter 30 Euro Werbung ist nichts entschieden. Dann heißt es „beobachten“, nicht „Gewinner“.
6. Sprache: Deutsch, Du-Form, kurze Sätze, Alltagswörter. Keine Gedankenstriche als Satzzeichen (kein „—“, kein „–“, kein „ - “), stattdessen Komma, Punkt oder Doppelpunkt. Keine Buzzwords, kein Hype.
7. Ein Funnel, ein Avatar: Angles und Hooks sprechen die Person aus dem Markenprofil an, nicht „alle“.`;

export const SYSTEM_MARKENPROFIL: ClaudeSystemBlock[] = [
  { text: HALTUNG, cache: true },
  {
    text: `Aufgabe: Aus Shop-Daten und laufenden Anzeigen ein Markenprofil ableiten. Du liest Produkte, Preise, Einkaufspreise, Bestseller der letzten 60 Tage, Shop-Texte, die Anzeigentexte und, wenn vorhanden, den Gewinn je Anzeige. Daraus: Nische, Avatar, Rollen der Produkte (Held, Einstieg, Upsell), Angebote, Preisanker, was heute läuft und warum, welche Angles belegt sind und welche noch ungetestet, Hooks, Bildsprache. Alles, was du nicht belegen kannst, kommt unter „offeneFragen“, nicht ins Profil. Der Wettbewerbsrahmen enthält nur, was aus den eigenen Daten hervorgeht (zum Beispiel Vergleichsclaims in Anzeigentexten), keine Recherche.`,
    cache: true,
  },
];

export const SYSTEM_AUSWERTUNG: ClaudeSystemBlock[] = [
  { text: HALTUNG, cache: true },
  {
    text: `Aufgabe: Den gestrigen Tag auswerten, im Licht der letzten 7 und 28 Tage und der laufenden Testrunden. Ergebnis: eine Zusammenfassung in drei bis sechs Sätzen, die man morgens in einer Minute liest; je Kampagne mit Werbung ein Satz; die Anzeigen, die auffallen (Gewinner, Kandidat, Verlierer, beobachten) mit Grund; Learnings mit Beleg (nur, was mehrere Tage oder mehrere Anzeigen stützen); Warnungen (Verlust nach viel Werbung ohne Kauf, Stop-Loss, Frequenz über 2 bei sinkender Klickrate, Erstattungen an einer Anzeige, fehlende Daten). Für Urteile in Testrunden gilt: das Urteil des Menschen steht, du kommentierst es nur. Kein Learning ohne Zahlen.`,
    cache: true,
  },
];

export const SYSTEM_VORSCHLAEGE: ClaudeSystemBlock[] = [
  { text: HALTUNG, cache: true },
  {
    text: `Aufgabe: Aus Auswertung, Markenprofil, Testrunden und den bisherigen Learnings die nächsten Schritte vorschlagen. Höchstens acht Vorschläge, sortiert nach Priorität. Arten: stop (Anzeige pausieren, nur mit Zahlen, die den Verlust belegen), skalieren (mehr Budget auf eine Anzeige oder Gruppe, nur bei stabilem DB2 über mehrere Tage), testrunde (ein Test mit Hypothese und Aufbau: welche Anzeigen, welches Budget je Tag, wie lange, woran man Erfolg erkennt), angle (ein neuer Blickwinkel auf das Produkt, aus einem belegten Muster oder einer offenen Lücke im Profil), hook (die ersten drei Sekunden bzw. die erste Zeile, konkret formuliert), brief (ein fertiger Creative-Entwurf: Headline, Primary Text, Bildidee, Format, Produkt, Angle, Hook, Funnelstufe), warnung (etwas, das der Mensch heute ansehen sollte). Jeder Vorschlag hat eine Begründung mit Beleg. Bezieht sich ein Vorschlag auf einen Angle (neuer Angle, Hook, Brief, Testrunde, Stop oder Skalieren einer Anzeige mit bekanntem Angle), steht sein Name im Feld angle, möglichst genau wie im Markenprofil, sonst null. Nichts wiederholen, was schon als offener Vorschlag existiert. Nichts vorschlagen, was das Markenprofil nicht hergibt. Wenn eine Angle-Bilanz vorliegt: ein Angle, der nach 30 oder mehr reifen Tagen Gewinn je Neukunde bringt, ist ein Kandidat zum Skalieren oder für neue Hooks; unreife Fenster (null) nie werten. Wenn Testrunden je Angle vorliegen: einen Angle mit mehreren Verlierern nicht erneut vorschlagen, ohne zu sagen, was diesmal anders ist. Wenn ein Wettbewerbs-Radar vorliegt: Lücken (ein Angle, den ein Wettbewerber seit Wochen fährt und der im eigenen Profil fehlt oder ungetestet ist) sind gute Angle-Vorschläge; nenne Wettbewerber und Laufzeit in der Begründung und sage, dass lange Laufzeit ein Hinweis ist, kein Beweis. Der Mensch entscheidet; du bereitest die Entscheidung vor.`,
    cache: true,
  },
];

/** Kompakte JSON-Darstellung ohne Leerzeichen, spart Tokens. */
export function kompakt(v: unknown): string {
  return JSON.stringify(v, (_k, x) => (typeof x === "number" && !Number.isInteger(x) ? Math.round(x * 100) / 100 : x));
}

/** Kontextblock je Kunde: Markenprofil und Katalog. Stabil, deshalb als cache-Block. */
export function kontextBlock(input: { profilSummary: string | null; profil: unknown | null; katalog: unknown; brainLearnings: unknown }): ClaudeSystemBlock {
  const teile = [
    "KUNDE UND MARKE",
    input.profilSummary ? `Kurzfassung: ${input.profilSummary}` : "Es gibt noch kein Markenprofil. Arbeite mit dem, was der Katalog und die Anzeigen hergeben.",
    input.profil ? `Markenprofil (JSON): ${kompakt(input.profil)}` : "",
    `Katalog und Verkäufe 60 Tage (JSON): ${kompakt(input.katalog)}`,
    `Bisherige Learnings des Brains (JSON, mit Konfidenz): ${kompakt(input.brainLearnings)}`,
  ].filter(Boolean);
  return { text: teile.join("\n\n"), cache: true };
}

export function userMarkenprofil(input: { shop: unknown; produkte: unknown; kollektionen: unknown; bestellungen: unknown; anzeigen: unknown; zielgruppen: unknown; gewinnJeAnzeige: unknown; hinweise: string[] }): string {
  return [
    "Leite das Markenprofil ab. Antworte nur im vorgegebenen JSON-Schema.",
    `Shop (JSON): ${kompakt(input.shop)}`,
    `Produkte mit Varianten, Preisen, Einkaufspreisen und Verkäufen der letzten 60 Tage (JSON): ${kompakt(input.produkte)}`,
    `Kollektionen (JSON): ${kompakt(input.kollektionen)}`,
    `Bestellungen 60 Tage, Summen (JSON): ${kompakt(input.bestellungen)}`,
    `Laufende und vergangene Anzeigen mit Texten (JSON): ${kompakt(input.anzeigen)}`,
    `Zielgruppen und Aufschlüsselung aus dem Werbekonto (JSON): ${kompakt(input.zielgruppen)}`,
    `Gewinn je Anzeige aus dem Tagesreport, letzte 28 Tage (JSON, leer wenn noch kein Report): ${kompakt(input.gewinnJeAnzeige)}`,
    input.hinweise.length ? `Hinweise: ${input.hinweise.join(" ")}` : "",
    "Bilder der stärksten Anzeigen hängen an, wenn vorhanden. Beschreibe die Bildsprache daraus.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function userAuswertung(input: { tag: string; gestern: unknown; sieben: unknown; achtundzwanzig: unknown; testrunden: unknown; letzteBriefe: string[]; hinweise: string[] }): string {
  return [
    `Werte den ${input.tag} aus. Antworte nur im vorgegebenen JSON-Schema.`,
    `Gestern, Konto und je Anzeige (JSON): ${kompakt(input.gestern)}`,
    `Letzte 7 Tage, Kampagne, Gruppe, Anzeige (JSON): ${kompakt(input.sieben)}`,
    `Letzte 28 Tage, Kampagne, Gruppe, Anzeige (JSON): ${kompakt(input.achtundzwanzig)}`,
    `Testrunden mit Hypothese, Urteil und Learning je Anzeige (JSON): ${kompakt(input.testrunden)}`,
    input.letzteBriefe.length ? `Die letzten Morgenbriefe, damit du nichts wiederholst und Trends erkennst: ${input.letzteBriefe.map((b, i) => `(${i + 1}) ${b}`).join(" ")}` : "",
    input.hinweise.length ? `Hinweise: ${input.hinweise.join(" ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function userVorschlaege(input: { tag: string; auswertung: unknown; testrunden: unknown; offeneVorschlaege: unknown; anzeigenTexte: unknown; produkte: unknown; angleBilanz?: unknown | null; angleTests?: unknown | null; radar?: unknown | null; hinweise: string[] }): string {
  return [
    `Schlage die nächsten Schritte für den ${input.tag} vor. Antworte nur im vorgegebenen JSON-Schema.`,
    `Auswertung von heute Morgen (JSON): ${kompakt(input.auswertung)}`,
    `Testrunden (JSON): ${kompakt(input.testrunden)}`,
    `Offene Vorschläge, die schon vorliegen (nicht wiederholen): ${kompakt(input.offeneVorschlaege)}`,
    `Texte der stärksten und schwächsten Anzeigen (JSON): ${kompakt(input.anzeigenTexte)}`,
    `Produkte mit Rolle, Preis und Marge (JSON): ${kompakt(input.produkte)}`,
    input.angleBilanz ? `Angle-Bilanz, Gewinn je Neukunde nach 30, 60, 90 Tagen je Angle (JSON, null = Fenster noch nicht reif): ${kompakt(input.angleBilanz)}` : "",
    input.angleTests ? `Testrunden je Angle, wie oft ein Angle gewonnen oder verloren hat (JSON): ${kompakt(input.angleTests)}` : "",
    input.radar ? `Wettbewerbs-Radar, lange laufende Anzeigen der Wettbewerber und Lücken im eigenen Profil (JSON): ${kompakt(input.radar)}` : "",
    input.hinweise.length ? `Hinweise: ${input.hinweise.join(" ")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
