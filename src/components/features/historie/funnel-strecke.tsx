"use client";

/**
 * HISTORIE · Funnel einer Anzeige als Bildstrecke: Anzeige, Zielseite, Warenkorb, Checkout, Kauf.
 *
 * Jede Stufe steht als kleiner Handy-Bildschirm da, darunter der Wert, den Meta meldet (Link-Klicks, Landingpage-Aufrufe,
 * Warenkorb, Checkout, Käufe). Am Pfeil der Anteil der Vorstufe, darunter der Abbruch. Hat eine Stufe mehr Ereignisse
 * als die davor, ist die Vorstufe bei Meta lückenhaft erfasst: dann keine Quote und kein Abbruch.
 *
 * Bilder: die Anzeige ist Metas Vorschaubild, die Zielseite ein gespeicherter Screenshot aus dem Kampagnen-Board, sonst
 * eine Skizze mit Host, Pfad und Seitentyp. Warenkorb, Checkout und Kauf sind immer Skizzen (diese Seiten werden nie
 * aufgerufen, ein Aufruf legt im Shop einen Warenkorb an). Skizzen sind gestrichelt und tragen das Wort „Skizze“.
 */

import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { HistorieAnzeige, HistorieSeitenBild } from "@/types/historie";

const zahl = (v: number, stellen = 0) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: stellen, maximumFractionDigits: stellen }).format(v);

/** Host und Pfad einer Zielseite, ohne www und Tracking-Parameter; `view` bleibt, weil er die Seite bestimmt. */
export function zielPfad(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    const view = u.searchParams.get("view");
    const pfad = u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "");
    return decodeURIComponent(u.hostname.replace(/^www\./, "") + pfad + (view ? `?view=${view}` : ""));
  } catch {
    return url;
  }
}

