"use client";

/**
 * TAGESREPORT · Detail auf Anforderung: wie der DB2 zustande kommt (Rechenweg), Metas Selbstauskunft gegen den Shop,
 * und was an den Zahlen hängt (Kostenmodell, Zeitzone, Zuordnung).
 */

import { tabelle } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import { DB2_MARGE_GRENZEN, type Tagesreport, type TagesreportSettings } from "@/types/tagesreport";
import { dec, eur, int, pct } from "./format";
import { holdRate } from "@/lib/creative-metriken";

function Posten({ label, wert, summe, klasse }: { label: React.ReactNode; wert: string; summe?: boolean; klasse?: string }) {
  return (
    <tr className={cn(tabelle.zeile, summe && "border-slate-200")}>
      <td className={cn(tabelle.td, summe && "font-semibold text-slate-900")}>{label}</td>
      <td className={cn(tabelle.tdZahl, summe && "font-semibold", klasse)}>{wert}</td>
    </tr>
  );
}

/** Rechenweg vom Bestellwert zum DB2 der Meta-Bestellungen. */
export function Rechenweg({ r }: { r: Tagesreport }) {
  const nErst = (r.nMetaErstattetVoll ?? 0) + (r.nMetaTeilerstattet ?? 0);
  const erstText = [r.nMetaErstattetVoll ? `${r.nMetaErstattetVoll} voll` : "", r.nMetaTeilerstattet ? `${r.nMetaTeilerstattet} teilweise` : ""].filter(Boolean).join(", ");
  const metaEk = (r.ohneEk || []).filter((x) => x.meta);
  return (
    <div>
      <h3 className="mb-2 text-[13px] font-semibold text-slate-900">So rechnet sich der DB2</h3>
      <table className={tabelle.tabelle}>
        <tbody>
          {r.metaBestellwert !== undefined && (
            <>
              <Posten label={`Bestellwert brutto (${r.nMeta} Conversions)`} wert={eur(r.metaBestellwert)} />
              <Posten label={`Erstattungen (${erstText || "keine"})`} wert={eur(-(r.metaErstattetBetrag ?? 0) || 0)} />
            </>
          )}
          <Posten summe label="Umsatz brutto nach Erstattung" wert={eur(r.metaUmsatz)} />
          {r.metaNetto !== undefined && (
            <>
              <Posten label="MwSt." wert={eur(-(r.metaUmsatz - r.metaNetto) || 0)} />
              <Posten summe label="Netto nach Erstattung" wert={eur(r.metaNetto)} />
            </>
          )}
          <Posten
            label={`Wareneinsatz${metaEk.length > 0 ? `, ${metaEk.length} Position${metaEk.length === 1 ? "" : "en"} ohne Einkaufspreis mit 0` : ""}`}
            wert={eur(-r.metaCogs)}
            klasse={metaEk.length > 0 ? "text-amber-700" : undefined}
          />
          <Posten label={`Versand, Verpackung, Zahlungsgebühr (${r.metaArtikel} Artikel)`} wert={eur(-r.metaBetriebskosten)} />
          <Posten summe label="DB1" wert={eur(r.metaDb1)} />
          <Posten label="Meta-Spend" wert={eur(-r.spend)} />
          <Posten summe label="DB2" wert={eur(r.db2Meta)} klasse={r.db2Meta < 0 ? "text-red-600" : "text-emerald-700"} />
          {r.db2Marge !== undefined && <Posten label="DB2-Marge (DB2 geteilt durch Netto nach Erstattung)" wert={pct(r.db2Marge)} />}
        </tbody>
      </table>
      <p className="mt-2 text-[12px] text-slate-500">
        Die Ware erstatteter Bestellungen bleibt im Wareneinsatz, solange Venon nichts zurückbucht. Erstattungen zählen am Bestelltag, Stand beim Ziehen.
        {nErst > 0 && ` Erstattet: ${erstText}, zusammen ${eur(r.metaErstattetBetrag)} (${pct(r.metaErstattungsquote)} des Bestellwerts).`}
      </p>
    </div>
  );
}

function Zeile({ label, meta, shop, stark }: { label: string; meta: string; shop: string; stark?: boolean }) {
  return (
    <tr className={tabelle.zeile}>
      <td className={cn(tabelle.td, stark && "font-semibold text-slate-900")}>{label}</td>
      <td className={cn(tabelle.tdZahl, stark && "font-semibold")}>{meta}</td>
      <td className={cn(tabelle.tdZahl, stark && "font-semibold")}>{shop}</td>
    </tr>
  );
}

