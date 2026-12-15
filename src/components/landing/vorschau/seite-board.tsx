import { useContext } from "react";
import { Download, MoreHorizontal, Plus, StickyNote, Type } from "lucide-react";
import { Abschnitt, Creative, Segment, SeitenKopf } from "./bausteine";
import { ANGLE_NAMEN, anzeige, BRAND, PRODUKT, type Anzeige } from "./daten";
import { SpracheKontext, useTx } from "./sprache";
import type { VorschauSeite } from "./app-fenster";

type Z = { de: string; en: string };

function AdKarte({ a, hook, freigabe }: { a: Anzeige; hook?: 1 | 2 | 3; freigabe?: boolean }) {
  const tx = useTx();
  const sprache = useContext(SpracheKontext);
  return (
    <div className="zvv-ad">
      <Creative a={a} />
      <p className="zvv-ad-kennung">
        {a.kennung}
        <span>{a.video ? "Video" : tx("Bild", "Image")}</span>
      </p>
      <p className="zvv-ad-hook">{a.hook[sprache]}</p>
      <span className="zvv-ad-chip">{ANGLE_NAMEN[a.angle][sprache]}</span>
      {freigabe ? (
        <div className="zvv-freigabe">
          <span>{tx("Freigeben", "Approve")}</span>
          <span>{tx("Ablehnen", "Reject")}</span>
        </div>
      ) : (
        <div className="zvv-bewertung">
          Hook
          {[1, 2, 3].map((n) => (
            <span key={n} className={hook === n ? "an" : undefined}>
              {n}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Board() {
  const tx = useTx();
  const sprache = useContext(SpracheKontext);
  return (
    <>
      <div className="zvv-zeile" style={{ marginBottom: 12 }}>
        <span className="zvv-knopf">
          <StickyNote />
          {tx("Idee", "Idea")}
        </span>
        <span className="zvv-knopf">
          <Type />
          {tx("Notiz", "Note")}
        </span>
        <Segment
          werte={[tx("Alle", "All"), tx("Nur unbewertete", "Unrated only"), tx("Hook stark", "Hook strong"), tx("Hook schwach", "Hook weak")]}
          an={0}
        />
        <span className="leise" style={{ marginLeft: "auto", fontSize: 12 }}>
          {tx("Board gespeichert 09:12", "Board saved 9:12")}
        </span>
        <Segment werte={["−", tx("43 %"), "+", tx("Alles einpassen", "Fit all")]} an={-1} />
      </div>
      <div className="zvv-board">
        <div className="zvv-board-flaeche">
          <div className="zvv-bereich">
            <i style={{ background: "#D08A1E" }} />
            <b>{tx("Zur Freigabe", "For approval")}</b>
            <small>{tx("2 warten auf Freigabe", "2 waiting for approval")}</small>
            <div className="zvv-karten">
              <AdKarte a={anzeige("NH-07")} freigabe />
              <AdKarte a={anzeige("NH-05")} freigabe />
            </div>
            <div className="zvv-zettel">
              <b>{tx("Idee", "Idea")}</b>
              {tx(
                "Angle „Stress im Job“ mit dem Hook aus NH-01 testen. Gleiche Szene, anderer Auslöser.",
                "Test the angle “Stress at work” with the hook from NH-01. Same scene, different trigger."
              )}
            </div>
          </div>

          <div className="zvv-bereich">
            <i style={{ background: "#2F9E66" }} />
            <b>{tx("Live im Konto", "Live in the account")}</b>
            <small>{tx("2 Kampagnen, 5 Anzeigen", "2 campaigns, 5 ads")}</small>
            <div className="zvv-rahmen" style={{ marginTop: 0 }}>
              <b>NH | Scale | {PRODUKT[sprache]}</b>
              <div className="zvv-pillen">
                <span className="zvv-pille live">Live</span>
                <span className="zvv-pille">{tx("Umsatz", "Revenue")}</span>
                {tx("1 Ad Set, 2 Anzeigen", "1 ad set, 2 ads")}
              </div>
              <p className="zvv-adset">Broad DE 30+</p>
              <div className="zvv-karten">
                <AdKarte a={anzeige("NH-01")} hook={3} />
                <AdKarte a={anzeige("NH-04")} hook={3} />
              </div>
            </div>
            <div className="zvv-rahmen">
              <b>NH | Testing | Angles September</b>
              <div className="zvv-pillen">
                <span className="zvv-pille live">Live</span>
                <span className="zvv-pille">Testing</span>
                {tx("1 Ad Set, 3 Anzeigen", "1 ad set, 3 ads")}
              </div>
              <p className="zvv-adset">{tx("Angle-Test ABO", "Angle test ABO")}</p>
              <div className="zvv-karten">
                <AdKarte a={anzeige("NH-02")} hook={2} />
                <AdKarte a={anzeige("NH-03")} hook={1} />
                <AdKarte a={anzeige("NH-06")} />
              </div>
            </div>
          </div>

          <div className="zvv-bereich">
            <i style={{ background: "#3F6FCB" }} />
            <b>{tx("Geplant", "Planned")}</b>
            <small>{tx("1 Kampagne, 1 Anzeige", "1 campaign, 1 ad")}</small>
            <div className="zvv-rahmen" style={{ marginTop: 0 }}>
              <b>{tx("NH | Testing | Angles Oktober", "NH | Testing | Angles October")}</b>
              <div className="zvv-pillen">
                <span className="zvv-pille geplant">{tx("Geplant", "Planned")}</span>
                <span className="zvv-pille">Testing</span>
              </div>
              <p className="zvv-adset">{tx("Angle-Test ABO", "Angle test ABO")}</p>
              <div className="zvv-karten">
                <AdKarte a={anzeige("NH-08")} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

const ANGEBOT: Z = { de: "Abendruhe 40 Tassen", en: "Evening Calm 40 cups" };
const BOX: Z = { de: "Geschenkbox", en: "Gift box" };
const MUTTER: Z = { de: "Berufstätige Mutter 38+", en: "Working mother 38+" };
const INHABER: Z = { de: "Agenturinhaber 42+", en: "Agency owner 42+" };
const GESUND: Z = { de: "Gesundheitsbewusste 50+", en: "Health-conscious 50+" };
const TOCHTER: Z = { de: "Erwachsene Tochter 30+", en: "Adult daughter 30+" };
const z = (de: string, en: string): Z => ({ de, en });
const BILD = z("Bild", "Image");

type Reihe = {
  kennung: string;
  nr: number;
  /** Angebot, Funnel-Stufe, Avatar, Bewusstseinsstufe, Kaufmotiv, Emotion: von Zovany zugeordnet. Leer heißt offen. */
  ki: (Z | null)[];
  format: Z;
  spend: string;
  anteil: number;
  perf: Z;
  klasse: string;
};

const OFFEN = z("Offen", "Open");

const MATRIX: Reihe[] = [
  { kennung: "NH-01", nr: 1, ki: [ANGEBOT, z("TOF", "TOF"), MUTTER, z("Problem Aware", "Problem Aware"), z("Durchschlafen", "Sleeping through"), z("Erschöpfung", "Exhaustion")], format: BILD, spend: "2.140 €", anteil: 28, perf: z("Breakthrough 10 %", "Breakthrough 10%"), klasse: "durchbruch" },
  { kennung: "NH-04", nr: 4, ki: [ANGEBOT, z("MOF", "MOF"), MUTTER, z("Solution Aware", "Solution Aware"), z("Durchschlafen", "Sleeping through"), z("Erleichterung", "Relief")], format: z("UGC", "UGC"), spend: "1.280 €", anteil: 17, perf: z("Winner", "Winner"), klasse: "winner" },
  { kennung: "NH-02", nr: 2, ki: [ANGEBOT, z("TOF", "TOF"), INHABER, z("Problem Aware", "Problem Aware"), z("Abschalten", "Switching off"), z("Unruhe", "Restlessness")], format: z("Video", "Video"), spend: "1.310 €", anteil: 17, perf: OFFEN, klasse: "" },
  { kennung: "NH-06", nr: 6, ki: [ANGEBOT, z("TOF", "TOF"), INHABER, z("Problem Aware", "Problem Aware"), z("Abschalten", "Switching off"), z("Unruhe", "Restlessness")], format: BILD, spend: "870 €", anteil: 12, perf: OFFEN, klasse: "" },
  { kennung: "NH-03", nr: 3, ki: [ANGEBOT, z("MOF", "MOF"), GESUND, z("Solution Aware", "Solution Aware"), z("Natürlichkeit", "Naturalness"), z("Misstrauen", "Distrust")], format: BILD, spend: "980 €", anteil: 13, perf: z("Loser", "Loser"), klasse: "loser" },
  { kennung: "NH-08", nr: 8, ki: [ANGEBOT, z("MOF", "MOF"), GESUND, z("Solution Aware", "Solution Aware"), z("Natürlichkeit", "Naturalness"), null], format: BILD, spend: "660 €", anteil: 9, perf: z("Loser", "Loser"), klasse: "loser" },
  { kennung: "NH-05", nr: 5, ki: [BOX, z("BOF", "BOF"), TOCHTER, z("Product Aware", "Product Aware"), z("Fürsorge", "Care"), z("Dankbarkeit", "Gratitude")], format: BILD, spend: "310 €", anteil: 4, perf: OFFEN, klasse: "" },
];

function Matrix() {
  const tx = useTx();
  const sprache = useContext(SpracheKontext);
  return (
    <Abschnitt
      titel={tx("Creative-Matrix", "Creative matrix")}
      text={tx(
        "Eine Zeile je Creative, eine Spalte je strategische Entscheidung. Jede Zelle speichert sofort; blau hinterlegt hat Zovany zugeordnet, deine Änderungen bleiben.",
        "One row per creative, one column per strategic decision. Every cell saves at once; blue cells were assigned by Zovany, your changes stay."
      )}
      aktion={
        <span className="zvv-zeile" style={{ gap: 8 }}>
          <span className="zvv-knopf">
            <Plus />
            {tx("Creative hinzufügen", "Add creative")}
          </span>
          <span className="zvv-knopf">
            <Download />
            {tx("Aus dem Konto übernehmen", "Import from account")}
          </span>
          <span className="zvv-knopf" aria-label={tx("Mehr", "More")}>
            <MoreHorizontal />
          </span>
        </span>
      }
    >
      <div className="zvv-matrix">
        <table>
          <thead>
            <tr className="gruppe">
              <th />
              <th colSpan={3}>{tx("Produkt", "Product")}</th>
              <th colSpan={4}>Avatar</th>
              <th colSpan={2}>{tx("Anzeige", "Ad")}</th>
              <th colSpan={3}>{tx("Ergebnis", "Result")}</th>
            </tr>
            <tr>
              <th>Creative</th>
              <th>{tx("Plattform", "Platform")}</th>
              <th>{tx("Angebot", "Offer")}</th>
              <th>{tx("Funnel-Stufe", "Funnel stage")}</th>
              <th>Avatar</th>
              <th>{tx("Bewusstseinsstufe", "Awareness stage")}</th>
              <th>{tx("Kaufmotiv", "Buying motive")}</th>
              <th>{tx("Emotion", "Emotion")}</th>
              <th>Angle</th>
              <th>Format</th>
              <th>{tx("Spend 28 T", "Spend 28 d")}</th>
              <th>{tx("Anteil", "Share")}</th>
              <th>Performance</th>
            </tr>
          </thead>
          <tbody>
            {MATRIX.map((r) => {
              const a = anzeige(r.kennung);
              return (
                <tr key={r.kennung}>
                  <td>
                    <span className="creative">
                      <Creative a={a} klein />
                      <span>
                        <b>{a.hook[sprache]}</b>
                        <small>
                          {tx("Nr.", "No.")} {r.nr} · {r.kennung} · Sep 2026 · live
                        </small>
                      </span>
                    </span>
                  </td>
                  <td>Meta</td>
                  {r.ki.map((c, i) => (
                    <td key={i} className={c ? "ki" : "leer"}>
                      {c ? c[sprache] : tx("wählen", "select")}
                    </td>
                  ))}
                  <td>{ANGLE_NAMEN[a.angle][sprache]}</td>
                  <td>{r.format[sprache]}</td>
                  <td className="zahl" style={{ textAlign: "right" }}>
                    {tx(r.spend)}
                  </td>
                  <td
                    className="zahl"
                    style={{
                      textAlign: "right",
                      fontWeight: r.anteil >= 5 ? 600 : 400,
                      color: r.anteil >= 5 ? "#065f46" : undefined,
                    }}
                  >
                    {tx(`${r.anteil} %`)}
                  </td>
                  <td style={r.klasse === "durchbruch" ? { background: "#ecfdf5" } : undefined}>
                    <span className={`zvv-perf ${r.klasse}`}>{r.perf[sprache]}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Abschnitt>
  );
}

export function BoardSeite({
  reiter,
  onReiter,
}: {
  reiter: "board" | "matrix";
  onReiter?: (seite: VorschauSeite) => void;
}) {
  const tx = useTx();
  const knopf = (name: string, ziel: VorschauSeite | null, an: boolean) =>
    ziel && onReiter ? (
      <button type="button" className={an ? "an" : undefined} onClick={() => onReiter(ziel)}>
        {name}
      </button>
    ) : (
      <span className={an ? "an" : undefined}>{name}</span>
    );

  return (
    <>
      <SeitenKopf
        titel={tx("Kampagnen-Board", "Campaign board")}
        text={tx(
          `Was bei ${BRAND.name} im Meta-Konto läuft, was geplant ist und was als Nächstes live geht.`,
          `What is running in the Meta account of ${BRAND.name}, what is planned and what goes live next.`
        )}
      >
        <span className="leise" style={{ fontSize: 12 }}>
          ✓ {tx("Gespeichert 09:12", "Saved 9:12")}
        </span>
        <span className="zvv-knopf zvv-knopf-dunkel">{tx("Konto neu lesen", "Read account again")}</span>
      </SeitenKopf>

      <div className="zvv-antwort" style={{ paddingTop: 0 }}>
        <div>
          <p className="zvv-antwort-label">{tx("CPA nach Klick, 28 Tage", "CPA after click, 28 days")}</p>
          <p className="zvv-antwort-zahl gut" style={{ fontSize: 44 }}>
            {tx("27,45 €")}
          </p>
          <p className="zvv-antwort-satz">
            {tx(
              "275 Käufe nach Klick, Ziel 30 €. Unter dem Ziel.",
              "275 purchases after click, target €30. Below target."
            )}
          </p>
        </div>
        <dl className="zvv-neben">
          <div>
            <dt>{tx("Ausgaben", "Spend")}</dt>
            <dd>{tx("7.550 €")}</dd>
            <small>{tx("Tagesbudget live 280 €", "Daily budget live €280")}</small>
          </div>
          <div>
            <dt>{tx("Kampagnen live", "Campaigns live")}</dt>
            <dd>2</dd>
            <small>{tx("5 Anzeigen live, 0 pausiert", "5 ads live, 0 paused")}</small>
          </div>
          <div>
            <dt>{tx("Anzeigen geplant", "Ads planned")}</dt>
            <dd>1</dd>
            <small>{tx("1 fertig geplant", "1 fully planned")}</small>
          </div>
          <div>
            <dt>{tx("Zur Freigabe", "For approval")}</dt>
            <dd>2</dd>
            <small>{tx("Creatives warten auf dein Ja", "Creatives waiting for your yes")}</small>
          </div>
        </dl>
      </div>

      <div className="zvv-reiter" style={{ marginTop: 8 }}>
        {knopf("Board", "board", reiter === "board")}
        {knopf(tx("Liste", "List"), null, false)}
        {knopf("Matrix", "matrix", reiter === "matrix")}
      </div>

      {reiter === "board" ? <Board /> : <Matrix />}
    </>
  );
}
