"use client";

/**
 * TAGESREPORT · Anzeigen im Vergleich. Eine Tabelle, vier Ansichten derselben Anzeigen:
 * Auslieferung, Creative, Funnel laut Meta, Seite laut PostHog. So bleibt jede Ansicht ohne seitliches Scrollen.
 * Wertungsfarbe nur in der Ansicht Creative, an Hook, Hold, CTR und Frequenz (die Zahlen, an denen dort entschieden wird).
 */

import { useState } from "react";
import { tabelle } from "@/components/app/baukasten";
import { SeiteTabelle, hatSeite } from "@/components/features/tagesreport-seite";
import { cn } from "@/lib/utils";
import { CREATIVE_BENCHMARKS, type Tagesreport, type TagesreportAd } from "@/types/tagesreport";
import { conv, dec, erstZelle, eur, int, pct, sichtbareAds, tagLabel } from "./format";
import { AnsichtWahl, Zwei } from "./teile";
import { holdRate } from "@/lib/creative-metriken";

type Ansicht = "auslieferung" | "creative" | "funnel" | "seite";

/** Wert gegen einen Grenzwert: darüber grün, knapp darunter gelb, deutlich darunter rot. */
function gegenMarke(wert: number | null | undefined, marke: number): string {
  if (wert === null || wert === undefined) return "";
  if (wert >= marke) return "text-emerald-700 font-medium";
  if (wert >= marke * 0.7) return "text-amber-700";
  return "text-red-600";
}

/** Frequenz andersherum: hoch ist schlecht. */
function frequenzFarbe(wert: number | null | undefined): string {
  if (wert === null || wert === undefined) return "";
  if (wert >= CREATIVE_BENCHMARKS.frequenzWarnung) return "text-red-600 font-medium";
  if (wert >= CREATIVE_BENCHMARKS.frequenzWarnung * 0.75) return "text-amber-700";
  return "";
}

function hatVideo(ads: TagesreportAd[]): boolean {
  return ads.some((a) => (a.video3s ?? 0) > 0 || (a.thruplays ?? 0) > 0);
}

function Name({ a }: { a: TagesreportAd }) {
  return (
    <td className={cn(tabelle.td, "break-words", a.alt && "text-slate-400")}>
      <Zwei wert={<span className="font-medium text-slate-900">{a.anzeige}</span>} neben={a.alt ? `${a.adset}, nicht ausgeliefert` : a.adset} />
    </td>
  );
}

const Z = tabelle.tdZahl;
const TH = tabelle.thZahl;

