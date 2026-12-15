import "./agent-sitzung.css";

/**
 * Agenten-Sitzung: ein Beispiel-Ablauf mit den Werkzeugen des Claude-Connectors.
 * `sichtbar` begrenzt die Zahl der gezeigten Schritte (fürs Video), ohne Angabe stehen alle da.
 */

export type SitzungSprache = "de" | "en";

type Schritt =
  | { art: "frage" | "antwort"; text: Record<SitzungSprache, string> }
  | { art: "werkzeug"; name: string; eingabe: string; ergebnis: Record<SitzungSprache, string> };

export const SITZUNG: Schritt[] = [
  {
    art: "frage",
    text: {
      de: "Welche Zielseite verliert gerade die meisten Käufer, und was würdest du testen?",
      en: "Which landing page is losing the most buyers right now, and what would you test?",
    },
  },
  {
    art: "antwort",
    text: {
      de: "Ich lese die Seiten von Nordhain und gehe dann in die auffälligste.",
      en: "I will read the pages of Nordhain and then open the one that stands out.",
    },
  },
  {
    art: "werkzeug",
    name: "seiten_auflisten",
    eingabe: '{ "kunde": "Nordhain", "tage": 7 }',
    ergebnis: {
      de: "4 Seiten, 4.820 Sitzungen. Größter Befund: Advertorial „Warum du um 3 Uhr aufwachst“, 438 Sitzungen verloren.",
      en: "4 pages, 4,820 sessions. Largest finding: advertorial “Why you wake up at 3 a.m.”, 438 sessions lost.",
    },
  },
  {
    art: "werkzeug",
    name: "seite_lesen",
    eingabe: '{ "seite": "/pages/wach-um-drei", "geraet": "handy" }',
    ergebnis: {
      de: "Lesetiefe 44 %, erster Kaufknopf bei 61 %. Quelle PostHog, 1.610 Sitzungen, 22.09. bis 28.09.",
      en: "Reading depth 44 %, first buy button at 61 %. Source PostHog, 1,610 sessions, Sep 22 to Sep 28.",
    },
  },
  {
    art: "werkzeug",
    name: "angle_bilanz_lesen",
    eingabe: '{ "kunde": "Nordhain", "tage": 30 }',
    ergebnis: {
      de: "„Endlich durchschlafen“: Gewinner, CPA 21,38 €, DB2 1.780 €, 3 Anzeigen.",
      en: "“Finally sleep through”: winner, CPA €21.38, CM2 €1,780, 3 ads.",
    },
  },
  {
    art: "antwort",
    text: {
      de: "Das Advertorial trägt deinen Gewinner-Angle, aber der Kaufknopf steht unter der Lesetiefe der meisten Besucher. Test: Kaufblock nach dem dritten Absatz. Beleg: 1.610 Sitzungen, Lesetiefe 44 %, Knopf bei 61 %.",
      en: "The advertorial carries your winning angle, but the buy button sits below the reading depth of most visitors. Test: buy block after the third paragraph. Evidence: 1,610 sessions, reading depth 44 %, button at 61 %.",
    },
  },
];

export function AgentSitzung({
  sprache,
  titel,
  sichtbar,
}: {
  sprache: SitzungSprache;
  titel: string;
  sichtbar?: number;
}) {
  const schritte = sichtbar === undefined ? SITZUNG : SITZUNG.slice(0, sichtbar);
  return (
    <div className="zva">
      <div className="zva-kopf">
        <span aria-hidden>
          <i />
          <i />
          <i />
        </span>
        {titel}
      </div>
      <div className="zva-inhalt">
        {schritte.map((s, i) => {
          if (s.art === "frage")
            return (
              <p key={i} className="zva-frage">
                <span aria-hidden>›</span>
                {s.text[sprache]}
              </p>
            );
          if (s.art !== "werkzeug")
            return (
              <p key={i} className="zva-antwort">
                {s.text[sprache]}
              </p>
            );
          return (
            <div key={i} className="zva-werkzeug">
              <p>
                <b>zovany</b> {s.name} <span>{s.eingabe}</span>
              </p>
              <p className="zva-ergebnis">
                <span aria-hidden>⎿</span>
                {s.ergebnis[sprache]}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
