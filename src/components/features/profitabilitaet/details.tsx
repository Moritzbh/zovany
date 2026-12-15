"use client";

/**
 * Detail auf Anforderung (APP-STRUKTUR-DOKTRIN B2): alles, was die Frage der Seite nicht direkt beantwortet, liegt
 * zugeklappt unter der Kampagnen-Tabelle. Je Aufklapper eine Zeile, die sagt, was drin steht.
 */

import { Fragment } from "react";
import { ChevronRight } from "lucide-react";
import { Hinweis, tabelle } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import { AMPEL_LABEL } from "@/types/tagesreport";
import type { Profitabilitaet, ProfitSumme, ProfitTag, ProfitZelle } from "@/types/profitabilitaet";
import { csvTage } from "./csv";
import { db2Farbe, eur, int, num, pct, standKurz, tagKurz, zeitraumText } from "./format";

const kaeufe = (n: number) => `${int(n)} ${n === 1 ? "Kauf" : "Käufe"}`;

const textLink = "text-[13px] font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 rounded-sm";

/** Eine zugeklappte Zeile mit Titel und kurzer Inhaltsangabe. Nativ über <details>, damit Tastatur und Leser mitgehen. */
export function Aufklapper({ titel, kurz, children }: { titel: string; kurz?: React.ReactNode; children: React.ReactNode }) {
  return (
    <details className="group border-b border-slate-100 last:border-b-0">
      <summary className="flex cursor-pointer list-none items-baseline gap-2 rounded-sm py-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="h-3.5 w-3.5 shrink-0 translate-y-0.5 text-slate-400 transition-transform group-open:rotate-90 motion-reduce:transition-none" />
        <span className="text-[14px] font-medium text-slate-900">{titel}</span>
        {kurz && <span className="min-w-0 truncate text-[13px] text-slate-500">{kurz}</span>}
      </summary>
      <div className="pb-6 pl-5.5">{children}</div>
    </details>
  );
}

// ── Bilanz ─────────────────────────────────────────────────────────────────────

/**
 * Bilanz als Wasserfall: vom Bestellwert bis zum DB2. Jede Stufe beginnt, wo die vorige aufhört, Zwischensummen stehen
 * als volle Balken ab Null. Gemeinsame Skala: Bestellwert brutto bis Null (bei Minus bis zum DB2).
 */
