"use client";

/**
 * SEITEN-ANALYSE · Befunde: auffällige Stellen mit Beleg und Hypothese, größter Verlust zuerst.
 *
 * Jeder Befund beginnt mit der Seite, um die es geht (Bild, Name, Seitenart, Adresse), damit nie offen bleibt, welche
 * Seite gemeint ist. Betrifft er den ganzen Shop, steht das da. Danach: wer etwas tun kann (Text, Seite, Anzeige,
 * Technik, Tracking), was auffällt, die Hypothese („Wenn wir X ändern, dann Y, weil Z“), die Zahlen und was zu prüfen
 * ist. Höchstens fünf sichtbar, der Rest hinter „alle zeigen“. Befunde entscheiden über hinsehen und reparieren, nie
 * über abschalten.
 */

import { useState } from "react";
import { Activity, Megaphone, PanelTop, Store, Type, Wrench, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Befund, BefundBereich, BefundHebel } from "@/types/seiten-analyse";
import { anzahl, pWert, prozent, sekunden } from "../kampagnen-board/seiten-funnel/daten";
import { millis } from "./daten";
import { SeitenMarke } from "./seite-marke";
import { AussenLink, FOKUS } from "./teile";

const HEBEL: Record<BefundHebel, { label: string; icon: LucideIcon; titel: string }> = {
  copy: { label: "Text", icon: Type, titel: "Hebel Text: Überschrift, Argument, Antwort im FAQ" },
  seite: { label: "Seite", icon: PanelTop, titel: "Hebel Seite: Aufbau, Reihenfolge, Angebot" },
  anzeige: { label: "Anzeige", icon: Megaphone, titel: "Hebel Anzeige: Hook, Versprechen, Ziel-Link" },
  technik: { label: "Technik", icon: Wrench, titel: "Hebel Technik: Ladezeit, Browser, Darstellung" },
  tracking: { label: "Tracking", icon: Activity, titel: "Hebel Tracking: Messung, Pixel, Kennungen" },
};

/** Wohin ein Befund im Steckbrief führt: Abschnitt der Seite */
export type BefundZiel = "seitenverlauf" | "bilder" | "klicks" | "anzeigen" | "kaeufer" | "tempo" | "lesetiefe" | "checkout" | "messung";

export const BEREICH_ZIEL: Record<BefundBereich, { ziel: BefundZiel; label: string }> = {
  position: { ziel: "seitenverlauf", label: "In „Seite lesen“ ansehen" },
  aenderung: { ziel: "seitenverlauf", label: "In „Seite lesen“ ansehen" },
  bilder: { ziel: "bilder", label: "Bei den Bildern ansehen" },
  klick: { ziel: "klicks", label: "Bei den Klicks ansehen" },
  funnel: { ziel: "anzeigen", label: "Bei den Anzeigen ansehen" },
  ankunft: { ziel: "anzeigen", label: "Bei den Anzeigen ansehen" },
  segment: { ziel: "kaeufer", label: "Unter „Wer kommt“ ansehen" },
  lesetiefe: { ziel: "lesetiefe", label: "Unter „Lesetiefe und Wege“ ansehen" },
  tempo: { ziel: "tempo", label: "Unter „Tempo“ ansehen" },
  checkout: { ziel: "checkout", label: "Beim Checkout ansehen" },
  messung: { ziel: "messung", label: "Bei der Messung ansehen" },
};

const zahlFormat = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });

function belegWert(x: number, einheit: Befund["beleg"]["einheit"]): string {
  if (einheit === "anteil") return prozent(x) ?? "";
  if (einheit === "ms") return millis(x) ?? "";
  if (einheit === "sekunden") return sekunden(x) ?? "";
  if (einheit === "prozent") return `${zahlFormat.format(x)} %`;
  return zahlFormat.format(x);
}

function belegSatz(b: Befund["beleg"]): string {
  const teile = [b.vergleich !== null ? `${belegWert(b.wert, b.einheit)} gegen ${belegWert(b.vergleich, b.einheit)} im Vergleich` : belegWert(b.wert, b.einheit)];
  teile.push(b.sitzungenVergleich !== null ? `${anzahl(b.sitzungen)} gegen ${anzahl(b.sitzungenVergleich)} Sitzungen` : `${anzahl(b.sitzungen)} Sitzungen`);
  if (b.p !== null) teile.push(pWert(b.p));
  return teile.join(", ");
}

