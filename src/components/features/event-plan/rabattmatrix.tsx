"use client";

/**
 * RABATTE JE PRODUKT · zwei Achsen, Bestand und Abverkauf, aus dem Shopify-Import.
 * Die Regel (Grenzen und Prozent je Feld) gehört der Brand und ist frei änderbar; der Vorschlag nach Snocks steht
 * nur als Startwert da. Je Produkt kann man den Vorschlag überschreiben oder das Produkt aus dem Sale nehmen.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Hinweis } from "@/components/app/baukasten";
import { geldFormat, int } from "@/components/features/werkzeuge/format";
import { RABATT_FELD_LABEL, rabattFeld, type RabattFeld } from "@/lib/event-kalender-logik";
import type { BrandDaten, ProduktRabatt, RabattRegel } from "@/types/event-kalender";
import { RABATT_REGEL_VORSCHLAG } from "@/types/event-kalender";
import { Teil, ZahlFeld, alsText, zahl } from "./bausteine";

const FELD_KURZ: Record<RabattFeld, string> = { knappSchnell: "knapp, schnell", knappLangsam: "knapp, langsam", vielLangsam: "viel, langsam", vielSchnell: "Bestseller" };

export interface RabattmatrixProps {
  brand: BrandDaten;
  waehrung: string;
  regel: RabattRegel | null;
  rabatte: ProduktRabatt[];
  onRegel: (r: RabattRegel | null) => void;
  onRabatte: (r: ProduktRabatt[]) => void;
}

export function Rabattmatrix({ brand, waehrung, regel, rabatte, onRegel, onRabatte }: RabattmatrixProps) {
  const [alle, setAlle] = useState(false);
  const geld = useMemo(() => geldFormat(waehrung), [waehrung]);
  const aktiv = regel ?? RABATT_REGEL_VORSCHLAG;
  const median = brand.medianProTag;
  const jeProdukt = useMemo(() => new Map(rabatte.map((r) => [r.produktId, r])), [rabatte]);

  const zeilen = useMemo(
    () =>
      brand.produkte.map((p) => {
        const feld = rabattFeld(p, aktiv, median);
        const vorschlag = aktiv[feld];
        const hand = jeProdukt.get(p.id);
        const prozent = hand ? hand.prozent : vorschlag;
        return { p, feld, vorschlag, hand, prozent };
      }),
    [brand.produkte, aktiv, median, jeProdukt],
  );

  const sichtbar = alle ? zeilen : zeilen.slice(0, 25);

  // Rechnerischer Durchschnitt: Rabatt gewichtet mit dem Umsatz der letzten 60 Tage, nur Produkte im Sale
  const gewichtet = useMemo(() => {
    let umsatz = 0;
    let rabatt = 0;
    for (const z of zeilen) {
      if (z.prozent === null) continue;
      umsatz += z.p.umsatz60;
      rabatt += z.p.umsatz60 * z.prozent;
    }
    return umsatz > 0 ? rabatt / umsatz : null;
  }, [zeilen]);
  const jeFeld = useMemo(() => {
    const m: Record<RabattFeld, number> = { knappSchnell: 0, knappLangsam: 0, vielLangsam: 0, vielSchnell: 0 };
    for (const z of zeilen) m[z.feld]++;
    return m;
  }, [zeilen]);

  const setzeRegel = (teil: Partial<RabattRegel>) => onRegel({ ...aktiv, ...teil });
  const setzeRabatt = (produktId: string, prozent: number | null | undefined) => {
    // undefined = zurück auf den Vorschlag
    const rest = rabatte.filter((r) => r.produktId !== produktId);
    onRabatte(prozent === undefined ? rest : [...rest, { produktId, prozent, notiz: jeProdukt.get(produktId)?.notiz ?? null }]);
  };

  if (!brand.shopVerbunden || brand.produkte.length === 0) {
    return (
      <Teil titel="Rabatte je Produkt" text="Bestand und Abverkauf kommen aus dem Shopify-Import.">
        <Hinweis>
          Noch keine Produkte importiert.{" "}
          <Link href="/brand#verbindungen" className="font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900">
            Shopify verbinden und importieren
          </Link>
        </Hinweis>
      </Teil>
    );
  }

  return (
    <Teil
      titel="Rabatte je Produkt"
      text="Zwei Achsen: Reichweite des Bestands und Abverkauf der letzten 60 Tage. Die Prozentwerte je Feld sind eure Regel, der Startwert folgt der Snocks-Matrix. Jedes Produkt lässt sich einzeln überschreiben."
      aktionen={
        regel ? (
          <button type="button" onClick={() => onRegel(null)} className="text-[12px] font-medium text-slate-600 underline-offset-4 hover:underline">
            Regel auf Vorschlag zurück
          </button>
        ) : undefined
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        <ZahlFeld id="rr-reich" label="Viel Bestand ab" einheit="Tagen" wert={alsText(aktiv.reichweiteGrenzeTage)} onChange={(s) => setzeRegel({ reichweiteGrenzeTage: Math.max(1, Math.round(zahl(s) ?? 1)) })} />
        <label htmlFor="rr-schnell" className="flex min-w-0 flex-col gap-1 text-[12px] text-slate-600">
          <span className="truncate">Schnell ab</span>
          <span className="flex items-center gap-1.5">
            <input
              id="rr-schnell"
              inputMode="decimal"
              placeholder={median !== null ? alsText(Math.round(median * 100) / 100) : "0"}
              value={aktiv.schnellAbProTag === null ? "" : alsText(aktiv.schnellAbProTag)}
              onChange={(e) => setzeRegel({ schnellAbProTag: e.target.value.trim() ? zahl(e.target.value) : null })}
              className="h-9 w-16 rounded-md border border-slate-200 bg-white px-2 text-right text-[13px] tabular-nums text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
            />
            <span className="shrink-0 text-slate-500">Stück am Tag</span>
          </span>
        </label>
        {(["knappSchnell", "knappLangsam", "vielLangsam", "vielSchnell"] as RabattFeld[]).map((f) => (
          <ZahlFeld key={f} id={`rr-${f}`} label={RABATT_FELD_LABEL[f]} einheit="%" wert={alsText(aktiv[f])} onChange={(s) => setzeRegel({ [f]: Math.min(100, Math.max(0, Math.round(zahl(s) ?? 0))) } as Partial<RabattRegel>)} />
        ))}
      </div>
      <Hinweis>
        Leer bei „Schnell ab“ heißt Median der verkaufenden Produkte{median !== null ? ` (${alsText(Math.round(median * 100) / 100)} Stück am Tag)` : ""}. Verteilung: {jeFeld.knappSchnell} knapp und schnell, {jeFeld.knappLangsam} knapp und langsam, {jeFeld.vielLangsam} viel und langsam, {jeFeld.vielSchnell} Bestseller.
        {gewichtet !== null && <> Rechnerischer Rabatt auf dem Umsatzmix der letzten 60 Tage: {gewichtet.toFixed(1).replace(".", ",")} %.</>}
      </Hinweis>

      <div className="@container mt-4">
        <table className="w-full text-[13px]">
          <thead className="border-b border-slate-200 text-left text-[12px] text-slate-500">
            <tr>
              <th className="py-2 pr-3 font-medium">Produkt</th>
              <th className="hidden py-2 pr-3 text-right font-medium @2xl:table-cell">Bestand</th>
              <th className="hidden py-2 pr-3 text-right font-medium @2xl:table-cell">Stück am Tag</th>
              <th className="hidden py-2 pr-3 text-right font-medium @3xl:table-cell">Reichweite</th>
              <th className="hidden py-2 pr-3 font-medium @xl:table-cell">Feld</th>
              <th className="py-2 pr-3 text-right font-medium">Rabatt</th>
            </tr>
          </thead>
          <tbody>
            {sichtbar.map(({ p, feld, vorschlag, hand, prozent }) => {
              const aus = prozent === null;
              return (
                <tr key={p.id} className={cn("border-b border-slate-100 align-middle", aus && "text-slate-400")}>
                  <td className="w-full max-w-0 py-2 pr-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      {p.bild ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.bild} alt="" className="h-8 w-8 shrink-0 rounded-md border border-slate-100 object-cover" />
                      ) : (
                        <span className="h-8 w-8 shrink-0 rounded-md border border-dashed border-slate-200" aria-hidden />
                      )}
                      <div className="min-w-0">
                        <p className={cn("truncate font-medium", aus ? "text-slate-400" : "text-slate-900")}>{p.titel}</p>
                        <p className="truncate text-[11px] text-slate-500 @xl:hidden">
                          {FELD_KURZ[feld]}
                          {p.bestand !== null ? `, ${int(p.bestand)} auf Lager` : ""}
                        </p>
                        <p className="hidden truncate text-[11px] text-slate-500 @xl:block">
                          {geld(p.umsatz60)} in 60 Tagen{p.preisMin !== null ? `, ab ${geld(p.preisMin)}` : ""}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="hidden py-2 pr-3 text-right tabular-nums @2xl:table-cell">{p.bestand === null ? "·" : int(p.bestand)}</td>
                  <td className="hidden py-2 pr-3 text-right tabular-nums @2xl:table-cell">{p.proTag > 0 ? p.proTag.toFixed(p.proTag < 1 ? 2 : 1).replace(".", ",") : "0"}</td>
                  <td className="hidden py-2 pr-3 text-right tabular-nums @3xl:table-cell">{p.reichweiteTage === null ? "·" : `${int(Math.round(p.reichweiteTage))} T.`}</td>
                  <td className="hidden py-2 pr-3 text-[12px] text-slate-600 @xl:table-cell">{FELD_KURZ[feld]}</td>
                  <td className="py-2 pr-0 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <input
                        aria-label={`Rabatt für ${p.titel} in Prozent`}
                        inputMode="numeric"
                        disabled={aus}
                        placeholder={String(vorschlag)}
                        value={hand && hand.prozent !== null ? String(hand.prozent) : ""}
                        onChange={(e) => {
                          const t = e.target.value.trim();
                          if (!t) return setzeRabatt(p.id, undefined);
                          const n = Math.round(Number(t));
                          if (Number.isFinite(n) && n >= 0 && n <= 100) setzeRabatt(p.id, n);
                        }}
                        className={cn(
                          "h-9 w-14 rounded-md border border-slate-200 bg-white px-2 text-right text-[13px] tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
                          hand && hand.prozent !== null ? "text-slate-900" : "text-slate-500 placeholder:text-slate-500",
                          aus && "bg-slate-50 text-slate-300",
                        )}
                      />
                      <span className="w-3 text-slate-500">%</span>
                      <button
                        type="button"
                        onClick={() => setzeRabatt(p.id, aus ? undefined : null)}
                        className={cn("h-9 rounded-md px-2 text-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300", aus ? "font-medium text-slate-700 underline underline-offset-4" : "text-slate-500 hover:text-slate-900")}
                      >
                        {aus ? "rein" : "raus"}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {zeilen.length > 25 && (
          <button type="button" onClick={() => setAlle((a) => !a)} className="mt-3 text-[13px] font-medium text-slate-700 underline-offset-4 hover:underline">
            {alle ? "Nur die ersten 25 zeigen" : `Alle ${zeilen.length} Produkte zeigen`}
          </button>
        )}
      </div>
    </Teil>
  );
}
