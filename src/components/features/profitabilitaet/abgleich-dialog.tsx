"use client";

/** Detail auf Anforderung: warum die gezählten Käufe von Metas eigener Zahl abweichen, Bestellung für Bestellung. */

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Profitabilitaet } from "@/types/profitabilitaet";
import { eur, int, tagKurz } from "./format";

type Gruppe = { key: string; titel: string; inMeta: boolean; erklaerung: string; farbe: string };

const GRUPPEN: Gruppe[] = [
  {
    key: "klick",
    titel: "Als Klick gebucht, Meta und Venon einig",
    inMeta: true,
    erklaerung: "Meta bucht den Kauf im Fenster 7-Day-Click, Venon ordnet denselben Klick zu. Steht in Metas Zahl.",
    farbe: "border-emerald-500",
  },
  {
    key: "meta_ohne_venon",
    titel: "Als Klick gebucht, Venon ohne Zuordnung",
    inMeta: true,
    erklaerung: "Meta bucht den Kauf, Venon sieht keinen Klick (meist Kauf ohne Consent). Beleg: der Bestellwert aus Metas Meldung passt genau zu dieser Shopify-Bestellung. Steht in Metas Zahl.",
    farbe: "border-emerald-500",
  },
  {
    key: "view",
    titel: "Nur als View gebucht",
    inMeta: false,
    erklaerung: "Meta hat den Kauf gesehen, ordnet ihn aber einer Impression zu (1-Day-View). Die Kampagne zählt View nicht, deshalb fehlt er in Metas Zahl. Venon ordnet den letzten bezahlten Klick zu.",
    farbe: "border-amber-500",
  },
  {
    key: "nur_shop",
    titel: "Bei Meta nicht gemeldet",
    inMeta: false,
    erklaerung: "Meta meldet nichts. Venon ordnet die Bestellung über den letzten bezahlten Klick (7 Tage) einer Anzeige zu. Bezahlt und geliefert wurde trotzdem.",
    farbe: "border-amber-500",
  },
  {
    key: "shopify_journey",
    titel: "Meta laut Shopify-Journey",
    inMeta: false,
    erklaerung: "Weder Meta noch Venon ordnen die Bestellung zu. Shopify selbst nennt als letzten Besuch Meta (UTM oder Referrer facebook/instagram). Beleg direkt aus Shopify, fehlt in Metas Zahl.",
    farbe: "border-violet-500",
  },
  {
    key: "bestell_utm",
    titel: "Meta laut UTM der Bestellung",
    inMeta: false,
    erklaerung: "Weder Meta noch Venon ordnen die Bestellung zu, sie trägt aber die UTM einer bezahlten Meta-Anzeige (Notiz-Attribut der Shopify-Bestellung, gelesen über Shopify oder Klaviyo). Fehlt in Metas Zahl.",
    farbe: "border-teal-500",
  },
  {
    key: "ohne",
    titel: "Ohne Einstufung",
    inMeta: false,
    erklaerung: "Älterer Report ohne Einstufung bei Meta. Zuordnung über Venon.",
    farbe: "border-slate-400",
  },
];

