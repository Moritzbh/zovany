"use client";

/**
 * SEITEN-FUNNEL · Bausteine: Balken je Schritt, Links nach PostHog, Vermerk unter der Schwelle, Hinweis-Beleg.
 *
 * Balken: ein Farbton (Teal wie der Bereich Funnel auf dem Board), Länge ist die Quote je Besuch einer Seite mit
 * Kaufknopf. Der größte Abbruch ist die eine
 * betonte Stelle: der verlorene Teil als orange Fläche plus Text, damit die Farbe nie allein trägt.
 */

import { ArrowDownRight, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { FUNNEL_SCHRITTE, FUNNEL_SCHRITT_LABEL, SCHWELLE_SITZUNGEN_JE_TAG, ohneKaufknopf, schrittWert, type FunnelZeile, type SeitenKennzahlen, type SeitenSignal } from "@/types/seiten-funnel";
import { URSACHE_LABEL, anzahl, basisText, basisVon, belegText, groessterAbbruch, prozent, quoteDavor, quoteVon } from "./daten";

export const BALKEN = "var(--wb-balken)";
export const ABBRUCH = "var(--wb-abbruch)";

/** Kurze Namen für enge Stellen (Board, Tabellenkopf) */
export const SCHRITT_KURZ: Record<(typeof FUNNEL_SCHRITTE)[number], string> = {
  besuch: "Besuch",
  kaufblock: "Kaufblock",
  kaufbereich: "Knopf im Bild",
  kaufknopf: "Knopf geklickt",
  warenkorb: "Warenkorb",
  checkout: "Checkout",
  kauf: "Kauf",
};

/** Vermerk für Zeilen und Karten, deren Einstiegsseite keinen Kaufknopf hat */
export const OHNE_KAUFKNOPF_TEXT = "kein Kaufknopf auf der Seite";

/**
 * Funnel als Balken je Schritt: Name, Balken (Quote je Besuch einer Seite mit Kaufknopf), Quote und Sitzungen.
 * Nicht gemessene Schritte bleiben leer mit „nicht gemessen“. Hat die Seite keinen Kaufknopf, stehen nur die Sitzungen da.
 */
export function FunnelBalken({ k, className, dicht = false }: { k: SeitenKennzahlen; className?: string; dicht?: boolean }) {
  const abbruch = groessterAbbruch(k);
  const ohne = ohneKaufknopf(k);
  const basis = basisText(k);
  const davor = quoteDavor(k);
  return (
    <div className={cn("min-w-0", className)}>
      <ol aria-label="Schritte von Besuch bis Kauf" className={cn("space-y-2", dicht && "space-y-1.5")}>
        {FUNNEL_SCHRITTE.map((s) => {
          const wert = s === "besuch" ? (ohne ? k.sitzungen : basisVon(k)) : schrittWert(k, s);
          const q = ohne && s === "besuch" ? 1 : quoteVon(k, s);
          const breite = q !== null ? Math.max(0, Math.min(1, q)) : 0;
          const vorQuote = ohne ? null : davor[s];
          const vorBreite = vorQuote ?? 0;
          const zumVorigen = vorQuote !== null && vorQuote > 0 && q !== null ? q / vorQuote : null;
          const betont = abbruch?.nach === s;
          const titel =
            wert === null
              ? `${FUNNEL_SCHRITT_LABEL[s]}: nicht gemessen`
              : ohne && s !== "besuch"
                ? `${FUNNEL_SCHRITT_LABEL[s]}: ${anzahl(wert)} Sitzungen, ${OHNE_KAUFKNOPF_TEXT}`
                : `${FUNNEL_SCHRITT_LABEL[s]}: ${anzahl(wert)} Sitzungen, ${prozent(q) ?? "ohne Quote"} je Besuch einer Seite mit Kaufknopf${s !== "besuch" && zumVorigen !== null ? `, ${prozent(zumVorigen)} vom Schritt davor` : ""}`;
          return (
            <li key={s} title={titel} className={cn("grid min-w-0 grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-x-3 text-sm sm:grid-cols-[7.5rem_minmax(0,1fr)_auto]")}>
              <span className="truncate text-slate-700">{SCHRITT_KURZ[s]}</span>
              <span aria-hidden className={cn("relative block h-3 overflow-hidden rounded-sm bg-slate-100", dicht && "h-2.5")}>
                {betont && vorBreite > breite && <span className="absolute inset-y-0 rounded-r-sm" style={{ left: `${breite * 100}%`, width: `${(vorBreite - breite) * 100}%`, background: ABBRUCH }} />}
                {breite > 0 && <span className="absolute inset-y-0 left-0 rounded-r-[4px]" style={{ width: `max(${breite * 100}%, 2px)`, background: BALKEN }} />}
              </span>
              {wert === null ? (
                <span className="text-right text-xs text-muted-foreground">nicht gemessen</span>
              ) : (
                <span className="text-right tabular-nums">
                  <span className="font-semibold text-slate-900">{prozent(q) ?? ""}</span>
                  <span className="ml-2 text-xs text-slate-600">{anzahl(wert)}</span>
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
            Größter Abbruch von {SCHRITT_KURZ[abbruch.von]} zu {SCHRITT_KURZ[abbruch.nach]}: <span className="font-semibold tabular-nums">{prozent(abbruch.anteil)}</span> steigen aus.
          </span>
        </p>
      )}
      {basis && <p className="mt-1.5 text-xs text-muted-foreground">{basis}</p>}
      {schrittWert(k, "kauf") === null && <p className="mt-1.5 text-xs text-muted-foreground">Käufe erscheinen, sobald das Shopify-Pixel sie meldet.</p>}
    </div>
  );
}

/** Heatmap und Aufnahmen direkt in PostHog, neuer Tab */
export function PosthogLinks({ links, was, className, brett = false }: { links: FunnelZeile["links"]; was: string; className?: string; brett?: boolean }) {
  if (!links.heatmap && !links.aufnahmen) return null;
  const klasse = brett
    ? "nodrag nopan inline-flex h-8 items-center gap-1 border border-(--wb-rand) bg-(--wb-karte) px-2 text-sm font-medium text-(--wb-tinte) hover:bg-(--wb-tinte)/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
    : "inline-flex min-h-9 items-center gap-1 rounded-md px-1.5 text-sm font-medium text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 sm:min-h-7";
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-1 gap-y-1", brett && "gap-2", className)}>
      {links.heatmap && (
        <a href={links.heatmap} target="_blank" rel="noopener noreferrer" aria-label={`Heatmap ${was} in PostHog öffnen`} className={klasse}>
          Heatmap <ExternalLink className="size-3 shrink-0" aria-hidden />
        </a>
      )}
      {links.aufnahmen && (
        <a href={links.aufnahmen} target="_blank" rel="noopener noreferrer" aria-label={`Aufnahmen ${was} in PostHog öffnen`} className={klasse}>
          Aufnahmen <ExternalLink className="size-3 shrink-0" aria-hidden />
        </a>
      )}
    </span>
  );
}

/** Vermerk unter der Mindestmenge */
export function SchwelleVermerk({ schwelle = SCHWELLE_SITZUNGEN_JE_TAG, jeTag, was, className }: { schwelle?: number; jeTag?: number | null; /** z. B. „Die Zielseite“ */ was?: string; className?: string }) {
  return (
    <p className={cn("rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900", className)}>
      <span className="font-semibold">{was ? `${was} liegt unter ${anzahl(schwelle)} Sitzungen am Tag, nicht belastbar.` : `Unter ${anzahl(schwelle)} Sitzungen am Tag, nicht belastbar.`}</span>
      {jeTag !== null && jeTag !== undefined && <span> Im Mittel {anzahl(jeTag)} am Tag.</span>}
    </p>
  );
}

/** Hinweis mit Beleg, ruhig: Ursache, Satz, Zahlen */
export function SignalText({ s, className }: { s: SeitenSignal; className?: string }) {
  return (
    <div className={cn("space-y-0.5 text-sm", className)}>
      <p className="text-slate-800">
        <span className="font-semibold">Hinweis {URSACHE_LABEL[s.ursache]}:</span> {s.text}
      </p>
      <p className="text-xs tabular-nums text-slate-600">Beleg: {belegText(s)}</p>
    </div>
  );
}
