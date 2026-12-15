"use client";

/**
 * SEITEN-ANALYSE · Seiten-Steckbrief: alles zu EINER Seite, gebaut zum Hypothesen-Bilden.
 *
 * Absicht: Du willst an einer Seite arbeiten und wissen, was auf ihr passiert, und sollst daraus eine Hypothese für die
 * nächste Änderung ableiten. Reihenfolge: Seite lesen (die eine betonte Stelle: die echte Seite mit Reichweite und
 * Abschnitten), Seitenverlauf in Zahlen, Befunde mit Hypothese, Bilder,
 * Klicks, Anzeigen, danach in Reitern, wer kommt, Tempo, Lesetiefe und Wege, Checkout, Sitzungen, Messung.
 */

import { useRef } from "react";
import { Abschnitt, Kennzahlen, type Kennzahl } from "@/components/app/baukasten";
import { cn } from "@/lib/utils";
import { seitenIdentitaet } from "@/lib/seiten-identitaet";
import { FUNNEL_SCHRITT_LABEL } from "@/types/seiten-funnel";
import type { AnalyseFilter, SeitenAnalyseAnsicht, SeitenIdentitaet } from "@/types/seiten-analyse";
import { anzahl, prozent } from "../kampagnen-board/seiten-funnel/daten";
import { OHNE_KAUFKNOPF_TEXT } from "../kampagnen-board/seiten-funnel/teile";
import { BefundeListe, type BefundZiel } from "./befunde";
import { BilderAbschnitt } from "./bilder";
import { FRAGEN_STECKBRIEF, type Frage, type GeraetWahl, type HeatmapHolen, type LiveAdresse, type Seit, type SeiteAufnehmen, type SitzungenLaden } from "./daten";
import { FrageCheckout } from "./fragen/checkout";
import { FrageKaeufer } from "./fragen/kaeufer";
import { FrageKlicks } from "./fragen/klicks";
import { FrageLesetiefe } from "./fragen/lesetiefe";
import { FrageMessung } from "./fragen/messung";
import { FrageSitzungen } from "./fragen/sitzungen";
import { FrageTempo } from "./fragen/tempo";
import { FrageVerlieren } from "./fragen/verlieren";
import type { Ebene } from "./heatmap";
import { Adresse, SeiteOeffnen, SeitenBild } from "./seite-marke";
import { SeiteLesen } from "./seite-lesen";
import { Seitenverlauf } from "./seitenverlauf";
import { FOKUS } from "./teile";

/** Identität der Seite des Steckbriefs: aus der Übersicht, sonst aus dem Schlüssel */
export function seiteDesSteckbriefs(d: SeitenAnalyseAnsicht | null, key: string): SeitenIdentitaet {
  return d?.seiten?.zeilen.find((z) => z.seite === key)?.seiteInfo ?? d?.auswahl.seiten.find((z) => z.key === key)?.seiteInfo ?? seitenIdentitaet(key);
}

/** Kopf des Steckbriefs: wer die Seite ist. Steht auch beim Laden und bei Fehlern, damit die Seite nie namenlos ist. */
export function SteckbriefKopf({ seite }: { seite: SeitenIdentitaet }) {
  return (
    <div className="flex min-w-0 items-start gap-4">
      <SeitenBild seite={seite} groesse="gross" className="hidden @md:block" />
      <div className="min-w-0 flex-1">
        <h1 className="text-balance text-[24px] font-semibold leading-tight tracking-tight text-slate-900 [overflow-wrap:anywhere]">{seite.name}</h1>
        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="shrink-0 text-[13px] font-medium text-slate-700">{seite.artLabel}</span>
          <Adresse seite={seite} className="text-[13px]" />
          <SeiteOeffnen seite={seite} className="text-[13px]" />
        </div>
      </div>
    </div>
  );
}

export interface SteckbriefProps {
  d: SeitenAnalyseAnsicht;
  seite: SeitenIdentitaet;
  geraet: GeraetWahl;
  ebene: Ebene;
  onEbene: (e: Ebene) => void;
  frage: Frage;
  onFrage: (f: Frage) => void;
  /** Zielseite öffnet ihren Steckbrief, Anzeige und Traffic grenzen ein */
  onFilter: (teil: Partial<AnalyseFilter>) => void;
  sitzungenLaden: SitzungenLaden;
  heatmapHolen?: HeatmapHolen;
  liveAdresse?: LiveAdresse;
  seiteAufnehmen?: SeiteAufnehmen;
  seit: Seit;
  onSeit?: (s: Seit) => void;
  /** Vergleich Käufer gegen Nichtkäufer in „Seite lesen“ */
  vergleich?: boolean;
  onVergleich?: (an: boolean) => void;
  /** Ausschnitt der Seite, damit Heatmap und Vergleich denselben zeigen */
  filter?: AnalyseFilter;
  onNeuLaden: () => void;
  /** Ansicht von „Seite lesen“ beim Öffnen (nur für die Vorschau) */
  startModus?: "live" | "aufnahme";
  onImport?: () => void;
  importLaeuft?: boolean;
  onVerbinden?: () => void;
}

