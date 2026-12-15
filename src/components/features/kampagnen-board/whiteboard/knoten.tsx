"use client";

/**
 * WHITEBOARD · Knoten der Fläche.
 *
 * Hierarchie im Miro-Stil über Größe und Randstärke: Bereich (6 px, Kopf 8 px, Titel 56 px), Kampagne (4 px, 26 px),
 * Ad Set (2 px, 18 px), Anzeige (1 px). Auf den Karten steht nur, was man zum Beurteilen braucht: Medium groß,
 * Kennung, Status, Hook in zwei Zeilen, Bewertung. Alles Weitere (Sales Letter, Zielseite, Technik) zeigt die
 * Detailansicht, die ein Klick oder Enter auf der Karte öffnet.
 *
 * Bereiche und Kampagnen-Rahmen sind keine ziehbaren React-Flow-Knoten: so verschiebt ein Finger oder die Maus auf
 * ihrer Fläche das Board. Verschoben werden sie am Kopf (eigene Zeigerbehandlung). Karten (Creatives, Vorbilder,
 * Zettel) sind normale Knoten und lassen sich überall greifen, außer an Bedienelementen.
 */

import { useRef, useState } from "react";
import { NodeResizeControl, useReactFlow, type Node, type NodeProps } from "@xyflow/react";
import { Camera, ChevronDown, ChevronUp, ExternalLink, GripHorizontal, ImageOff, MoveDiagonal2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { FunnelAnsicht, KampagneAnsicht, Vorbild } from "@/types/kampagnen-board";
import { BEREICH_STIL, type Bereich, type CreativeKarte, type KartePosition, type ZettelInhalt } from "@/types/whiteboard";
import { Pill, type PillTon, StatusPill } from "../bausteine";
import { BUCKET_LABEL, zeitpunkt } from "../format";
import { ScreenshotKnopf, SeitenBild } from "../funnel";
import { useBoard } from "../kontext";
import { SeitenLeisteBrett } from "../seiten-funnel/brett";
import { anzeigeSchluessel, eintragSchluessel, funnelZaehler, kennungOhneName, kurzUrl, zitat, type AnzeigeEintrag } from "./eintraege";
import { FreigabeSteuerung, freigabeStatus } from "./freigabe-steuerung";
import { BEREICH, FUNNEL, GROESSE, RAHMEN, type GruppenKopf, type RahmenLayout, type ZeilenPlatz } from "./layout";
import { BEDIENUNG, BewertungBlock, KOPF_GRAU, KommentarKnopf, Medien, SCROLLBEREICH, TINTE, useWb } from "./teile";

// ─────────────── Typen ───────────────

export type BereichKnoten = Node<{ bereich: Bereich; zeile: string; leerText: string | null; minB: number; minH: number; gruppen: GruppenKopf[] }, "bereich">;
export type KampagneKnoten = Node<{ k: KampagneAnsicht; bereich: Bereich; layout: RahmenLayout; schluessel: string; kompakt: boolean }, "kampagne">;
export type CreativeKnoten = Node<{ c: CreativeKarte }, "creative">;
export type VorbildKnoten = Node<{ v: Vorbild; imPlan: string[] }, "vorbild">;
export type ZettelKnoten = Node<{ karte: KartePosition; inhalt: ZettelInhalt }, "idee" | "notiz">;
/** `eintraege`: Einträge der Fläche zu den Anzeigen dieses Funnels (zum Öffnen der Detailansicht) */
export type FunnelKnoten = Node<{ f: FunnelAnsicht; eintraege: string[] }, "funnel">;
export type WbKnoten = BereichKnoten | KampagneKnoten | CreativeKnoten | VorbildKnoten | ZettelKnoten | FunnelKnoten;

export { anzeigeSchluessel };

/** Schlüssel einer Kampagne für Position und Kommentare */
export function kampagneSchluessel(k: KampagneAnsicht): string {
  return k.planId ? `plan-k:${k.planId}` : k.key;
}

const AUSWAHL_RING = "outline outline-[3px] outline-offset-2 outline-blue-600";

// ─────────────── Ziehen am Kopf ───────────────

/**
 * Rahmen und Bereiche am Kopf verschieben. Ein Bereich nimmt alles mit, dessen Mitte in ihm liegt (wie ein Rahmen in
 * Miro). Unter 4 px Bewegung ist es ein Klick und es wird nichts gespeichert.
 */
function useKopfZiehen(id: string, mitInhalt: boolean) {
  const { getNodes, getZoom } = useReactFlow();
  const { ziehenBewegen, ziehenEnde } = useWb();
  const lauf = useRef<{ sx: number; sy: number; start: Map<string, { x: number; y: number }>; bewegt: boolean; letzte: Map<string, { x: number; y: number }> | null } | null>(null);

  function ziel(l: NonNullable<typeof lauf.current>, e: React.PointerEvent): Map<string, { x: number; y: number }> {
    const z = getZoom() || 1;
    const dx = (e.clientX - l.sx) / z;
    const dy = (e.clientY - l.sy) / z;
    return new Map([...l.start].map(([k, p]) => [k, { x: Math.round(p.x + dx), y: Math.round(p.y + dy) }]));
  }

  return {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, textarea, select, label, video")) return;
      const nodes = getNodes();
      const selbst = nodes.find((n) => n.id === id);
      if (!selbst) return;
      const start = new Map([[id, { ...selbst.position }]]);
      if (mitInhalt) {
        const b = selbst.width ?? 0;
        const h = selbst.height ?? 0;
        for (const n of nodes) {
          if (n.id === id || n.type === "bereich") continue;
          const cx = n.position.x + (n.width ?? 0) / 2;
          const cy = n.position.y + (n.height ?? 0) / 2;
          if (cx >= selbst.position.x && cx <= selbst.position.x + b && cy >= selbst.position.y && cy <= selbst.position.y + h) start.set(n.id, { ...n.position });
        }
      }
      e.currentTarget.setPointerCapture(e.pointerId);
      lauf.current = { sx: e.clientX, sy: e.clientY, start, bewegt: false, letzte: null };
    },
    onPointerMove(e: React.PointerEvent<HTMLElement>) {
      const l = lauf.current;
      if (!l) return;
      if (!l.bewegt && Math.hypot(e.clientX - l.sx, e.clientY - l.sy) < 4) return;
      l.bewegt = true;
      l.letzte = ziel(l, e);
      ziehenBewegen(l.letzte);
    },
    onPointerUp(e: React.PointerEvent<HTMLElement>) {
      const l = lauf.current;
      if (!l) return;
      const ende = l.bewegt ? ziel(l, e) : null;
      lauf.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      if (ende) ziehenEnde(ende);
    },
    onPointerCancel() {
      const l = lauf.current;
      lauf.current = null;
      if (l?.bewegt && l.letzte) ziehenEnde(l.letzte);
    },
  };
}