/** Seitentyp nur aus dem Pfad gelesen (Shopify-Muster), nichts geraten. */
export function seitenTyp(url: string | null): string {
  if (!url) return "Zielseite unbekannt";
  let pfad = "/";
  try {
    pfad = new URL(url).pathname.toLowerCase();
  } catch {
    return "Seite";
  }
  if (/\/products\//.test(pfad)) return "Produktseite";
  if (/^\/collections\/[^/]+\/?$/.test(pfad) || pfad === "/collections") return "Kollektion";
  if (/^\/pages\//.test(pfad)) return "Landingpage";
  if (/^\/blogs\//.test(pfad)) return "Blogartikel";
  if (pfad === "/" || pfad === "") return "Startseite";
  return "Seite";
}

type StufenArt = "anzeige" | "ziel" | "warenkorb" | "checkout" | "kauf";

interface Stufe {
  art: StufenArt;
  titel: string;
  wert: number;
  einheit: string;
  notiz?: string;
}

function wertAus(a: HistorieAnzeige, label: string, ersatz: number): number {
  return a.funnel.find((s) => s.label === label)?.wert ?? ersatz;
}

function stufenAus(a: HistorieAnzeige): Stufe[] {
  const w = a.werte;
  const kaeufe = wertAus(a, "Käufe", w.kaeufe);
  return [
    { art: "anzeige", titel: "Anzeige", wert: wertAus(a, "Link-Klicks", w.linkKlicks), einheit: "Link-Klicks", notiz: `aus ${zahl(wertAus(a, "Impressionen", w.impressionen))} Impressionen` },
    { art: "ziel", titel: seitenTyp(a.zielUrl), wert: wertAus(a, "Landingpage", w.landingpageAufrufe), einheit: "Landingpage-Aufrufe" },
    { art: "warenkorb", titel: "Warenkorb", wert: wertAus(a, "Warenkorb", w.warenkorb), einheit: "in den Warenkorb" },
    { art: "checkout", titel: "Checkout", wert: wertAus(a, "Checkout", w.checkout), einheit: "Checkout begonnen" },
    { art: "kauf", titel: "Kauf", wert: kaeufe, einheit: kaeufe === 1 ? "Kauf" : "Käufe" },
  ];
}

/** Hat Meta irgendwo mehr Ereignisse gezählt als in der Stufe davor? */
export function streckeLueckenhaft(a: HistorieAnzeige): boolean {
  const s = stufenAus(a);
  return s.some((x, i) => i > 0 && x.wert > s[i - 1].wert);
}

export function FunnelStrecke({
  a,
  groesse,
  bild,
}: {
  a: HistorieAnzeige;
  /** gross: Seitenpanel, mit Bild der Anzeige; klein: Karte in der Liste, die Anzeige steht schon darüber */
  groesse: "gross" | "klein";
  bild?: HistorieSeitenBild;
}) {
  const stufen = stufenAus(a);
  const gross = groesse === "gross";
  return (
    <div className={cn("@container relative", !gross && "overflow-x-auto overscroll-x-contain pb-2")} tabIndex={gross ? undefined : 0} aria-label={gross ? undefined : `Funnel von ${a.name}, seitlich scrollbar`}>
      <ol
        className={cn(
          "m-0 flex list-none p-0",
          gross ? "flex-col @2xl:w-max @2xl:flex-row @2xl:items-start" : "w-max items-start",
        )}
        aria-label={`Funnel von ${a.name}`}
      >
        {stufen.map((s, i) => (
          <StufeUndPfeil key={s.art} s={s} vor={i > 0 ? stufen[i - 1] : null} a={a} gross={gross} bild={bild} />
        ))}
      </ol>
    </div>
  );
}

function StufeUndPfeil({ s, vor, a, gross, bild }: { s: Stufe; vor: Stufe | null; a: HistorieAnzeige; gross: boolean; bild?: HistorieSeitenBild }) {
  // Kompakt: die Anzeige steht als Bild über der Strecke, hier nur ihre Zahl
  const nurZahl = !gross && s.art === "anzeige";
  return (
    <>
      {vor && <Pfeil vor={vor.wert} wert={s.wert} gross={gross} />}
      <li
        className={cn(
          "shrink-0 gap-y-px",
          gross
            ? "grid grid-cols-[88px_minmax(0,1fr)] grid-rows-[auto_auto_auto_auto_1fr] content-start items-start gap-x-4 @2xl:flex @2xl:w-[112px] @2xl:flex-col @2xl:gap-x-0"
            : cn("flex flex-col", nurZahl ? "w-[76px] pt-[84px]" : "w-[104px]"),
        )}
      >
        {!nurZahl && (
          <div className={cn("@container w-full", gross ? "row-span-5 @2xl:mb-2" : "mb-2")}>
            <Bildschirm art={s.art} a={a} bild={bild} />
          </div>
        )}
        <span className={cn("truncate text-[11px] text-slate-500", gross && "pt-6 @2xl:pt-0")}>{s.titel}</span>
        <b className={cn("zahl font-semibold text-slate-900", gross ? "text-[17px]" : "text-[14px]")}>{zahl(s.wert)}</b>
        <span className="text-[10.5px] leading-tight text-slate-500">{s.einheit}</span>
        {gross && s.notiz && <span className="text-[10.5px] leading-tight text-slate-500">{s.notiz}</span>}
      </li>
    </>
  );
}

function Pfeil({ vor, wert, gross }: { vor: number; wert: number; gross: boolean }) {
  const lueckenhaft = wert > vor;
  const quote = !lueckenhaft && vor > 0 ? (wert / vor) * 100 : null;
  const label = lueckenhaft ? "Vorstufe lückenhaft" : quote === null ? "keine Quote, Vorstufe 0" : `${zahl(quote, quote < 10 ? 1 : 0)} % der Vorstufe, Abbruch ${zahl(vor - wert)}`;
  return (
    <li
      aria-label={label}
      className={cn(
        "flex shrink-0 items-center text-center text-slate-500",
        gross
          ? "flex-row gap-3 py-2 pl-7 @2xl:w-[72px] @2xl:flex-col @2xl:gap-1 @2xl:pl-0 @2xl:pt-[100px]"
          : "w-[56px] flex-col gap-1 pt-[80px]",
      )}
    >
      {lueckenhaft ? (
        <span className="text-[10.5px] leading-tight text-amber-700">Vorstufe lückenhaft</span>
      ) : quote === null ? (
        <span className="text-[10.5px] leading-tight text-slate-400">keine Quote</span>
      ) : (
        <span className="zahl whitespace-nowrap text-[12.5px] font-semibold text-slate-900">{zahl(quote, quote < 10 ? 1 : 0)} %</span>
      )}
      <ArrowRight className={cn("h-3.5 w-8 shrink-0 text-slate-400", gross && "rotate-90 @2xl:rotate-0")} strokeWidth={1.5} aria-hidden />
      {quote !== null && (
        <span className="zahl whitespace-nowrap text-[11px] text-slate-500">
          <span className={cn("font-sans", !gross && "sr-only")}>Abbruch </span>
          {zahl(vor - wert)}
        </span>
      )}
    </li>
  );
}

// ── Bildschirme ──────────────────────────────────────────────────────────────

const RAHMEN = "@container relative flex aspect-[9/17] w-full flex-col overflow-hidden rounded-[8cqw] text-left";

function Bildschirm({ art, a, bild }: { art: StufenArt; a: HistorieAnzeige; bild?: HistorieSeitenBild }) {
  if (art === "anzeige") return <AnzeigeBildschirm a={a} />;
  if (art === "ziel" && bild) return <ScreenshotBildschirm bild={bild} a={a} />;
  return <Skizze art={art} a={a} />;
}

function AnzeigeBildschirm({ a }: { a: HistorieAnzeige }) {
  const [kaputt, setKaputt] = useState(false);
  return (
    <div className={cn(RAHMEN, "bg-white shadow-sm ring-1 ring-slate-300")}>
      <div className="flex items-center gap-[3cqw] px-[5cqw] pt-[5cqw] pb-[3cqw]">
        <span className="size-[9cqw] shrink-0 rounded-full bg-slate-300" aria-hidden />
        <span className="flex min-w-0 flex-col gap-[2cqw]">
          <i className="block h-[2.6cqw] w-[30cqw] rounded-full bg-slate-300" />
          <i className="block h-[2.2cqw] w-[20cqw] rounded-full bg-slate-200" />
        </span>
      </div>
      {a.vorschauBild && !kaputt ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={a.vorschauBild} alt={`Anzeige ${a.name}`} loading="lazy" onError={() => setKaputt(true)} className="aspect-[4/5] w-full shrink-0 bg-slate-200 object-cover" />
      ) : (
        <span className="flex aspect-[4/5] w-full shrink-0 items-center justify-center bg-slate-200 text-[7cqw] text-slate-500">Kein Bild</span>
      )}
      <div className="mt-auto flex items-center justify-between gap-[2cqw] bg-slate-100 px-[5cqw] py-[4cqw]">
        <i className="block h-[2.4cqw] w-[26cqw] rounded-full bg-slate-300" />
        <span className="truncate rounded-[2cqw] bg-slate-200 px-[3cqw] py-[2cqw] text-[5.5cqw] font-semibold text-slate-800">{a.cta ?? "Mehr dazu"}</span>
      </div>
    </div>
  );
}

function ScreenshotBildschirm({ bild, a }: { bild: HistorieSeitenBild; a: HistorieAnzeige }) {
  const [kaputt, setKaputt] = useState(false);
  if (kaputt) return <Skizze art="ziel" a={a} />;
  return (
    <a
      href={a.zielUrl ?? bild.url}
      target="_blank"
      rel="noopener noreferrer"
      title={`${zielPfad(a.zielUrl)} öffnen`}
      className={cn(RAHMEN, "bg-white shadow-sm ring-1 ring-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900")}
    >
      <PfadLeiste pfad={zielPfad(a.zielUrl)} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bild.url} alt={`Screenshot von ${zielPfad(a.zielUrl)}`} loading="lazy" onError={() => setKaputt(true)} className="min-h-0 w-full flex-1 object-cover object-top" />
    </a>
  );
}

function PfadLeiste({ pfad }: { pfad: string | null }) {
  return (
    <div className="flex shrink-0 items-center gap-[2.5cqw] bg-slate-100 px-[5cqw] pt-[5cqw] pb-[3cqw]" title={pfad ?? undefined}>
      <i className="size-[4cqw] shrink-0 rounded-[1cqw] border-[0.9cqw] border-slate-400" aria-hidden />
      <span className="truncate font-mono text-[5.2cqw] leading-tight text-slate-600">{pfad ?? "keine Zielseite"}</span>
    </div>
  );
}

const Linie = ({ kurz }: { kurz?: boolean }) => <i className={cn("block h-[2.6cqw] shrink-0 rounded-full bg-slate-200", kurz && "w-[62%]")} />;
const Feld = () => <i className="block h-[8.5cqw] shrink-0 rounded-[2cqw] border-[0.6cqw] border-slate-300" />;
const Knopf = ({ text }: { text: string }) => (
  <span className="mt-auto shrink-0 rounded-[3cqw] bg-slate-300 px-[2cqw] py-[3.6cqw] text-center text-[5.2cqw] font-semibold leading-none text-slate-700">{text}</span>
);

/** Ruhige Skizze einer Seite, gestrichelt und beschriftet, damit sie nie als Screenshot gelesen wird. */
function Skizze({ art, a }: { art: StufenArt; a: HistorieAnzeige }) {
  let host = "";
  try {
    host = a.zielUrl ? new URL(a.zielUrl).hostname.replace(/^www\./, "") : "";
  } catch {
    host = "";
  }
  const pfad = art === "ziel" ? zielPfad(a.zielUrl) : art === "warenkorb" ? `${host}/cart` : art === "checkout" ? `${host}/checkouts` : `${host}/thank-you`;
  return (
    <div className={cn(RAHMEN, "border border-dashed border-slate-400 bg-slate-50")} role="img" aria-label={`Skizze: ${art === "ziel" ? seitenTyp(a.zielUrl) : art}, ${pfad}`}>
      <PfadLeiste pfad={pfad} />
      <div className="flex min-h-0 flex-1 flex-col gap-[3.4cqw] overflow-hidden p-[5.5cqw] pb-[14cqw]">
        {art === "ziel" && (
          <>
            <b className="text-[7cqw] font-semibold leading-tight text-slate-700">{seitenTyp(a.zielUrl)}</b>
            <span className="block aspect-[16/10] shrink-0 rounded-[3cqw] bg-slate-200" />
            <Linie />
            <Linie />
            <Linie kurz />
            <Knopf text={a.cta ?? "Weiter"} />
          </>
        )}
        {art === "warenkorb" && (
          <>
            <b className="text-[7cqw] font-semibold text-slate-700">Warenkorb</b>
            <span className="grid shrink-0 grid-cols-[18cqw_minmax(0,1fr)] items-center gap-[3cqw] border-b-[0.6cqw] border-slate-200 py-[2cqw]">
              <span className="block aspect-square rounded-[2.4cqw] bg-slate-200" />
              <span className="flex flex-col gap-[2cqw]">
                <Linie />
                <Linie kurz />
              </span>
            </span>
            <Linie kurz />
            <Knopf text="Zur Kasse" />
          </>
        )}
        {art === "checkout" && (
          <>
            <b className="text-[7cqw] font-semibold text-slate-700">Kasse</b>
            <Feld />
            <Feld />
            <Feld />
            <Knopf text="Jetzt kaufen" />
          </>
        )}
        {art === "kauf" && (
          <div className="flex flex-col items-center gap-[3.4cqw] pt-[10cqw] text-center">
            <span className="grid size-[24cqw] place-items-center rounded-full border-[1.2cqw] border-slate-400 text-slate-500" aria-hidden>
              <Check className="size-[13cqw]" strokeWidth={2.5} />
            </span>
            <b className="text-[6.4cqw] font-semibold leading-tight text-slate-700">Danke für deine Bestellung</b>
            <Linie />
            <Linie kurz />
          </div>
        )}
      </div>
      <span className="absolute bottom-[4cqw] left-1/2 -translate-x-1/2 rounded-full bg-slate-200 px-[3.5cqw] py-[1cqw] text-[5cqw] font-medium uppercase tracking-wide text-slate-600">Skizze</span>
    </div>
  );
}