export function Bilanz({ data }: { data: Profitabilitaet }) {
  const s = data.summe;
  const mwst = s.metaUmsatz - s.metaNetto;
  const nachWare = s.metaNetto - s.metaCogs;
  type Stufe = { label: string; hint?: string; wert: number; von: number; bis: number; summe?: boolean };
  const stufen: Stufe[] = [
    { label: "Bestellwert brutto", hint: `${int(s.nMeta)} Bestellungen über Meta`, wert: s.metaBestellwert, von: 0, bis: s.metaBestellwert, summe: true },
    { label: "Erstattungen", wert: -s.metaErstattetBetrag, von: s.metaUmsatz, bis: s.metaBestellwert },
    { label: "Umsatz brutto nach Erstattung", wert: s.metaUmsatz, von: 0, bis: s.metaUmsatz, summe: true },
    { label: "MwSt.", wert: -mwst, von: s.metaNetto, bis: s.metaUmsatz },
    { label: "Netto nach Erstattung", hint: "ohne MwSt.", wert: s.metaNetto, von: 0, bis: s.metaNetto, summe: true },
    {
      label: "Warenkosten (COGS)",
      hint: s.ohneEk ? `${s.ohneEk} Position(en) ohne Einkaufspreis, mit 0 gerechnet` : "Einkaufspreise aus Venon",
      wert: -s.metaCogs,
      von: nachWare,
      bis: s.metaNetto,
    },
    { label: "Versand, Verpackung, Zahlungsgebühr", hint: "Kostenmodell der Brand", wert: -s.metaBetriebskosten, von: s.metaDb1, bis: nachWare },
    { label: "DB1", wert: s.metaDb1, von: 0, bis: s.metaDb1, summe: true },
    { label: "Meta-Spend", wert: -s.spend, von: s.db2Meta, bis: s.metaDb1 },
  ];
  const lo = Math.min(0, s.db2Meta, ...stufen.map((x) => Math.min(x.von, x.bis)));
  const hi = Math.max(1, s.metaBestellwert, ...stufen.map((x) => Math.max(x.von, x.bis)));
  const pos = (v: number) => ((v - lo) / (hi - lo)) * 100;
  const balken = (von: number, bis: number) => {
    const a = Math.min(von, bis);
    const b = Math.max(von, bis);
    return { left: `${pos(a)}%`, width: `${Math.max(0.3, pos(b) - pos(a))}%` };
  };
  const zeile = "grid grid-cols-[minmax(0,1fr)_88px] items-center gap-x-3 gap-y-1 text-[12.5px] @lg:grid-cols-[220px_minmax(0,1fr)_104px]";

  return (
    <div className="@container max-w-3xl">
      <div role="table" aria-label="Bilanz vom Bestellwert bis zum DB2" className="space-y-1.5">
        {stufen.map((x) => (
          <div key={x.label} role="row" className={zeile}>
            <span role="rowheader" className={cn("min-w-0", x.summe ? "font-semibold text-slate-900" : "text-slate-700")}>
              {x.label}
              {x.hint && <span className={tabelle.neben}>{x.hint}</span>}
            </span>
            <span aria-hidden className="relative col-span-2 row-start-2 h-4 @lg:col-span-1 @lg:row-start-auto">
              {lo < 0 && <span className="absolute inset-y-[-2px] w-px bg-slate-300" style={{ left: `${pos(0)}%` }} />}
              <span className={cn("absolute top-0.5 h-3 rounded-[2px]", x.summe ? "bg-slate-600" : "bg-slate-400 opacity-60")} style={balken(x.von, x.bis)} />
            </span>
            <span role="cell" className={cn("tabular-nums text-right", x.summe ? "font-semibold text-slate-900" : "text-slate-700")}>
              {x.wert < 0 ? `-${eur(-x.wert)}` : eur(Math.abs(x.wert))}
            </span>
          </div>
        ))}
        <div role="row" className={cn(zeile, "mt-1 border-t border-slate-200 pt-2")}>
          <span role="rowheader" className="min-w-0 font-semibold text-slate-900">
            DB2 nach Werbekosten
            <span className={tabelle.neben}>
              Marge {pct(s.db2Marge)} auf Netto, Ampel {AMPEL_LABEL[s.ampel]}
            </span>
          </span>
          <span aria-hidden className="relative col-span-2 row-start-2 h-[18px] @lg:col-span-1 @lg:row-start-auto">
            {lo < 0 && <span className="absolute inset-y-[-2px] w-px bg-slate-300" style={{ left: `${pos(0)}%` }} />}
            <span className={cn("absolute inset-y-0 rounded-[2px]", s.db2Meta >= 0 ? "bg-emerald-600" : "bg-red-500")} style={balken(0, s.db2Meta)} />
          </span>
          <span role="cell" className={cn("tabular-nums text-right font-semibold", db2Farbe(s.db2Meta))}>
            {eur(s.db2Meta)}
          </span>
        </div>
      </div>
      <p className="mt-4 text-[12px] text-slate-500">
        Shop gesamt im selben Zeitraum (blended, alle Kanäle): {int(s.shopOrdersEcht)} echte Bestellungen, {eur(s.shopUmsatzEcht)} Umsatz nach Erstattung, DB2 {eur(s.shopDb2)} nach
        Werbekosten aller Kanäle von {eur(s.shopSpendAlle)}.
      </p>
    </div>
  );
}

// ── Je Tag und Woche ───────────────────────────────────────────────────────────

