"use client";

/**
 * TAGESREPORT VIEW · Meta Ads gegen den Shop, ein Tag plus Verlauf.
 * Wird im Agentur-Dashboard und im Kundenportal benutzt (gleiche Daten, gleiche Darstellung).
 *
 * Frage der Seite: Haben wir an diesem Tag mit Meta Geld verdient, und welche Kampagne trägt?
 * Aufbau nach APP-STRUKTUR-DOKTRIN Teil B, Aussehen nach dem Prototyp „Design nach Funktion“ (Daten-Fläche):
 *   1. Antwort: DB2 Meta als große Hauptzahl, daneben Spend, Conversions, Media-CPA (mit Skala), ROAS echt; Ampel und Urteilssatz darunter
 *   2. Aufschlüsselung: Verlauf der letzten Tage (Klick wählt den Tag); Kampagne, darunter Anzeigengruppe, darunter Anzeige
 *   3. Detail auf Anforderung (aufklappbar): Anzeigen im Vergleich, Bestellungen, Rechenweg, Shop gesamt, Annahmen
 */

import { ChevronLeft, ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { Abschnitt, Hinweis } from "@/components/app/baukasten";
import { DatenAntwort, type NebenZahl } from "@/components/flaeche/daten-antwort";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AMPEL_LABEL, DB2_MARGE_GRENZEN, type Ampel, type Tagesreport, type TagesreportVerlaufZeile } from "@/types/tagesreport";
import { AnzeigenDetail } from "./tagesreport/anzeigen-detail";
import { Bestellungen, bestellungenText } from "./tagesreport/bestellungen";
import { dec, eur, eur0, int, pct, setzeWaehrung, shift, tagKurz, tagLabel, uhrzeit } from "./tagesreport/format";
import { KampagnenBaum } from "./tagesreport/kampagnen-baum";
import { Annahmen, MetaGegenShop, Rechenweg } from "./tagesreport/rechnung";
import { ShopGesamt } from "./tagesreport/shop-gesamt";
import { AmpelPunkt, CpaSkala, Klappbar } from "./tagesreport/teile";
import { Verlauf } from "./tagesreport/verlauf";

// Weiter exportiert, andere Seiten (Profitabilität, Testrunden, Angle-Bilanz) nutzen sie
export { eur, tagLabel };

// ── Bausteine, die andere Seiten importieren (Aussehen unverändert) ─────────────

const AMPEL_CLASS: Record<Ampel, string> = {
  skalieren: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  halten: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  beobachten: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30",
  ueber_break_even: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  kein_kauf: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30",
  ohne_spend: "bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-500/20",
};

const AMPEL_DOT: Record<Ampel, string> = {
  skalieren: "bg-emerald-500",
  halten: "bg-amber-500",
  beobachten: "bg-orange-500",
  ueber_break_even: "bg-red-500",
  kein_kauf: "bg-slate-400",
  ohne_spend: "bg-slate-300",
};

export function AmpelBadge({ ampel, className }: { ampel: Ampel; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium", AMPEL_CLASS[ampel], className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", AMPEL_DOT[ampel])} />
      {AMPEL_LABEL[ampel]}
    </span>
  );
}

