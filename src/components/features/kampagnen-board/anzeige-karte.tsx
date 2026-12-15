"use client";

/**
 * KAMPAGNEN-BOARD · eine Anzeige als Karte in der Liste: Bild, Kennung, Status, Hook in zwei Zeilen, Winkel und die
 * Zahlen (Spend, Käufe Klick und View getrennt, CPA Klick). Klick oder Enter öffnet die Detailansicht mit dem ganzen
 * Sales Letter, Zielseite, Funnel und Technik (UTM, Abgleich, Vorbild).
 */

import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AnzeigeAnsicht, PlanStatus } from "@/types/kampagnen-board";
import { BearbeitenKnopf, Bild, LoeschenKnopf, Pill, ReihenfolgeKnoepfe, StatusPill, ZahlenReihe } from "./bausteine";
import { useBoard } from "./kontext";
import { entfernen, findeAnzeige, verschieben } from "./plan-ansicht";
import { kennungOhneName, zitat } from "./whiteboard/eintraege";

export function AnzeigeKarte({ a, erstes, letztes, onBearbeiten, onOeffnen }: { a: AnzeigeAnsicht; erstes: boolean; letztes: boolean; onBearbeiten: (id: string) => void; onOeffnen: () => void }) {
  const { planen, aendern, waehrung, zielCpaKonto } = useBoard();
  const titel = kennungOhneName(a) || a.name;
  const planbar = !!a.planId && (a.status === "entwurf" || a.status === "geplant");
  const zeigeZahlen = !!a.meta || !!a.zahlen;
  const start = useRef<{ x: number; y: number } | null>(null);

  function statusSetzen(s: PlanStatus) {
    if (!a.planId) return;
    const id = a.planId;
    aendern(`${titel} auf ${s === "geplant" ? "geplant" : "Entwurf"}`, (d) => {
      const f = findeAnzeige(d, id);
      if (f) f.anzeige.status = s;
    });
  }

  function klick(e: React.MouseEvent) {
    const s = start.current;
    start.current = null;
    if ((e.target as HTMLElement).closest("button, a, input, textarea, select, label, [role='group']")) return;
    // Text markieren ist kein Öffnen
    if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 5) return;
    onOeffnen();
  }

  return (
    // Dicht wie in der Liste gewollt: Bild links (96 px), Text und Zahlen rechts, auf jeder Breite
    <article
      tabIndex={0}
      aria-label={`Anzeige ${titel}. Enter öffnet die Anzeige.`}
      aria-keyshortcuts="Enter"
      onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
      onClick={klick}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && e.key === "Enter") {
          e.preventDefault();
          onOeffnen();
        }
      }}
      className="flex min-w-0 cursor-pointer flex-row overflow-hidden rounded-lg border border-slate-200 bg-white transition-colors hover:border-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
    >
      <Bild url={a.bildUrl} alt={a.name} className={cn("w-24 shrink-0 self-start border-r border-slate-200 bg-slate-100 object-contain", a.bildUrl ? "aspect-[4/5]" : "h-28")} />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5 text-[13px]">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className={cn("min-w-0 truncate font-semibold tabular-nums text-slate-900", !kennungOhneName(a) && "font-medium")} title={a.name}>
            {titel}
          </span>
          <StatusPill status={a.status} />
        </div>
        {a.hook && <p className="line-clamp-2 leading-snug text-slate-700 [overflow-wrap:anywhere]">{zitat(a.hook)}</p>}
        {a.winkel && (
          <Pill ton="leise" punkt={false} className="max-w-full self-start truncate">
            {a.winkel}
          </Pill>
        )}
        {zeigeZahlen && <ZahlenReihe zahlen={a.zahlen} waehrung={waehrung} zielCpa={zielCpaKonto} className="mt-auto grid-cols-3 gap-x-2 border-t border-slate-200 pt-1.5 sm:grid-cols-3" />}
        {planen && a.planId && (
          <div className="-mx-1 -mb-1 mt-auto flex flex-wrap items-center gap-y-1 border-t pt-1">
            <BearbeitenKnopf label={`${titel} bearbeiten`} onClick={() => onBearbeiten(a.planId!)} />
            <ReihenfolgeKnoepfe
              was={titel}
              erstes={erstes}
              letztes={letztes}
              onHoch={() => aendern(`${titel} verschoben`, (d) => { const f = findeAnzeige(d, a.planId); if (f) verschieben(f.adset.anzeigen, a.planId!, -1); })}
              onRunter={() => aendern(`${titel} verschoben`, (d) => { const f = findeAnzeige(d, a.planId); if (f) verschieben(f.adset.anzeigen, a.planId!, 1); })}
            />
            <LoeschenKnopf was={titel} onLoeschen={() => aendern(`${titel} gelöscht`, (d) => { const f = findeAnzeige(d, a.planId); if (f) entfernen(f.adset.anzeigen, a.planId!); })} />
            {planbar && (
              <Button type="button" variant="ghost" size="sm" className="ml-auto h-11 sm:h-8" onClick={() => statusSetzen(a.status === "entwurf" ? "geplant" : "entwurf")}>
                {a.status === "entwurf" ? "Auf geplant" : "Zu Entwurf"}
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
