"use client";

/**
 * WHITEBOARD · gemeinsamer Zustand der Fläche und kleine Bausteine: Bewertungsreihen, Kommentar-Zähler, Medien.
 */

import "../board.css";
import { createContext, useContext, useState } from "react";
import { ImageOff, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { FunnelAnsicht } from "@/types/kampagnen-board";
import { BEWERTUNG_STUFEN, type BewertungAspekt, type BewertungSumme } from "@/types/whiteboard";
import type { Platz } from "./layout";
import type { Stufe, WhiteboardZustand } from "./use-whiteboard";

/** Klassen für Bedienelemente auf Karten: kein Ziehen der Karte, kein Verschieben der Fläche, kein Zoomen beim Scrollen */
export const BEDIENUNG = "nodrag nopan";
export const SCROLLBEREICH = "nodrag nopan nowheel";

/** Linien und Rahmen der Fläche (Token aus board.css, folgt Hell und Dunkel) */
export const TINTE = "var(--wb-rand)";
/** Kopfschrift der Bereiche */
export const KOPF_GRAU = "var(--wb-kopf)";

export type Filter = "alle" | "unbewertet" | "hook_stark" | "hook_schwach";

export interface KommentarZiel {
  schluessel: string;
  titel: string;
  /** Anzeige, Creative oder Vorbild: Bewertung mit Notiz im Panel */
  bewertbar: boolean;
}

export interface WbKontextWert {
  wb: WhiteboardZustand;
  filter: Filter;
  passt: (schluessel: string) => boolean;
  kommentareOeffnen: (ziel: KommentarZiel) => void;
  auswahl: ReadonlySet<string>;
  auswahlUmschalten: (id: string) => void;
  auswahlSetzen: (ids: string[]) => void;
  ideePlanen: (schluessel: string) => void;
  vorbildUebernehmen: (id: string) => void;
  anzeigeBearbeiten: (adsetId: string, anzeigeId: string) => void;
  /**
   * Detailansicht öffnen. `key`: Eintrag (Anzeige, Sammelkarte) oder `creative:<id>`. `liste`: wodurch die Pfeile
   * blättern; ohne Angabe der Bereich, in dem der Eintrag steht.
   */
  anzeigeOeffnen: (key: string, liste?: string[]) => void;
  /** Beendete Kampagnen, deren Struktur aufgeklappt ist (sonst zugeklappt mit einer Reihe Creatives) */
  aufgeklappt: ReadonlySet<string>;
  strukturUmschalten: (kampagneSchluessel: string) => void;
  /** Folgeschritte eines Funnels bearbeiten (Dialog, speichert in plan.funnels) */
  funnelBearbeiten: (f: FunnelAnsicht) => void;
  /** Zuletzt angelegter Zettel: bekommt einmal den Fokus */
  neuerZettel: string | null;
  /** Rahmen und Bereiche am Kopf ziehen: vorläufig bewegen, am Ende speichern */
  ziehenBewegen: (plaetze: Map<string, { x: number; y: number }>) => void;
  ziehenEnde: (plaetze: Map<string, { x: number; y: number }>) => void;
  /** Bereichsgröße nach dem Aufziehen speichern */
  groesseSpeichern: (schluessel: string, p: Platz) => void;
  /** Ansicht neu laden (nach Freigabe, Planen) */
  neuLaden: () => void;
}

const Kontext = createContext<WbKontextWert | null>(null);
export const WbKontext = Kontext.Provider;

export function useWb(): WbKontextWert {
  const k = useContext(Kontext);
  if (!k) throw new Error("useWb nur innerhalb des Whiteboards");
  return k;
}

// ─────────────── Bewertung ───────────────

const STUFEN: Stufe[] = [1, 2, 3];

const STUFE_AN: Record<Stufe, string> = {
  1: "border-red-700 bg-red-100 text-red-900",
  2: "border-amber-700 bg-amber-100 text-amber-900",
  3: "border-emerald-700 bg-emerald-100 text-emerald-900",
};

/** „2 stark, 1 okay“; stärkste Stufe zuerst, leere Stufen fehlen */
export function verteilungText(s: BewertungSumme | undefined): string | null {
  if (!s || !s.anzahl) return null;
  const teile: string[] = [];
  if (s.verteilung.stark) teile.push(`${s.verteilung.stark} stark`);
  if (s.verteilung.okay) teile.push(`${s.verteilung.okay} okay`);
  if (s.verteilung.schwach) teile.push(`${s.verteilung.schwach} schwach`);
  return teile.join(", ");
}

const ASPEKT_LABEL: Record<BewertungAspekt, string> = { creative: "Creative", hook: "Hook" };

/** Eine Reihe „Hook: schwach okay stark“ mit der Verteilung im Team darunter. Zweiter Klick auf die eigene Stufe löscht sie. */
export function BewertungReihe({ schluessel, aspekt, was, dicht = false }: { schluessel: string; aspekt: BewertungAspekt; was: string; dicht?: boolean }) {
  const { wb } = useWb();
  const s = wb.bewertung(schluessel, aspekt);
  const eigene = s?.eigene ?? null;
  const verteilung = verteilungText(s);
  return (
    <div className="min-w-0">
      <div role="group" aria-label={`${ASPEKT_LABEL[aspekt]} von ${was} bewerten`} className="flex items-center gap-1.5">
        <span className="w-[3.75rem] shrink-0 text-xs font-medium text-(--wb-tinte)">{ASPEKT_LABEL[aspekt]}</span>
        {STUFEN.map((w) => (
          <button
            key={w}
            type="button"
            aria-pressed={eigene === w}
            title={eigene === w ? "Nochmal klicken nimmt deine Bewertung zurück" : undefined}
            onClick={() => void wb.bewerten(schluessel, aspekt, eigene === w ? null : w).then((ok) => ok || zeigeFehler())}
            className={cn(
              BEDIENUNG,
              "min-w-0 flex-1 border px-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1",
              dicht ? "h-7" : "h-8",
              eigene === w ? STUFE_AN[w] : "border-(--wb-rand)/25 bg-(--wb-karte) text-(--wb-tinte)/80 hover:border-(--wb-rand)/60 hover:text-(--wb-tinte)"
            )}
          >
            {BEWERTUNG_STUFEN[w]}
          </button>
        ))}
      </div>
      <p className="mt-0.5 truncate pl-[4.125rem] text-xs leading-4 text-(--wb-tinte)/65" aria-live="polite">
        {verteilung ? `Team: ${verteilung}` : "noch keine Bewertung"}
      </p>
    </div>
  );
}

function zeigeFehler() {
  toast.error("Bewertung nicht gespeichert. Bitte nochmal.");
}

export function BewertungBlock({ schluessel, was, dicht }: { schluessel: string; was: string; dicht?: boolean }) {
  return (
    <div className="space-y-1">
      <BewertungReihe schluessel={schluessel} aspekt="creative" was={was} dicht={dicht} />
      <BewertungReihe schluessel={schluessel} aspekt="hook" was={was} dicht={dicht} />
    </div>
  );
}

// ─────────────── Kommentare ───────────────

/** Zähler an jeder Karte: offen von gesamt; ohne Kommentar ein leiser Knopf zum Anfangen */
export function KommentarKnopf({ ziel, className }: { ziel: KommentarZiel; className?: string }) {
  const { wb, kommentareOeffnen } = useWb();
  const z = wb.zaehler(ziel.schluessel);
  // Ohne Kommentar nur das Symbol: ruhiger auf vielen Karten, Name und Tooltip sagen, was es tut
  const text = z.gesamt === 0 ? null : z.offen === 0 ? `${z.gesamt} erledigt` : `${z.offen} von ${z.gesamt} offen`;
  const label = z.gesamt === 0 ? `${ziel.titel} kommentieren` : `Kommentare zu ${ziel.titel}: ${z.offen} offen, ${z.gesamt} insgesamt`;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => kommentareOeffnen(ziel)}
      className={cn(
        BEDIENUNG,
        "inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 px-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600",
        z.offen > 0 ? "bg-slate-900 text-white hover:bg-slate-800" : "text-(--wb-tinte)/70 hover:bg-(--wb-tinte)/5 hover:text-(--wb-tinte)",
        className
      )}
    >
      <MessageSquare className="size-3.5" aria-hidden />
      {text && <span className="tabular-nums">{text}</span>}
    </button>
  );
}

