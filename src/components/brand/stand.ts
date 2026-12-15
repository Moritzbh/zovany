/**
 * STAND DER VERBINDUNGEN · beantwortet die Frage der Brand-Einstellungen:
 * „Ist die Brand vollständig angeschlossen, und was fehlt noch?“
 * Reine Ableitung aus den Status-Antworten (keine eigenen Zahlen), gemeinsam für Antwort oben und die Zeilen darunter.
 */

import type { Verbindungen } from "./use-verbindungen";

export type Schluessel = "meta" | "shopify" | "venon" | "sellerboard" | "klaviyo" | "posthog" | "slack";

/** verbunden · warnung (verbunden, aber etwas stimmt nicht) · fehlt (Pflicht, nicht verbunden) · offen (Ergänzung, nicht verbunden) · unbekannt (Status nicht lesbar) */
export type Zustand = "verbunden" | "warnung" | "fehlt" | "offen" | "unbekannt";

export interface Eintrag {
  schluessel: Schluessel;
  name: string;
  /** wofür die Verbindung da ist, eine kurze Zeile */
  zweck: string;
  /** Meta und Shopify sind die Grundlage jeder Seite, der Rest schärft die Zahlen */
  pflicht: boolean;
  zustand: Zustand;
  /** was nicht stimmt, nur bei zustand „warnung“ */
  warnung: string | null;
  /** letzter Abgleich (ISO), wenn die API ihn liefert */
  abgleich: string | null;
}

const ZWECK: Record<Schluessel, string> = {
  meta: "Werbekonto mit Anzeigen und Tageszahlen",
  shopify: "Produkte, Einkaufspreise und Bestellungen",
  venon: "Zuordnung je Klick, Kosten und Deckungsbeitrag",
  sellerboard: "Amazon-Tagesumsatz neben dem Meta-Spend",
  klaviyo: "UTM der Bestellung als dritter Beleg für Meta-Käufe",
  posthog: "Wie weit Besucher je Anzeige auf der Seite kommen",
  slack: "Morgenbrief, neue Winner und Ermüdung in einen Kanal",
};

const NAME: Record<Schluessel, string> = {
  meta: "Meta",
  shopify: "Shopify",
  venon: "Venon",
  sellerboard: "Sellerboard",
  klaviyo: "Klaviyo",
  posthog: "PostHog",
  slack: "Slack",
};

function eintrag(
  schluessel: Schluessel,
  pflicht: boolean,
  geladen: boolean,
  status: unknown,
  verbunden: boolean,
  warnung: string | null | undefined,
  abgleich?: string | null,
): Eintrag {
  let zustand: Zustand;
  if (!geladen || status === null) zustand = "unbekannt";
  else if (!verbunden) zustand = pflicht ? "fehlt" : "offen";
  else zustand = warnung ? "warnung" : "verbunden";
  return {
    schluessel,
    name: NAME[schluessel],
    zweck: ZWECK[schluessel],
    pflicht,
    zustand,
    warnung: zustand === "warnung" ? (warnung ?? null) : null,
    abgleich: verbunden ? (abgleich ?? null) : null,
  };
}

const ohnePunkt = (t: string) => t.replace(/[.\s]+$/, "");

export function stand(v: Verbindungen, geladen: boolean): Eintrag[] {
  const { meta, shopify, venon, sellerboard, klaviyo, posthog, slack } = v;

  // Ohne gewähltes Werbekonto kommen keine Anzeigen an: Meta zählt dann als verbunden, aber mit Warnung
  const metaWarnung = !meta?.connected
    ? null
    : !meta.adAccountId
      ? "Werbekonto noch nicht gewählt"
      : meta.tokenHealth && meta.tokenHealth !== "healthy"
        ? ohnePunkt(meta.tokenHealthMessage || "Zugang zu Meta erneuern")
        : null;
  const shopifyWarnung = !shopify?.connected
    ? null
    : shopify.scopesFehlend.length > 0
      ? `fehlende Rechte: ${shopify.scopesFehlend.join(", ")}`
      : shopify.connection?.lastError
        ? `letzter Fehler: ${ohnePunkt(shopify.connection.lastError)}`
        : null;
  const fehlerText = (e: string | null | undefined) => (e ? `letzter Fehler: ${ohnePunkt(e)}` : null);

  return [
    eintrag("meta", true, geladen, meta, !!meta?.connected, metaWarnung),
    eintrag("shopify", true, geladen, shopify, !!shopify?.connected, shopifyWarnung, shopify?.connection?.lastSyncAt),
    eintrag("venon", false, geladen, venon, !!venon?.connected, fehlerText(venon?.connection?.lastError), venon?.connection?.lastSyncAt),
    eintrag("sellerboard", false, geladen, sellerboard, !!sellerboard?.connected, fehlerText(sellerboard?.connection?.lastError), sellerboard?.connection?.lastSyncAt),
    eintrag("klaviyo", false, geladen, klaviyo, !!klaviyo?.connected, fehlerText(klaviyo?.connection?.lastError), klaviyo?.connection?.lastSyncAt),
    eintrag(
      "posthog",
      false,
      geladen,
      posthog,
      !!posthog?.verbunden,
      posthog?.importStatus === "fehler" ? `letzter Import fehlgeschlagen${posthog.importFehler ? `: ${ohnePunkt(posthog.importFehler)}` : ""}` : null,
      posthog?.letzterImport,
    ),
    // Slack liefert keine Zahlen: kein „letzter Abgleich“, und ein alter Fehler zählt nur, solange eine Routine an ist
    eintrag("slack", false, geladen, slack, !!slack?.verbunden, slack && (slack.morgenbrief || slack.winnerAlarm || slack.ermuedungAlarm) ? fehlerText(slack.letzterFehler) : null, null),
  ];
}

export interface NaechsterSchritt {
  schluessel: Schluessel;
  /** Text für den Knopf im Seitenkopf */
  knopf: string;
  /** ein Satz, warum */
  grund: string;
}

/** Erst fehlende Pflicht-Verbindungen, dann Warnungen. Offene Ergänzungen sind kein Muss und kein nächster Schritt. */
export function naechsterSchritt(eintraege: Eintrag[]): NaechsterSchritt | null {
  const fehlt = eintraege.find((e) => e.zustand === "fehlt");
  if (fehlt) return { schluessel: fehlt.schluessel, knopf: `${fehlt.name} verbinden`, grund: `Als Nächstes: ${fehlt.name} verbinden (${fehlt.zweck}).` };
  const warnung = eintraege.find((e) => e.zustand === "warnung");
  if (warnung) return { schluessel: warnung.schluessel, knopf: `${warnung.name} prüfen`, grund: `${warnung.name}: ${warnung.warnung}.` };
  return null;
}

/** jüngster Abgleich über alle Verbindungen, die einen melden */
export function letzterAbgleich(eintraege: Eintrag[]): { zeit: string; name: string } | null {
  let best: { zeit: string; name: string } | null = null;
  for (const e of eintraege) {
    if (!e.abgleich) continue;
    if (!best || new Date(e.abgleich).getTime() > new Date(best.zeit).getTime()) best = { zeit: e.abgleich, name: e.name };
  }
  return best;
}

export const istVerbunden = (e: Eintrag) => e.zustand === "verbunden" || e.zustand === "warnung";
