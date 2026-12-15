import { useContext } from "react";
import { Abschnitt, Segment } from "./bausteine";
import { PRODUKT } from "./daten";
import { SpracheKontext, useTx } from "./sprache";

type Z = { de: string; en: string };
const z = (de: string, en: string): Z => ({ de, en });

const FUNNEL: { name: Z; quote: string; n: string; breite: number; abbruch?: boolean }[] = [
  { name: z("Besuch", "Visit"), quote: "100 %", n: "4.820", breite: 100 },
  { name: z("Kaufblock gesehen", "Buy block seen"), quote: "66,4 %", n: "3.201", breite: 66.4 },
  { name: z("Kaufknopf im Bild", "Buy button in view"), quote: "41,2 %", n: "1.986", breite: 41.2, abbruch: true },
  { name: z("Kaufknopf geklickt", "Buy button clicked"), quote: "9,1 %", n: "439", breite: 9.1 },
  { name: z("Checkout", "Checkout"), quote: "5,8 %", n: "280", breite: 5.8 },
  { name: z("Kauf", "Purchase"), quote: "3,4 %", n: "164", breite: 3.4 },
];

const PDP = z("Produktseite", "Product page");
const TEMPO = { gut: z("gut", "good"), mittel: z("mittel", "medium"), schlecht: z("schlecht", "poor") };
export const ADVERTORIAL = z("Warum du um 3 Uhr aufwachst", "Why you wake up at 3 a.m.");

const SEITEN: {
  name: Z;
  art: Z;
  pfad: string;
  sitzungen: string;
  anzeigen: string;
  block: string;
  bild: string;
  klick: string;
  kauf: string;
  tiefe: string;
  tempo: keyof typeof TEMPO;
  befunde: string;
}[] = [
  { name: z(`${PRODUKT.de}, Produktseite`, `${PRODUKT.en}, product page`), art: PDP, pfad: "/products/abendruhe", sitzungen: "2.140", anzeigen: "4", block: "71,0 %", bild: "48,3 %", klick: "11,2 %", kauf: "4,1 %", tiefe: "62 %", tempo: "gut", befunde: "1" },
  { name: ADVERTORIAL, art: z("Advertorial", "Advertorial"), pfad: "/pages/wach-um-drei", sitzungen: "1.610", anzeigen: "3", block: "58,2 %", bild: "31,0 %", klick: "6,4 %", kauf: "2,6 %", tiefe: "44 %", tempo: "mittel", befunde: "2" },
  { name: z(`${PRODUKT.de}, Seite Ritual`, `${PRODUKT.en}, ritual page`), art: PDP, pfad: "/products/abendruhe?view=ritual", sitzungen: "780", anzeigen: "2", block: "69,5 %", bild: "44,9 %", klick: "9,8 %", kauf: "3,5 %", tiefe: "57 %", tempo: "gut", befunde: "0" },
  { name: z("Geschenkbox", "Gift box"), art: PDP, pfad: "/products/geschenkbox", sitzungen: "290", anzeigen: "1", block: "64,1 %", bild: "39,7 %", klick: "7,9 %", kauf: "2,8 %", tiefe: "51 %", tempo: "schlecht", befunde: "1" },
];

function Handy() {
  return (
    <span className="zvv-handy" aria-hidden>
      <i className="bild" />
      <i />
      <i style={{ width: "70%" }} />
      <i className="knopf" />
      <i />
      <i style={{ width: "55%" }} />
    </span>
  );
}

