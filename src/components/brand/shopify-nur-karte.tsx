"use client";

/**
 * SHOPIFY DIREKT · Shopify-Seite eines Tages im Tagesreport, solange Venon nicht verbunden ist.
 * Bestellungen, Erstattungen, Storno, Versand und Herkunft je Bestellung aus der Shopify Admin API.
 */

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ShopifyTag {
  tag: string;
  shop: string;
  bestellungen: number;
  bestellwert: number;
  erstattet: number;
  storniert: number;
  stornoVorVersand: number;
  neukunden: number;
  kanaele: Record<string, number>;
  sitzungen: { sitzungen: number; mitWarenkorb: number; mitCheckout: number; mitKauf: number } | null;
  sitzungenFehler: string | null;
  liste: Array<{ nr: string; zeit: string; brutto: number; erstattet: number; storniertAm: string | null; stornoVorVersand: boolean; versandstatus: string | null; finanzstatus: string | null; neukunde: boolean | null; kanalJourney: string; utm: { source: string | null; campaign: string | null; content: string | null; landing: string | null } | null; artikel: string }>;
}

const fmtEur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const JOURNEY: Record<string, string> = { meta: "Meta", google: "Google Ads", email: "E-Mail", direct: "Direkt", organic: "Suche organisch", andere: "Andere", unbekannt: "Unbekannt" };

/** Shopify-Seite eines Tages, wenn Venon (noch) nicht verbunden ist: Bestellungen direkt aus Shopify. */
export function ShopifyNurKarte({ clientId, date }: { clientId: string; date: string }) {
  const [daten, setDaten] = useState<ShopifyTag | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laden, setLaden] = useState(false);
  useEffect(() => {
    setLaden(true);
    setFehler(null);
    fetch(`/api/clients/${clientId}/shopify/orders?date=${date}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Shopify konnte nicht gelesen werden");
        setDaten(d);
      })
      .catch((e) => setFehler(e instanceof Error ? e.message : "Fehler"))
      .finally(() => setLaden(false));
  }, [clientId, date]);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Shopify direkt · {date}</CardTitle>
        <CardDescription>
          Bestellungen, Erstattungen, Storno, Versand und Herkunft je Bestellung aus der Shopify Admin API. Mit Venon kommen Kosten, Deckungsbeitrag und die Zuordnung je Anzeige dazu.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {laden && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Lese Shopify …</p>}
        {fehler && <p className="text-sm text-red-600">{fehler}</p>}
        {daten && !laden && (
          <>
            <div className="grid gap-3 md:grid-cols-4">
              {[
                ["Bestellungen", String(daten.bestellungen)],
                ["Bestellwert", fmtEur.format(daten.bestellwert)],
                ["Erstattet", fmtEur.format(daten.erstattet)],
                ["Storniert", `${daten.storniert}${daten.stornoVorVersand ? ` (${daten.stornoVorVersand} vor Versand)` : ""}`],
              ].map(([l, v]) => (
                <div key={l} className="rounded-xl border bg-card p-4">
                  <div className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{l}</div>
                  <div className="text-2xl font-bold tabular-nums tracking-tight">{v}</div>
                </div>
              ))}
            </div>
            {Object.keys(daten.kanaele).length > 0 && (
              <p className="text-sm">
                <strong>Herkunft (letzter Besuch laut Shopify):</strong>{" "}
                {Object.entries(daten.kanaele).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${JOURNEY[k] ?? k} ${v}`).join(" · ")}
              </p>
            )}
            {daten.sitzungen ? (
              <p className="text-sm"><strong>Sitzungen:</strong> {daten.sitzungen.sitzungen} · mit Warenkorb {daten.sitzungen.mitWarenkorb} · Checkout {daten.sitzungen.mitCheckout} · Kauf {daten.sitzungen.mitKauf}</p>
            ) : (
              <p className="text-xs text-muted-foreground">Sitzungen: nicht verfügbar{daten.sitzungenFehler ? ` (${daten.sitzungenFehler})` : ""}.</p>
            )}
            {daten.liste.length === 0 ? (
              <p className="text-sm text-muted-foreground">Keine Bestellungen an diesem Tag.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm tabular-nums [&_th]:bg-muted/60 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground [&_td]:border-t [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">
                  <thead><tr><th>Nr.</th><th>Uhrzeit</th><th className="text-right">Brutto</th><th>Erstattet</th><th>Status</th><th>Herkunft</th><th>Neukunde</th><th>Inhalt</th></tr></thead>
                  <tbody>
                    {daten.liste.map((o) => (
                      <tr key={o.nr}>
                        <td className="font-medium">{o.nr}</td>
                        <td>{new Date(o.zeit).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}</td>
                        <td className="text-right">{fmtEur.format(o.brutto)}</td>
                        <td>{o.erstattet ? fmtEur.format(o.erstattet) : ""}</td>
                        <td className="whitespace-nowrap text-xs">{o.storniertAm ? (o.stornoVorVersand ? "storniert vor Versand" : "storniert") : (o.versandstatus || "").toLowerCase()}</td>
                        <td className="text-xs">{JOURNEY[o.kanalJourney] ?? o.kanalJourney}{o.utm?.content ? ` · ${o.utm.content}` : o.utm?.campaign ? ` · ${o.utm.campaign}` : ""}</td>
                        <td>{o.neukunde === null ? "unbekannt" : o.neukunde ? "ja" : "nein"}</td>
                        <td className="min-w-[200px]">{o.artikel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