export function TageTabelle({ data }: { data: Profitabilitaet }) {
  const mitAmazon = data.summe.tageMitAmazon > 0;
  const mehrereWochen = data.wochen.length > 1;
  const nurBreit = "hidden @2xl:table-cell";
  return (
    <div className="@container">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Hinweis>Zwischensumme je Kalenderwoche (Montag bis Sonntag). Stand ist der Zeitpunkt, an dem der Tag gezogen wurde.</Hinweis>
        <button type="button" className={textLink} onClick={() => csvTage(data)}>
          CSV je Tag
        </button>
      </div>
      <div className={tabelle.huelle}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={tabelle.th}>Tag</th>
              <th className={tabelle.thZahl}>Spend</th>
              <th className={cn(tabelle.thZahl, "hidden @md:table-cell")}>
                Käufe<span className={tabelle.neben}>CPA</span>
              </th>
              <th className={cn(tabelle.thZahl, nurBreit)}>
                Umsatz<span className={tabelle.neben}>nach Erstattung</span>
              </th>
              <th className={cn(tabelle.thZahl, nurBreit)}>DB1</th>
              <th className={tabelle.thZahl}>
                DB2<span className={tabelle.neben}>Marge</span>
              </th>
              {mitAmazon && <th className={cn(tabelle.thZahl, nurBreit)}>Amazon</th>}
              <th className={cn(tabelle.th, nurBreit)}>Stand</th>
            </tr>
          </thead>
          <tbody>
            {data.wochen.map((w) => (
              <Fragment key={w.kw}>
                {data.tage
                  .filter((t) => t.tag >= w.von && t.tag <= w.bis)
                  .map((t) => (
                    <TagZeile key={t.tag} t={t} mitAmazon={mitAmazon} />
                  ))}
                {mehrereWochen && <SummenZeile label={`KW ${w.kw.slice(-2)}`} s={w} mitAmazon={mitAmazon} />}
              </Fragment>
            ))}
            <SummenZeile label="Zeitraum" s={data.summe} mitAmazon={mitAmazon} gesamt />
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TagZeile({ t, mitAmazon }: { t: ProfitTag; mitAmazon: boolean }) {
  const nurBreit = "hidden @2xl:table-cell";
  if (t.fehlt) {
    return (
      <tr className={tabelle.zeile}>
        <td className={cn(tabelle.td, "whitespace-nowrap text-slate-400")}>{tagKurz(t.tag)}</td>
        <td colSpan={mitAmazon ? 7 : 6} className={cn(tabelle.td, "text-[12px] italic text-slate-400")}>
          kein Report
        </td>
      </tr>
    );
  }
  return (
    <tr className={cn(tabelle.zeile, t.intraday && "text-slate-400")}>
      <td className={cn(tabelle.td, "whitespace-nowrap")}>
        {tagKurz(t.tag)}
        {(t.intraday || t.stopLoss) && <span className={tabelle.neben}>{t.intraday ? "heute, unvollständig" : "Stop-Loss ausgelöst"}</span>}
      </td>
      <td className={tabelle.tdZahl}>{eur(t.spend)}</td>
      <td className={cn(tabelle.tdZahl, "hidden @md:table-cell")}>
        {int(t.nMeta)}
        <span className={tabelle.neben}>
          {eur(t.cpa)}
          {t.metaPurchases !== t.nMeta ? `, Meta ${int(t.metaPurchases)}` : ""}
        </span>
      </td>
      <td className={cn(tabelle.tdZahl, nurBreit)}>{eur(t.metaUmsatz)}</td>
      <td className={cn(tabelle.tdZahl, nurBreit)}>
        {eur(t.metaDb1)}
        {t.ohneEk > 0 && <span className={tabelle.neben}>EK fehlt</span>}
      </td>
      <td className={cn(tabelle.tdZahl, "font-medium")}>
        <span className={db2Farbe(t.db2Meta)}>{eur(t.db2Meta)}</span>
        <span className={tabelle.neben}>{pct(t.db2Marge)}</span>
      </td>
      {mitAmazon && <td className={cn(tabelle.tdZahl, nurBreit)}>{t.tageMitAmazon ? eur(t.amazonUmsatz) : "–"}</td>}
      <td className={cn(tabelle.td, nurBreit, "whitespace-nowrap text-[12px] text-slate-500")}>{standKurz(t.gezogen)}</td>
    </tr>
  );
}

function SummenZeile({ label, s, mitAmazon, gesamt }: { label: string; s: ProfitSumme; mitAmazon: boolean; gesamt?: boolean }) {
  const nurBreit = "hidden @2xl:table-cell";
  const z = cn(tabelle.tdZahl, "font-semibold");
  return (
    <tr className={cn("align-top", gesamt ? "border-t-2 border-slate-300" : "border-b border-slate-200 bg-slate-50/70")}>
      <td className={cn(tabelle.td, "whitespace-nowrap font-semibold text-slate-900")}>
        {label}
        <span className={tabelle.neben}>{zeitraumText(s.von, s.bis)}</span>
      </td>
      <td className={z}>{eur(s.spend)}</td>
      <td className={cn(z, "hidden @md:table-cell")}>
        {int(s.nMeta)}
        <span className={tabelle.neben}>{eur(s.cpa)}</span>
      </td>
      <td className={cn(z, nurBreit)}>{eur(s.metaUmsatz)}</td>
      <td className={cn(z, nurBreit)}>{eur(s.metaDb1)}</td>
      <td className={z}>
        <span className={s.spend > 0 ? db2Farbe(s.db2Meta) : undefined}>{eur(s.db2Meta)}</span>
        <span className={tabelle.neben}>{pct(s.db2Marge)}</span>
      </td>
      {mitAmazon && <td className={cn(z, nurBreit)}>{s.tageMitAmazon ? eur(s.amazonUmsatz) : "–"}</td>}
      <td className={cn(tabelle.td, nurBreit, "text-[12px] text-slate-500")}>{s.tageFehlend ? `${s.tageFehlend} Tag(e) fehlen` : ""}</td>
    </tr>
  );
}

// ── Kampagnen je Woche ─────────────────────────────────────────────────────────

export function KampagnenWochen({ data }: { data: Profitabilitaet }) {
  const s = data.summe;
  const zeilen = data.kampagnenWochen.filter((k) => k.rest || k.summe.spend >= 0.5 || k.summe.conversions !== 0 || Math.abs(k.summe.db2) >= 0.005);
  return (
    <div>
      <Hinweis>DB2 je Kampagne und Kalenderwoche (Montag bis Sonntag), darunter Käufe. Zeigt, ob eine Kampagne dreht oder ein Test nur in einer Woche Geld gekostet hat. Jede Spalte ergibt die Wochensumme.</Hinweis>
      <div className={cn(tabelle.huelle, "mt-3")}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={tabelle.th}>Kampagne</th>
              {data.wochen.map((w) => (
                <th key={w.kw} className={tabelle.thZahl}>
                  KW {w.kw.slice(-2)}
                  <span className={tabelle.neben}>ab {tagKurz(w.von)}</span>
                </th>
              ))}
              <th className={tabelle.thZahl}>Zeitraum</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map((k) => (
              <tr key={`${k.rest}|${k.kampagne}`} className={cn(tabelle.zeile, k.rest && "italic text-slate-500")}>
                <td className={cn(tabelle.td, "min-w-[160px] [overflow-wrap:anywhere]")}>{k.kampagne}</td>
                {data.wochen.map((w) => (
                  <WochenZelle key={w.kw} z={k.wochen[w.kw]} />
                ))}
                <WochenZelle z={k.summe} fett />
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 align-top">
              <td className={cn(tabelle.td, tabelle.summe)}>
                Meta gesamt<span className={tabelle.neben}>blended</span>
              </td>
              {data.wochen.map((w) => (
                <td key={w.kw} className={cn(tabelle.tdZahl, tabelle.summe)}>
                  {eur(w.db2Meta)}
                  <span className={tabelle.neben}>{kaeufe(w.nMeta)}</span>
                </td>
              ))}
              <td className={cn(tabelle.tdZahl, tabelle.summe)}>
                {eur(s.db2Meta)}
                <span className={tabelle.neben}>{kaeufe(s.nMeta)}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function WochenZelle({ z, fett }: { z: ProfitZelle | undefined; fett?: boolean }) {
  if (!z || (z.spend < 0.5 && z.conversions === 0 && Math.abs(z.db2) < 0.01)) return <td className={cn(tabelle.tdZahl, "text-slate-300")}>–</td>;
  return (
    <td className={cn(tabelle.tdZahl, "whitespace-nowrap", fett && "font-semibold")}>
      <span className={db2Farbe(z.db2)}>{eur(z.db2)}</span>
      <span className={tabelle.neben}>
        {kaeufe(z.conversions)}
      </span>
    </td>
  );
}

// ── Bestellungen über Meta ─────────────────────────────────────────────────────

export function Bestellungen({ data, onAbgleich }: { data: Profitabilitaet; onAbgleich: () => void }) {
  if (data.bestellungen.length === 0) return <p className="text-[13px] text-slate-500">Keine Bestellung über Meta im Zeitraum.</p>;
  const beleg = (b: Profitabilitaet["bestellungen"][number]) =>
    b.beleg === "meta" ? "Meta, Venon ohne Zuordnung" : b.beleg === "shopify" ? "Shopify-Journey" : b.beleg === "utm" ? "UTM der Bestellung" : "Venon";
  return (
    <div className="@container">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Hinweis>Der Beleg hinter jeder Conversion. Jede Shopify-Bestellung genau einmal, egal an welchem Tag.</Hinweis>
        <button type="button" className={textLink} onClick={onAbgleich}>
          Abgleich mit Metas Zahl
        </button>
      </div>
      <div className={tabelle.huelle}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={tabelle.th}>Tag, Nr.</th>
              <th className={tabelle.th}>
                Anzeige<span className={tabelle.neben}>Beleg</span>
              </th>
              <th className={cn(tabelle.th, "hidden @2xl:table-cell")}>Kunde</th>
              <th className={tabelle.thZahl}>
                Brutto<span className={tabelle.neben}>Erstattet</span>
              </th>
              <th className={tabelle.thZahl}>DB1</th>
            </tr>
          </thead>
          <tbody>
            {data.bestellungen.map((b) => (
              <tr key={`${b.tag}-${b.nr}`} className={tabelle.zeile}>
                <td className={cn(tabelle.td, "whitespace-nowrap")}>
                  {tagKurz(b.tag)}
                  <span className={tabelle.neben}>{b.nr}</span>
                </td>
                <td className={cn(tabelle.td, "[overflow-wrap:anywhere]")}>
                  {b.anzeige}
                  <span className={tabelle.neben}>{beleg(b)}</span>
                </td>
                <td className={cn(tabelle.td, "hidden @2xl:table-cell")}>{b.neu ? "Neukunde" : "Bestandskunde"}</td>
                <td className={tabelle.tdZahl}>
                  {eur(b.brutto)}
                  {b.erstattung && (
                    <span className={cn(tabelle.neben, "text-red-600")}>
                      {b.erstattung === "voll" ? "voll" : "teilweise"} {eur(b.erstattet)}
                    </span>
                  )}
                </td>
                <td className={tabelle.tdZahl}>
                  <span className={b.db1 !== null && b.db1 < 0 ? "text-red-600" : undefined}>{eur(b.db1)}</span>
                  {b.ekFehlt && <span className={tabelle.neben}>EK fehlt</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Verhalten der Meta-Besucher ────────────────────────────────────────────────

export function Besucher({ data }: { data: Profitabilitaet }) {
  const f = data.funnel;
  const s = data.summe;
  const schritte: Array<{ label: string; wert: number; rate?: number | null; rateLabel?: string; kosten?: number | null }> = [
    { label: "Impressionen", wert: f.impressions },
    { label: "Link-Klicks", wert: f.linkClicks, rate: f.ctr, rateLabel: "CTR", kosten: f.cpc },
    { label: "Seitenaufrufe", wert: f.lpv, rate: f.lpvRate, rateLabel: "je Klick", kosten: f.cpLpv },
    { label: "Warenkorb", wert: f.atc, rate: f.atcRate, rateLabel: "je Aufruf", kosten: f.cpAtc },
    { label: "Checkout", wert: f.ic, rate: f.checkoutRate, rateLabel: "je Warenkorb", kosten: f.cpCheckout },
    { label: "Kauf (gezählt)", wert: f.conversions, rate: f.kaufRateLpv, rateLabel: "je Aufruf", kosten: f.cpa },
  ];
  return (
    <div className="@container space-y-5">
      <Hinweis>Meta-Pixel, Konto gesamt über den Zeitraum. Rate ist der Anteil am Schritt davor, darunter die Kosten je Schritt. Der Kauf ist die gezählte Conversion aus Shopify, nicht Metas Zahl.</Hinweis>
      <ol className="grid grid-cols-2 gap-x-6 gap-y-4 @xl:grid-cols-3 @3xl:grid-cols-6">
        {schritte.map((x) => (
          <li key={x.label} className="min-w-0">
            <p className="text-[12px] font-medium text-slate-500">{x.label}</p>
            <p className="mt-0.5 text-[18px] font-semibold tabular-nums text-slate-900">{int(x.wert)}</p>
            {x.rate !== undefined && (
              <p className="text-[12px] tabular-nums text-slate-500">
                {pct(x.rate)} {x.rateLabel}
                {x.kosten !== undefined && x.kosten !== null && <span className="block">{eur(x.kosten)} je Schritt</span>}
              </p>
            )}
          </li>
        ))}
      </ol>
      <Hinweis>Kaufrate je Klick {pct(f.kaufRateKlick)}. Die Warenkorb-Rate je Aufruf ist die Stelle, an der die Zielseite gemessen wird.</Hinweis>

      {s.tageMitSitzungen > 0 ? (
        <div>
          <p className="mb-2 text-[13px] font-medium text-slate-900">
            Alle Besucher gegen Meta-Besucher{" "}
            <span className="font-normal text-slate-500">
              (Shopify-Sitzungen, {int(s.tageMitSitzungen)} von {int(s.tageMitReport)} Tagen)
            </span>
          </p>
          <div className={cn(tabelle.huelle, "max-w-xl")}>
            <table className={tabelle.tabelle}>
              <thead>
                <tr className={tabelle.kopf}>
                  <th className={tabelle.th}>Schritt</th>
                  <th className={tabelle.thZahl}>Sitzungen</th>
                  <th className={tabelle.thZahl}>Rate</th>
                  <th className={tabelle.thZahl}>Meta-Besucher</th>
                </tr>
              </thead>
              <tbody>
                <tr className={tabelle.zeile}>
                  <td className={tabelle.td}>Sitzungen</td>
                  <td className={tabelle.tdZahl}>{int(s.sitzungen)}</td>
                  <td className={tabelle.tdZahl} />
                  <td className={tabelle.tdZahl}>{int(f.lpv)} Aufrufe</td>
                </tr>
                <tr className={tabelle.zeile}>
                  <td className={tabelle.td}>mit Warenkorb</td>
                  <td className={tabelle.tdZahl}>{int(s.sitzungenWarenkorb)}</td>
                  <td className={tabelle.tdZahl}>{pct(s.sitzungen ? s.sitzungenWarenkorb / s.sitzungen : null)}</td>
                  <td className={tabelle.tdZahl}>{pct(f.atcRate)}</td>
                </tr>
                <tr className={tabelle.zeile}>
                  <td className={tabelle.td}>mit Checkout</td>
                  <td className={tabelle.tdZahl}>{int(s.sitzungenCheckout)}</td>
                  <td className={tabelle.tdZahl}>{pct(s.sitzungen ? s.sitzungenCheckout / s.sitzungen : null)}</td>
                  <td className={tabelle.tdZahl}>{pct(f.lpv ? f.ic / f.lpv : null)}</td>
                </tr>
                <tr className={cn(tabelle.zeile, "font-semibold")}>
                  <td className={cn(tabelle.td, "text-slate-900")}>mit Kauf</td>
                  <td className={tabelle.tdZahl}>{int(s.sitzungenKauf)}</td>
                  <td className={tabelle.tdZahl}>{pct(s.sitzungen ? s.sitzungenKauf / s.sitzungen : null)}</td>
                  <td className={tabelle.tdZahl}>{pct(f.kaufRateLpv)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[12px] text-slate-500">
            Rate je Sitzung gegen Rate je Seitenaufruf der Meta-Besucher. Sitzungen zählen mit Consent, Aufrufe über den Meta-Pixel, beide untertreiben ähnlich.
          </p>
        </div>
      ) : (
        <Hinweis>Ein Vergleich mit allen Shop-Besuchern braucht Sitzungen aus Shopify. Sobald Shopify direkt verbunden ist und Sitzungen freigibt, erscheint er hier.</Hinweis>
      )}
    </div>
  );
}

// ── Bestellwert je Kanal ───────────────────────────────────────────────────────

export function Kanaele({ data }: { data: Profitabilitaet }) {
  const s = data.summe;
  const unvollstaendig = data.kanaele.some((k) => k.kanal !== "blended" && k.kanal !== "meta-ads" && k.tageMitDaten < s.tageMitReport);
  return (
    <div className="@container">
      <Hinweis>
        Bestellwert brutto geteilt durch echte Bestellungen (ab Kleinstgrenze, jede Bestellung ganz). „Shop gesamt“ ist blended, Meta Ads die gezählten Käufe, die übrigen Kanäle nach Venons Zuordnung je
        Bestellung (letzter bezahlter Klick, 7 Tage).
      </Hinweis>
      <div className={cn(tabelle.huelle, "mt-3 max-w-2xl")}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={tabelle.th}>Kanal</th>
              <th className={tabelle.thZahl}>
                Bestellungen<span className={tabelle.neben}>Anteil</span>
              </th>
              <th className={cn(tabelle.thZahl, "hidden @xl:table-cell")}>Bestellwert</th>
              <th className={tabelle.thZahl}>AOV</th>
              <th className={tabelle.thZahl}>
                Neukunden<span className={tabelle.neben}>Anteil</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.kanaele.map((k) => (
              <tr key={k.kanal} className={cn(tabelle.zeile, k.kanal === "meta-ads" && "font-semibold", k.kanal === "blended" && "text-slate-500")}>
                <td className={tabelle.td}>
                  {k.label}
                  {k.tageMitDaten < s.tageMitReport && k.kanal !== "blended" && k.kanal !== "meta-ads" && (
                    <span className={tabelle.neben}>
                      {k.tageMitDaten} von {s.tageMitReport} Tagen
                    </span>
                  )}
                </td>
                <td className={tabelle.tdZahl}>
                  {int(k.bestellungen)}
                  <span className={tabelle.neben}>{pct(k.anteilBestellungen)}</span>
                </td>
                <td className={cn(tabelle.tdZahl, "hidden @xl:table-cell")}>{eur(k.bestellwert)}</td>
                <td className={tabelle.tdZahl}>{eur(k.aov)}</td>
                <td className={tabelle.tdZahl}>
                  {int(k.neukunden)}
                  <span className={tabelle.neben}>{pct(k.neukundenAnteil)}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unvollstaendig && (
        <p className="mt-2 text-[12px] text-slate-500">Kanäle mit weniger Tagen: ältere Tagesreports führen die Bestellungen je Kanal noch nicht. Tag im Tagesreport neu ziehen, dann ist er dabei.</p>
      )}
    </div>
  );
}

// ── So wird gerechnet ──────────────────────────────────────────────────────────

export function Rechenweg({ data }: { data: Profitabilitaet }) {
  return (
    <div className="max-w-2xl space-y-3 text-[13px] leading-relaxed text-slate-600">
      <p>
        <strong className="font-medium text-slate-900">Quelle.</strong> Jede Zeile ist ein gespeicherter Tagesreport. Diese Seite rechnet nichts neu, sie addiert. Derselbe Zeitraum liefert morgen dieselben
        Zahlen, solange kein Tag neu gezogen wurde. Der Cron zieht gestern und vorgestern, damit späte Bestellungen und Erstattungen ankommen.
      </p>
      <p>
        <strong className="font-medium text-slate-900">Käufe.</strong> Nur Shopify-Bestellungen zählen, jede genau einmal. Eine Bestellung zählt über Meta, wenn Venon sie dem letzten bezahlten Klick (7
        Tage) zuordnet oder Meta sie im Klick-Fenster meldet und der Bestellwert zu einer Shopify-Bestellung des Tages passt. Meta-Zahlen allein zählen nie.
      </p>
      <p>
        <strong className="font-medium text-slate-900">Kosten.</strong> Erstattungen zählen als Kauf, die Gewinnrechnung zieht sie ab. DB1 ist Netto nach Erstattung minus Warenkosten (Venon) minus Versand,
        Verpackung und Zahlungsgebühr (Kostenmodell der Brand). DB2 ist DB1 minus Meta-Spend. Die Ampel hängt an der DB2-Marge auf Netto.
      </p>
      {(data.breakEvenRoas !== null || data.cpaBreakEven !== null) && (
        <p>
          <strong className="font-medium text-slate-900">Grenzwerte.</strong> Aus dem jüngsten Report des Zeitraums:
          {data.breakEvenRoas !== null && <> Break-even-ROAS {num(data.breakEvenRoas)}</>}
          {data.breakEvenRoas !== null && data.cpaBreakEven !== null && ","}
          {data.cpaBreakEven !== null && <> Break-even-CPA {eur(data.cpaBreakEven)}</>}.
        </p>
      )}
    </div>
  );
}
