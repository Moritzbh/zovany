"use client";

/**
 * TAGESREPORT · Detail auf Anforderung: der ganze Shop zur Einordnung (blended), Kanäle, Shopify direkt und Amazon-Halo.
 * Nicht die Entscheidungsgrundlage, die bleibt der DB2 der Meta-Bestellungen oben.
 */

import { Hinweis, tabelle } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import type { Tagesreport, TagesreportSettings } from "@/types/tagesreport";
import { dec, eur, eur0, int, pct } from "./format";
import { journeyLabel } from "./bestellungen";
import { AmpelPunkt, Zwei } from "./teile";

function Posten({ label, wert, summe, klasse }: { label: React.ReactNode; wert: React.ReactNode; summe?: boolean; klasse?: string }) {
  return (
    <tr className={tabelle.zeile}>
      <td className={cn(tabelle.td, summe && "font-semibold text-slate-900")}>{label}</td>
      <td className={cn(tabelle.tdZahl, summe && "font-semibold", klasse)}>{wert}</td>
    </tr>
  );
}

export function ShopGesamt({ r, s }: { r: Tagesreport; s: TagesreportSettings }) {
  const ohneEk = r.ohneEk || [];
  return (
    <>
      <div className="grid gap-6 @3xl:grid-cols-2 [&>*]:min-w-0">
        <div>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Bestellungen und Deckungsbeitrag</h3>
          <table className={tabelle.tabelle}>
            <tbody>
              <Posten label="Bestellungen gesamt" wert={int(r.shopOrders)} />
              <Posten label={`davon unter ${eur0(s.kleinstbestellungBrutto)} (${s.kleinstbestellungLabel})`} wert={int(r.shopKleinst)} />
              <Posten summe label="Echte Bestellungen" wert={int(r.shopOrdersEcht)} />
              {(r.shopErstattet ?? 0) > 0 && (
                <Posten label="davon erstattet (zählen weiter)" wert={<Zwei wert={int(r.shopErstattet)} neben={`${eur(r.shopErstattetBetrag)}, Quote ${pct(r.shopErstattungsquote)}`} />} />
              )}
              {r.shopBestellwertEcht !== undefined && <Posten label="Bestellwert brutto echt" wert={eur(r.shopBestellwertEcht)} />}
              <Posten label="Umsatz nach Erstattung, echt" wert={<Zwei wert={eur(r.shopUmsatzEcht)} neben={`gesamt ${eur(r.shopUmsatz)}`} />} />
              <Posten label="AOV echt, blended" wert={eur(r.shopAovEcht)} />
              <Posten label="Neukunden" wert={int(r.shopNeukunden)} />
              <Posten label="Erstattungen (Venon)" wert={eur(r.venonRefunds)} />
              <Posten label="DB1 alle Bestellungen" wert={eur(r.shopDb1)} />
              <Posten label="Werbekosten alle Kanäle" wert={eur(r.shopSpendAlle)} />
              <Posten summe label="DB2 Shop" wert={eur(r.shopDb2)} klasse={r.shopDb2 < 0 ? "text-red-600" : undefined} />
              <Posten label="Venon zum Vergleich: CM2 und CM3" wert={<span className="text-slate-500">{eur(r.venonCm2)} und {eur(r.venonCm3)}</span>} />
            </tbody>
          </table>
          {ohneEk.length > 0 && (
            <div className="mt-2">
              <Hinweis ton="warnung">
                Einkaufspreis fehlt bei {ohneEk.length} Position{ohneEk.length === 1 ? "" : "en"}: {ohneEk.map((x) => `${x.nr} ${x.position}`).join("; ")}. DB1 und DB2 Shop sind um diese Einkaufspreise zu hoch.
              </Hinweis>
            </div>
          )}
        </div>
        <div>
          <h3 className="mb-2 text-[13px] font-semibold text-slate-900">Kanäle (letzter bezahlter Klick, 7 Tage)</h3>
          <div className={tabelle.huelle}>
            <table className={cn(tabelle.tabelle, "min-w-[380px]")}>
              <thead>
                <tr className={tabelle.kopf}>
                  <th className={tabelle.th}>Kanal</th>
                  <th className={tabelle.thZahl}>Spend</th>
                  <th className={tabelle.thZahl} title="echte Bestellungen, darunter Venons verteilte Zählung">Best.</th>
                  <th className={tabelle.thZahl} title="Bestellwert brutto, darunter AOV">Bestellwert</th>
                  <th className={tabelle.thZahl}>Neu</th>
                </tr>
              </thead>
              <tbody>
                {r.kanaele.map((k) => (
                  <tr key={k.kanal} className={cn(tabelle.zeile, k.kanal === "meta-ads" && "[&_td]:font-medium")}>
                    <td className={tabelle.td}>{k.kanal}</td>
                    <td className={tabelle.tdZahl}>{eur0(k.spend)}</td>
                    <td className={tabelle.tdZahl}>
                      <Zwei wert={k.bestellungenEcht !== undefined ? int(k.bestellungenEcht) : "–"} neben={`verteilt ${dec(k.bestellungen).replace(",00", "")}`} />
                    </td>
                    <td className={tabelle.tdZahl}>
                      <Zwei wert={k.bestellwertEcht !== undefined ? eur0(k.bestellwertEcht) : eur0(k.umsatz)} neben={k.aovEcht !== undefined ? `AOV ${eur0(k.aovEcht)}` : "verteilt"} />
                    </td>
                    <td className={tabelle.tdZahl}>{int(k.neukundenEcht ?? k.neukunden)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[12px] text-slate-500">
            Echt sind ganze Bestellungen ab der Kleinstgrenze, für Meta die gezählten Conversions. Verteilt ist Venons Kanalstatistik, dort kann eine Bestellung halb auf zwei Kanäle fallen.
          </p>
        </div>
      </div>

      {r.shopify && (
        <div>
          <h3 className="mb-1 text-[13px] font-semibold text-slate-900">Shopify direkt</h3>
          <p className="mb-3 text-[12px] text-slate-500">
            Aus der Shopify Admin API ({r.shopify.shop}). Shopify ist die Wahrheit über Käufe, Venon bleibt für Kosten und Zuordnung.
          </p>
          <div className="grid gap-6 @3xl:grid-cols-2 [&>*]:min-w-0">
            <table className={tabelle.tabelle}>
              <tbody>
                <Posten label="Bestellungen laut Shopify" wert={<Zwei wert={int(r.shopify.bestellungen)} neben={`${int(r.shopify.bestellungenEcht)} echte, ${eur(r.shopify.bestellwertEcht)}`} />} />
                <Posten
                  label="Abgleich mit Venon"
                  wert={
                    r.shopify.nurShopify.length + r.shopify.nurVenon.length === 0 ? (
                      "stimmt"
                    ) : (
                      <Zwei
                        wert={<span className="text-red-600">{r.shopify.nurShopify.length + r.shopify.nurVenon.length} Abweichung</span>}
                        neben={[r.shopify.nurShopify.length ? `nur Shopify: ${r.shopify.nurShopify.join(", ")}` : "", r.shopify.nurVenon.length ? `nur Venon: ${r.shopify.nurVenon.join(", ")}` : ""].filter(Boolean).join(" · ")}
                      />
                    )
                  }
                />
                {r.shopify.sitzungen ? (
                  <Posten
                    label="Sitzungen (alle Besucher)"
                    wert={
                      <Zwei
                        wert={int(r.shopify.sitzungen.sitzungen)}
                        neben={`Warenkorb ${int(r.shopify.sitzungen.mitWarenkorb)} (${pct(r.shopify.sitzungen.sitzungen ? r.shopify.sitzungen.mitWarenkorb / r.shopify.sitzungen.sitzungen : null)}), Checkout ${int(r.shopify.sitzungen.mitCheckout)}, Kauf ${int(r.shopify.sitzungen.mitKauf)}`}
                      />
                    }
                  />
                ) : (
                  <Posten label="Sitzungen" wert={<span className="text-slate-500">nicht verfügbar</span>} />
                )}
              </tbody>
            </table>
            <table className={tabelle.tabelle}>
              <thead>
                <tr className={tabelle.kopf}>
                  <th className={tabelle.th}>Journey-Kanal (letzter Besuch)</th>
                  <th className={tabelle.thZahl}>Echte Best.</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(r.shopify.journeyKanaele)
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, v]) => (
                    <tr key={k} className={cn(tabelle.zeile, k === "meta" && "[&_td]:font-medium")}>
                      <td className={tabelle.td}>{journeyLabel(k)}</td>
                      <td className={tabelle.tdZahl}>{int(v)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 space-y-1">
            {r.shopify.storniert.length > 0 && (
              <Hinweis>
                Storniert: {r.shopify.storniert.join(", ")}.{" "}
                {r.shopify.stornoVorVersand.length > 0
                  ? `Vor dem Versand: ${r.shopify.stornoVorVersand.join(", ")}, die Ware ist nicht verloren, im DB1 bleibt nur die Zahlungsgebühr.`
                  : "Alle nach dem Versand, die Ware gilt als verloren."}
              </Hinweis>
            )}
            {r.shopify.metaNurJourney.length > 0 && (
              <Hinweis>Meta laut Shopify-Journey: {r.shopify.metaNurJourney.join(", ")}. Weder Meta noch Venon ordnen sie zu, sie zählen als Conversion mit Beleg Shopify.</Hinweis>
            )}
            {!r.shopify.sitzungen && r.shopify.sitzungenFehler && <Hinweis>Sitzungen: {r.shopify.sitzungenFehler}.</Hinweis>}
          </div>
        </div>
      )}

      {r.amazon && (
        <div>
          <h3 className="mb-1 text-[13px] font-semibold text-slate-900">Amazon-Halo</h3>
          <table className={cn(tabelle.tabelle, "max-w-xl")}>
            <tbody>
              <Posten label="Amazon-Umsatz am Tag" wert={eur(r.amazon.umsatz)} />
              <Posten label={`Vergleich (Median, ${r.amazon.baselineTage} Tage ${r.amazon.baselineArt === "ohne_spend" ? "ohne Meta-Spend" : "alle"})`} wert={eur(r.amazon.baseline)} />
              <Posten summe label="Halo" wert={eur(r.amazon.haloUmsatz)} />
              {r.amazon.haloDb2 !== null ? (
                <>
                  <Posten label={`DB2 mit Halo (Gewinnmarge Amazon ${pct(r.amazon.gewinnMarge)})`} wert={eur(r.amazon.db2MitHalo)} />
                  <Posten label="Marge mit Halo" wert={pct(r.amazon.margeMitHalo)} />
                </>
              ) : (
                <Posten label="DB2 mit Halo" wert={<span className="text-slate-500">Gewinnspalte fehlt im Feed</span>} />
              )}
              {r.amazon.ampelMitHalo && <Posten label="Ampel mit Halo" wert={<AmpelPunkt ampel={r.amazon.ampelMitHalo} />} />}
              <Posten label="Amazon-PPC und Einheiten" wert={`${eur(r.amazon.ppc)}, ${int(r.amazon.einheiten)} Stück`} />
            </tbody>
          </table>
          <p className="mt-2 text-[12px] text-slate-500">Hinweis, keine Zuschreibung: Umsatz des Tages minus Median der Vergleichstage. Die strenge Ampel oben bleibt die Entscheidungsgrundlage.</p>
        </div>
      )}
    </>
  );
}
