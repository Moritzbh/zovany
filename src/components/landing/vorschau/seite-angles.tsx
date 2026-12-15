import { useContext } from "react";
import { Sparkles } from "lucide-react";
import { Abschnitt, Kennzahlen, Segment, SeitenKopf } from "./bausteine";
import { ANGLE_NAMEN, BRAND } from "./daten";
import { SpracheKontext, useTx } from "./sprache";

type Z = { de: string; en: string };

type Angle = {
  name: Z;
  verlangen: Z;
  urteil: Z;
  ton?: "gut" | "schlecht";
  ausgaben: string;
  anteil: string;
  kaeufe: string;
  cpa: string;
  db2: string;
  minus?: boolean;
  ctr: string;
  anzeigen: string;
};

const ANGLES: Angle[] = [
  { name: ANGLE_NAMEN.schlafen, verlangen: { de: "Ich will morgens aufwachen und die Nacht war einfach weg.", en: "I want to wake up in the morning and the night was simply gone." }, urteil: { de: "Gewinner", en: "Winner" }, ton: "gut", ausgaben: "3.420 €", anteil: "45 %", kaeufe: "160", cpa: "21,38 €", db2: "1.780 €", ctr: "2,4 %", anzeigen: "3" },
  { name: ANGLE_NAMEN.ritual, verlangen: { de: "Ich will abends einen Punkt haben, an dem der Tag vorbei ist.", en: "I want a point in the evening where the day is over." }, urteil: { de: "Knapp", en: "Close" }, ausgaben: "2.180 €", anteil: "29 %", kaeufe: "70", cpa: "31,14 €", db2: "95 €", ctr: "1,9 %", anzeigen: "2" },
  { name: ANGLE_NAMEN.melatonin, verlangen: { de: "Ich will schlafen, ohne etwas zu schlucken, das ich nicht verstehe.", en: "I want to sleep without swallowing something I do not understand." }, urteil: { de: "Verlierer", en: "Loser" }, ton: "schlecht", ausgaben: "1.640 €", anteil: "22 %", kaeufe: "37", cpa: "44,32 €", db2: "−438 €", minus: true, ctr: "1,2 %", anzeigen: "2" },
  { name: ANGLE_NAMEN.geschenk, verlangen: { de: "Ich will ihr etwas geben, das zeigt, dass ich sie sehe.", en: "I want to give her something that shows I see her." }, urteil: { de: "Zu früh", en: "Too early" }, ausgaben: "310 €", anteil: "4 %", kaeufe: "8", cpa: "38,75 €", db2: "−50 €", minus: true, ctr: "1,6 %", anzeigen: "1" },
  { name: ANGLE_NAMEN.stress, verlangen: { de: "Ich will abschalten können, auch wenn morgen wieder alles anliegt.", en: "I want to switch off even when everything is due again tomorrow." }, urteil: { de: "Ungetestet", en: "Untested" }, ausgaben: "·", anteil: "", kaeufe: "·", cpa: "·", db2: "·", ctr: "·", anzeigen: "0" },
];