export function AbgleichDialog({ open, onOpenChange, data }: { open: boolean; onOpenChange: (v: boolean) => void; data: Profitabilitaet }) {
  const a = data.abgleich;
  const gruppen = GRUPPEN.map((g) => ({
    ...g,
    zeilen: data.bestellungen.filter((b) => (g.key === "ohne" ? !b.zuordnung : b.zuordnung === g.key)),
  })).filter((g) => g.zeilen.length > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto p-0 sm:max-w-3xl">
        <div className="space-y-6 p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-lg">
              Warum {int(a.gezaehlt)} Käufe und nicht {int(a.metaMeldet)}
            </DialogTitle>
            <DialogDescription>Gezählt werden Shopify-Bestellungen, jede genau einmal. Metas Zahl ist die Selbstauskunft der Plattform und zählt nirgends mit.</DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-start gap-x-3 gap-y-1 text-[13px]">
            <Rechnung label="Meta zeigt" wert={int(a.metaMeldet)} sub={`${int(a.klick)} Klick beide Seiten${a.metaOhneVenon ? `, ${int(a.metaOhneVenon)} Klick ohne Venon` : ""}`} />
            <span aria-hidden className="pt-5 text-xl text-slate-400">+</span>
            <Rechnung
              label="Fehlt bei Meta"
              wert={int(a.fehltBeiMeta)}
              sub={`${int(a.view)} nur View, ${int(a.nurShop)} nicht gemeldet${a.shopifyJourney ? `, ${int(a.shopifyJourney)} Shopify-Journey` : ""}${a.bestellUtm ? `, ${int(a.bestellUtm)} UTM der Bestellung` : ""}`}
            />
            <span aria-hidden className="pt-5 text-xl text-slate-400">=</span>
            <Rechnung label="Gezählt (Shopify)" wert={int(a.gezaehlt)} sub="jede Bestellung genau einmal" haupt />
          </div>
          {a.offen > 0 && <p className="text-xs text-slate-500">Dazu meldet Meta {int(a.offen)} Kauf/Käufe, die keine Shopify-Bestellung belegt. Nicht gezählt.</p>}

          {gruppen.map((g) => (
            <section key={g.key} className={cn("border-l-2 pl-4", g.farbe)}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <h3 className="text-sm font-semibold text-slate-900">
                  {g.titel} <span className="font-normal text-slate-500">({g.zeilen.length})</span>
                </h3>
                <span className="text-[12px] text-slate-500">{g.inMeta ? "in Metas Zahl" : "fehlt bei Meta"}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">{g.erklaerung}</p>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full table-fixed text-[13px] tabular-nums">
                  <colgroup>
                    <col className="w-[88px]" />
                    <col className="w-[96px]" />
                    <col className="w-[92px]" />
                    <col />
                    <col className="w-[190px]" />
                  </colgroup>
                  <thead>
                    <tr className="text-[12px] text-slate-500">
                      <th className="pb-1 text-left font-medium">Tag</th>
                      <th className="pb-1 text-left font-medium">Nr.</th>
                      <th className="pb-1 text-right font-medium">Brutto</th>
                      <th className="pb-1 pl-4 text-left font-medium">Anzeige</th>
                      <th className="pb-1 pl-4 text-left font-medium">Beleg</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.zeilen.map((b) => (
                      <tr key={`${b.tag}-${b.nr}`} className="border-t border-slate-100">
                        <td className="whitespace-nowrap py-1.5">{tagKurz(b.tag)}</td>
                        <td className="whitespace-nowrap py-1.5">
                          {b.nr}
                          {b.erstattung && <span className="ml-1 text-[11px] text-red-600">erstattet</span>}
                        </td>
                        <td className="whitespace-nowrap py-1.5 text-right">{eur(b.brutto)}</td>
                        <td className="truncate py-1.5 pl-4" title={b.anzeige}>
                          {b.anzeige}
                        </td>
                        <td className="whitespace-nowrap py-1.5 pl-4 text-xs text-slate-500">
                          {b.beleg === "meta" ? "Meta-Meldung, Bestellwert" : b.beleg === "shopify" ? "Shopify-Journey" : b.beleg === "utm" ? "UTM der Bestellung" : "Venon, letzter bezahlter Klick"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}

          <p className="text-xs leading-relaxed text-slate-500">
            Metas Zahl ist eher zu klein als zu groß: Käufe ohne Consent und Käufe, die Meta nur als View sieht, fehlen dort. Hier zählt jede Shopify-Bestellung genau einmal, doppelt zählen kann nichts.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Rechnung({ label, wert, sub, haupt }: { label: string; wert: string; sub?: string; haupt?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] font-medium text-slate-500">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", haupt ? "text-slate-900" : "text-slate-700")}>{wert}</p>
      {sub && <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
}
