import type { ComponentType, CSSProperties, ReactNode } from "react";
import {
  Bell,
  CalendarCheck,
  ChevronsUpDown,
  FlaskConical,
  HelpCircle,
  History,
  Layers,
  ListTree,
  Monitor,
  Moon,
  MousePointerClick,
  Radar,
  Settings2,
  Sun,
  Sunrise,
  Wallet,
} from "lucide-react";
import "./vorschau.css";
import { BRAND } from "./daten";
import { useTx } from "./sprache";
import { TagesreportSeite } from "./seite-tagesreport";
import { AngleSeite } from "./seite-angles";
import { HistorieSeite } from "./seite-historie";
import { BoardSeite } from "./seite-board";
import { SeitenAnalyseSeite } from "./seite-seiten";

/**
 * Nachbau des App-Rahmens (Seitenleiste, Kopf mit Brand-Umschalter) mit Beispieldaten einer erfundenen Brand.
 * Feste Entwurfsgröße 1200 × 740 (schmal 760 × 740), skaliert wird außen. Ohne Hooks und ohne Tailwind,
 * damit die Startseite und das Remotion-Video dieselbe Komponente rendern.
 */

export type VorschauSeite = "tagesreport" | "angles" | "historie" | "board" | "matrix" | "seiten";

export const VORSCHAU_SEITEN: VorschauSeite[] = ["tagesreport", "angles", "historie", "board", "matrix", "seiten"];

type Eintrag = { name: string; en: string; icon: ComponentType<{ className?: string }>; seite?: VorschauSeite };

const GRUPPEN: { titel: string; en: string; eintraege: Eintrag[] }[] = [
  {
    titel: "Zahlen",
    en: "Numbers",
    eintraege: [
      { name: "Tagesreport", en: "Daily report", icon: CalendarCheck, seite: "tagesreport" },
      { name: "Profitabilität", en: "Profitability", icon: Wallet },
      { name: "Historie", en: "History", icon: History, seite: "historie" },
      { name: "Angle-Bilanz", en: "Angle balance", icon: Layers, seite: "angles" },
    ],
  },
  {
    titel: "Kampagnen",
    en: "Campaigns",
    eintraege: [
      { name: "Kampagnen-Board", en: "Campaign board", icon: ListTree, seite: "board" },
      { name: "Seiten-Analyse", en: "Page analysis", icon: MousePointerClick, seite: "seiten" },
      { name: "Testrunden", en: "Test rounds", icon: FlaskConical },
      { name: "Morgenbrief", en: "Morning brief", icon: Sunrise },
      { name: "Radar", en: "Radar", icon: Radar },
    ],
  },
  { titel: "Brand", en: "Brand", eintraege: [{ name: "Brand-Einstellungen", en: "Brand settings", icon: Settings2 }] },
];

function istAktiv(eintrag: Eintrag, seite: VorschauSeite) {
  if (!eintrag.seite) return false;
  if (eintrag.seite === "board") return seite === "board" || seite === "matrix";
  return eintrag.seite === seite;
}

export function AppFenster({
  seite,
  onSeite,
  schmal = false,
  logoSrc = "/white.png",
  scrollY = 0,
  style,
}: {
  seite: VorschauSeite;
  onSeite?: (seite: VorschauSeite) => void;
  schmal?: boolean;
  logoSrc?: string;
  /** Nur fürs Video: Inhalt um so viele Pixel nach oben schieben */
  scrollY?: number;
  style?: CSSProperties;
}) {
  const tx = useTx();
  const galerie = seite === "historie" || seite === "board" || seite === "matrix";
  const weit = seite === "board" || seite === "matrix" || seite === "seiten";

  let inhalt: ReactNode;
  if (seite === "tagesreport") inhalt = <TagesreportSeite />;
  else if (seite === "angles") inhalt = <AngleSeite schmal={schmal} />;
  else if (seite === "historie") inhalt = <HistorieSeite schmal={schmal} />;
  else if (seite === "seiten") inhalt = <SeitenAnalyseSeite />;
  else inhalt = <BoardSeite reiter={seite === "matrix" ? "matrix" : "board"} onReiter={onSeite} />;

  return (
    <div className={`zvv${schmal ? " zvv-schmal" : ""}`} style={style}>
      <aside className="zvv-schale" aria-label={tx("Navigation der App", "App navigation")}>
        <div className="zvv-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc} alt="Zovany" />
        </div>
        <div className="zvv-nav">
          {GRUPPEN.map((g) => (
            <div key={g.titel}>
              <p className="zvv-gruppe">{tx(g.titel, g.en)}</p>
              {g.eintraege.map((e) =>
                e.seite && onSeite ? (
                  <button
                    key={e.name}
                    type="button"
                    className="zvv-eintrag"
                    aria-current={istAktiv(e, seite) ? "page" : undefined}
                    onClick={() => onSeite(e.seite!)}
                  >
                    <e.icon />
                    {tx(e.name, e.en)}
                  </button>
                ) : (
                  <span key={e.name} className="zvv-eintrag" aria-current={istAktiv(e, seite) ? "page" : undefined}>
                    <e.icon />
                    {tx(e.name, e.en)}
                  </span>
                )
              )}
            </div>
          ))}
        </div>
        <div className="zvv-schale-fuss">
          <i />
          <span>Growth</span>
          <span className="zahl">{tx("4.120 Credits")}</span>
        </div>
      </aside>

      <div className="zvv-haupt">
        <div className="zvv-kopf">
          <div className="zvv-brand">
            <span className="zvv-brand-kachel">{BRAND.kuerzel}</span>
            <span>
              <b>{BRAND.name}</b>
              <small>{BRAND.domain}</small>
            </span>
            <ChevronsUpDown />
          </div>
          <div className="zvv-kopf-rechts">
            <HelpCircle />
            <span className="zvv-thema">
              <span>
                <Sun />
              </span>
              <span>
                <Moon />
              </span>
              <span>
                <Monitor />
              </span>
            </span>
            <Bell />
            <span className="zvv-avatar">MB</span>
          </div>
        </div>
        <div className={`zvv-inhalt${galerie ? " zvv-galerie" : ""}`} style={{ position: "relative" }}>
          <div
            className={`zvv-breite${weit ? " zvv-breite-weit" : ""}`}
            style={scrollY ? { transform: `translateY(${-scrollY}px)` } : undefined}
          >
            {inhalt}
          </div>
        </div>
      </div>
    </div>
  );
}