export function Kachel({ label, value, sub, tone, action }: { label: string; value: string; sub?: string; tone?: "primary" | "good" | "bad"; action?: React.ReactNode }) {
  return (
    <div
      className={cn(
        "flex min-h-[96px] flex-col gap-1 rounded-xl border p-4",
        tone === "primary" && "border-transparent bg-foreground text-background",
        tone === "good" && "border-emerald-500/30 bg-emerald-500/5",
        tone === "bad" && "border-red-500/30 bg-red-500/5",
        !tone && "bg-card"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className={cn("text-[11px] font-semibold uppercase tracking-[0.1em]", tone === "primary" ? "text-background/70" : "text-muted-foreground")}>{label}</div>
        {action && <div className="-mr-1.5 -mt-1.5 shrink-0">{action}</div>}
      </div>
      <div className="text-2xl font-bold tabular-nums tracking-tight">{value}</div>
      {sub && <div className={cn("text-xs", tone === "primary" ? "text-background/70" : "text-muted-foreground")}>{sub}</div>}
    </div>
  );
}

export function Tabelle({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-lg border", className)}>
      <table className="w-full text-sm tabular-nums [&_th]:bg-muted/60 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-muted-foreground [&_td]:border-t [&_td]:px-3 [&_td]:py-2 [&_td]:align-top">
        {children}
      </table>
    </div>
  );
}

// ── Hauptkomponente ──────────────────────────────────────────────────────────

export interface TagesreportViewProps {
  report: Tagesreport | null;
  verlauf: TagesreportVerlaufZeile[];
  warnings?: string[];
  loading?: boolean;
  error?: string | null;
  date: string;
  heute: string;
  onDateChange: (tag: string) => void;
  /** Live neu ziehen. Im Agentur-Dashboard sitzt der Knopf im Seitenkopf, dann hier weglassen */
  onRefresh?: () => void;
  refreshing?: boolean;
  /** Wird links neben der Datumsleiste gerendert */
  toolbarLeft?: React.ReactNode;
}

/** Der Satz zur Ampel: was die Marge heißt. */
function urteil(r: Tagesreport): string {
  if (r.ampel === "ohne_spend") return "Kein Meta-Spend an diesem Tag.";
  if (r.ampel === "kein_kauf") return `${eur(r.spend)} Spend ohne eine Bestellung über Meta.`;
  return `DB2-Marge ${pct(r.db2Marge)}. Skalieren ab ${pct(DB2_MARGE_GRENZEN.skalieren)}, halten ab ${pct(DB2_MARGE_GRENZEN.halten)}, beobachten ab ${pct(DB2_MARGE_GRENZEN.beobachten)}.`;
}

function Datumsleiste(p: TagesreportViewProps) {
  const gestern = shift(p.heute, -1);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {p.toolbarLeft}
        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => p.onDateChange(shift(p.date, -1))}
            aria-label="Vortag"
            className="grid size-9 place-items-center rounded-l-lg text-slate-500 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          <span className="min-w-0 px-2 text-center text-[13px] font-medium text-slate-900 sm:min-w-[196px] sm:text-[14px]" aria-live="polite">
            {tagLabel(p.date)}
          </span>
          <button
            type="button"
            onClick={() => p.onDateChange(shift(p.date, 1))}
            disabled={p.date >= p.heute}
            aria-label="Folgetag"
            className="grid size-9 place-items-center rounded-r-lg text-slate-500 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 disabled:pointer-events-none disabled:opacity-30"
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
        <div role="group" aria-label="Schnellwahl" className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
          {[
            { tag: gestern, label: "Gestern" },
            { tag: p.heute, label: "Heute, live" },
          ].map((w) => (
            <button
              key={w.label}
              type="button"
              aria-pressed={p.date === w.tag}
              onClick={() => p.onDateChange(w.tag)}
              className={cn(
                "h-8 rounded-md px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400",
                p.date === w.tag ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              )}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>
      {p.onRefresh && (
        <Button variant="outline" size="sm" onClick={p.onRefresh} disabled={p.refreshing || p.loading}>
          {p.refreshing ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
          Neu ziehen
        </Button>
      )}
    </div>
  );
}

export function TagesreportView(p: TagesreportViewProps) {
  const r = p.report;
  const s = r?.settings;
  setzeWaehrung(s?.waehrung);

  return (
    <div className="space-y-8">
      <Datumsleiste {...p} />

      {(p.error || (p.warnings?.length ?? 0) > 0) && (
        <div className="space-y-1.5">
          {p.error && <Hinweis ton="fehler">{p.error}</Hinweis>}
          {(p.warnings || []).map((w) => (
            <Hinweis key={w} ton="warnung">{w}</Hinweis>
          ))}
        </div>
      )}

      {p.loading && !r && (
        <div className="flex items-center gap-2 py-16 text-[13px] text-slate-500" role="status">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Zahlen werden aus Meta und dem Shop gezogen …
        </div>
      )}

      {!p.loading && !r && !p.error && (
        <p className="py-10 text-[13px] text-slate-500">Für {tagLabel(p.date)} liegt noch kein Report vor.</p>
      )}

      {r && s && <Inhalt r={r} p={p} />}
    </div>
  );
}

function Inhalt({ r, p }: { r: Tagesreport; p: TagesreportViewProps }) {
  const s = r.settings;
  const nVoll = r.nMetaErstattetVoll ?? 0;
  const nTeil = r.nMetaTeilerstattet ?? 0;
  const nErst = nVoll + nTeil;
  const metaEk = (r.ohneEk || []).filter((x) => x.meta);

  // Vortag aus dem Verlauf, nur wenn dort ein Report steht
  const vortag = p.verlauf.find((z) => z.tag === shift(r.tag, -1));
  const diff = vortag ? r.db2Meta - vortag.db2Meta : null;
  const imPlus = r.kampagnen.filter((k) => (k.db2 ?? 0) > 0).length;
  const grenzen = { skalieren: s.cpaSkalieren, halten: s.cpaHalten, breakEven: s.cpaBreakEven };

  const neben: NebenZahl[] = [
    { label: "Meta-Spend", wert: eur(r.spend), zusatz: s.stopLossSpend === null || s.stopLossSpend === undefined ? "kein Stop-Loss gesetzt" : `Stop-Loss ab ${eur0(s.stopLossSpend)} ohne Kauf` },
    { label: "Conversions über Meta", wert: int(r.nMeta), zusatz: `AOV ${eur0(r.aovMeta)}, Meta meldet ${int(r.metaPurchases)}` },
    {
      label: "Media-CPA",
      wert: r.cpa === null ? (r.spend > 0 ? "kein Kauf" : "–") : eur(r.cpa),
      zusatz: (
        <>
          <CpaSkala cpa={r.cpa} grenzen={grenzen} className="my-1 w-full max-w-[120px]" />
          {s.cpaBreakEven === null || s.cpaBreakEven === undefined ? "Break-even-CPA nicht gesetzt" : `Break-even ${eur0(s.cpaBreakEven)}`}
        </>
      ),
    },
    { label: "ROAS echt", wert: dec(r.roasEcht), zusatz: `Meta sagt ${dec(r.metaRoasSelbst)}${s.breakEvenRoas === null || s.breakEvenRoas === undefined ? "" : `, Break-even ${dec(s.breakEvenRoas)}`}` },
  ];

  const quelle = r.quelle === "shopify" ? "Shopify direkt" : "Venon";

  return (
    <>
      {/* 1 · Antwort */}
      <div className="space-y-4">
        <DatenAntwort
          ariaLabel="Ergebnis des Tages"
          gedimmt={p.loading}
          label={`DB2 Meta, ${tagKurz(r.tag)}${r.intraday ? ", Zwischenstand" : ""}`}
          wert={eur(r.db2Meta)}
          ton={r.db2Meta > 0 ? "gut" : r.db2Meta < 0 && r.spend > 0 ? "schlecht" : "neutral"}
          satz={
            <>
              {r.db2Marge !== null && r.db2Marge !== undefined && (
                <>
                  Marge <span className="tabular-nums">{pct(r.db2Marge)}</span>
                  {metaEk.length > 0 && <span className="text-amber-700">, Einkaufspreis fehlt</span>}.{" "}
                </>
              )}
              {diff !== null && (
                <>
                  <span className="tabular-nums">{diff > 0 ? "+" : ""}{eur0(diff)}</span> zum Vortag.{" "}
                </>
              )}
              {r.kampagnen.length > 0 && `${imPlus} von ${r.kampagnen.length} ${r.kampagnen.length === 1 ? "Kampagne" : "Kampagnen"} im Plus.`}
            </>
          }
          neben={neben}
        />
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <AmpelPunkt ampel={r.ampel} className="text-[13px]" />
          <span className="text-[13px] text-slate-600">{urteil(r)}</span>
        </p>
        <div className="space-y-1.5">
          {r.stopLoss && <Hinweis ton="fehler">Stop-Loss ausgelöst: {eur(r.spend)} Spend ohne eine Meta-Bestellung. Regel: Tag stoppen.</Hinweis>}
          {r.nMeta > 0 && r.nMeta < 5 && (
            <Hinweis ton="warnung">
              Kleiner Nenner: {r.nMeta} Conversion{r.nMeta === 1 ? "" : "s"}. CPA, AOV und Marge eines einzelnen Tages sagen wenig, die Summe im Verlauf zählt.
            </Hinweis>
          )}
          {metaEk.length > 0 && (
            <Hinweis ton="warnung">
              Einkaufspreis fehlt: {metaEk.map((x) => `${x.nr} ${x.position}`).join("; ")}. Venon rechnet die Position mit 0, der DB2 ist um diesen Einkaufspreis zu hoch. In Venon pflegen, dann neu ziehen.
            </Hinweis>
          )}
          {nErst > 0 && (
            <Hinweis>
              Erstattet: {r.metaListe.filter((o) => o.erstattung).map((o) => `${o.nr} ${o.erstattung === "voll" ? "voll" : "teilweise"} (${eur(o.erstattet)})`).join(", ")}. Zählt als Conversion und im CPA, der DB2 zieht die Erstattung ab.
            </Hinweis>
          )}
          {r.nMetaAktiv !== r.nMeta && (
            <Hinweis>
              Nur aktive Anzeigen: {r.nMetaAktiv} Conversion{r.nMetaAktiv === 1 ? "" : "s"}, Media-CPA {eur(r.cpaAktiv)}. Der Rest hängt an pausierten Anzeigen (Klick bis 7 Tage alt).
            </Hinweis>
          )}
          {r.amazon && (
            <Hinweis>
              Amazon-Halo: {eur(r.amazon.haloUmsatz)} Umsatz über dem Vergleich{r.amazon.ampelMitHalo ? `, Ampel mit Halo: ${AMPEL_LABEL[r.amazon.ampelMitHalo]}` : ""}. Einzelheiten unter Shop gesamt.
            </Hinweis>
          )}
          <Hinweis>
            Quelle: Spend und Klicks aus Meta, Bestellungen und Kosten aus {quelle}, Zuordnung letzter bezahlter Klick innerhalb von 7 Tagen. Stand {uhrzeit(r.gezogen)} Uhr
            {r.intraday ? ", der Tag läuft noch." : "."}
          </Hinweis>
        </div>
      </div>

      {/* 2 · Aufschlüsselung */}
      {p.verlauf.length > 0 && (
        <Abschnitt titel={`Die letzten ${p.verlauf.length} Tage`} text="DB2 der Meta-Bestellungen je Tag. Einen Tag anklicken öffnet ihn.">
          <Verlauf verlauf={p.verlauf} date={p.date} onDateChange={p.onDateChange} />
        </Abschnitt>
      )}

      <KampagnenBaum r={r} />

      {/* 3 · Detail auf Anforderung, ruhig und zugeklappt */}
      <div>
        <Klappbar titel="Anzeigen im Vergleich" text="Auslieferung, Creative, Funnel und Seite je Anzeige.">
          <AnzeigenDetail r={r} />
        </Klappbar>
        <Klappbar titel="Bestellungen über Meta" text={bestellungenText(r)}>
          <Bestellungen r={r} />
        </Klappbar>
        <Klappbar titel="Rechnung und Abgleich" text="Vom Bestellwert zum DB2, und was Meta gegen den Shop meldet.">
          <div className="grid gap-8 @3xl:grid-cols-2 [&>*]:min-w-0">
            <Rechenweg r={r} />
            <MetaGegenShop r={r} />
          </div>
        </Klappbar>
        <Klappbar titel="Shop gesamt" text={`${int(r.shopOrdersEcht)} echte Bestellungen, ${eur0(r.shopUmsatzEcht)} Umsatz, DB2 Shop ${eur0(r.shopDb2)}. Blended, zur Einordnung.`}>
          <ShopGesamt r={r} s={s} />
        </Klappbar>
        <Klappbar titel="Was an diesen Zahlen hängt" text="Vertrauen, Zuordnung, Kostenmodell, Erstattungen, Zeitzone.">
          <Annahmen s={s} />
        </Klappbar>
      </div>
    </>
  );
}