// ─────────────── Medien ───────────────

/**
 * Bild oder Video in einem festen Feld. Bilder werden nie beschnitten und nie über ihre Originalgröße gezogen
 * (sonst werden kleine Vorschaubilder unscharf): sie stehen in ihrer Größe, höchstens so groß wie das Feld, mittig
 * auf ruhigem Grund.
 */
export function Medien({ bildUrl, videoUrl, alt, className }: { bildUrl: string | null; videoUrl?: string | null; alt: string; className?: string }) {
  const [kaputt, setKaputt] = useState(false);
  if (videoUrl)
    return (
      <div className={cn("bg-(--wb-medien)", className)}>
        <video src={videoUrl} poster={bildUrl ?? undefined} controls playsInline preload="metadata" aria-label={alt} className={cn(SCROLLBEREICH, "size-full object-contain")} />
      </div>
    );
  if (!bildUrl || kaputt)
    return (
      <div className={cn("flex flex-col items-center justify-center gap-1 bg-(--wb-medien) text-xs text-(--wb-tinte)/60", className)}>
        <ImageOff className="size-5" aria-hidden />
        {bildUrl ? "Bild nicht erreichbar" : "kein Bild"}
      </div>
    );
  return (
    <div className={cn("flex items-center justify-center overflow-hidden bg-(--wb-medien)", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bildUrl} alt={alt} loading="lazy" draggable={false} onError={() => setKaputt(true)} className="block h-auto max-h-full w-auto min-w-0 max-w-full object-contain" />
    </div>
  );
}
