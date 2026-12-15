"use client";

/**
 * KAMPAGNEN-BOARD · Seite (Agentur).
 *
 * Frage der Seite: Was läuft gerade im Konto, was ist geplant, und was soll als Nächstes live?
 *
 * Aufbau (APP-STRUKTUR-DOKTRIN B2): Seitenkopf mit der einen Hauptaktion „Konto neu lesen“, darunter der Zeitraum und
 * die Antwort in fünf Kennzahlen (uebersicht.tsx) mit einer Zeile Herkunft. Dann die Reiter als Ansichten derselben
 * Daten. Live, Geplant (mit Freigabe-Spalte) und Vergangenheit zeigen dieselbe Struktur Kampagne → Ad Set → Anzeigen
 * mit Funnel daneben (struktur/). Die freie Miro-Fläche (whiteboard/) ist nicht mehr eingebunden, der Code bleibt.
 */

import "./board.css";
import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Check, Loader2, Pencil, PlugZap, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { KeineBrand } from "@/components/layout/keine-brand";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { Hinweis } from "@/components/app/baukasten";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { cn } from "@/lib/utils";
import { KampagnenBoardView } from "./kampagnen-board-view";
import { BoardUebersicht, QuellenZeile } from "./uebersicht";
import { useKampagnenBoard, type BoardQuelle, type SpeicherStand, type Zeitraum } from "./use-kampagnen-board";
import { useWhiteboard } from "./whiteboard/use-whiteboard";
import type { StrukturReiter } from "./struktur/auswahl";
import { StrukturAnsicht, geplanteCreatives } from "./struktur/struktur-ansicht";
import type { WhiteboardAnsicht } from "@/types/whiteboard";

// Matrix nur laden, wenn der Reiter offen ist
const CreativeMatrix = dynamic(() => import("./matrix/creative-matrix").then((m) => m.CreativeMatrix), {
  ssr: false,
  loading: () => (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" aria-hidden /> Lade die Matrix …
    </div>
  ),
});

type Reiter = StrukturReiter | "funnels" | "liste" | "matrix";
const REITER: readonly (readonly [Reiter, string])[] = [
  ["live", "Live"],
  ["geplant", "Geplant"],
  ["vergangenheit", "Vergangenheit"],
  ["funnels", "Funnels"],
  ["liste", "Liste"],
  ["matrix", "Matrix"],
];

/** Alte Adresse ?ansicht=board (Miro-Fläche) landet auf Live */
function reiterAus(x: string | null): Reiter {
  return x === "geplant" || x === "vergangenheit" || x === "funnels" || x === "liste" || x === "matrix" ? x : "live";
}

const ZEITRAEUME: readonly (readonly [Zeitraum, string])[] = [
  ["7", "7 Tage"],
  ["28", "28 Tage"],
  ["seit_start", "seit Start"],
];

function istZeitraum(x: string | null): x is Zeitraum {
  return x === "7" || x === "28" || x === "seit_start";
}

