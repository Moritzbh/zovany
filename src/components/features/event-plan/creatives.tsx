"use client";

/**
 * CREATIVES · Anteil der Bilder am Spend und die Winner der letzten 90 Tage mit Hook, Hold und Abfall.
 * Die Schwellen sind Vorschläge (Iron Media) und frei änderbar. Ein Winner lässt sich als Variante mit dem
 * Label des Anlasses in die Kampagnen des Plans übernehmen; gebaut wird er dann im Kampagnen-Board.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Hinweis } from "@/components/app/baukasten";
import { geldFormat, int, pct } from "@/components/features/werkzeuge/format";
import type { BrandCreative, BrandDaten, CreativeSchwellen } from "@/types/event-kalender";
import { CREATIVE_SCHWELLEN_VORSCHLAG } from "@/types/event-kalender";
import { Teil, ZahlFeld, alsText, zahl } from "./bausteine";

const MEDIUM: Record<string, string> = { image: "Bild", video: "Video", carousel: "Karussell", dynamic: "Dynamisch" };

export interface CreativesProps {
  brand: BrandDaten;
  waehrung: string;
  schwellen: CreativeSchwellen | null;
  onSchwellen: (s: CreativeSchwellen | null) => void;
  /** übernimmt den Winner als geplante Anzeige, liefert den Namen der Kampagne zurück */
  onPlanen: (c: BrandCreative) => void;
  /** Meta-IDs, die schon als Variante im Plan stehen */
  geplant: Set<string>;
}

type Lage = "innerhalb" | "ausserhalb" | "leer";

function lage(wert: number | null, min: number, max: number | null): Lage {
  if (wert === null) return "leer";
  if (wert < min) return "ausserhalb";
  if (max !== null && wert > max) return "ausserhalb";
  return "innerhalb";
}

const LAGE_KLASSE: Record<Lage, string> = { innerhalb: "text-slate-900", ausserhalb: "text-amber-800", leer: "text-slate-400" };