// ─────────────── Bereich ───────────────

export function BereichFlaeche({ id, data }: NodeProps<BereichKnoten>) {
  const { bereich, zeile, leerText, minB, minH, gruppen } = data;
  const stil = BEREICH_STIL[bereich];
  const ziehen = useKopfZiehen(id, true);
  const { groesseSpeichern } = useWb();

  return (
    <section aria-label={stil.titel} className="relative size-full" style={{ background: "var(--wb-bereich)", boxShadow: `inset 0 0 0 4px ${TINTE}` }}>
      <div
        {...ziehen}
        title="Am Kopf ziehen verschiebt den Bereich mit allem, was darin liegt"
        className="nopan absolute flex cursor-grab touch-none select-none flex-col items-center justify-center px-6 text-center active:cursor-grabbing"
        style={{ left: BEREICH.kopfOben, right: BEREICH.kopfOben, top: BEREICH.kopfOben, height: BEREICH.kopfHoehe, background: "var(--wb-rahmen)", border: `4px solid ${TINTE}`, boxShadow: `inset 0 16px 0 var(--wb-akzent-${bereich})`, pointerEvents: "auto" }}
      >
        <h2 className="max-w-full truncate font-heading text-[56px] font-bold leading-[1.1] tracking-[-0.02em]" style={{ color: KOPF_GRAU }}>
          {stil.titel}
        </h2>
        <p className="mt-1 max-w-full truncate text-[22px] leading-7 text-(--wb-tinte)/75">{zeile}</p>
      </div>
      {leerText && (
        <p className="absolute text-[24px] leading-8 text-(--wb-tinte)/70" style={{ left: BEREICH.rand, right: BEREICH.rand, top: BEREICH.inhaltOben }}>
          {leerText}
        </p>
      )}
      {gruppen.map((g) => (
        <div key={g.gruppe} className="absolute" style={{ left: BEREICH.rand, right: BEREICH.rand, top: g.y }}>
          <h3 className="flex items-baseline gap-3 border-b-4 border-(--wb-rand) pb-2 text-[28px] font-semibold leading-8 text-(--wb-tinte)">
            <span className="min-w-0 truncate">{g.gruppe === 0 ? "Wartet auf Freigabe" : "Freigegeben, noch nicht hochgeladen"}</span>
            <span className="shrink-0 text-[22px] font-normal tabular-nums text-(--wb-tinte)/60">{g.anzahl}</span>
          </h3>
          {g.anzahl === 0 && <p className="mt-3 text-lg text-(--wb-tinte)/70">Nichts wartet gerade auf Freigabe.</p>}
        </div>
      ))}
      <NodeResizeControl
        position="bottom-right"
        minWidth={minB}
        minHeight={minH}
        onResizeEnd={(_, p) => groesseSpeichern(id, { x: p.x, y: p.y, b: p.width, h: p.height })}
        className="nopan"
        style={{ width: 20, height: 20, background: TINTE, border: "none", borderRadius: 0, pointerEvents: "auto", translate: "-100% -100%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "nwse-resize" }}
      >
        <MoveDiagonal2 className="size-3 text-white" aria-hidden />
      </NodeResizeControl>
    </section>
  );
}

// ─────────────── Kampagne ───────────────

export function KampagneRahmen({ id, data }: NodeProps<KampagneKnoten>) {
  const { k, bereich, layout, schluessel, kompakt } = data;
  const { strukturUmschalten } = useWb();
  const ziehen = useKopfZiehen(id, false);
  const anzahl = k.adsets.reduce((s, x) => s + x.anzeigen.length, 0);

  return (
    <article aria-label={`Kampagne ${k.name}`} className="relative size-full" style={{ background: "var(--wb-rahmen)", boxShadow: `inset 0 0 0 3px ${TINTE}`, pointerEvents: "auto" }}>
      <header
        {...ziehen}
        title="Am Kopf ziehen verschiebt die Kampagne"
        className="nopan absolute flex cursor-grab touch-none select-none flex-col justify-center gap-2 active:cursor-grabbing"
        style={{ left: RAHMEN.kRand, right: RAHMEN.kRand, top: 12, height: RAHMEN.kKopf - 24 }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <h3 className="min-w-0 flex-1 truncate font-heading text-[26px] font-semibold leading-8 tracking-[-0.01em] text-(--wb-tinte)" title={k.name}>
            {k.name}
          </h3>
          {bereich === "vergangenheit" && k.adsets.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-expanded={!kompakt}
              onClick={() => strukturUmschalten(schluessel)}
              className={cn(BEDIENUNG, "h-9 shrink-0 rounded-none border-(--wb-rand) bg-(--wb-karte)")}
            >
              {kompakt ? <ChevronDown /> : <ChevronUp />}
              {kompakt ? "Struktur zeigen" : "Zuklappen"}
            </Button>
          )}
          <KommentarKnopf ziel={{ schluessel, titel: k.name, bewertbar: false }} />
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <StatusPill status={k.status} />
          {k.bucket && (
            <Pill ton="leise" punkt={false}>
              {BUCKET_LABEL[k.bucket]}
            </Pill>
          )}
          {k.quelle === "konto" && k.status !== "archiviert" && <Pill ton="hinweis">läuft, nicht im Plan</Pill>}
          <span className="text-(--wb-tinte)/65">
            {k.adsets.length} {k.adsets.length === 1 ? "Ad Set" : "Ad Sets"}, {anzahl} {anzahl === 1 ? "Anzeige" : "Anzeigen"}
          </span>
        </div>
      </header>
      {layout.zeilen.map((z) => (
        <ZeileRahmen key={z.zeile.key} platz={z} />
      ))}
      {!layout.zeilen.length && (
        <p className="absolute text-base text-(--wb-tinte)/65" style={{ left: RAHMEN.kRand, top: RAHMEN.kKopf }}>
          Noch kein Ad Set.
        </p>
      )}
    </article>
  );
}

/** Ad Set oder ABO-Test (mehrere Ad Sets mit gemeinsamen Creatives): nur Name, Status und Stufe */
function ZeileRahmen({ platz }: { platz: ZeilenPlatz }) {
  const { anzeigeOeffnen } = useWb();
  const z = platz.zeile;
  const abo = z.art === "abo";
  const weitere = z.alle ? z.alle.length - z.eintraege.length : 0;
  const weiterePlatz = z.eintraege.length;
  return (
    <section
      aria-label={abo ? z.name : `Ad Set ${z.name}`}
      className={cn("absolute", abo ? "bg-(--wb-abo)" : "bg-(--wb-karte)/55")}
      style={{ left: platz.x, top: platz.y, width: platz.b, height: platz.h, boxShadow: `inset 0 0 0 ${abo ? 3 : 2}px ${TINTE}` }}
    >
      <header className="absolute flex flex-col justify-center gap-1" style={{ left: RAHMEN.sRand, right: RAHMEN.sRand, top: 8, height: RAHMEN.sKopf - 16 }}>
        <div className="flex min-w-0 items-center gap-2">
          <h4 className="min-w-0 truncate text-lg font-semibold leading-6 text-(--wb-tinte)" title={z.name}>
            {z.name}
          </h4>
          <StatusPill status={z.status} />
          <span className="flex-1" />
          {z.kommentar && (
            <span style={{ pointerEvents: "auto" }}>
              <KommentarKnopf ziel={{ schluessel: z.kommentar, titel: z.name, bewertbar: false }} />
            </span>
          )}
        </div>
        {z.stufe && (
          <p className="truncate text-[13px] leading-5 text-(--wb-tinte)/70" title={z.stufe}>
            {z.stufe}
          </p>
        )}
      </header>
      {z.eintraege.map((e, j) => (
        <AnzeigeKarteBrett key={e.key} e={e} x={platz.anzeigen[j].x} y={platz.anzeigen[j].y} />
      ))}
      {weitere > 0 && z.alle && (
        <button
          type="button"
          onClick={() => anzeigeOeffnen(z.alle![weiterePlatz].key, z.alle!.map((e) => e.key))}
          className={cn(BEDIENUNG, "absolute flex flex-col items-center justify-center gap-2 border-2 border-dashed border-(--wb-rand) bg-(--wb-karte)/70 text-(--wb-tinte) hover:bg-(--wb-karte) focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600")}
          style={{
            left: RAHMEN.sRand + (weiterePlatz % platz.spalten) * (GROESSE.anzeige.b + RAHMEN.anzeigeLuecke),
            top: RAHMEN.sKopf + Math.floor(weiterePlatz / platz.spalten) * (GROESSE.anzeige.h + RAHMEN.anzeigeLuecke),
            width: GROESSE.anzeige.b,
            height: GROESSE.anzeige.h,
            pointerEvents: "auto",
          }}
        >
          <span className="text-[40px] font-semibold leading-none tabular-nums">+{weitere}</span>
          <span className="text-base">{weitere === 1 ? "weiteres Creative" : "weitere Creatives"} ansehen</span>
        </button>
      )}
      {!z.eintraege.length && (
        <p className="absolute text-sm text-(--wb-tinte)/65" style={{ left: RAHMEN.sRand, right: RAHMEN.sRand, top: RAHMEN.sKopf }}>
          {z.leerText || "Noch keine Anzeigen."}
        </p>
      )}
    </section>
  );
}

/** Klick auf eine Karte öffnet die Detailansicht, außer auf Bedienelementen oder nach einer Zieh-Bewegung */
function useOeffnenKlick(oeffnen: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown(e: React.PointerEvent) {
      start.current = { x: e.clientX, y: e.clientY };
    },
    onClick(e: React.MouseEvent) {
      const s = start.current;
      start.current = null;
      if ((e.target as HTMLElement).closest("button, a, input, textarea, select, label, video, [role='group']")) return;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 5) return;
      oeffnen();
    },
  };
}

