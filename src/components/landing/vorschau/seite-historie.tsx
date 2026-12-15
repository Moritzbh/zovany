import { useContext } from "react";
import { ChevronDown, RefreshCw } from "lucide-react";
import { Abschnitt, Creative, Kennzahlen, Segment, SeitenKopf } from "./bausteine";
import { ANGLE_NAMEN, anzeige, BRAND } from "./daten";
import { SpracheKontext, useTx } from "./sprache";

// ROAS so, wie Meta ihn meldet. Skala 0 bis 4, Strich bei 1.
const BESTE = [
  { kennung: "NH-01", roas: 3.42, kaeufe: 412, jeKauf: "18,10 €" },
  { kennung: "NH-04", roas: 3.05, kaeufe: 268, jeKauf: "20,30 €" },
  { kennung: "NH-07", roas: 2.71, kaeufe: 190, jeKauf: "22,90 €" },
  { kennung: "NH-02", roas: 2.12, kaeufe: 154, jeKauf: "29,20 €" },
  { kennung: "NH-06", roas: 1.84, kaeufe: 97, jeKauf: "33,70 €" },
  { kennung: "NH-05", roas: 1.6, kaeufe: 41, jeKauf: "38,75 €" },
  { kennung: "NH-03", roas: 1.31, kaeufe: 38, jeKauf: "47,30 €" },
  { kennung: "NH-08", roas: 0.92, kaeufe: 22, jeKauf: "67,40 €" },
];

export function HistorieSeite({ schmal }: { schmal: boolean }) {
  const tx = useTx();
  const sprache = useContext(SpracheKontext);

  return (
    <>
      <SeitenKopf
        titel={tx("Historie", "History")}
        text={tx(
          `Was im Quartal lief und was davon verkauft hat, aus dem Meta-Werbekonto von ${BRAND.name}.`,
          `What ran in the quarter and which of it sold, from the Meta ad account of ${BRAND.name}.`
        )}
      >
        <span className="zvv-knopf" style={{ fontWeight: 600, fontSize: 14 }}>
          Q3 2026
          <ChevronDown />
        </span>
        <span className="zvv-knopf">
          <RefreshCw />
          {tx("Neu von Meta lesen", "Read again from Meta")}
        </span>
      </SeitenKopf>

      <Kennzahlen
        werte={[
          { name: "ROAS, Q3 2026", wert: tx("2,58", "2.58"), zusatz: tx("Umsatz je Euro Werbung", "Revenue per euro of ads"), ton: "gut", haupt: true },
          { name: tx("Umsatz", "Revenue"), wert: tx("75.640 €") },
          { name: tx("Ausgaben", "Spend"), wert: tx("29.310 €") },
          { name: tx("Käufe", "Purchases"), wert: tx("1.222"), zusatz: tx("davon 1.104 nach Klick", "1,104 of them after click") },
          { name: tx("Kosten je Kauf", "Cost per purchase"), wert: tx("23,99 €") },
        ]}
      />

      <Abschnitt
        titel={tx("Beste 8 Anzeigen", "Best 8 ads")}
        text={tx(
          "Nach Käufen, bei Gleichstand nach Kosten je Kauf. 8 von 31 Anzeigen hatten mindestens einen Kauf.",
          "By purchases, ties broken by cost per purchase. 8 of 31 ads had at least one purchase."
        )}
        aktion={<Segment werte={[tx("Galerie", "Gallery"), "Funnel", tx("Tabelle", "Table")]} an={0} />}
      >
        <div className="zvv-galerie-raster" style={schmal ? { gridTemplateColumns: "repeat(3, 1fr)" } : undefined}>
          {BESTE.map((b, i) => {
            const a = anzeige(b.kennung);
            const roas = b.roas.toFixed(2);
            return (
              <div key={b.kennung}>
                <Creative a={a} />
                <div className="zvv-roas">
                  <div>
                    <i className={b.roas < 1 ? "rot" : undefined} style={{ width: `${(b.roas / 4) * 100}%` }} />
                  </div>
                  <span className="zahl">{sprache === "de" ? roas.replace(".", ",") : roas}</span>
                </div>
                <p className="zvv-karte-name">
                  <span className="zahl">{i + 1}</span>
                  {a.kennung} · {ANGLE_NAMEN[a.angle][sprache]}
                </p>
                <p className="zvv-karte-neben">
                  {tx(
                    `${b.kaeufe} Käufe · ${b.jeKauf} je Kauf · ${a.video ? "Video" : "Bild"}`,
                    `${b.kaeufe} purchases · €${b.jeKauf.replace(",", ".").replace(" €", "")} each · ${a.video ? "Video" : "Image"}`
                  )}
                </p>
              </div>
            );
          })}
        </div>
      </Abschnitt>
    </>
  );
}
