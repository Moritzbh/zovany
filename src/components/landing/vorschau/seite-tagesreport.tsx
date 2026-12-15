import { useContext } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { Abschnitt, Segment, SeitenKopf } from "./bausteine";
import { anzeige, BRAND, PRODUKT } from "./daten";
import { SpracheKontext, useTx } from "./sprache";

// DB2 je Tag in Euro, letzter Wert ist der gewählte Tag
const TAGE = [
  62, 88, 41, -24, 110, 96, 132, 74, 51, -38, 12, 84, 127, 143, 90, 66, -12, 58, 101, 149, 118, 72, 39, 95, 160, 121,
  83, 102, 102, 140,
];
const MAX = 160;

type Ampel = "skalieren" | "halten" | "beobachten" | "rot";

type Zeile = {
  ebene: 0 | 1 | 2;
  name: { de: string; en: string };
  spend: string;
  conv: string;
  umsatz: string;
  cpa: string;
  db2: string;
  marge: string;
  ampel: Ampel;
  minus?: boolean;
};

const STREIFEN: Record<Ampel, string> = {
  skalieren: "#10b981",
  halten: "transparent",
  beobachten: "#fbbf24",
  rot: "#ef4444",
};

const WORT: Record<Ampel, { de: string; en: string }> = {
  skalieren: { de: "skalieren", en: "scale" },
  halten: { de: "halten", en: "hold" },
  beobachten: { de: "beobachten", en: "watch" },
  rot: { de: "über Break-even", en: "above break-even" },
};