export function KampagnenBoardSeite({ pfad = "/kampagnen-board" }: { pfad?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { brand } = useAktiveBrand();
  const z = searchParams.get("zeitraum");
  const [zeitraum, setZeitraum] = useState<Zeitraum>(istZeitraum(z) ? z : "28");
  const [reiter, setReiter] = useState<Reiter>(reiterAus(searchParams.get("ansicht")));

  useEffect(() => {
    // Sprungmarke behalten (z. B. #vorbilder aus dem Radar)
    router.replace(`${pfad}?zeitraum=${zeitraum}${reiter !== "live" ? `&ansicht=${reiter}` : ""}${window.location.hash}`, { scroll: false });
  }, [zeitraum, reiter, router, pfad]);

  if (!brand) return <KeineBrand titel="Kampagnen-Board" />;

  return <BoardBereich key={brand.id} clientId={brand.id} brandName={brand.name} zeitraum={zeitraum} onZeitraum={setZeitraum} reiter={reiter} onReiter={setReiter} />;
}

const SEGMENT = "min-h-9 rounded-md px-3 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-8";

function ZeitraumWahl({ zeitraum, onZeitraum }: { zeitraum: Zeitraum; onZeitraum: (z: Zeitraum) => void }) {
  return (
    <div role="radiogroup" aria-label="Zeitraum der Zahlen" className="flex w-fit rounded-lg bg-slate-100 p-1">
      {ZEITRAEUME.map(([w, l]) => (
        <button key={w} type="button" role="radio" aria-checked={zeitraum === w} onClick={() => onZeitraum(w)} className={cn(SEGMENT, zeitraum === w && "bg-white text-slate-900 shadow-sm")}>
          {l}
        </button>
      ))}
    </div>
  );
}

function BoardBereich({
  clientId,
  brandName,
  zeitraum,
  onZeitraum,
  reiter,
  onReiter,
}: {
  clientId: string;
  brandName: string;
  zeitraum: Zeitraum;
  onZeitraum: (z: Zeitraum) => void;
  reiter: Reiter;
  onReiter: (r: Reiter) => void;
}) {
  const wb = useWhiteboard(clientId);
  const { aufnehmen } = wb;
  const quelle = useMemo<BoardQuelle>(
    () => ({
      pfad: (cid, z) => `/api/clients/${cid}/whiteboard?zeitraum=${z}`,
      auspacken: (roh) => (roh as Partial<WhiteboardAnsicht>).board ?? null,
      onDaten: aufnehmen,
    }),
    [aufnehmen]
  );
  const board = useKampagnenBoard(clientId, zeitraum, quelle);
  const { ansicht, laedt, fehler, stand, kontoLaeuft } = board;
  const [planen, setPlanen] = useState(false);

  // Solange der Plan ungespeichert ist, darf die Brand oben nicht gewechselt werden (sonst ginge die Änderung verloren)
  const { setGesperrt } = useAktiveBrand();
  useEffect(() => {
    setGesperrt(board.ungespeichert ? "Der Plan wird noch gespeichert. Danach kannst du die Brand wechseln." : null);
    return () => setGesperrt(null);
  }, [board.ungespeichert, setGesperrt]);

  // Sprungmarke anfahren, sobald das Board zum ersten Mal steht
  const geladen = !!ansicht;
  useEffect(() => {
    if (!geladen || !window.location.hash) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "start" });
  }, [geladen]);

  async function kontoLesen() {
    const r = await board.kontoNeuLesen();
    if (r.ok) toast.success(r.meldung);
    else toast.error(r.meldung);
  }

  const verbunden = !!ansicht?.meta.verbunden;
  const kopf = (
    <SeitenKopf
      titel="Kampagnen-Board"
      text={<>Was bei {brandName} im Meta-Konto läuft, was geplant ist und was als Nächstes live geht.</>}
      aktionen={
        verbunden ? (
          <>
            <SpeicherAnzeige stand={stand} />
            <Button size="sm" onClick={kontoLesen} disabled={kontoLaeuft} className="h-9">
              {kontoLaeuft ? <Loader2 className="animate-spin" /> : <RefreshCw />} {kontoLaeuft ? "Lese Konto …" : "Konto neu lesen"}
            </Button>
          </>
        ) : undefined
      }
    />
  );

  if (!ansicht) {
    return (
      <div>
        {kopf}
        {fehler ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertTriangle className="size-4 shrink-0" aria-hidden /> <span className="min-w-0 flex-1">{fehler}</span>
            <Button size="sm" variant="outline" onClick={() => void board.laden()}>
              Neu laden
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="size-4 animate-spin" aria-hidden /> {laedt ? "Lade das Board …" : "Einen Moment …"}
          </div>
        )}
      </div>
    );
  }

  const m = ansicht.meta;
  const imPlan = geplanteCreatives(ansicht);
  const stati = ansicht.kampagnen.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen.map((a) => a.status)));
  const offeneFreigaben = wb.freigaben.filter((c) => !imPlan.has(c.id)).length;
  const zahlen: Partial<Record<Reiter, number>> = {
    live: stati.filter((x) => x === "live").length,
    geplant: stati.filter((x) => x === "geplant" || x === "entwurf").length + offeneFreigaben,
  };

  if (!m.verbunden)
    return (
      <div>
        {kopf}
        <div className="rounded-xl border border-dashed bg-white px-6 py-10 text-center">
          <PlugZap className="mx-auto size-6 text-slate-400" aria-hidden />
          <h2 className="mt-3 font-semibold text-slate-900">{ansicht.client.name} ist nicht mit Meta verbunden</h2>
          <p className="mx-auto mt-1 max-w-[55ch] text-sm text-muted-foreground">Das Board liest Kampagnen, Ad Sets und Anzeigen aus dem Werbekonto. Verbinde das Konto in den Einstellungen der Brand, danach steht hier der Plan neben dem, was live läuft.</p>
          <Link href="/brand" className="mt-4 inline-flex h-9 items-center rounded-lg bg-slate-900 px-3.5 text-sm font-medium text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
            Zu den Einstellungen
          </Link>
        </div>
      </div>
    );

  return (
    <div>
      {kopf}

      {/* Antwort: Zeitraum an einer Stelle, fünf Kennzahlen, einmal die Herkunft */}
      <section aria-label="Stand im Zeitraum" className={cn("space-y-4 transition-opacity", laedt && "opacity-60")}>
        <ZeitraumWahl zeitraum={zeitraum} onZeitraum={onZeitraum} />
        <BoardUebersicht ansicht={ansicht} freigaben={wb.freigaben} zeitraumText={ZEITRAEUME.find(([w]) => w === zeitraum)?.[1]} />
        <Hinweis>
          <QuellenZeile ansicht={ansicht} />
        </Hinweis>
      </section>

      {(m.importFehler || stand.art === "konflikt" || stand.art === "fehler" || fehler) && (
        <div className="mt-6 space-y-3">
          {m.importFehler && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 [overflow-wrap:anywhere]">Letzter Import fehlgeschlagen: {m.importFehler.replace(/[.\s]+$/, "")}. Die Zahlen sind vom letzten erfolgreichen Lesen.</span>
            </div>
          )}
          {stand.art === "konflikt" && (
            <div role="alert" className="sticky top-2 z-30 space-y-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 shadow-md">
              <p className="flex items-start gap-2 font-medium">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Jemand hat den Plan gerade geändert.
              </p>
              <p>
                Die Seite zeigt jetzt den neuen Stand. Deine Änderung ist noch nicht gespeichert: {stand.beschreibungen.join(", ")}. Du kannst sie auf den neuen Stand anwenden oder verwerfen.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={board.erneutAnwenden}>
                  Meine Änderung erneut anwenden
                </Button>
                <Button size="sm" variant="ghost" onClick={board.verwerfen}>
                  Verwerfen
                </Button>
              </div>
            </div>
          )}
          {stand.art === "fehler" && (
            <div role="alert" className="sticky top-2 z-30 space-y-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-md">
              <p className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> Nicht gespeichert: {stand.meldung}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={board.nochmal}>
                  Nochmal speichern
                </Button>
                <Button size="sm" variant="ghost" onClick={board.verwerfen}>
                  Verwerfen und neu laden
                </Button>
              </div>
            </div>
          )}
          {fehler && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">
              {fehler}
            </p>
          )}
        </div>
      )}

      {/* Ansichten derselben Daten */}
      <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200">
        <div role="tablist" aria-label="Ansicht" className="-mb-px flex gap-1">
          {REITER.map(([r, l]) => (
            <button
              key={r}
              id={`reiter-${r}`}
              type="button"
              role="tab"
              aria-selected={reiter === r}
              aria-controls={`reiterinhalt-${r}`}
              onClick={() => onReiter(r)}
              className={cn(
                "min-h-11 border-b-2 border-transparent px-3 text-sm font-medium text-slate-500 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-400",
                reiter === r && "border-slate-900 text-slate-900"
              )}
            >
              {l}
              {zahlen[r] !== undefined && <span className="ml-1.5 text-xs font-normal tabular-nums text-slate-500">{zahlen[r]}</span>}
            </button>
          ))}
        </div>
        {reiter === "liste" && (
          <Button variant={planen ? "default" : "outline"} size="sm" aria-pressed={planen} onClick={() => setPlanen((x) => !x)} className="mb-2 h-9">
            {planen ? <Check /> : <Pencil />} {planen ? "Fertig" : "Plan bearbeiten"}
          </Button>
        )}
      </div>

      <div id={`reiterinhalt-${reiter}`} role="tabpanel" aria-labelledby={`reiter-${reiter}`} className={cn("pt-6 transition-opacity", laedt && reiter === "liste" && "opacity-60")}>
        {reiter === "live" || reiter === "geplant" || reiter === "vergangenheit" || reiter === "funnels" ? (
          <StrukturAnsicht reiter={reiter} board={board} ansicht={ansicht} wb={wb} />
        ) : reiter === "matrix" ? (
          <CreativeMatrix clientId={clientId} />
        ) : (
          <KampagnenBoardView board={board} ansicht={ansicht} planen={planen} wb={wb} />
        )}
      </div>
    </div>
  );
}

function SpeicherAnzeige({ stand }: { stand: SpeicherStand }) {
  return (
    <span aria-live="polite" className="inline-flex min-h-9 items-center gap-1.5 text-xs text-muted-foreground">
      {stand.art === "laeuft" && (
        <>
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Speichert …
        </>
      )}
      {stand.art === "ruhe" && stand.gespeichertAm && (
        <>
          <Check className="size-3.5 text-emerald-700" aria-hidden /> Gespeichert {stand.gespeichertAm.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}
        </>
      )}
    </span>
  );
}
