"use client";

/**
 * SEITEN-ANALYSE · „Was passiert im Checkout?“
 *
 * Schritte im Shopify-Checkout bis zum Kauf als Balken, Anteil am geöffneten Checkout. Der größte Abbruch zwischen
 * zwei gemeldeten Schritten ist orange betont und steht als Satz darunter. Nie gemeldete Schritte bleiben leer.
 */

import { ArrowDownRight } from "lucide-react";
import { CHECKOUT_SCHRITT_LABEL, type CheckoutBlock } from "@/types/seiten-analyse";
import { anzahl, prozent } from "../../kampagnen-board/seiten-funnel/daten";
import { ABBRUCH, BALKEN } from "../../kampagnen-board/seiten-funnel/teile";
import { geld } from "../../kampagnen-board/format";
import { Block, BlockLeer } from "../teile";
import type { FragenKontext } from "./spalten";

interface Abbruch {
  von: number;
  nach: number;
  anteil: number;
}

/** Größter Abbruch zwischen zwei gemeldeten Schritten, auch über einen nie gemeldeten hinweg */
function groessterAbbruch(schritte: CheckoutBlock["schritte"]): Abbruch | null {
  let best: Abbruch | null = null;
  let letzter: number | null = null;
  schritte.forEach((s, i) => {
    if (s.checkouts === null) return;
    if (letzter !== null) {
      const vor = schritte[letzter].checkouts as number;
      if (vor > 0) {
        const anteil = 1 - s.checkouts / vor;
        if (anteil > 0 && (!best || anteil > best.anteil)) best = { von: letzter, nach: i, anteil };
      }
    }
    letzter = i;
  });
  return best;
}

export function FrageCheckout({ d }: FragenKontext) {
  const c = d.checkout;
  const erster = c.schritte.find((s) => s.checkouts !== null)?.checkouts ?? null;
  const abbruch = groessterAbbruch(c.schritte) as Abbruch | null;
  const leer = !c.gemessen || erster === null || erster === 0;

  return (
    <Block titel="Schritte im Checkout" beschreibung="Checkouts, die den Schritt gemeldet haben, als Anteil am geöffneten Checkout." quelle={c.quelle}>
      {leer ? (
        <BlockLeer>
          {c.gemessen
            ? "Im Ausschnitt wurde kein Checkout geöffnet."
            : "Der Checkout wird nicht gemessen. Dafür braucht der Shop das Custom Pixel in Shopify, das die Schritte an PostHog meldet."}
        </BlockLeer>
      ) : (
        <div className="grid gap-x-10 gap-y-6 rounded-xl border bg-white p-4 sm:p-5 @3xl:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="min-w-0">
            <ol aria-label="Schritte im Checkout bis zum Kauf" className="space-y-2">
              {c.schritte.map((s, i) => {
                const breite = s.checkouts !== null && erster ? Math.min(1, s.checkouts / erster) : 0;
                const vor = abbruch && abbruch.nach === i ? c.schritte[abbruch.von].checkouts : null;
                const vorBreite = vor !== null && erster ? Math.min(1, vor / erster) : 0;
                return (
                  <li key={s.id} title={s.checkouts === null ? `${CHECKOUT_SCHRITT_LABEL[s.id]}: nicht gemessen` : `${CHECKOUT_SCHRITT_LABEL[s.id]}: ${anzahl(s.checkouts)} Checkouts`} className="grid min-w-0 grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-x-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
                    <span className="truncate text-slate-700">{CHECKOUT_SCHRITT_LABEL[s.id]}</span>
                    <span aria-hidden className="relative block h-3 overflow-hidden rounded-sm bg-slate-100">
                      {vorBreite > breite && <span className="absolute inset-y-0 rounded-r-sm" style={{ left: `${breite * 100}%`, width: `${(vorBreite - breite) * 100}%`, background: ABBRUCH }} />}
                      {breite > 0 && <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `max(${breite * 100}%, 2px)`, background: BALKEN }} />}
                    </span>
                    {s.checkouts === null ? (
                      <span className="text-right text-xs text-slate-600">nicht gemessen</span>
                    ) : (
                      <span className="text-right tabular-nums">
                        <span className="font-semibold text-slate-900">{prozent(s.anteil ?? (erster ? s.checkouts / erster : null)) ?? ""}</span>
                        <span className="ml-2 text-xs text-slate-600">{anzahl(s.checkouts)}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            {abbruch && (
              <p className="mt-3 flex items-start gap-1.5 text-sm text-slate-800">
                <ArrowDownRight className="mt-0.5 size-4 shrink-0 text-orange-700" aria-hidden />
                <span>
                  <span className="mr-1.5 inline-block size-2.5 translate-y-[-1px] rounded-[2px] align-middle" style={{ background: ABBRUCH }} aria-hidden />
                  Größter Abbruch von {CHECKOUT_SCHRITT_LABEL[c.schritte[abbruch.von].id]} zu {CHECKOUT_SCHRITT_LABEL[c.schritte[abbruch.nach].id]}: <span className="font-semibold tabular-nums">{prozent(abbruch.anteil)}</span> steigen aus.
                </span>
              </p>
            )}
            {erster < 30 && <p className="mt-2 text-xs text-slate-600">Bei {anzahl(erster)} Checkouts zeigen die Anteile nur die Richtung.</p>}
          </div>

          <dl className="grid grid-cols-2 content-start gap-x-5 gap-y-3 @3xl:grid-cols-1 @3xl:border-l @3xl:pl-8">
            <Wert label="Käufe" wert={anzahl(c.kaeufe)} />
            <Wert label="Umsatz laut Pixel" wert={c.umsatz ? geld(c.umsatz.betrag, c.umsatz.waehrung) : null} zusatz="Nur zur Einordnung, harte Zahlen im Tagesreport." />
            <Wert label="Einer Sitzung zugeordnet" wert={prozent(c.zugeordnet)} zusatz="Checkouts, die über die Kennung im Warenkorb zu einer Sitzung passen." />
          </dl>
        </div>
      )}
    </Block>
  );
}

function Wert({ label, wert, zusatz }: { label: string; wert: string | null; zusatz?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-600">{label}</dt>
      <dd>
        <span title={wert ? undefined : "nicht gemessen"} className={wert ? "block text-lg font-semibold tabular-nums text-slate-900" : "block text-sm text-slate-600"}>
          {wert ?? "nicht gemessen"}
        </span>
        {zusatz && <span className="block text-xs text-slate-600">{zusatz}</span>}
      </dd>
    </div>
  );
}