function Auslieferung({ ads }: { ads: TagesreportAd[] }) {
  return (
    <table className={cn(tabelle.tabelle, "min-w-[640px]")}>
      <thead>
        <tr className={tabelle.kopf}>
          <th className={tabelle.th}>Anzeige</th>
          <th className={TH}>Spend</th>
          <th className={TH}>Impr.</th>
          <th className={TH} title="Link-Klicks, darunter die CTR auf Link-Klicks">Link-Klicks</th>
          <th className={TH}>CPC</th>
          <th className={TH}>CPM</th>
          <th className={TH} title="Käufe laut Meta (Selbstauskunft)">Meta-Käufe</th>
          <th className={TH} title="gezählte Conversions, inklusive erstatteter Bestellungen">Conv.</th>
          <th className={TH} title="Anzahl erstatteter Bestellungen und Erstattungsquote">Erstattet</th>
        </tr>
      </thead>
      <tbody>
        {ads.map((a) => (
          <tr key={a.adId} className={cn(tabelle.zeile, a.alt && "[&_td]:text-slate-400")}>
            <Name a={a} />
            <td className={Z}>{eur(a.spend)}</td>
            <td className={Z}>{int(a.impressions)}</td>
            <td className={Z}><Zwei wert={int(a.linkClicks)} neben={`CTR ${pct(a.ctr)}`} /></td>
            <td className={Z}>{eur(a.cpc)}</td>
            <td className={Z}>{eur(a.cpm)}</td>
            <td className={Z}>{int(a.metaKaeufe)}</td>
            <td className={cn(Z, conv(a) > 0 && "font-semibold")}>{int(conv(a))}</td>
            <td className={Z}>{erstZelle(a.erstattet, a.erstattungsquote)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Creative({ ads, video }: { ads: TagesreportAd[]; video: boolean }) {
  return (
    <table className={cn(tabelle.tabelle, "min-w-[560px]")}>
      <thead>
        <tr className={tabelle.kopf}>
          <th className={tabelle.th}>Anzeige</th>
          <th className={TH}>Impr.</th>
          <th className={TH}>Reichweite</th>
          <th className={TH}>Frequenz</th>
          <th className={TH}>CTR</th>
          {video && (
            <>
              <th className={TH} title="3-Sekunden-Wiedergaben geteilt durch Impressionen">Hook</th>
              <th className={TH} title="ThruPlays geteilt durch Impressionen">Hold</th>
              <th className={TH} title="Wiedergaben bis 25, 50, 75 und 95 Prozent">25 / 50 / 75 / 95 %</th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {ads.map((a) => (
          <tr key={a.adId} className={tabelle.zeile}>
            <Name a={a} />
            <td className={Z}>{int(a.impressions)}</td>
            <td className={Z}>{int(a.reach)}</td>
            <td className={cn(Z, frequenzFarbe(a.frequency))}>{dec(a.frequency)}</td>
            <td className={cn(Z, gegenMarke(a.ctr, CREATIVE_BENCHMARKS.ctr))}>{pct(a.ctr)}</td>
            {video && (
              <>
                <td className={cn(Z, (a.video3s ?? 0) > 0 && gegenMarke(a.hookRate, CREATIVE_BENCHMARKS.hookRate))}>
                  <Zwei wert={(a.video3s ?? 0) > 0 ? pct(a.hookRate) : "–"} neben={(a.video3s ?? 0) > 0 ? `${int(a.video3s)} × 3 Sek.` : undefined} />
                </td>
                <td className={cn(Z, (a.thruplays ?? 0) > 0 && gegenMarke(holdRate(a.thruplays ?? 0, a.video3s ?? 0), CREATIVE_BENCHMARKS.holdRate))}>
                  <Zwei wert={(a.thruplays ?? 0) > 0 ? pct(holdRate(a.thruplays ?? 0, a.video3s ?? 0)) : "–"} neben={(a.thruplays ?? 0) > 0 ? `${int(a.thruplays)} ThruPlays` : undefined} />
                </td>
                <td className={cn(Z, "text-[12px] text-slate-500")}>
                  {(a.video3s ?? 0) > 0 ? `${int(a.p25)} / ${int(a.p50)} / ${int(a.p75)} / ${int(a.p95)}` : "–"}
                </td>
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Funnel({ ads }: { ads: TagesreportAd[] }) {
  return (
    <table className={cn(tabelle.tabelle, "min-w-[600px]")}>
      <thead>
        <tr className={tabelle.kopf}>
          <th className={tabelle.th}>Anzeige</th>
          <th className={TH}>Link-Klicks</th>
          <th className={TH} title="Content-Aufrufe, darunter Kosten je Aufruf">Content</th>
          <th className={TH} title="Landingpage-Views">LPV</th>
          <th className={TH} title="Warenkorb, darunter Rate (je Link-Klick) und Kosten je Warenkorb">Warenkorb</th>
          <th className={TH} title="Checkout, darunter Rate (je Warenkorb) und Kosten je Checkout">Checkout</th>
          <th className={TH} title="gezählte Käufe im Shop, darunter Kaufrate je Link-Klick">Käufe</th>
        </tr>
      </thead>
      <tbody>
        {ads.map((a) => (
          <tr key={a.adId} className={tabelle.zeile}>
            <Name a={a} />
            <td className={Z}>{int(a.linkClicks)}</td>
            <td className={Z}><Zwei wert={int(a.viewContent)} neben={(a.viewContent ?? 0) > 0 ? `je ${eur(a.cpViewContent)}` : undefined} /></td>
            <td className={Z}>{int(a.lpv)}</td>
            <td className={Z}><Zwei wert={int(a.atc)} neben={a.atc > 0 ? `${pct(a.atcRate)} · je ${eur(a.cpAtc)}` : undefined} /></td>
            <td className={Z}><Zwei wert={int(a.ic)} neben={a.ic > 0 ? `${pct(a.checkoutRate)} · je ${eur(a.cpCheckout)}` : undefined} /></td>
            <td className={cn(Z, conv(a) > 0 && "font-semibold")}>
              <Zwei wert={int(conv(a))} neben={conv(a) > 0 ? pct(a.kaufRate) : undefined} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ERKLAERUNG: Record<Ansicht, string> = {
  auslieferung: "CTR und CPC auf Link-Klicks. Meta-Käufe sind Metas Selbstauskunft, Conv. die gezählten Bestellungen.",
  creative: `Grün ab ${pct(CREATIVE_BENCHMARKS.hookRate)} Hook, ${pct(CREATIVE_BENCHMARKS.holdRate)} Hold und ${pct(CREATIVE_BENCHMARKS.ctr)} CTR. Frequenz ab ${dec(CREATIVE_BENCHMARKS.frequenzWarnung)} rot, dann nutzt sich die Zielgruppe ab.`,
  funnel: "Schritte bis Checkout meldet Meta, den Kauf zählt der Shop. Warenkorb-Rate je Link-Klick, Checkout-Rate je Warenkorb.",
  seite: "Sitzungen laut PostHog, dazu Kaufblock gesehen, Kaufknopf im Bild, Warenkorb und Checkout je Besuch einer Seite mit Kaufknopf. Leer heißt nicht gemessen.",
};

export function AnzeigenDetail({ r }: { r: Tagesreport }) {
  const [ansicht, setAnsicht] = useState<Ansicht>("auslieferung");
  const alle = sichtbareAds(r.ads);
  const aktiv = alle.filter((a) => !a.alt);
  const video = hatVideo(r.ads);
  const seite = hatSeite(alle);

  const werte: { id: Ansicht; label: string }[] = [
    { id: "auslieferung", label: "Auslieferung" },
    { id: "creative", label: "Creative" },
    { id: "funnel", label: "Funnel" },
    ...(seite ? [{ id: "seite" as const, label: "Seite" }] : []),
  ];
  const gewaehlt = ansicht === "seite" && !seite ? "auslieferung" : ansicht;

  if (alle.length === 0) return <p className="text-[13px] text-slate-500">Keine Anzeige mit Auslieferung an diesem Tag.</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AnsichtWahl label="Ansicht der Anzeigen" werte={werte} wert={gewaehlt} onWahl={setAnsicht} />
        <p className="text-[12px] text-slate-500">
          {alle.length} {alle.length === 1 ? "Anzeige" : "Anzeigen"}, unter 0,50 € Spend und 50 Impressionen ohne Bestellung ausgeblendet
        </p>
      </div>
      <p className="text-[12px] text-slate-500">{ERKLAERUNG[gewaehlt]}</p>
      <div className={cn(tabelle.huelle, "[&_td.text-right]:whitespace-nowrap")}>
        {gewaehlt === "auslieferung" && <Auslieferung ads={alle} />}
        {gewaehlt === "creative" && <Creative ads={aktiv} video={video} />}
        {gewaehlt === "funnel" && <Funnel ads={aktiv} />}
        {gewaehlt === "seite" && <SeiteTabelle r={r} ads={alle} />}
      </div>
      {gewaehlt === "creative" && !video && (
        <p className="text-[12px] text-slate-500">Am {tagLabel(r.tag, false)} lief kein Video, deshalb keine Hook- und Hold-Werte.</p>
      )}
    </div>
  );
}