export function TagesreportSeite() {
  const tx = useTx();
  const sprache = useContext(SpracheKontext);
  const a1 = anzeige("NH-01");
  const a4 = anzeige("NH-04");

  const zeilen: Zeile[] = [
    { ebene: 0, name: { de: `NH | Scale | ${PRODUKT.de}`, en: `NH | Scale | ${PRODUKT.en}` }, spend: "186,00 €", conv: "10", umsatz: "620,00 €", cpa: "18,60 €", db2: "139,00 €", marge: "26,7 %", ampel: "skalieren" },
    { ebene: 1, name: { de: "Broad DE 30+", en: "Broad DE 30+" }, spend: "186,00 €", conv: "10", umsatz: "620,00 €", cpa: "18,60 €", db2: "139,00 €", marge: "26,7 %", ampel: "skalieren" },
    { ebene: 2, name: { de: `NH-01 · ${a1.hook.de}`, en: `NH-01 · ${a1.hook.en}` }, spend: "104,00 €", conv: "6", umsatz: "372,00 €", cpa: "17,33 €", db2: "91,00 €", marge: "29,1 %", ampel: "skalieren" },
    { ebene: 2, name: { de: `NH-04 · ${a4.hook.de}`, en: `NH-04 · ${a4.hook.en}` }, spend: "82,00 €", conv: "4", umsatz: "248,00 €", cpa: "20,50 €", db2: "48,00 €", marge: "23,0 %", ampel: "skalieren" },
    { ebene: 0, name: { de: "NH | Testing | Angles September", en: "NH | Testing | Angles September" }, spend: "142,00 €", conv: "5", umsatz: "310,00 €", cpa: "28,40 €", db2: "20,50 €", marge: "7,9 %", ampel: "beobachten" },
    { ebene: 0, name: { de: "NH | Retargeting | 30 Tage", en: "NH | Retargeting | 30 days" }, spend: "52,00 €", conv: "1", umsatz: "62,00 €", cpa: "52,00 €", db2: "−19,50 €", marge: "−37,4 %", ampel: "rot", minus: true },
  ];

  return (
    <>
      <SeitenKopf
        titel={tx("Tagesreport", "Daily report")}
        text={tx(
          `Hat ${BRAND.name} an diesem Tag mit Meta Geld verdient, und welche Kampagne trägt.`,
          `Did ${BRAND.name} earn money with Meta on this day, and which campaign carries it.`
        )}
      >
        <span className="zvv-knopf">
          <RefreshCw />
          {tx("Neu ziehen", "Pull again")}
        </span>
      </SeitenKopf>

      <div className="zvv-reiter">
        <span className="an">{tx("Tagesreport", "Daily report")}</span>
        <span>{tx("Funnel-Tabelle", "Funnel table")}</span>
      </div>

      <div className="zvv-zeile" style={{ justifyContent: "space-between" }}>
        <span className="zvv-zeile" style={{ gap: 8 }}>
          <ChevronLeft style={{ width: 16, height: 16, color: "#9a9e9b" }} />
          <b style={{ fontWeight: 500, fontSize: 14 }}>{tx("Montag, 28.09.2026", "Monday, Sep 28, 2026")}</b>
          <ChevronRight style={{ width: 16, height: 16, color: "#9a9e9b" }} />
        </span>
        <Segment werte={[tx("Gestern", "Yesterday"), tx("Heute, live", "Today, live")]} an={0} />
      </div>

      <div className="zvv-antwort">
        <div>
          <p className="zvv-antwort-label">{tx("DB2 Meta, Mo, 28.09.", "CM2 Meta, Mon, Sep 28")}</p>
          <p className="zvv-antwort-zahl gut">{tx("140,00 €")}</p>
          <p className="zvv-antwort-satz">
            {tx(
              "Marge 16,8 %. +38 € zum Vortag. 2 von 3 Kampagnen im Plus.",
              "Margin 16.8%. +€38 vs. the day before. 2 of 3 campaigns in the black."
            )}
          </p>
        </div>
        <dl className="zvv-neben">
          <div>
            <dt>{tx("Meta-Spend", "Meta spend")}</dt>
            <dd>{tx("380,00 €")}</dd>
            <small>{tx("Stop-Loss ab 65 € ohne Kauf", "Stop loss from €65 without a purchase")}</small>
          </div>
          <div>
            <dt>{tx("Conversions über Meta", "Conversions via Meta")}</dt>
            <dd>16</dd>
            <small>{tx("AOV 62 €, Meta meldet 18", "AOV €62, Meta reports 18")}</small>
          </div>
          <div>
            <dt>{tx("Media-CPA", "Media CPA")}</dt>
            <dd>{tx("23,75 €")}</dd>
            <small>{tx("Break-even 32,50 €", "Break-even €32.50")}</small>
          </div>
          <div>
            <dt>{tx("ROAS echt", "True ROAS")}</dt>
            <dd>{tx("2,61", "2.61")}</dd>
            <small>{tx("Meta sagt 2,94, Break-even 1,91", "Meta says 2.94, break-even 1.91")}</small>
          </div>
        </dl>
      </div>

      <p className="zvv-hinweis">
        <span className="zvv-ampel halten">
          <i />
          {WORT.halten[sprache]}
        </span>{" "}
        {tx(
          "DB2-Marge 16,8 %. Skalieren ab 20,0 %, halten ab 10,0 %, beobachten ab 0,0 %.",
          "CM2 margin 16.8%. Scale from 20.0%, hold from 10.0%, watch from 0.0%."
        )}
        <br />
        {tx(
          "Quelle: Spend und Klicks aus Meta, Bestellungen und Kosten aus dem Shop, Zuordnung letzter bezahlter Klick innerhalb von 7 Tagen. Stand 29.09., 06:42 Uhr.",
          "Source: spend and clicks from Meta, orders and costs from the shop, attribution last paid click within 7 days. As of Sep 29, 6:42 a.m."
        )}
      </p>

      <Abschnitt
        titel={tx("Kampagnen", "Campaigns")}
        text={tx(
          "Welche Kampagne trägt. Pfeil aufklappen für Anzeigengruppen und Anzeigen.",
          "Which campaign carries. Open the arrow for ad sets and ads."
        )}
        aktion={<span className="zvv-link">{tx("Alle zuklappen", "Collapse all")}</span>}
      >
        <table className="zvv-tab">
          <thead>
            <tr>
              <th className="streifen" />
              <th>{tx("Kampagne", "Campaign")}</th>
              <th className="r">Spend</th>
              <th className="r">Conv.</th>
              <th className="r">{tx("Umsatz", "Revenue")}</th>
              <th className="r">{tx("Media-CPA gegen 24 € und 32,50 €", "Media CPA vs. €24 and €32.50")}</th>
              <th className="r">{tx("DB2", "CM2")}</th>
              <th className="r">{tx("Marge", "Margin")}</th>
              <th>{tx("Ampel", "Signal")}</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((z) => (
              <tr key={z.name.de} className={z.ebene === 0 ? "kampagne" : undefined}>
                <td className="streifen">
                  <i style={{ background: STREIFEN[z.ampel] }} />
                </td>
                <td>
                  <span className={`name${z.ebene === 1 ? " e1" : z.ebene === 2 ? " e2" : ""}`}>
                    {z.ebene < 2 ? <ChevronDown /> : null}
                    {z.name[sprache]}
                  </span>
                </td>
                <td className="r">{tx(z.spend)}</td>
                <td className="r">{z.conv}</td>
                <td className="r">{tx(z.umsatz)}</td>
                <td className="r">{tx(z.cpa)}</td>
                <td className={`r${z.minus ? " rot" : ""}`}>{tx(z.db2)}</td>
                <td className="r">{tx(z.marge)}</td>
                <td>
                  <span className={`zvv-ampel ${z.ampel}`}>
                    <i />
                    {WORT[z.ampel][sprache]}
                  </span>
                </td>
              </tr>
            ))}
            <tr className="summe">
              <td className="streifen" />
              <td>
                <span className="name">{tx("Meta gesamt", "Meta total")}</span>
              </td>
              <td className="r">{tx("380,00 €")}</td>
              <td className="r">16</td>
              <td className="r">{tx("992,00 €")}</td>
              <td className="r">{tx("23,75 €")}</td>
              <td className="r">{tx("140,00 €")}</td>
              <td className="r">{tx("16,8 %")}</td>
              <td>
                <span className="zvv-ampel halten">
                  <i />
                  {WORT.halten[sprache]}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </Abschnitt>

      <Abschnitt
        titel={tx("Die letzten 30 Tage", "The last 30 days")}
        text={tx(
          "DB2 der Meta-Bestellungen je Tag. Einen Tag anklicken öffnet ihn.",
          "CM2 of Meta orders per day. Click a day to open it."
        )}
      >
        <div className="zvv-balken">
          {TAGE.map((w, i) => {
            const h = (Math.abs(w) / MAX) * 70;
            const heute = i === TAGE.length - 1;
            return (
              <span key={i}>
                <i
                  className={w < 0 ? "minus" : heute ? "heute" : undefined}
                  style={w < 0 ? { top: "70%", height: `${h}%` } : { bottom: "30%", height: `${h}%` }}
                />
              </span>
            );
          })}
        </div>
        <div className="zvv-achse">
          <span>{tx("30.08.", "Aug 30")}</span>
          <span>{tx("13.09.", "Sep 13")}</span>
          <span>{tx("28.09.", "Sep 28")}</span>
        </div>
        <div className="zvv-legende">
          <span>
            <i style={{ background: "rgba(154,158,155,.7)" }} />
            {tx("DB2 Meta je Tag", "CM2 Meta per day")}
          </span>
          <span>
            <i style={{ background: "#ef4444" }} />
            {tx("Minus-Tag", "Loss day")}
          </span>
        </div>
      </Abschnitt>
    </>
  );
}
