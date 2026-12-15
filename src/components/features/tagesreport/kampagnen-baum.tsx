"use client";

/**
 * TAGESREPORT · Aufschlüsselung nach der Ebene, auf der entschieden wird: Kampagne, darunter Anzeigengruppe,
 * darunter Anzeige. Eine Tabelle, aufklappbar je Zeile. Farbe nur für Ausnahmen: ein Streifen links je Zeile nach der Ampel,
 * die DB2-Spalte als einzige Wertungsfarbe (nur Minus rot). Der Media-CPA steht als Punkt auf einer Skala gegen die
 * Grenzen aus dem Kostenmodell (skalieren, Break-even). Vorschaubilder gibt es im Datenmodell des Reports nicht.
 */

import { Fragment, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { Abschnitt, tabelle } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import { AMPEL_LABEL, type Ampel, type Tagesreport, type TagesreportAd } from "@/types/tagesreport";
import { conv, eur, eur0, gewinnAnzeige, gruppe, int, pct, sichtbareAds } from "./format";
import { AmpelLegende, AmpelStreifen, CpaSkala, Zwei } from "./teile";

interface Zeile {
  name: string;
  neben?: string;
  spend: number;
  conv: number;
  umsatz: number;
  cpa: number | null;
  db2: number | null;
  marge: number | null;
  ampel: Ampel;
  erstattet?: number;
  alt?: boolean;
}

const SCHMAL = "hidden @2xl:table-cell";
const MITTEL = "hidden @lg:table-cell";
const SEHR_SCHMAL = "hidden @sm:table-cell";

type Grenzen = { skalieren: number | null; halten: number | null; breakEven: number | null };

function Werte({ z, stark, grenzen }: { z: Zeile; stark?: boolean; grenzen: Grenzen }) {
  return (
    <>
      <td className={cn(tabelle.tdZahl, stark && "font-semibold")}>{eur(z.spend)}</td>
      <td className={cn(tabelle.tdZahl, SEHR_SCHMAL, stark && "font-semibold")}>
        <Zwei wert={int(z.conv)} neben={(z.erstattet ?? 0) > 0 ? `${z.erstattet} erstattet` : undefined} />
      </td>
      <td className={cn(tabelle.tdZahl, SCHMAL, stark && "font-semibold")}>{eur(z.umsatz)}</td>
      <td className={cn(tabelle.tdZahl, MITTEL, stark && "font-semibold")}>
        <span className="inline-flex items-center justify-end gap-2">
          <CpaSkala cpa={z.cpa} grenzen={grenzen} className="hidden w-14 @3xl:block" />
          {z.cpa === null && z.spend > 0 ? <span className="text-slate-400">kein Kauf</span> : eur(z.cpa)}
        </span>
      </td>
      <td className={cn(tabelle.tdZahl, "font-semibold", (z.db2 ?? 0) < 0 && "text-red-600")}>{eur(z.db2)}</td>
      <td className={cn(tabelle.tdZahl, SCHMAL, stark && "font-semibold")}>{pct(z.marge)}</td>
      <td className={cn(tabelle.td, "hidden whitespace-nowrap pr-0 text-[12px] text-slate-500 @md:table-cell")}>{AMPEL_LABEL[z.ampel]}</td>
    </>
  );
}

function Knopf({ offen, onClick, label }: { offen: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={offen}
      aria-label={`${label} ${offen ? "zuklappen" : "aufklappen"}`}
      className="-ml-1 mr-1 inline-flex size-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
    >
      <ChevronRight aria-hidden className={cn("size-4 transition-transform", offen && "rotate-90")} />
    </button>
  );
}

function ausAnzeige(a: TagesreportAd): Zeile {
  const g = gewinnAnzeige(a);
  return {
    name: a.anzeige,
    neben: a.alt ? "am Tag nicht ausgeliefert" : undefined,
    spend: a.spend,
    conv: conv(a),
    umsatz: a.venonUmsatz,
    cpa: a.cpa,
    db2: g.db2,
    marge: g.marge,
    ampel: g.ampel,
    erstattet: a.erstattet,
    alt: a.alt,
  };
}

export function KampagnenBaum({ r }: { r: Tagesreport }) {
  const baum = useMemo(() => {
    const sichtbar = new Set(sichtbareAds(r.ads).map((a) => a.adId));
    return r.kampagnen.map((k) => {
      const adsK = r.ads.filter((a) => a.kampagne === k.name);
      const namen = [...new Set(adsK.map((a) => a.adset))];
      const sets = namen
        .map((n) => {
          const ads = adsK.filter((a) => a.adset === n);
          return { g: gruppe(n, ads), ads: ads.filter((a) => sichtbar.has(a.adId)).sort((x, y) => y.spend - x.spend) };
        })
        .sort((x, y) => y.g.spend - x.g.spend);
      return { k, sets };
    });
  }, [r]);

  const [offen, setOffen] = useState<Set<string>>(() => new Set(r.kampagnen.length <= 2 ? r.kampagnen.map((k) => `k:${k.name}`) : []));
  const umschalten = (id: string) =>
    setOffen((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const grenzen: Grenzen = { skalieren: r.settings.cpaSkalieren, halten: r.settings.cpaHalten, breakEven: r.settings.cpaBreakEven };
  const ohneAnzeige = r.nMeta - r.kampagnen.reduce((s, k) => s + conv(k), 0);

  // Alle Kampagnen und Anzeigengruppen auf einmal auf- oder zuklappen
  const alleIds = baum.flatMap(({ k, sets }) => [`k:${k.name}`, ...sets.map(({ g }) => `k:${k.name}|s:${g.name}`)]);
  const allesOffen = alleIds.length > 0 && alleIds.every((id) => offen.has(id));

  if (r.kampagnen.length === 0) {
    return (
      <Abschnitt titel="Kampagnen" text="Welche Kampagne trägt.">
        <p className="text-[13px] text-slate-500">An diesem Tag lief keine Kampagne mit Ausgaben.</p>
      </Abschnitt>
    );
  }

  return (
    <Abschnitt
      titel="Kampagnen"
      text="Welche Kampagne trägt. Pfeil aufklappen für Anzeigengruppen und Anzeigen."
      aktionen={
        <button
          type="button"
          onClick={() => setOffen(allesOffen ? new Set() : new Set(alleIds))}
          className="rounded-sm text-[13px] font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          {allesOffen ? "Alle zuklappen" : "Alle aufklappen"}
        </button>
      }
    >
    <div className="@container">
      <div className={tabelle.huelle}>
        <table className={cn(tabelle.tabelle, "[&_td.text-right]:whitespace-nowrap")}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className="w-[3px] p-0" aria-label="Ampel" />
              <th className={tabelle.th}>Kampagne</th>
              <th className={tabelle.thZahl}>Spend</th>
              <th className={cn(tabelle.thZahl, SEHR_SCHMAL)}>Conv.</th>
              <th className={cn(tabelle.thZahl, SCHMAL)}>Umsatz</th>
              <th className={cn(tabelle.thZahl, MITTEL)} title="Punkt auf der Skala: Striche bei skalieren und Break-even aus dem Kostenmodell">
                <span className="@3xl:hidden">Media-CPA</span>
                <span className="hidden @3xl:inline">
                  Media-CPA gegen {eur0(grenzen.skalieren)} und {eur0(grenzen.breakEven)}
                </span>
              </th>
              <th className={tabelle.thZahl}>DB2</th>
              <th className={cn(tabelle.thZahl, SCHMAL)}>Marge</th>
              <th className={cn(tabelle.th, "hidden pr-0 @md:table-cell")}>Ampel</th>
            </tr>
          </thead>
          <tbody>
            {baum.map(({ k, sets }) => {
              const kId = `k:${k.name}`;
              const kOffen = offen.has(kId);
              return (
                <Fragment key={kId}>
                  <tr className={cn(tabelle.zeile, "bg-slate-50")}>
                    <AmpelStreifen ampel={k.ampel} />
                    <td className={cn(tabelle.td, "font-medium text-slate-900")}>
                      <div className="flex items-start">
                        <Knopf offen={kOffen} onClick={() => umschalten(kId)} label={k.name} />
                        <span className="min-w-0 break-words pt-0.5">{k.name}</span>
                      </div>
                    </td>
                    <Werte grenzen={grenzen} z={{ name: k.name, spend: k.spend, conv: conv(k), umsatz: k.venonUmsatz, cpa: k.cpa, db2: k.db2 ?? null, marge: k.db2Marge ?? null, ampel: k.ampel, erstattet: k.erstattet }} />
                  </tr>
                  {kOffen &&
                    sets.map(({ g, ads }) => {
                      const sId = `${kId}|s:${g.name}`;
                      const sOffen = offen.has(sId);
                      return (
                        <Fragment key={sId}>
                          <tr className={tabelle.zeile}>
                            <AmpelStreifen ampel={g.ampel} />
                            <td className={tabelle.td}>
                              <div className="flex items-start pl-2 @md:pl-5">
                                <Knopf offen={sOffen} onClick={() => umschalten(sId)} label={g.name} />
                                <span className="min-w-0 break-words pt-0.5">
                                  <Zwei wert={g.name} neben={`${ads.length} ${ads.length === 1 ? "Anzeige" : "Anzeigen"}`} />
                                </span>
                              </div>
                            </td>
                            <Werte grenzen={grenzen} z={{ name: g.name, spend: g.spend, conv: conv(g), umsatz: g.venonUmsatz, cpa: g.cpa, db2: g.db2 ?? null, marge: g.db2Marge ?? null, ampel: g.ampel, erstattet: g.erstattet }} />
                          </tr>
                          {sOffen &&
                            ads.map((a) => {
                              const z = ausAnzeige(a);
                              return (
                                <tr key={a.adId} className={cn(tabelle.zeile, z.alt && "text-slate-400")}>
                                  <AmpelStreifen ampel={z.ampel} />
                                  <td className={cn(tabelle.td, "pl-8 text-[12px] @md:pl-16", z.alt && "text-slate-400")}>
                                    <span className="block break-words">
                                      <Zwei wert={z.name} neben={z.neben} />
                                    </span>
                                  </td>
                                  <Werte grenzen={grenzen} z={z} />
                                </tr>
                              );
                            })}
                        </Fragment>
                      );
                    })}
                </Fragment>
              );
            })}
            <tr className="border-t border-slate-300">
              <AmpelStreifen ampel={r.ampel} />
              <td className={cn(tabelle.td, "font-semibold text-slate-900")}>
                <Zwei wert="Meta gesamt" neben={ohneAnzeige > 0 ? `inkl. ${ohneAnzeige} ohne Anzeigen-Zuordnung` : undefined} />
              </td>
              <Werte stark grenzen={grenzen} z={{ name: "Meta gesamt", spend: r.spend, conv: r.nMeta, umsatz: r.metaUmsatz, cpa: r.cpa, db2: r.db2Meta, marge: r.db2Marge ?? null, ampel: r.ampel, erstattet: (r.nMetaErstattetVoll ?? 0) + (r.nMetaTeilerstattet ?? 0) }} />
            </tr>
          </tbody>
        </table>
      </div>
      <AmpelLegende className="mt-3" />
    </div>
    </Abschnitt>
  );
}