const ZIEL_ID: Record<Exclude<BefundZiel, Frage> | "mehr", string> = {
  seitenverlauf: "sa-seitenverlauf",
  bilder: "sa-bilder",
  anzeigen: "sa-anzeigen",
  mehr: "sa-mehr",
};

const sanft = (): ScrollBehavior => (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

export function Steckbrief(p: SteckbriefProps) {
  const { d, seite } = p;
  const zeile = d.seiten.zeilen.find((z) => z.seite === seite.key) ?? null;
  const verlauf = d.seitenverlauf.seiten.find((s) => s.seite === seite.key) ?? null;
  const bilder = d.bilder.seiten.find((s) => s.seite === seite.key) ?? null;
  const k = d.lage.kennzahlen;
  const hatKnopf = zeile ? zeile.hatKaufknopf : (k.besucheMitKaufknopf ?? 0) > 0;
  const heatmapLink = zeile?.links.heatmap ?? d.funnel.zielseiten.find((z) => z.key === seite.key)?.links.heatmap ?? null;

  function zu(ziel: BefundZiel) {
    const alsFrage = FRAGEN_STECKBRIEF.find((f) => f.id === ziel)?.id;
    if (alsFrage) p.onFrage(alsFrage);
    const id = alsFrage ? ZIEL_ID.mehr : ziel === "klicks" ? "sa-klicks" : ZIEL_ID[ziel as keyof typeof ZIEL_ID] ?? ZIEL_ID.mehr;
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: sanft() }));
  }

  const werte: Kennzahl[] = [
    { label: "Sitzungen", wert: anzahl(k.sitzungen) ?? "", zusatz: zeile?.anteilAnzeigen !== null && zeile?.anteilAnzeigen !== undefined ? `${prozent(zeile.anteilAnzeigen)} über Anzeigen` : undefined, haupt: true },
    ...(hatKnopf
      ? (["kaufblock", "kaufbereich", "kaufknopf", "kauf"] as const).map(
          (s): Kennzahl => ({
            label: FUNNEL_SCHRITT_LABEL[s],
            wert: k.schritte[s] === null || k.schritte[s] === undefined ? "nicht gemessen" : prozent(k.quoten[s]) ?? "",
            zusatz: k.schritte[s] === null || k.schritte[s] === undefined ? undefined : `${anzahl(k.schritte[s])} ${k.schritte[s] === 1 ? "Sitzung" : "Sitzungen"}`,
          })
        )
      : []),
  ];

  return (
    <div className="space-y-10">
      <div className="space-y-2">
        <Kennzahlen werte={werte} />
        {!hatKnopf && <p className="text-[13px] text-slate-600">Auf dieser Seite wurde kein Kaufknopf gemeldet ({OHNE_KAUFKNOPF_TEXT}), deshalb stehen hier keine Quoten.</p>}
        {k.sitzungen > 0 && k.sitzungen < 30 && <p className="text-[13px] text-slate-600">Nur Richtung: die Seite hat im Zeitraum unter 30 Sitzungen.</p>}
      </div>

      <div id={ZIEL_ID.seitenverlauf} className="scroll-mt-24">
        {verlauf ? (
          <SeiteLesen
            seite={verlauf}
            geraet={p.geraet}
            zeitraum={d.zeitraum}
            quelle={d.seitenverlauf.quelle}
            bilder={bilder}
            verlauf={d.lage.verlauf}
            ebene={p.ebene}
            onEbene={p.onEbene}
            seit={p.seit}
            onSeit={p.onSeit}
            ergebnis={d.ergebnis ?? null}
            filter={d.filter}
            vergleich={!!p.vergleich}
            onVergleich={p.onVergleich}
            kunde={d.kunde.id}
            heatmapHolen={p.heatmapHolen}
            heatmapLink={heatmapLink}
            liveAdresse={p.liveAdresse}
            seiteAufnehmen={p.seiteAufnehmen}
            onNeuLaden={p.onNeuLaden}
            startModus={p.startModus}
          />
        ) : (
          <section aria-label="Seite lesen">
            <h2 className="text-[22px] font-semibold leading-snug tracking-tight text-slate-900">Seite lesen</h2>
            <p className="mt-2 max-w-[65ch] rounded-lg border border-dashed border-slate-300 px-4 py-5 text-[13px] text-slate-600">
              Für diese Seite liegen keine Tagesfakten vor. Ein neuer Import der Tage holt Position und Tiefe nach.
            </p>
          </section>
        )}
      </div>

      {verlauf && <Seitenverlauf seite={verlauf} geraet={p.geraet} quelle={d.seitenverlauf.quelle} />}

      <BefundeListe
        befunde={d.befunde}
        sitzungen={k.sitzungen}
        imSteckbrief
        onZiel={zu}
        titel="Befunde dieser Seite"
        text="Auffällige Stellen mit Beleg, jede mit einer Hypothese für die nächste Änderung. Größter Verlust zuerst. Regeln, keine KI."
      />

      <Abschnitt id={ZIEL_ID.bilder} titel="Bilder" text="Wie viele Bilder die Besucher sehen und welche. Ein Bild zählt, wenn es mindestens zur Hälfte und eine halbe Sekunde im Bild war.">
        <BilderAbschnitt block={d.bilder} seite={bilder} geraet={p.geraet} />
      </Abschnitt>

      <Abschnitt
        id="sa-klicks"
        titel="Klicks auf dieser Seite"
        text="Was geklickt wird und was danach geschieht. Wo auf der Seite geklickt wird und wo Klicks ins Leere gehen (tote Klicks), zeigt die Ebene in „Seite lesen“."
        aktionen={
          p.heatmapHolen && verlauf ? (
            <button
              type="button"
              onClick={() => {
                p.onEbene("tot");
                zu("seitenverlauf");
              }}
              className={cn("inline-flex min-h-11 items-center rounded px-1 text-[13px] font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 hover:decoration-slate-900 sm:min-h-7", FOKUS)}
            >
              Tote Klicks auf der Seite zeigen
            </button>
          ) : undefined
        }
      >
        <FrageKlicks d={d} onFilter={p.onFilter} ebene={3} />
      </Abschnitt>

      <Abschnitt id={ZIEL_ID.anzeigen} titel="Anzeigen, die auf die Seite führen" text="Der Funnel je Anzeige und ob die bezahlten Klicks als Sitzung ankommen.">
        <FrageVerlieren d={d} onFilter={p.onFilter} ebene={3} />
      </Abschnitt>

      <Mehr frage={p.frage} onFrage={p.onFrage}>
        {p.frage === "kaeufer" && <FrageKaeufer d={d} onFilter={p.onFilter} />}
        {p.frage === "tempo" && <FrageTempo d={d} onFilter={p.onFilter} />}
        {p.frage === "lesetiefe" && <FrageLesetiefe d={d} onFilter={p.onFilter} />}
        {p.frage === "checkout" && <FrageCheckout d={d} onFilter={p.onFilter} />}
        {p.frage === "sitzungen" && <FrageSitzungen d={d} onFilter={p.onFilter} sitzungenLaden={p.sitzungenLaden} />}
        {p.frage === "messung" && <FrageMessung d={d} onFilter={p.onFilter} onImport={p.onImport} importLaeuft={p.importLaeuft} onVerbinden={p.onVerbinden} />}
      </Mehr>
    </div>
  );
}

