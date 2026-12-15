"use client";

/**
 * SEITEN-ANALYSE · Übersicht „Seiten“: die eine betonte Stelle der ersten Ebene.
 *
 * Absicht: Du willst sehen, welche Seiten Traffic bekommen und wo eine Seite auffällt, und dann den Steckbrief der
 * Seite öffnen, an der du arbeiten willst. Eine Zeile je Zielseite, größte zuerst. Vorn steht, wer die Seite ist
 * (Bild, Name, Seitenart, Adresse), dahinter, was auf ihr passiert. Seiten unter 30 Sitzungen sind zurückgenommen und
 * tragen den Vermerk „nur Richtung“. Nicht gemessen ist eine leere Zelle, nie eine 0.
 *
 * Breit steht die Liste als Tabelle, schmal je Seite ein Block mit denselben Werten.
 */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { BELASTBAR_AB_SITZUNGEN, type SeitenBlock, type SeitenZeile } from "@/types/seiten-analyse";
import { FUNNEL_SCHRITT_LABEL } from "@/types/seiten-funnel";
import { tabelle } from "@/components/app/baukasten";
import { anzahl, prozent } from "../kampagnen-board/seiten-funnel/daten";
import { OHNE_KAUFKNOPF_TEXT, SCHRITT_KURZ } from "../kampagnen-board/seiten-funnel/teile";
import { geraetName } from "./daten";
import { UrteilMarke } from "./fragen/tempo";
import { QuelleAufklapper } from "./quelle";
import { SeitenMarke } from "./seite-marke";

const eineStelle = new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const SCHRITTE = ["kaufblock", "kaufbereich", "kaufknopf", "kauf"] as const;
const GRENZE = 12;

function anzeigenText(z: SeitenZeile): string | null {
  if (!z.anzeigen.length) return null;
  return `${z.anzeigen.map((a) => a.name).join(", ")}${z.anzeigenWeitere ? ` + ${z.anzeigenWeitere}` : ""}`;
}

const lesetiefeText = (z: SeitenZeile): string | null => (z.lesetiefe ? eineStelle.format(z.lesetiefe.bildschirme) : null);
const lesetiefeTitel = (z: SeitenZeile): string => (z.lesetiefe ? `Median der erreichten Tiefe: ${eineStelle.format(z.lesetiefe.bildschirme)} Bildschirme, ${geraetName(z.lesetiefe.geraet)}, ${anzahl(z.lesetiefe.sitzungen)} Sitzungen mit gemessener Tiefe` : "nicht gemessen");
const bilderText = (z: SeitenZeile): string | null => (z.bilder ? `${z.bilder.median} von ${z.bilder.gesamt}` : null);
const bilderTitel = (z: SeitenZeile): string => (z.bilder ? `Die Hälfte der Besucher sieht höchstens ${z.bilder.median} von ${z.bilder.gesamt} Bildern der Galerie, ${anzahl(z.bilder.sitzungen)} Sitzungen` : "nicht gemessen");
const tempoTitel = (z: SeitenZeile): string => (z.tempo ? `Schwächster Wert ${z.tempo.wert.toUpperCase()}, ${geraetName(z.tempo.geraet)}, ${anzahl(z.tempo.messungen)} Messungen` : "nicht gemessen");