/**
 * Eine Anzeige zum Beurteilen. Klick oder Enter öffnet die Detailansicht mit dem ganzen Text. Mit der Tastatur:
 * Karte fokussieren, 1, 2 oder 3 bewertet den Hook (schwach, okay, stark).
 */
function AnzeigeKarteBrett({ e, x, y }: { e: AnzeigeEintrag; x: number; y: number }) {
  const { wb, passt, anzeigeBearbeiten, anzeigeOeffnen } = useWb();
  const a = e.a;
  const schluessel = eintragSchluessel(e);
  const titel = kennungOhneName(a) || a.name;
  const adsetPlanId = e.s?.planId ?? null;
  const planbar = !e.abo && !!a.planId && !!adsetPlanId && (a.status === "entwurf" || a.status === "geplant");
  const klick = useOeffnenKlick(() => anzeigeOeffnen(e.key));

  function taste(ev: React.KeyboardEvent<HTMLElement>) {
    if (ev.target !== ev.currentTarget || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (ev.key === "Enter") {
      ev.preventDefault();
      anzeigeOeffnen(e.key);
      return;
    }
    const w = ev.key === "1" ? 1 : ev.key === "2" ? 2 : ev.key === "3" ? 3 : null;
    if (!w) return;
    ev.preventDefault();
    const eigene = wb.bewertung(schluessel, "hook")?.eigene ?? null;
    void wb.bewerten(schluessel, "hook", eigene === w ? null : w).then((ok) => ok || toast.error("Bewertung nicht gespeichert. Bitte nochmal."));
  }

  return (
    <article
      tabIndex={0}
      onKeyDown={taste}
      {...klick}
      aria-label={`Anzeige ${titel}${e.abo ? `, ABO in ${e.abo.anzahlSets} Anzeigengruppen` : ""}. Enter öffnet die Anzeige.`}
      aria-keyshortcuts="Enter 1 2 3"
      className={cn(
        "absolute flex cursor-pointer flex-col border border-(--wb-rand) bg-(--wb-karte) transition-[opacity,box-shadow] hover:shadow-[0_8px_20px_-12px_var(--wb-schatten)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600 motion-reduce:transition-none",
        e.abo && "shadow-[5px_5px_0_-1px_var(--wb-karte),5px_5px_0_0_var(--wb-rand),10px_10px_0_-1px_var(--wb-karte),10px_10px_0_0_var(--wb-rand)]",
        !passt(schluessel) && "opacity-25"
      )}
      style={{ left: x, top: y, width: GROESSE.anzeige.b, height: GROESSE.anzeige.h, pointerEvents: "auto" }}
    >
      <Medien bildUrl={a.bildUrl} videoUrl={a.videoUrl ?? null} alt={`Anzeige ${titel}`} className="h-[375px] w-full shrink-0 border-b border-(--wb-rand)/15" />
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-sm font-semibold tabular-nums text-(--wb-tinte)", !kennungOhneName(a) && "font-medium")} title={a.name}>
            {titel}
          </span>
          <StatusPill status={e.status} />
          {planbar && (
            <button
              type="button"
              aria-label={`${titel} bearbeiten`}
              title={`${titel} bearbeiten`}
              onClick={() => anzeigeBearbeiten(adsetPlanId!, a.planId!)}
              className={cn(BEDIENUNG, "inline-flex size-8 shrink-0 items-center justify-center text-(--wb-tinte)/70 hover:bg-(--wb-tinte)/5 hover:text-(--wb-tinte) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600")}
            >
              <Pencil className="size-3.5" aria-hidden />
            </button>
          )}
          <KommentarKnopf ziel={{ schluessel, titel, bewertbar: true }} />
        </div>
        {a.hook ? (
          <p className="line-clamp-2 text-[15px] font-semibold leading-[21px] text-(--wb-tinte) [overflow-wrap:anywhere]">{zitat(a.hook)}</p>
        ) : (
          <p className="text-sm text-(--wb-tinte)/60">Kein Hook hinterlegt</p>
        )}
        {(a.winkel || e.abo) && (
          <div className="flex min-w-0 flex-wrap gap-1.5 overflow-hidden" style={{ maxHeight: 24 }}>
            {e.abo && <Chip stark>ABO · in {e.abo.anzahlSets} Anzeigengruppen</Chip>}
            {a.winkel && <Chip titel={a.winkel}>{a.winkel}</Chip>}
          </div>
        )}
        <span className="flex-1" />
        <BewertungBlock schluessel={schluessel} was={titel} />
      </div>
    </article>
  );
}

/** Kleiner Vermerk auf Karten (Winkel, ABO) */
function Chip({ children, titel, stark = false }: { children: React.ReactNode; titel?: string; stark?: boolean }) {
  return (
    <span title={titel} className={cn("inline-block max-w-full truncate border px-1.5 py-0.5 text-xs leading-4", stark ? "border-transparent bg-slate-900 font-medium text-white" : "border-(--wb-rand)/25 bg-(--wb-medien) text-(--wb-tinte)/80")}>
      {children}
    </span>
  );
}

// ─────────────── Creative zur Freigabe ───────────────

export function CreativeKarteKnoten({ data, selected }: NodeProps<CreativeKnoten>) {
  const { c } = data;
  const { passt, auswahl, auswahlUmschalten, anzeigeOeffnen } = useWb();
  const schluessel = `creative:${c.id}`;
  const freigegeben = c.approvalStatus === "approved";
  const status = freigabeStatus(c);
  const titel = c.name || "Creative";
  const klick = useOeffnenKlick(() => anzeigeOeffnen(schluessel));

  return (
    <article
      tabIndex={0}
      {...klick}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === "Enter") {
          e.preventDefault();
          anzeigeOeffnen(schluessel);
        }
      }}
      aria-label={`Creative ${titel}. Enter öffnet es mit dem ganzen Text.`}
      className={cn("relative flex size-full cursor-pointer flex-col border-2 border-(--wb-rand) bg-(--wb-karte) transition-opacity focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600", !passt(schluessel) && "opacity-25", selected && AUSWAHL_RING)}
    >
      <div className="flex h-12 min-w-0 shrink-0 items-center gap-2 px-3">
        {freigegeben ? (
          <span className="min-w-0 flex-1 truncate text-sm font-semibold text-(--wb-tinte)" title={titel}>
            {titel}
          </span>
        ) : (
          <label className={cn(BEDIENUNG, "flex min-w-0 flex-1 cursor-pointer items-center gap-2")}>
            <input type="checkbox" checked={auswahl.has(c.id)} onChange={() => auswahlUmschalten(c.id)} className="size-5 shrink-0 accent-(--wb-tinte)" aria-label={`${titel} für die Sammelfreigabe auswählen`} />
            <span className="truncate text-sm font-semibold text-(--wb-tinte)" title={titel}>
              {titel}
            </span>
          </label>
        )}
        <KommentarKnopf ziel={{ schluessel, titel, bewertbar: true }} />
      </div>
      <Medien bildUrl={c.bildUrl} videoUrl={c.mediaType === "video" ? c.videoUrl : null} alt={`Creative ${titel}`} className="h-[400px] w-full shrink-0 border-y border-(--wb-rand)/15" />
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden">
          {status && <Pill ton={status.ton}>{status.text}</Pill>}
          {c.hook ? <p className="line-clamp-2 text-[15px] font-semibold leading-[21px] text-(--wb-tinte) [overflow-wrap:anywhere]">{zitat(c.hook)}</p> : <p className="text-sm text-(--wb-tinte)/60">Kein Hook hinterlegt</p>}
          {c.angle && (
            <div className="flex min-w-0">
              <Chip titel={c.angle}>{c.angle}</Chip>
            </div>
          )}
        </div>
        <BewertungBlock schluessel={schluessel} was={titel} />
        <FreigabeSteuerung c={c} className="border-t border-(--wb-rand)/15 pt-2" />
      </div>
    </article>
  );
}