export function AngleSeite({ schmal }: { schmal: boolean }) {
  const tx = useTx();
  const sprache = useContext(SpracheKontext);
  const tage = (n: number) => tx(`${n} Tage`, `${n} days`);

  return (
    <>
      <SeitenKopf
        titel={tx("Angle-Bilanz", "Angle balance")}
        text={tx(
          `Welcher Angle von ${BRAND.name} gerade trägt und was als Nächstes in den Test gehört.`,
          `Which angle of ${BRAND.name} carries right now and what belongs in the next test.`
        )}
      >
        <Segment werte={[tage(7), tage(14), tage(30), tage(90)]} an={2} />
      </SeitenKopf>

      <div style={{ marginBottom: 20 }}>
        <Segment werte={[tx("Im Zeitraum", "In the period"), tx("Gewinn über Zeit", "Profit over time")]} an={0} />
      </div>

      <Kennzahlen
        werte={[
          { name: tx("Gewinner-Angles", "Winning angles"), wert: "1", zusatz: tx("von 3 beurteilbaren, Trefferquote 33 %", "of 3 that can be judged, hit rate 33%"), ton: "gut", haupt: true },
          { name: tx("Ausgaben auf Gewinnern", "Spend on winners"), wert: tx("45 %"), zusatz: tx("3.420 € von 7.550 €", "€3,420 of €7,550") },
          { name: tx("CPA Konto", "Account CPA"), wert: tx("27,45 €"), zusatz: tx("275 Käufe, halten bis 32,50 €", "275 purchases, hold up to €32.50") },
          { name: tx("Ungetestete Angles", "Untested angles"), wert: "1", zusatz: tx("im Katalog, ohne Ausgaben", "in the catalog, no spend") },
        ]}
      />
      <p className="zvv-hinweis">
        <b style={{ color: "#151716", fontWeight: 600 }}>{tx("Gewinner bestätigen.", "Confirm the winner.")}</b>{" "}
        {tx(
          "Ein Angle trägt fast die Hälfte der Ausgaben, der zweite liegt knapp unter Break-even.",
          "One angle carries almost half of the spend, the second one is just below break-even."
        )}
        <br />
        {tx(
          "Quelle: Meta, Käufe 7 Tage nach Klick, gelesen 29.09., 06:42. DB2 aus den Tagesreports.",
          "Source: Meta, purchases 7 days after click, read Sep 29, 6:42 a.m. CM2 from the daily reports."
        )}
      </p>

      <Abschnitt
        titel={tx("Angles im Zeitraum", "Angles in the period")}
        text={tx(
          "Alle Anzeigen eines Angles zusammengezählt. Klick auf eine Zeile zeigt die Anzeigen dahinter.",
          "All ads of an angle added up. Click a row to see the ads behind it."
        )}
        aktion={
          <span className="zvv-zeile" style={{ gap: 8 }}>
            <span className="zvv-knopf">{tx("Angle anlegen", "Add angle")}</span>
            <span className="zvv-knopf">{tx("Anzeigen zuordnen", "Assign ads")}</span>
          </span>
        }
      >
        <table className="zvv-tab">
          <thead>
            <tr>
              <th>Angle</th>
              <th>{tx("Urteil", "Verdict")}</th>
              <th className="r">{tx("Ausgaben", "Spend")}</th>
              <th className="r">{tx("Käufe", "Purchases")}</th>
              <th className="r">CPA</th>
              <th className="r">{tx("DB2", "CM2")}</th>
              <th className="r">CTR</th>
              <th className="r">{tx("Anzeigen", "Ads")}</th>
            </tr>
          </thead>
          <tbody>
            {ANGLES.map((a, i) => (
              <tr key={a.name.de} style={i === 0 ? { background: "#f6f7f7" } : undefined}>
                <td style={{ maxWidth: 300 }}>
                  <b style={{ fontWeight: 500, color: "#151716" }}>{a.name[sprache]}</b>
                  <small style={{ fontSize: 12, color: "#6e726f" }}>{a.verlangen[sprache]}</small>
                </td>
                <td className={a.ton} style={{ fontWeight: 500 }}>
                  {a.urteil[sprache]}
                </td>
                <td className="r">
                  {tx(a.ausgaben)}
                  <small>{tx(a.anteil)}</small>
                </td>
                <td className="r">{a.kaeufe}</td>
                <td className="r">{tx(a.cpa)}</td>
                <td className={`r${a.minus ? " rot" : ""}`}>{tx(a.db2)}</td>
                <td className="r">{tx(a.ctr)}</td>
                <td className="r">{a.anzeigen}</td>
              </tr>
            ))}
            <tr className="summe">
              <td>{tx("Konto gesamt", "Account total")}</td>
              <td />
              <td className="r">{tx("7.550 €")}</td>
              <td className="r">275</td>
              <td className="r">{tx("27,45 €")}</td>
              <td className="r">{tx("1.388 €")}</td>
              <td className="r">{tx("1,9 %")}</td>
              <td className="r">8</td>
            </tr>
          </tbody>
        </table>
      </Abschnitt>

      {schmal ? null : (
        <aside className="zvv-panel" aria-label={tx("Angle im Detail", "Angle in detail")}>
          <div className="zvv-zeile" style={{ justifyContent: "space-between" }}>
            <h3>{ANGLE_NAMEN.schlafen[sprache]}</h3>
            <span className="zvv-marke">
              <Sparkles style={{ width: 11, height: 11 }} />
              {tx("über Claude zugeordnet", "assigned via Claude")}
            </span>
          </div>
          <p className="gut" style={{ fontSize: 13, fontWeight: 500, marginTop: 2 }}>
            {tx("Gewinner", "Winner")}
          </p>
          <dl className="zvv-tiefe">
            <dt>Avatar</dt>
            <dd>
              <span className="ki">
                {tx(
                  "Berufstätige Mutter 38+, wacht seit Monaten gegen drei Uhr auf",
                  "Working mother 38+, has been waking up around three for months"
                )}
              </span>
            </dd>
            <dt>{tx("Verlangen", "Desire")}</dt>
            <dd style={{ fontWeight: 500, color: "#151716" }}>
              <span className="ki">{ANGLES[0].verlangen[sprache]}</span>
            </dd>
            <dt>{tx("Schmerz", "Pain")}</dt>
            <dd>
              <span className="ki">
                {tx(
                  "Liegt wach, rechnet die Stunden bis zum Wecker, ist tagsüber gereizt.",
                  "Lies awake, counts the hours until the alarm, is irritable during the day."
                )}
              </span>
            </dd>
            <dt>{tx("Gefühl", "Feeling")}</dt>
            <dd>
              <span className="ki">{tx("Erleichterung, wieder die Alte zu sein", "Relief at being herself again")}</span>
            </dd>
            <dt>{tx("Auslöser", "Trigger")}</dt>
            <dd>
              <span className="ki">{tx("Der Blick auf die Uhr um 3:07", "The glance at the clock at 3:07")}</span>
            </dd>
            <dt>{tx("Beleg", "Proof")}</dt>
            <dd>
              <span className="ki">
                {tx(
                  "Rezeptur mit Melisse, Lavendel und Hopfen, 40 Tassen je Dose",
                  "Blend of lemon balm, lavender and hops, 40 cups per tin"
                )}
              </span>
            </dd>
          </dl>
          <table className="zvv-tab" style={{ marginTop: 22 }}>
            <thead>
              <tr>
                <th>{tx("Kennzahl", "Metric")}</th>
                <th className="r">{tx("Zeitraum", "Period")}</th>
                <th className="r">{tx("Vorperiode", "Previous")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{tx("Ausgaben", "Spend")}</td>
                <td className="r">{tx("3.420 €")}</td>
                <td className="r">{tx("2.610 €")}</td>
              </tr>
              <tr>
                <td>{tx("Käufe", "Purchases")}</td>
                <td className="r">160</td>
                <td className="r">112</td>
              </tr>
              <tr>
                <td>CPA</td>
                <td className="r">{tx("21,38 €")}</td>
                <td className="r">{tx("23,30 €")}</td>
              </tr>
              <tr>
                <td>{tx("DB2", "CM2")}</td>
                <td className="r">{tx("1.780 €")}</td>
                <td className="r">{tx("1.030 €")}</td>
              </tr>
            </tbody>
          </table>
        </aside>
      )}
    </>
  );
}