/** Metas Selbstauskunft gegen den Shop. */
export function MetaGegenShop({ r }: { r: Tagesreport }) {
  const nErst = (r.nMetaErstattetVoll ?? 0) + (r.nMetaTeilerstattet ?? 0);
  return (
    <div>
      <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Meta sagt, der Shop sagt</h3>
      <table className={tabelle.tabelle}>
        <thead>
          <tr className={tabelle.kopf}>
            <th className={tabelle.th}></th>
            <th className={tabelle.thZahl}>Meta</th>
            <th className={tabelle.thZahl}>Shop</th>
          </tr>
        </thead>
        <tbody>
          <Zeile label="Käufe als Klick gebucht" meta={int(r.metaPurchasesKlick ?? r.metaPurchases)} shop={r.zuordnungKlick !== undefined ? int(r.zuordnungKlick) : "–"} />
          <Zeile label="Käufe nur als View gebucht" meta={int(r.metaPurchasesView ?? 0)} shop={r.zuordnungView !== undefined ? int(r.zuordnungView) : "–"} />
          <Zeile label="Käufe, die Meta nicht meldet" meta="0" shop={r.zuordnungNurShop !== undefined ? int(r.zuordnungNurShop) : "–"} />
          {(r.zuordnungMetaOhneVenon ?? 0) > 0 && <Zeile label="Klick laut Meta, Venon ohne Zuordnung" meta="" shop={int(r.zuordnungMetaOhneVenon)} />}
          {(r.zuordnungUtm ?? 0) > 0 && <Zeile label="nur über die UTM der Bestellung" meta="0" shop={int(r.zuordnungUtm)} />}
          <Zeile stark label="Summe" meta={int((r.metaPurchasesKlick ?? r.metaPurchases) + (r.metaPurchasesView ?? 0))} shop={int(r.nMeta)} />
          <Zeile label="Umsatz (Bestellwert)" meta={eur(r.metaPurchaseValue)} shop={eur(r.metaBestellwert ?? r.metaUmsatz)} />
          {nErst > 0 && <Zeile label="Umsatz nach Erstattung" meta="" shop={eur(r.metaUmsatz)} />}
          <Zeile label="ROAS (Shop: nach Erstattung)" meta={dec(r.metaRoasSelbst)} shop={dec(r.roasEcht)} />
          <Zeile label="Match Meta zu Shop (Ziel 85 bis 115 %)" meta={pct(r.match)} shop="" />
        </tbody>
      </table>
      <p className="mt-2 text-[12px] text-slate-500">
        Funnel laut Meta: {int(r.linkClicks)} Link-Klicks, {int(r.viewContent ?? 0)} Content-Aufrufe, {int(r.lpv)} Landingpage-Views, {int(r.atc)} Warenkorb,{" "}
        {int(r.ic)} Checkout, {int(r.metaPurchases)} Käufe. {int(r.reach ?? 0)} erreichte Personen bei Frequenz {dec(r.frequency)}
        {(r.video3s ?? 0) > 0 && `, Hook ${pct(r.hookRate)} und Hold ${pct(holdRate(r.thruplays ?? 0, r.video3s ?? 0))} über die Video-Anzeigen`}.
      </p>
    </div>
  );
}

/** Was an den Zahlen hängt: Vertrauen, Zuordnung, Kostenmodell, Erstattungen, Einkaufspreis, Zeitzone. */
export function Annahmen({ s }: { s: TagesreportSettings }) {
  const punkte: [string, React.ReactNode][] = [
    ["Vertrauen", "Spend, Klicks, Bestellungen, Umsatz und Wareneinsatz sind belastbar. Metas Käufe und ROAS sind Selbstauskunft, Shopify-Sitzungen und Konversionsrate hängen am Consent."],
    ["Zuordnung", "Je Bestellung aus Venon (letzter bezahlter Klick, 7 Tage). Wer ohne Consent kauft, fehlt hier bei Meta. Die Meta-Zahl ist eher zu klein als zu groß."],
    [
      "Kostenmodell",
      <>
        Versand {eur(s.versandJeBestellung)}, Verpackung {eur(s.pickpackJePaket)} je Paket plus {eur(s.pickpackJeArtikel)} je Artikel, Zahlungsgebühr {pct(s.gebuehrSatz)} plus {eur(s.gebuehrFix)}. Venon führt Versand mit 0, deshalb liegt Venons CM2 über dem DB1 hier.
      </>,
    ],
    [
      "Erstattungen",
      <>
        Zählen weiter als Conversion und im Media-CPA, die Gewinnrechnung zieht sie ab. Die Ampel hängt an der DB2-Marge (skalieren ab {pct(DB2_MARGE_GRENZEN.skalieren)}, halten ab {pct(DB2_MARGE_GRENZEN.halten)}, beobachten ab {pct(DB2_MARGE_GRENZEN.beobachten)}), daraus sind die CPA-Grenzen abgeleitet: skalieren unter {eur(s.cpaSkalieren)}, halten bis {eur(s.cpaHalten)}, Break-even {eur(s.cpaBreakEven)}.
      </>,
    ],
    ["Einkaufspreis", "Positionen ohne Einkaufspreis rechnet Venon mit 0. Der Report markiert sie, DB1 und DB2 sind dann zu hoch."],
    ["Zeitzone", "Meta rechnet in Europe/Berlin, Venon-Zeitstempel weichen je Endpunkt um bis zu zwei Stunden ab. Bestellungen kurz nach Mitternacht können in den Nachbartag rutschen."],
  ];
  return (
    <dl className="grid gap-x-6 gap-y-3 text-[13px] sm:grid-cols-[140px_1fr]">
      {punkte.map(([t, text]) => (
        <div key={t} className="contents">
          <dt className="font-medium text-slate-900">{t}</dt>
          <dd className="text-slate-600">{text}</dd>
        </div>
      ))}
    </dl>
  );
}