/** Was die Zahl rechts zählt: je Regel Sitzungen, Checkouts oder Klicks */
function verlorenWort(b: Befund): string {
  const eins = b.verloren === 1;
  if (b.bereich === "checkout") return eins ? "Checkout verloren" : "Checkouts verloren";
  if (b.bereich === "ankunft") return eins ? "Klick ohne Sitzung" : "Klicks ohne Sitzung";
  if (b.bereich === "bilder") return eins ? "Sitzung betroffen" : "Sitzungen betroffen";
  return eins ? "Sitzung verloren" : "Sitzungen verloren";
}

const SICHTBAR = 5;

export function BefundeListe({
  befunde,
  sitzungen,
  onSeite,
  onZiel,
  imSteckbrief = false,
  titel = "Befunde",
  text,
}: {
  befunde: Befund[];
  sitzungen: number;
  /** Steckbrief einer Seite öffnen (Übersicht) */
  onSeite?: (key: string) => void;
  /** zum Abschnitt springen, in dem der Befund liegt */
  onZiel?: (ziel: BefundZiel) => void;
  /** im Steckbrief steht die Seite schon oben: dort fehlt sie an jedem Befund */
  imSteckbrief?: boolean;
  titel?: string;
  text?: string;
}) {
  const [alle, setAlle] = useState(false);
  const liste = alle ? befunde : befunde.slice(0, SICHTBAR);
  return (
    <section aria-labelledby="befunde-titel" className="min-w-0 border-t border-slate-100 pt-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <h2 id="befunde-titel" className="text-[17px] font-semibold tracking-tight text-slate-900">
            {titel}
          </h2>
          <p className="mt-0.5 max-w-[75ch] text-[13px] text-slate-500">{text ?? "Auffällige Stellen mit Beleg und Hypothese, größter Verlust zuerst. Regeln, keine KI."}</p>
        </div>
        {befunde.length > 0 && <p className="text-[13px] tabular-nums text-slate-500">{befunde.length === 1 ? "1 Befund" : `${anzahl(befunde.length)} Befunde`}</p>}
      </div>

      {befunde.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 px-4 py-5 text-[13px] text-slate-600">
          Keine auffällige Stelle bei {anzahl(sitzungen)} Sitzungen. Geprüft wird erst ab 30 Sitzungen je Zeile, darunter bleibt es still.
        </p>
      ) : (
        <>
          <ol className="divide-y divide-slate-200 border-y border-slate-200">
            {liste.map((b) => (
              <BefundZeile key={b.id} b={b} onSeite={onSeite} onZiel={onZiel} imSteckbrief={imSteckbrief} />
            ))}
          </ol>
          {befunde.length > SICHTBAR && (
            <div className="mt-2 flex justify-end">
              <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-8" aria-expanded={alle} onClick={() => setAlle((x) => !x)}>
                {alle ? `Nur die ersten ${SICHTBAR} zeigen` : `Alle ${anzahl(befunde.length)} zeigen`}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function GanzerShop() {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden className="grid h-[52px] w-[30px] shrink-0 place-items-center rounded-[5px] border border-slate-200 bg-slate-100 text-slate-400">
        <Store className="size-3.5" />
      </span>
      <div className="min-w-0">
        <p className="text-[14px] font-semibold leading-snug text-slate-900">Ganzer Shop</p>
        <p className="text-[12px] text-slate-500">betrifft alle Seiten</p>
      </div>
    </div>
  );
}

function BefundZeile({ b, onSeite, onZiel, imSteckbrief }: { b: Befund; onSeite?: (key: string) => void; onZiel?: (ziel: BefundZiel) => void; imSteckbrief: boolean }) {
  const h = HEBEL[b.hebel];
  const ziel = BEREICH_ZIEL[b.bereich];
  // im Steckbrief steht die Seite oben: dort trägt nur ein Befund des ganzen Shops einen Vermerk
  const seiteZeigen = !imSteckbrief;
  return (
    <li className={cn("grid gap-x-6 gap-y-3 py-5", seiteZeigen ? "@3xl:grid-cols-[17rem_minmax(0,1fr)_8.5rem]" : "@3xl:grid-cols-[minmax(0,1fr)_8.5rem]")}>
      {seiteZeigen && <div className="min-w-0">{b.seite ? <SeitenMarke seite={b.seite} onOeffnen={onSeite} groesse="klein" /> : <GanzerShop />}</div>}

      <div className="min-w-0 space-y-2">
        <div className="flex min-w-0 flex-wrap items-start gap-x-2.5 gap-y-1.5">
          <span title={h.titel} className="mt-px inline-flex shrink-0 items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-[12px] font-medium text-slate-700">
            <h.icon className="size-3.5 shrink-0" aria-hidden />
            <span className="sr-only">Hebel </span>
            {h.label}
          </span>
          {imSteckbrief && b.seite === null && (
            <span title="Dieser Befund betrifft alle Seiten, nicht nur diese" className="mt-px inline-flex shrink-0 items-center gap-1.5 rounded-md border border-slate-300 px-2 py-0.5 text-[12px] font-medium text-slate-700">
              <Store className="size-3.5 shrink-0" aria-hidden />
              ganzer Shop
            </span>
          )}
          <h3 className="min-w-0 flex-1 basis-[16rem] text-[15px] font-semibold leading-snug text-slate-900 [overflow-wrap:anywhere]">{b.titel}</h3>
        </div>
        <p className="max-w-[75ch] text-[13.5px] leading-relaxed text-slate-700">{b.text}</p>
        <p className="max-w-[75ch] rounded-md bg-slate-50 px-3 py-2.5 text-[13.5px] leading-relaxed text-slate-900">
          <span className="font-semibold">Hypothese{b.belastbar ? "" : " (nur Richtung)"}:</span> {b.hypothese}
        </p>
        <p className="max-w-[75ch] text-[13.5px] leading-relaxed text-slate-700">
          <span className="font-semibold text-slate-900">Prüfen:</span> {b.pruefen}
        </p>
        <p className="text-[12px] tabular-nums text-slate-500">Beleg: {belegSatz(b.beleg)}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {imSteckbrief && onZiel && (
            <button type="button" onClick={() => onZiel(ziel.ziel)} className={cn("inline-flex min-h-11 items-center rounded px-1 text-[13px] font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:min-h-7", FOKUS)}>
              {ziel.label}
            </button>
          )}
          {!imSteckbrief && b.seite && onSeite && (
            <button type="button" onClick={() => onSeite((b.seite as NonNullable<Befund["seite"]>).key)} className={cn("inline-flex min-h-11 items-center rounded px-1 text-[13px] font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:min-h-7", FOKUS)}>
              Steckbrief der Seite öffnen
            </button>
          )}
          {!imSteckbrief && !b.seite && onZiel && (
            <button type="button" onClick={() => onZiel(ziel.ziel)} className={cn("inline-flex min-h-11 items-center rounded px-1 text-[13px] font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:min-h-7", FOKUS)}>
              {ziel.label}
            </button>
          )}
          {b.links.map((l) => (
            <AussenLink key={`${l.label}|${l.url}`} href={l.url} label={`${l.label} zu diesem Befund in PostHog öffnen`}>
              {l.label}
            </AussenLink>
          ))}
        </div>
      </div>

      <div className="min-w-0 space-y-1 @3xl:text-right">
        {b.verloren !== null && (
          <p className="text-[13px] text-slate-500">
            <span className="zahl text-[18px] font-semibold text-slate-900">{anzahl(b.verloren)}</span> {verlorenWort(b)}
          </p>
        )}
        {!b.belastbar && (
          <p title="Unter 30 Sitzungen oder ohne Signifikanz" className="inline-block rounded-md border border-dashed border-slate-400 px-1.5 py-0.5 text-[12px] font-medium text-slate-700">
            nur Richtung
          </p>
        )}
      </div>
    </li>
  );
}