// ─────────────── Vorbild ───────────────

const VORBILD_STATUS: Record<Vorbild["status"], { text: string; ton: PillTon }> = {
  gemerkt: { text: "gemerkt", ton: "neutral" },
  in_plan: { text: "im Plan", ton: "plan" },
  nachgebaut: { text: "nachgebaut", ton: "live" },
  verworfen: { text: "verworfen", ton: "leise" },
};

export function VorbildKarteKnoten({ data, selected }: NodeProps<VorbildKnoten>) {
  const { v, imPlan } = data;
  const { passt, vorbildUebernehmen } = useWb();
  const schluessel = `vorbild:${v.id}`;
  const titel = v.seite || "Vorbild";
  const st = VORBILD_STATUS[v.status];
  return (
    <article aria-label={`Vorbild ${titel}`} className={cn("relative flex size-full flex-col border-2 border-(--wb-rand) bg-(--wb-karte) transition-opacity", !passt(schluessel) && "opacity-25", selected && AUSWAHL_RING)}>
      <Medien bildUrl={v.bildUrl ?? null} alt={`Vorbild von ${titel}`} className="h-[280px] w-full shrink-0 border-b border-(--wb-rand)/15" />
      <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold text-(--wb-tinte)" title={titel}>
            {titel}
          </h3>
          <Pill ton={st.ton}>{st.text}</Pill>
        </div>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-hidden">
          {v.hook ? <p className="line-clamp-3 text-base font-semibold leading-[22px] text-(--wb-tinte) [overflow-wrap:anywhere]">{zitat(v.hook)}</p> : <p className="text-sm text-(--wb-tinte)/60">Kein Hook notiert</p>}
          {v.angle && (
            <p className="truncate text-xs text-(--wb-tinte)/80">
              <span className="text-(--wb-tinte)/60">Angle </span>
              {v.angle}
            </p>
          )}
          {v.aktivTage !== null && v.aktivTage !== undefined && (
            <p className="text-xs text-(--wb-tinte)/65">
              läuft seit {v.aktivTage} {v.aktivTage === 1 ? "Tag" : "Tagen"}
            </p>
          )}
          {v.notiz && <p className="line-clamp-2 whitespace-pre-line text-xs text-(--wb-tinte)/70">{v.notiz}</p>}
          {imPlan.length > 0 && <p className="text-xs text-(--wb-tinte)/80">Im Plan als {imPlan.join(", ")}</p>}
        </div>
        <BewertungBlock schluessel={schluessel} was={titel} dicht />
        <div className="flex items-center gap-1 border-t border-(--wb-rand)/15 pt-2">
          <KommentarKnopf ziel={{ schluessel, titel, bewertbar: true }} />
          <span className="flex-1" />
          <a
            href={v.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${titel} in der Ad Library öffnen`}
            title="In der Ad Library öffnen"
            className={cn(BEDIENUNG, "inline-flex size-8 items-center justify-center text-(--wb-tinte)/70 hover:bg-(--wb-tinte)/5 hover:text-(--wb-tinte) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600")}
          >
            <ExternalLink className="size-4" aria-hidden />
          </a>
          {(v.status === "gemerkt" || v.status === "verworfen") && (
            <Button type="button" size="sm" variant="outline" className={cn(BEDIENUNG, "h-8 rounded-none border-(--wb-rand)")} onClick={() => vorbildUebernehmen(v.id)}>
              In den Plan übernehmen
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

// ─────────────── Zettel ───────────────

const ZETTEL_FELD =
  "w-full min-w-0 bg-transparent text-(--wb-tinte) placeholder:text-(--wb-tinte)/60 focus-visible:bg-(--wb-karte)/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600";

export function ZettelKarte({ id, type, data, selected }: NodeProps<ZettelKnoten>) {
  const { karte, inhalt } = data;
  const { wb, neuerZettel, ideePlanen } = useWb();
  const [fragen, setFragen] = useState(false);
  const idee = type === "idee";
  const titel = inhalt.titel || (idee ? "Idee ohne Titel" : "Notiz");

  function aendern(feld: keyof ZettelInhalt, wert: string) {
    const neu: ZettelInhalt = { ...inhalt, [feld]: wert };
    if ((feld === "angle" || feld === "hook") && !wert) delete neu[feld];
    wb.vormerken([{ ...karte, inhalt: neu }]);
  }

  async function loeschen() {
    const ok = await wb.zettelLoeschen(id);
    if (!ok) toast.error(`${idee ? "Idee" : "Notiz"} konnte nicht gelöscht werden. Bitte nochmal.`);
  }

  return (
    <article
      aria-label={idee ? `Idee ${titel}` : "Notiz"}
      className={cn("flex size-full flex-col shadow-[0_10px_22px_-12px_var(--wb-schatten)]", "wb-zettel", idee ? "bg-(--wb-idee)" : "bg-(--wb-notiz)", selected && AUSWAHL_RING)}
    >
      {fragen ? (
        <div role="group" aria-label={`${idee ? "Idee" : "Notiz"} löschen?`} className="flex h-10 shrink-0 items-center gap-1 bg-(--wb-karte) pl-2 pr-1">
          <span className="flex-1 text-xs font-medium text-(--wb-tinte)">{idee ? "Idee" : "Notiz"} löschen?</span>
          <Button type="button" size="xs" variant="ghost" className={cn(BEDIENUNG, "h-8 rounded-none px-2")} onClick={() => setFragen(false)}>
            Behalten
          </Button>
          <Button
            type="button"
            size="xs"
            variant="destructive"
            autoFocus
            className={cn(BEDIENUNG, "h-8 rounded-none px-2")}
            onClick={() => {
              setFragen(false);
              void loeschen();
            }}
          >
            Löschen
          </Button>
        </div>
      ) : (
        <div className="flex h-10 shrink-0 cursor-grab items-center gap-1 pl-2 pr-1 active:cursor-grabbing" title="Hier greifen zum Verschieben">
          <GripHorizontal className="size-4 text-(--wb-tinte)/60" aria-hidden />
          <span className="flex-1" />
          <KommentarKnopf ziel={{ schluessel: id, titel, bewertbar: false }} />
          {idee && !inhalt.geplantAls && (
            <Button type="button" size="xs" variant="outline" className={cn(BEDIENUNG, "h-8 rounded-none border-(--wb-rand) bg-transparent px-2 text-xs text-(--wb-tinte) hover:bg-(--wb-tinte)/5 hover:text-(--wb-tinte)")} onClick={() => ideePlanen(id)}>
              Planen
            </Button>
          )}
          <button
            type="button"
            aria-label={`${idee ? "Idee" : "Notiz"} löschen`}
            title={`${idee ? "Idee" : "Notiz"} löschen`}
            onClick={() => setFragen(true)}
            className={cn(BEDIENUNG, "inline-flex size-8 items-center justify-center text-(--wb-tinte)/60 hover:bg-(--wb-tinte)/5 hover:text-(--wb-tinte) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600")}
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-1 px-3 pb-3">
        {inhalt.geplantAls && (
          <p className="self-start border border-(--wb-rand) bg-(--wb-karte)/70 px-1.5 py-0.5 text-xs font-medium text-(--wb-tinte)">Geplant als {inhalt.geplantAls.kennung}</p>
        )}
        {idee && (
          <input
            aria-label="Titel der Idee"
            value={inhalt.titel}
            autoFocus={neuerZettel === id}
            maxLength={200}
            onChange={(e) => aendern("titel", e.target.value)}
            placeholder="Titel"
            className={cn(BEDIENUNG, ZETTEL_FELD, "h-8 px-1 text-base font-semibold")}
          />
        )}
        <textarea
          aria-label={idee ? "Worum geht es" : "Text der Notiz"}
          value={inhalt.text}
          autoFocus={!idee && neuerZettel === id}
          maxLength={4000}
          onChange={(e) => aendern("text", e.target.value)}
          placeholder={idee ? "Worum geht es?" : "Notiz"}
          className={cn(SCROLLBEREICH, ZETTEL_FELD, "min-h-0 flex-1 resize-none px-1 py-0.5 text-sm leading-5")}
        />
        {idee && (
          <div className="space-y-1 border-t border-(--wb-rand)/15 pt-1.5">
            <label className="flex items-center gap-2 text-xs">
              <span className="w-12 shrink-0 text-(--wb-tinte)/60">Angle</span>
              <input value={inhalt.angle ?? ""} maxLength={200} onChange={(e) => aendern("angle", e.target.value)} placeholder="z. B. Preis gegen Akustiker" className={cn(BEDIENUNG, ZETTEL_FELD, "h-7 px-1 text-xs")} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <span className="w-12 shrink-0 text-(--wb-tinte)/60">Hook</span>
              <input value={inhalt.hook ?? ""} maxLength={400} onChange={(e) => aendern("hook", e.target.value)} placeholder="Erster Satz der Anzeige" className={cn(BEDIENUNG, ZETTEL_FELD, "h-7 px-1 text-xs")} />
            </label>
          </div>
        )}
      </div>
    </article>
  );
}

// ─────────────── Funnel ───────────────

/** Pfeil zwischen zwei Stufen eines Funnels, auf halber Bildhöhe */
function Pfeil({ gestrichelt = false }: { gestrichelt?: boolean }) {
  return (
    <svg width={FUNNEL.pfeil} height={24} viewBox={`0 0 ${FUNNEL.pfeil} 24`} aria-hidden className="shrink-0" style={{ marginTop: FUNNEL.seiteBild / 2 - 12 }}>
      <line x1={10} y1={12} x2={FUNNEL.pfeil - 14} y2={12} style={{ stroke: TINTE }} strokeWidth={3} strokeDasharray={gestrichelt ? "6 6" : undefined} />
      <path d={`M ${FUNNEL.pfeil - 22} 4 L ${FUNNEL.pfeil - 10} 12 L ${FUNNEL.pfeil - 22} 20`} fill="none" style={{ stroke: TINTE }} strokeWidth={3} />
    </svg>
  );
}

/**
 * Eine Zielseite als Zeile von links nach rechts: Anzeigen, die dorthin führen (Stapel mit Zähler, darunter der
 * Seiten-Funnel der letzten 7 Tage aus PostHog), die Seite im Handy-Format, dann die Folgeschritte aus dem Plan.
 * Die Zeile hat keine eigene Position, sie wandert mit dem Bereich.
 */
export function FunnelZeile({ data }: NodeProps<FunnelKnoten>) {
  const { f, eintraege } = data;
  const { anzeigeOeffnen, funnelBearbeiten } = useWb();
  const { board } = useBoard();
  const bilder = f.anzeigen.filter((a) => a.bildUrl).slice(0, 3);
  const live = f.anzeigen.filter((a) => a.status === "live").length;
  const zaehler = funnelZaehler(f.anzeigen);
  const bildOben = FUNNEL.kopf + FUNNEL.oben;

  return (
    <article aria-label={`Funnel ${f.label}`} className="relative size-full" style={{ background: "var(--wb-rahmen)", boxShadow: `inset 0 0 0 3px ${TINTE}`, pointerEvents: "auto" }}>
      <header className="absolute flex min-w-0 items-center gap-3" style={{ left: FUNNEL.rand, right: FUNNEL.rand, top: 12, height: FUNNEL.kopf - 24 }}>
        <h3 className="min-w-0 truncate font-heading text-[26px] font-semibold leading-8 tracking-[-0.01em] text-(--wb-tinte)" title={f.label}>
          {f.label}
        </h3>
        <a href={f.url} target="_blank" rel="noopener noreferrer" aria-label={`${f.label} öffnen`} title={f.url} className={cn(BEDIENUNG, "inline-flex min-w-0 shrink items-center gap-1 text-sm font-medium text-blue-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600")}>
          <span className="truncate">{kurzUrl(f.url)}</span>
          <ExternalLink className="size-3.5 shrink-0" aria-hidden />
        </a>
        <span className="flex-1" />
        <Button type="button" size="sm" variant="outline" className={cn(BEDIENUNG, "h-9 shrink-0 rounded-none border-(--wb-rand) bg-(--wb-karte)")} onClick={() => funnelBearbeiten(f)}>
          <Pencil /> Schritte bearbeiten
        </Button>
      </header>

      <div className="absolute flex items-start" style={{ left: FUNNEL.rand, top: bildOben }}>
        {/* Anzeigen, die hierher führen */}
        <div className="flex shrink-0 flex-col items-center" style={{ width: FUNNEL.stapel, paddingTop: 32 }}>
          <button
            type="button"
            disabled={!eintraege.length}
            onClick={() => eintraege.length && anzeigeOeffnen(eintraege[0], eintraege)}
            aria-label={`${zaehler.zahl} ${zaehler.text} zu ${f.label} ansehen`}
            className={cn(BEDIENUNG, "group relative block h-[260px] w-[210px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600 disabled:cursor-default")}
          >
            {(bilder.length ? bilder : [null]).map((a, i, alle) => (
              <span
                key={a?.key ?? "leer"}
                className="absolute block h-[220px] w-[180px] overflow-hidden border-2 border-(--wb-rand) bg-(--wb-medien)"
                style={{ left: (alle.length - 1 - i) * 15, top: (alle.length - 1 - i) * 15, zIndex: alle.length - i }}
              >
                {a?.bildUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.bildUrl} alt="" loading="lazy" draggable={false} className="size-full object-cover" />
                ) : null}
              </span>
            ))}
          </button>
          <p className="mt-3 text-center text-[26px] font-semibold leading-8 tabular-nums text-(--wb-tinte)">{zaehler.zahl}</p>
          <p className="text-center text-sm text-(--wb-tinte)/70">
            {zaehler.text}
            {live ? `, ${live} live` : ""}
          </p>
          <div className="mt-4 w-full border-t-2 border-(--wb-rand) pt-3">
            <SeitenLeisteBrett schluessel={f.schluessel} label={f.label} />
          </div>
        </div>

        <Pfeil />

        {/* Zielseite */}
        <div className="shrink-0" style={{ width: FUNNEL.seite }}>
          <SeitenBild
            url={f.screenshotUrl}
            alt={`Zielseite ${f.label}, Handy-Screenshot`}
            className="border-2 border-(--wb-rand)"
            hoehe={FUNNEL.seiteBild}
            platzhalter={
              <span className="flex flex-col items-center gap-2 text-sm text-(--wb-tinte)/70">
                <Camera className="size-6" aria-hidden />
                Noch kein Screenshot
              </span>
            }
          />
          <div className="mt-3 space-y-2">
            <p className="truncate text-base font-semibold text-(--wb-tinte)" title={f.label}>
              Zielseite
            </p>
            <ScreenshotKnopf url={f.url} vorhanden={!!f.screenshotUrl} board className="w-full" />
            {f.screenshotStand && <p className="text-xs text-(--wb-tinte)/65">Stand {zeitpunkt(f.screenshotStand)}</p>}
          </div>
        </div>

        {f.schritte.map((s) => (
          <div key={s.id} className="flex shrink-0 items-start">
            <Pfeil />
            <div className="shrink-0" style={{ width: FUNNEL.schritt }}>
              <SeitenBild
                url={s.bildUrl}
                alt={`${s.label}, Screenshot`}
                className="border-2 border-(--wb-rand)"
                hoehe={FUNNEL.seiteBild}
                platzhalter={
                  <span className="flex flex-col items-center gap-2 text-sm text-(--wb-tinte)/65">
                    <ImageOff className="size-6" aria-hidden />
                    kein Bild
                  </span>
                }
              />
              <div className="mt-3 space-y-2">
                <p className="truncate text-base font-semibold text-(--wb-tinte)" title={s.label}>
                  {s.label}
                </p>
                {s.url && (
                  <a href={s.url} target="_blank" rel="noopener noreferrer" title={s.url} className={cn(BEDIENUNG, "flex min-w-0 items-center gap-1 text-sm font-medium text-blue-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600")}>
                    <span className="truncate">{kurzUrl(s.url)}</span>
                    <ExternalLink className="size-3.5 shrink-0" aria-hidden />
                  </a>
                )}
                {s.url && !s.bildUrl && <ScreenshotKnopf url={s.url} vorhanden={false} board className="w-full" />}
                {s.url && s.bildUrl && board.screenshotLaeuft[s.url] && <p className="text-xs text-(--wb-tinte)/65">Nimmt auf …</p>}
              </div>
            </div>
          </div>
        ))}

        <Pfeil gestrichelt />
        <button
          type="button"
          onClick={() => funnelBearbeiten(f)}
          className={cn(BEDIENUNG, "flex shrink-0 flex-col items-center justify-center gap-2 border-2 border-dashed border-(--wb-rand)/50 bg-(--wb-karte)/60 text-base font-medium text-(--wb-tinte)/75 hover:border-(--wb-rand) hover:text-(--wb-tinte) focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-600")}
          style={{ width: FUNNEL.neu, height: FUNNEL.schrittBild }}
        >
          <Plus className="size-6" aria-hidden />
          {f.schritte.length ? "Nächster Schritt" : "Schritt nach der Zielseite"}
        </button>
      </div>
    </article>
  );
}

export const KNOTEN_TYPEN = {
  bereich: BereichFlaeche,
  kampagne: KampagneRahmen,
  funnel: FunnelZeile,
  creative: CreativeKarteKnoten,
  vorbild: VorbildKarteKnoten,
  idee: ZettelKarte,
  notiz: ZettelKarte,
};