export function SeitenListe({ block, onSeite, gedimmt }: { block: SeitenBlock; onSeite: (key: string) => void; gedimmt?: boolean }) {
  const [alle, setAlle] = useState(false);
  const zeilen = alle ? block.zeilen : block.zeilen.slice(0, GRENZE);
  const leise = block.zeilen.filter((z) => !z.belastbar).length;

  return (
    <section aria-labelledby="seiten-titel" className={cn("min-w-0 transition-opacity motion-reduce:transition-none", gedimmt && "opacity-60")}>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 id="seiten-titel" className="text-[22px] font-semibold leading-snug tracking-tight text-slate-900">
            {block.zeilen.length === 1 ? "1 Seite" : `${anzahl(block.zeilen.length)} Seiten`} mit Besuch
          </h2>
          <p className="mt-0.5 max-w-[75ch] text-[13px] text-slate-500">Größte zuerst. Der Name öffnet den Steckbrief der Seite. Quoten je Besuch der Seite, darunter die Sitzungen.</p>
        </div>
      </div>

      {block.zeilen.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-[13px] text-slate-600">Im Zeitraum hat keine Seite einen Besuch.</p>
      ) : (
        <>
          {/* breit: Tabelle */}
          <div className="hidden @5xl:block">
            <table className={cn(tabelle.tabelle, "table-fixed")}>
              <colgroup>
                <col />
                <col className="w-[5.25rem]" />
                <col className="w-[5rem]" />
                <col className="w-[12%]" />
                <col className="w-[5.5rem]" />
                <col className="w-[5.5rem]" />
                <col className="w-[5.5rem]" />
                <col className="w-[4.5rem]" />
                <col className="w-[5rem]" />
                <col className="w-[4.5rem]" />
                <col className="w-[5.5rem]" />
                <col className="w-[5rem]" />
              </colgroup>
              <thead>
                <tr className={tabelle.kopf}>
                  <th scope="col" className={tabelle.th}>
                    Seite
                  </th>
                  <th scope="col" className={tabelle.thZahl}>
                    Sitzungen
                  </th>
                  <th scope="col" className={tabelle.thZahl} title="Anteil der Sitzungen, die über eine Anzeige kamen (mit utm_content)">
                    Anzeigen
                  </th>
                  <th scope="col" className={tabelle.th} title="Anzeigen, die auf die Seite führen, meiste Sitzungen zuerst">
                    führen hin
                  </th>
                  {SCHRITTE.map((s) => (
                    <th key={s} scope="col" className={tabelle.thZahl} title={`${FUNNEL_SCHRITT_LABEL[s]}: Quote je Besuch der Seite, darunter die Sitzungen`}>
                      {SCHRITT_KURZ[s]}
                    </th>
                  ))}
                  <th scope="col" className={tabelle.thZahl} title="Lesetiefe: Median der erreichten Tiefe in Bildschirmen">
                    Lesetiefe
                  </th>
                  <th scope="col" className={tabelle.thZahl} title="Galerie: so viele Bilder sieht die Hälfte der Besucher höchstens">
                    Bilder
                  </th>
                  <th scope="col" className={tabelle.th} title="Schwächstes Urteil der Web Vitals">
                    Tempo
                  </th>
                  <th scope="col" className={cn(tabelle.thZahl, "pr-0")}>
                    Befunde
                  </th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map((z) => {
                  const ton = z.belastbar ? "text-slate-900" : "text-slate-500";
                  const anzeigen = anzeigenText(z);
                  return (
                    <tr key={z.seite} className={tabelle.zeile}>
                      <th scope="row" className="py-3 pr-4 text-left font-normal">
                        <SeitenMarke seite={z.seiteInfo} onOeffnen={onSeite} zusatz={!z.belastbar ? <p className="text-[12px] text-slate-500">nur Richtung, unter {BELASTBAR_AB_SITZUNGEN} Sitzungen</p> : undefined} />
                      </th>
                      <td className={cn(tabelle.tdZahl, "py-3 font-medium", ton)}>{anzahl(z.sitzungen)}</td>
                      <td className={cn(tabelle.tdZahl, "py-3", ton)} title={z.anteilAnzeigen === null ? "nicht gemessen" : undefined}>
                        {prozent(z.anteilAnzeigen)}
                      </td>
                      <td className="py-3 pr-4 text-[12px] leading-snug text-slate-600" title={z.anzeigen.map((a) => `${a.name} (${anzahl(a.sitzungen)})`).join("\n") || "keine Anzeige führt hierher"}>
                        {anzeigen ? <span className="line-clamp-3 [overflow-wrap:anywhere]">{anzeigen}</span> : <span className="text-slate-400">keine</span>}
                      </td>
                      {z.hatKaufknopf ? (
                        SCHRITTE.map((s) => {
                          const w = z.schritte[s] ?? null;
                          return (
                            <td key={s} className={cn(tabelle.tdZahl, "py-3", ton)} title={w === null ? "nicht gemessen" : undefined}>
                              {w === null ? (
                                <span className="sr-only">nicht gemessen</span>
                              ) : (
                                <>
                                  <span className="block font-medium">{prozent(z.quoten[s] ?? null) ?? ""}</span>
                                  <span className="block text-[11px] font-normal text-slate-500">{anzahl(w)}</span>
                                </>
                              )}
                            </td>
                          );
                        })
                      ) : (
                        <td colSpan={SCHRITTE.length} className="py-3 pr-4 text-[12px] text-slate-500">
                          {OHNE_KAUFKNOPF_TEXT}
                        </td>
                      )}
                      <td className={cn(tabelle.tdZahl, "py-3", ton)} title={lesetiefeTitel(z)}>
                        {lesetiefeText(z) ?? <span className="sr-only">nicht gemessen</span>}
                      </td>
                      <td className={cn(tabelle.tdZahl, "py-3 whitespace-nowrap", ton)} title={bilderTitel(z)}>
                        {bilderText(z) ?? <span className="sr-only">nicht gemessen</span>}
                      </td>
                      <td className="py-3 pr-4" title={tempoTitel(z)}>
                        {z.tempo ? <UrteilMarke urteil={z.tempo.urteil} /> : <span className="sr-only">nicht gemessen</span>}
                      </td>
                      <td className={cn(tabelle.tdZahl, "py-3 pr-0", z.befunde > 0 ? "font-semibold text-slate-900" : "text-slate-400")}>{anzahl(z.befunde)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* schmal: je Seite ein Block */}
          <ul className="divide-y divide-slate-200 border-y border-slate-200 @5xl:hidden">
            {zeilen.map((z) => {
              const anzeigen = anzeigenText(z);
              const werte: [string, React.ReactNode, string?][] = [
                ["Sitzungen", anzahl(z.sitzungen)],
                ["Über Anzeigen", prozent(z.anteilAnzeigen)],
                ...(z.hatKaufknopf
                  ? SCHRITTE.map((s): [string, React.ReactNode] => {
                      const w = z.schritte[s] ?? null;
                      return [
                        FUNNEL_SCHRITT_LABEL[s],
                        w === null ? null : (
                          <>
                            {prozent(z.quoten[s] ?? null)} <span className="font-normal text-slate-500">({anzahl(w)})</span>
                          </>
                        ),
                      ];
                    })
                  : ([["Kaufknopf", <span key="k" className="font-normal text-slate-500">{OHNE_KAUFKNOPF_TEXT}</span>]] as [string, React.ReactNode][])),
                ["Lesetiefe", z.lesetiefe ? `${lesetiefeText(z)} Bildschirme` : null, lesetiefeTitel(z)],
                ["Bilder gesehen", bilderText(z), bilderTitel(z)],
                ["Tempo", z.tempo ? <UrteilMarke key="t" urteil={z.tempo.urteil} /> : null, tempoTitel(z)],
                ["Befunde", anzahl(z.befunde)],
              ];
              return (
                <li key={z.seite} className="py-4">
                  <SeitenMarke seite={z.seiteInfo} onOeffnen={onSeite} zusatz={!z.belastbar ? <p className="text-[12px] text-slate-500">nur Richtung, unter {BELASTBAR_AB_SITZUNGEN} Sitzungen</p> : undefined} />
                  <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 @md:grid-cols-3 @2xl:grid-cols-5">
                    {werte.map(([name, wert, titel]) => (
                      <div key={name} className="min-w-0" title={wert === null ? "nicht gemessen" : titel}>
                        <dt className="text-[12px] text-slate-500">{name}</dt>
                        <dd className={cn("text-[13px] font-medium tabular-nums", z.belastbar ? "text-slate-900" : "text-slate-500")}>{wert ?? <span className="font-normal text-slate-400">nicht gemessen</span>}</dd>
                      </div>
                    ))}
                  </dl>
                  {anzeigen && (
                    <p className="mt-2 text-[12px] leading-snug text-slate-600 [overflow-wrap:anywhere]">
                      <span className="text-slate-500">Anzeigen:</span> {anzeigen}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          {(leise > 0 || block.zeilen.length > GRENZE) && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-[12px] text-slate-500">{leise > 0 ? `${anzahl(leise)} von ${anzahl(block.zeilen.length)} Seiten liegen unter ${BELASTBAR_AB_SITZUNGEN} Sitzungen und zeigen nur die Richtung.` : ""}</p>
              {block.zeilen.length > GRENZE && (
                <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-8" aria-expanded={alle} onClick={() => setAlle((x) => !x)}>
                  {alle ? `Nur die ersten ${GRENZE} zeigen` : `Alle ${anzahl(block.zeilen.length)} zeigen`}
                </Button>
              )}
            </div>
          )}
        </>
      )}
      <QuelleAufklapper quelle={block.quelle} was="Seiten" className="mt-1" />
    </section>
  );
}