export function Creatives({ brand, waehrung, schwellen, onSchwellen, onPlanen, geplant }: CreativesProps) {
  const [alle, setAlle] = useState(false);
  const geld = useMemo(() => geldFormat(waehrung), [waehrung]);
  const s = schwellen ?? CREATIVE_SCHWELLEN_VORSCHLAG;
  const setze = (teil: Partial<CreativeSchwellen>) => onSchwellen({ ...s, ...teil });
  const zeilen = alle ? brand.creatives : brand.creatives.slice(0, 10);

  if (!brand.metaVerbunden && brand.creatives.length === 0) {
    return (
      <Teil titel="Creatives" text={`Winner und Creative-Mix der letzten ${brand.fensterTage} Tage aus dem Meta-Import.`}>
        <Hinweis>
          Noch keine Anzeigen importiert.{" "}
          <Link href="/brand#verbindungen" className="font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900">
            Meta verbinden und importieren
          </Link>
        </Hinweis>
      </Teil>
    );
  }

  const statics = brand.staticsAnteil;
  const staticsLage = lage(statics, s.staticsAnteil, null);

  return (
    <Teil
      titel="Creatives"
      text={`Winner und Creative-Mix der letzten ${brand.fensterTage} Tage. Schwellen sind eure Werte; die Startwerte folgen dem Iron-Playbook.`}
      aktionen={
        schwellen ? (
          <button type="button" onClick={() => onSchwellen(null)} className="text-[12px] font-medium text-slate-600 underline-offset-4 hover:underline">
            Schwellen auf Vorschlag zurück
          </button>
        ) : undefined
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        <div>
          <p className="text-[12px] text-slate-500">Bilder am Spend</p>
          <p className={cn("text-[22px] font-semibold tabular-nums tracking-tight", LAGE_KLASSE[staticsLage])}>{statics === null ? "·" : `${statics.toFixed(0)} %`}</p>
          <p className="text-[11px] text-slate-500">{geld(brand.spendGesamt)} in {brand.fensterTage} Tagen</p>
        </div>
        <div className="grid grid-cols-3 gap-x-4 gap-y-3 sm:grid-cols-6">
          <ZahlFeld id="cs-statics" label="Bilder mindestens" einheit="%" wert={alsText(s.staticsAnteil)} onChange={(v) => setze({ staticsAnteil: zahl(v) ?? 0 })} />
          <ZahlFeld id="cs-hookmin" label="Hook ab" einheit="%" wert={alsText(s.hookMin)} onChange={(v) => setze({ hookMin: zahl(v) ?? 0 })} />
          <ZahlFeld id="cs-hookmax" label="Hook bis" einheit="%" wert={alsText(s.hookMax)} onChange={(v) => setze({ hookMax: zahl(v) ?? 100 })} />
          <ZahlFeld id="cs-holdmin" label="Hold ab" einheit="%" wert={alsText(s.holdMin)} onChange={(v) => setze({ holdMin: zahl(v) ?? 0 })} />
          <ZahlFeld id="cs-holdmax" label="Hold bis" einheit="%" wert={alsText(s.holdMax)} onChange={(v) => setze({ holdMax: zahl(v) ?? 100 })} />
          <ZahlFeld id="cs-drop" label="Abfall höchstens" einheit="%" wert={alsText(s.dropoffMax)} onChange={(v) => setze({ dropoffMax: zahl(v) ?? 100 })} />
        </div>
      </div>
      <Hinweis>
        Hook: 3-Sekunden-Ansichten je Impression. Hold: ThruPlays je 3-Sekunden-Ansicht. Abfall: größter Sprung zwischen 25, 50, 75 und 95 Prozent. Nur bei Videos, Quelle Meta, Käufe 7 Tage nach Klick. Werte außerhalb eurer Spanne stehen in Braun.
      </Hinweis>

      {brand.creatives.length > 0 && (
        <div className="@container mt-4">
          <table className="w-full text-[13px]">
            <thead className="border-b border-slate-200 text-left text-[12px] text-slate-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Anzeige</th>
                <th className="py-2 pr-3 text-right font-medium">Käufe</th>
                <th className="hidden py-2 pr-3 text-right font-medium @xl:table-cell">CPA</th>
                <th className="hidden py-2 pr-3 text-right font-medium @2xl:table-cell">Hook</th>
                <th className="hidden py-2 pr-3 text-right font-medium @2xl:table-cell">Hold</th>
                <th className="hidden py-2 pr-3 text-right font-medium @3xl:table-cell">Abfall</th>
                <th className="py-2 pr-0 text-right font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map((c) => {
                const schon = geplant.has(c.adId);
                return (
                  <tr key={c.adId} className="border-b border-slate-100 align-middle">
                    <td className="w-full max-w-0 py-2 pr-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {c.bild ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={c.bild} alt="" className="h-9 w-9 shrink-0 rounded-md border border-slate-100 object-cover" />
                        ) : (
                          <span className="h-9 w-9 shrink-0 rounded-md border border-dashed border-slate-200" aria-hidden />
                        )}
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900" title={c.name}>
                            {c.kennung && !c.name.startsWith(c.kennung) ? `${c.kennung} ` : ""}
                            {c.name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {MEDIUM[c.mediaType ?? ""] ?? "Format unbekannt"}
                            {c.aktiv ? "" : ", aus"}
                            {c.winkel ? `, ${c.winkel}` : ""}, {geld(c.spend)}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-slate-900">{int(c.purchases)}</td>
                    <td className="hidden py-2 pr-3 text-right tabular-nums text-slate-900 @xl:table-cell">{geld(c.cpa)}</td>
                    <td className={cn("hidden py-2 pr-3 text-right tabular-nums @2xl:table-cell", LAGE_KLASSE[lage(c.hookRate, s.hookMin, s.hookMax)])}>{pct(c.hookRate === null ? null : c.hookRate / 100)}</td>
                    <td className={cn("hidden py-2 pr-3 text-right tabular-nums @2xl:table-cell", LAGE_KLASSE[lage(c.holdRate, s.holdMin, s.holdMax)])}>{pct(c.holdRate === null ? null : c.holdRate / 100)}</td>
                    <td className={cn("hidden py-2 pr-3 text-right tabular-nums @3xl:table-cell", c.dropoffMax !== null && c.dropoffMax > s.dropoffMax ? "text-amber-800" : c.dropoffMax === null ? "text-slate-400" : "text-slate-900")}>
                      {pct(c.dropoffMax === null ? null : c.dropoffMax / 100)}
                    </td>
                    <td className="py-2 pr-0 text-right">
                      <button
                        type="button"
                        disabled={schon}
                        onClick={() => onPlanen(c)}
                        className={cn("h-9 whitespace-nowrap rounded-md px-2 text-[12px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300", schon ? "text-slate-400" : "text-slate-700 underline-offset-4 hover:underline")}
                      >
                        {schon ? "im Plan" : "Mit Label planen"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {brand.creatives.length > 10 && (
            <button type="button" onClick={() => setAlle((a) => !a)} className="mt-3 text-[13px] font-medium text-slate-700 underline-offset-4 hover:underline">
              {alle ? "Nur die ersten zehn zeigen" : `Alle ${brand.creatives.length} zeigen`}
            </button>
          )}
        </div>
      )}
      {brand.creatives.length === 0 && <Hinweis>Im Fenster gab es keinen Spend.</Hinweis>}
    </Teil>
  );
}