export function SeitenAnalyseSeite() {
  const tx = useTx();
  const sprache = useContext(SpracheKontext);
  const tage = (n: number) => tx(`${n} Tage`, `${n} days`);
  const sitzungen = (n: string) => tx(`${n} Sitzungen`, `${n.replace(".", ",")} sessions`);

  return (
    <>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>{tx("Seiten-Analyse", "Page analysis")}</h1>
        <p className="leise" style={{ fontSize: 14, marginTop: 4 }}>
          {tx(
            "Was Besucher auf deinen Seiten tun und was du an einer Seite ändern kannst. Jede Zahl zeigt ihre Quelle.",
            "What visitors do on your pages and what you can change on a page. Every number shows its source."
          )}
        </p>
      </div>

      <div className="zvv-zeile" style={{ marginBottom: 22 }}>
        <span className="leise" style={{ fontSize: 12 }}>
          {tx("Zeitraum", "Period")}
        </span>
        <Segment werte={[tage(7), tage(14), tage(28), tx("Eigener", "Custom")]} an={0} />
        <span className="leise" style={{ fontSize: 12 }}>
          {tx("22.09. bis 28.09.2026", "Sep 22 to Sep 28, 2026")}
        </span>
        <span className="leise" style={{ fontSize: 12, marginLeft: 24 }}>
          Traffic
        </span>
        <Segment werte={[tx("Alle", "All"), tx("Anzeigen", "Ads"), tx("Ohne Anzeige", "Without ad")]} an={1} />
      </div>

      <div className="zvv-lage">
        <h2>
          {tx(
            "Von 4.820 Besuchen sehen 3.201 den Kaufblock, haben 1.986 den Kaufknopf im Bild, klicken 439 den Kaufknopf und kaufen 164.",
            "Of 4,820 visits, 3,201 see the buy block, 1,986 have the buy button in view, 439 click the buy button and 164 purchase."
          )}
        </h2>
        <p>
          {tx(
            "Ganzer Shop, Traffic aus Anzeigen, Quoten je Besuch einer Seite mit Kaufknopf.",
            "Whole shop, traffic from ads, rates per visit of a page with a buy button."
          )}
        </p>
        <ul className="zvv-funnel">
          {FUNNEL.map((f) => (
            <li key={f.name.de}>
              <span>{f.name[sprache]}</span>
              <div>
                <i className={f.abbruch ? "abbruch" : undefined} style={{ width: `${f.breite}%` }} />
              </div>
              <span>
                <b className="zahl">{tx(f.quote)}</b>
                <small className="zahl">{tx(f.n)}</small>
              </span>
            </li>
          ))}
        </ul>
        <dl className="zvv-vier">
          <div>
            <dt>{tx("Sitzungen", "Sessions")}</dt>
            <dd>{tx("4.820")}</dd>
            <small>{tx("+412 zum Zeitraum davor", "+412 vs. the period before")}</small>
          </div>
          <div>
            <dt>{tx("Kaufknopf geklickt", "Buy button clicked")}</dt>
            <dd>{tx("9,1 %")}</dd>
            <small>{sitzungen("439")}</small>
          </div>
          <div>
            <dt>{tx("Kauf", "Purchase")}</dt>
            <dd>{tx("3,4 %")}</dd>
            <small>{sitzungen("164")}</small>
          </div>
          <div>
            <dt>{tx("Ankunft", "Arrival")}</dt>
            <dd>{tx("81 %")}</dd>
            <small>{tx("4.820 Sitzungen auf 5.950 Link-Klicks", "4,820 sessions on 5,950 link clicks")}</small>
          </div>
        </dl>
      </div>

      <Abschnitt
        titel={tx("4 Seiten mit Besuch", "4 pages with visits")}
        text={tx(
          "Größte zuerst. Der Name öffnet den Steckbrief der Seite.",
          "Largest first. The name opens the profile of the page."
        )}
      >
        <table className="zvv-tab">
          <thead>
            <tr>
              <th>{tx("Seite", "Page")}</th>
              <th className="r">{tx("Sitzungen", "Sessions")}</th>
              <th className="r">{tx("Anzeigen führen hin", "Ads leading here")}</th>
              <th className="r">{tx("Kaufblock", "Buy block")}</th>
              <th className="r">{tx("Knopf im Bild", "Button in view")}</th>
              <th className="r">{tx("Knopf geklickt", "Button clicked")}</th>
              <th className="r">{tx("Kauf", "Purchase")}</th>
              <th className="r">{tx("Lesetiefe", "Reading depth")}</th>
              <th>{tx("Tempo", "Speed")}</th>
              <th className="r">{tx("Befunde", "Findings")}</th>
            </tr>
          </thead>
          <tbody>
            {SEITEN.map((s) => (
              <tr key={s.pfad}>
                <td>
                  <span className="zvv-seitenmarke">
                    <Handy />
                    <span>
                      <b>{s.name[sprache]}</b>
                      <small>{s.art[sprache]}</small>
                      <small>{s.pfad}</small>
                    </span>
                  </span>
                </td>
                <td className="r">{tx(s.sitzungen)}</td>
                <td className="r">{s.anzeigen}</td>
                <td className="r">{tx(s.block)}</td>
                <td className="r">{tx(s.bild)}</td>
                <td className="r">{tx(s.klick)}</td>
                <td className="r" style={{ fontWeight: 600 }}>
                  {tx(s.kauf)}
                </td>
                <td className="r">{tx(s.tiefe)}</td>
                <td>
                  <span className={`zvv-urteil ${s.tempo}`}>{TEMPO[s.tempo][sprache]}</span>
                </td>
                <td className="r">{s.befunde}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Abschnitt>

      <Abschnitt
        titel={tx("Befunde über alle Seiten", "Findings across all pages")}
        text={tx(
          "Auffällige Stellen mit Beleg und Hypothese, größter Verlust zuerst. Regeln, keine KI.",
          "Conspicuous spots with evidence and hypothesis, largest loss first. Rules, no AI."
        )}
      >
        <div className="zvv-befund">
          <span className="zvv-seitenmarke">
            <Handy />
            <span>
              <b>{ADVERTORIAL[sprache]}</b>
              <small>Advertorial</small>
            </span>
          </span>
          <div>
            <span className="zvv-chip">{tx("Seite", "Page")}</span>
            <h3>
              {tx(
                "Der Kaufknopf liegt unter der Lesetiefe der meisten Besucher",
                "The buy button sits below the reading depth of most visitors"
              )}
            </h3>
            <p className="leise">
              {tx(
                "Die Hälfte liest bis 44 % der Seite, der erste Kaufknopf steht bei 61 %.",
                "Half of them read up to 44% of the page, the first buy button sits at 61%."
              )}
            </p>
            <p className="zvv-hypothese">
              <b>{tx("Hypothese:", "Hypothesis:")}</b>{" "}
              {tx(
                "Wenn der Kaufblock nach dem dritten Absatz steht, dann sehen ihn mehr Besucher, weil die meisten vorher abspringen.",
                "If the buy block comes after the third paragraph, more visitors will see it, because most leave before that."
              )}
            </p>
          </div>
          <div className="verlust">
            <b>438</b>
            <small>{tx("Sitzungen verloren", "sessions lost")}</small>
          </div>
        </div>
      </Abschnitt>
    </>
  );
}
