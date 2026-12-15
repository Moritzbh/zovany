"use client";

/**
 * Anzeigen eines Angles als dichte Liste. Jede Anzeige lässt sich über das Auswahlfeld einem anderen Angle zuordnen
 * (PUT /anzeige/[adId]). Die Analyse rechnet erst nach dem Schließen des Panels neu, damit nicht jede Änderung Meta neu liest.
 */

import { useState } from "react";
import { cn } from "@/lib/utils";
import { int, type Geld } from "@/components/features/werkzeuge/format";
import { OHNE_ANGLE, type AngleAnzeige } from "@/types/angle-analyse";
import { angleApi } from "./api";
import { AUSWAHL, STUFE_TEXT, URTEIL_TEXT, urteilFarbe } from "./texte";

const KEIN = "__ohne__";
const RASTER = "@3xl:grid-cols-[2.5rem_minmax(0,1fr)_5.5rem_3.5rem_5.5rem_5rem_12rem]";

export function Vorschau({ src }: { src: string | null }) {
  if (!src) return <span aria-hidden className="block h-10 w-10 shrink-0 rounded-md bg-slate-100" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-md bg-slate-100 object-cover" />;
}

export function AnzeigenListe({
  clientId,
  anzeigen,
  angle,
  angles,
  eur,
  onGeaendert,
}: {
  clientId: string;
  anzeigen: AngleAnzeige[];
  /** Angle, in dem die Anzeigen gerade stehen (`OHNE_ANGLE` für nicht zugeordnete) */
  angle: string;
  /** alle Angles, die zur Wahl stehen */
  angles: string[];
  eur: Geld;
  onGeaendert: () => void;
}) {
  const [ziel, setZiel] = useState<Record<string, string>>({});
  const [laeuft, setLaeuft] = useState<string | null>(null);
  const [fehler, setFehler] = useState<{ adId: string; text: string } | null>(null);
  const start = angle === OHNE_ANGLE ? KEIN : angle;
  const liste = [...anzeigen].sort((x, y) => y.werte.ausgaben - x.werte.ausgaben);

  async function verschiebe(adId: string, wert: string) {
    setLaeuft(adId);
    setFehler(null);
    try {
      await angleApi.anzeige(clientId, adId, wert === KEIN ? null : wert);
      setZiel((z) => ({ ...z, [adId]: wert }));
      onGeaendert();
    } catch (e) {
      setFehler({ adId, text: e instanceof Error ? e.message : "Die Anzeige konnte nicht verschoben werden" });
    } finally {
      setLaeuft(null);
    }
  }

  if (liste.length === 0) return <p className="text-[13px] text-slate-500">Keine Anzeige mit Ausgaben im Zeitraum.</p>;

  return (
    <div className="@container">
      <div aria-hidden className={cn("hidden gap-x-3 border-b border-slate-200 pb-2 text-[12px] font-medium text-slate-500 @3xl:grid", RASTER)}>
        <span />
        <span>Anzeige</span>
        <span className="text-right">Ausgaben</span>
        <span className="text-right">Käufe</span>
        <span className="text-right">CPA</span>
        <span>Urteil</span>
        <span>Angle</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {liste.map((ad) => {
          const wert = ziel[ad.adId] ?? start;
          const verschoben = wert !== start;
          return (
            <li key={ad.adId} className={cn("grid grid-cols-[2.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-2.5", RASTER)}>
              <Vorschau src={ad.vorschauBild} />
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-slate-900 [overflow-wrap:anywhere]">{ad.name}</p>
                <p className="text-[12px] leading-snug text-slate-500 [overflow-wrap:anywhere]">
                  {ad.kampagne}
                  {ad.stufe ? `, ${STUFE_TEXT[ad.stufe]}` : ""}
                  {ad.aktiv ? "" : ", läuft nicht mehr"}
                </p>
                <p className="mt-0.5 text-[12px] tabular-nums text-slate-600 @3xl:hidden">
                  {eur(ad.werte.ausgaben)}, {int(ad.werte.kaeufe)} Käufe, CPA {eur(ad.werte.cpa)},{" "}
                  <span className={cn("font-medium", urteilFarbe(ad.urteil))}>{URTEIL_TEXT[ad.urteil]}</span>
                </p>
              </div>
              <span className="hidden text-right text-[13px] tabular-nums text-slate-900 @3xl:block">{eur(ad.werte.ausgaben)}</span>
              <span className="hidden text-right text-[13px] tabular-nums text-slate-900 @3xl:block">{int(ad.werte.kaeufe)}</span>
              <span className="hidden text-right text-[13px] tabular-nums text-slate-900 @3xl:block">{eur(ad.werte.cpa)}</span>
              <span className={cn("hidden text-[13px] font-medium @3xl:block", urteilFarbe(ad.urteil))}>{URTEIL_TEXT[ad.urteil]}</span>
              <div className="col-start-2 min-w-0 @3xl:col-start-auto">
                <select
                  aria-label={`Angle für ${ad.name}`}
                  className={AUSWAHL}
                  value={wert}
                  disabled={laeuft === ad.adId}
                  onChange={(e) => verschiebe(ad.adId, e.target.value)}
                >
                  <option value={KEIN}>{OHNE_ANGLE}</option>
                  {angles.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                {verschoben && <p className="mt-1 text-[11px] text-slate-500">Verschoben. Die Zahlen rechnen nach dem Schließen neu.</p>}
                {fehler?.adId === ad.adId && (
                  <p role="alert" className="mt-1 text-[11px] text-red-700">
                    {fehler.text}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