// ─────────────── Reiter ───────────────

export function Reiter({ liste, frage, onFrage, label, children, id }: { liste: readonly { id: Frage; label: string }[]; frage: Frage; onFrage: (f: Frage) => void; label: string; children: React.ReactNode; id?: string }) {
  const leiste = useRef<HTMLDivElement>(null);
  const aktiv = liste.some((f) => f.id === frage) ? frage : liste[0].id;

  function taste(e: React.KeyboardEvent) {
    const i = liste.findIndex((f) => f.id === aktiv);
    let ziel = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") ziel = (i + 1) % liste.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") ziel = (i - 1 + liste.length) % liste.length;
    else if (e.key === "Home") ziel = 0;
    else if (e.key === "End") ziel = liste.length - 1;
    if (ziel < 0) return;
    e.preventDefault();
    const f = liste[ziel];
    onFrage(f.id);
    requestAnimationFrame(() => leiste.current?.querySelector<HTMLButtonElement>(`#frage-reiter-${f.id}`)?.focus());
  }

  return (
    <div id={id} className="scroll-mt-24 space-y-6">
      <div ref={leiste} role="tablist" aria-label={label} onKeyDown={taste} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 py-1 [scrollbar-width:thin] sm:flex-wrap sm:overflow-visible">
        {liste.map((f) => {
          const an = f.id === aktiv;
          return (
            <button
              key={f.id}
              id={`frage-reiter-${f.id}`}
              type="button"
              role="tab"
              aria-selected={an}
              aria-controls={`frage-inhalt-${f.id}`}
              tabIndex={an ? 0 : -1}
              onClick={() => onFrage(f.id)}
              className={cn(
                "min-h-11 shrink-0 whitespace-nowrap rounded-lg border px-3.5 text-[13px] font-medium transition-colors motion-reduce:transition-none sm:min-h-9",
                an ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-slate-500 hover:text-slate-900",
                FOKUS,
                "focus-visible:ring-offset-2"
              )}
            >
              {f.label}
            </button>
          );
        })}
      </div>
      <div id={`frage-inhalt-${aktiv}`} role="tabpanel" aria-labelledby={`frage-reiter-${aktiv}`} tabIndex={-1} className="min-w-0 focus-visible:outline-none">
        {children}
      </div>
    </div>
  );
}

function Mehr({ frage, onFrage, children }: { frage: Frage; onFrage: (f: Frage) => void; children: React.ReactNode }) {
  return (
    <Abschnitt titel="Mehr zu dieser Seite" text="Wer kommt, wie schnell die Seite lädt, wohin die Besucher gehen, was im Checkout passiert und einzelne Sitzungen zum Ansehen.">
      <Reiter id={ZIEL_ID.mehr} liste={FRAGEN_STECKBRIEF} frage={frage} onFrage={onFrage} label="Mehr zu dieser Seite">
        {children}
      </Reiter>
    </Abschnitt>
  );
}
