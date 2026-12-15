"use client";

/**
 * KREIS · Produktion am Vorschlag (Morgenbrief).
 *
 * „Produzieren“ öffnet einen kleinen Dialog: Bild (NanoBanana) oder Video (KnightVision, Bewegung aus dem Startbild).
 * Bei Video zuerst Länge, Qualität und Format, dann der Kostenvoranschlag, erst danach Bestätigen. Laufende und fertige
 * Aufträge stehen am Vorschlag, laufende werden alle acht Sekunden abgefragt.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Clapperboard, ExternalLink, ImageIcon, Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { VorschlagAnsicht } from "@/types/growth-loop";
import {
  VIDEO_FORMATE,
  VIDEO_QUALITAETEN,
  type Kostenvoranschlag,
  type ProduktionsArt,
  type ProduktionsJobAnsicht,
  type VideoFormat,
  type VideoOption,
  type VideoQualitaet,
} from "@/types/produktion";
import { ALTE_OBERFLAECHE } from "@/config/features";

const LAENGEN = [5, 8, 10] as const;
const POLL_MS = 8_000;

const aktiv = (j: ProduktionsJobAnsicht) => j.status === "wartet" || j.status === "laeuft";
const neuesteZuerst = (a: ProduktionsJobAnsicht, b: ProduktionsJobAnsicht) => b.createdAt.localeCompare(a.createdAt);

function centAlsDollar(cents: number): string {
  return `${(cents / 100).toFixed(2).replace(".", ",")} $`;
}

// ---------- Aufträge laden und abfragen ----------

/** Aufträge des Kunden; laufende werden abgefragt, bis sie fertig oder gescheitert sind. */
export function useProduktionsJobs(clientId: string, neuLaden: unknown) {
  const [jobs, setJobs] = useState<ProduktionsJobAnsicht[]>([]);
  const fragtGerade = useRef(false);

  const laden = useCallback(async () => {
    if (!clientId) return;
    try {
      const res = await fetch(`/api/clients/${clientId}/produktion`);
      if (!res.ok) return;
      const d = (await res.json()) as { jobs?: ProduktionsJobAnsicht[] };
      setJobs(d.jobs ?? []);
    } catch {
      // Liste bleibt, wie sie ist
    }
  }, [clientId]);

  useEffect(() => {
    void laden();
  }, [laden, neuLaden]);

  const aktiveIds = jobs.filter(aktiv).map((j) => j.id).join(",");
  useEffect(() => {
    if (!aktiveIds || !clientId) return;
    const t = setInterval(async () => {
      if (fragtGerade.current) return;
      fragtGerade.current = true;
      try {
        const antworten = await Promise.all(
          aktiveIds.split(",").map((id) =>
            fetch(`/api/clients/${clientId}/produktion/${id}`)
              .then((r) => (r.ok ? (r.json() as Promise<{ job: ProduktionsJobAnsicht }>) : null))
              .catch(() => null),
          ),
        );
        setJobs((alt) => {
          const nachId = new Map(alt.map((j) => [j.id, j]));
          for (const a of antworten) if (a?.job) nachId.set(a.job.id, a.job);
          return [...nachId.values()].sort(neuesteZuerst);
        });
      } finally {
        fragtGerade.current = false;
      }
    }, POLL_MS);
    return () => clearInterval(t);
  }, [aktiveIds, clientId]);

  const hinzufuegen = useCallback((neu: ProduktionsJobAnsicht[]) => {
    setJobs((alt) => {
      const nachId = new Map(alt.map((j) => [j.id, j]));
      for (const j of neu) nachId.set(j.id, j);
      return [...nachId.values()].sort(neuesteZuerst);
    });
  }, []);

  return { jobs, hinzufuegen, laden };
}

// ---------- Knopf und Dialog ----------

export function ProduzierenKnopf({ clientId, vorschlag, onGestartet, disabled }: { clientId: string; vorschlag: VorschlagAnsicht; onGestartet: (jobs: ProduktionsJobAnsicht[]) => void; disabled?: boolean }) {
  const [offen, setOffen] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" className="h-8 gap-1" disabled={disabled} onClick={() => setOffen(true)}>
        <Wand2 className="h-3.5 w-3.5" /> Produzieren
      </Button>
      {offen && <ProduzierenDialog clientId={clientId} vorschlag={vorschlag} onClose={() => setOffen(false)} onGestartet={onGestartet} />}
    </>
  );
}

function Auswahl<T extends string | number>({ label, werte, wert, onWahl, anzeige, disabled }: { label: string; werte: readonly T[]; wert: T; onWahl: (w: T) => void; anzeige?: (w: T) => string; disabled?: boolean }) {
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {werte.map((w) => (
          <button
            key={String(w)}
            type="button"
            role="radio"
            aria-checked={w === wert}
            disabled={disabled}
            onClick={() => onWahl(w)}
            className={cn(
              "h-11 min-w-14 rounded-md border px-3 text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-9",
              w === wert ? "border-foreground bg-foreground text-background" : "bg-background hover:bg-muted",
            )}
          >
            {anzeige ? anzeige(w) : String(w)}
          </button>
        ))}
      </div>
    </div>
  );
}

function ProduzierenDialog({ clientId, vorschlag, onClose, onGestartet }: { clientId: string; vorschlag: VorschlagAnsicht; onClose: () => void; onGestartet: (jobs: ProduktionsJobAnsicht[]) => void }) {
  const [art, setArt] = useState<ProduktionsArt>(vorschlag.brief?.format === "video" ? "video" : "bild");
  const [sekunden, setSekunden] = useState<number>(8);
  const [qualitaet, setQualitaet] = useState<VideoQualitaet>("1080p");
  const [format, setFormat] = useState<VideoFormat>("9:16");
  const [voranschlag, setVoranschlag] = useState<Kostenvoranschlag | null>(null);
  /** Für welche Anfrage (Länge, Qualität, Format) der angezeigte Voranschlag gilt; weicht sie ab, wird noch gerechnet */
  const [geladenFuer, setGeladenFuer] = useState<string | null>(null);
  const [kostenFehler, setKostenFehler] = useState<string | null>(null);
  const [modell, setModell] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Kostenvoranschlag, kostenlos: liefert Bild- und Video-Verfügbarkeit, Modelle, Guthaben und ob ein Startbild da ist
  const anfrageSchluessel = `${sekunden}|${qualitaet}|${format}`;
  const laedt = geladenFuer !== anfrageSchluessel;
  useEffect(() => {
    let abbruch = false;
    const schluessel = `${sekunden}|${qualitaet}|${format}`;
    const q = new URLSearchParams({ art: "video", sekunden: String(sekunden), qualitaet, format });
    fetch(`/api/clients/${clientId}/vorschlaege/${vorschlag.id}/produzieren?${q.toString()}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Kosten nicht abrufbar");
        return d as Kostenvoranschlag;
      })
      .then((d) => {
        if (abbruch) return;
        setVoranschlag(d);
        setKostenFehler(null);
        setModell((m) => (m && d.video.optionen.some((o) => o.modell === m) ? m : (d.video.optionen[0]?.modell ?? null)));
      })
      .catch((e: unknown) => {
        if (!abbruch) setKostenFehler(e instanceof Error ? e.message : "Kosten nicht abrufbar");
      })
      .finally(() => {
        if (!abbruch) setGeladenFuer(schluessel);
      });
    return () => {
      abbruch = true;
    };
  }, [clientId, vorschlag.id, sekunden, qualitaet, format]);

  const option: VideoOption | null = voranschlag?.video.optionen.find((o) => o.modell === modell) ?? null;
  const guthaben = voranschlag?.video.guthaben ?? null;
  const guthabenReicht = !option || guthaben === null || guthaben >= option.credits;
  const bildNoetig = art === "video" && voranschlag !== null && !voranschlag.startbildDa;
  const kannBild = !!voranschlag?.bild.verfuegbar;
  const kannVideo = !!voranschlag?.video.verfuegbar && !!option && guthabenReicht && (!bildNoetig || kannBild);
  const kannStarten = !laedt && !busy && (art === "bild" ? kannBild : kannVideo);

  async function starten() {
    if (!kannStarten) return;
    setBusy(true);
    try {
      const body = art === "bild" ? { art } : { art, modell: option?.modell, sekunden, qualitaet, format, bestaetigteCredits: option?.credits };
      const res = await fetch(`/api/clients/${clientId}/vorschlaege/${vorschlag.id}/produzieren`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (!res.ok) {
        const daten = d.daten as { optionen?: VideoOption[]; guthaben?: number } | null;
        if (daten?.optionen && voranschlag) {
          // Neuer Preis: zeigen und erneut bestätigen lassen
          setVoranschlag({ ...voranschlag, video: { ...voranschlag.video, optionen: daten.optionen, guthaben: daten.guthaben ?? voranschlag.video.guthaben } });
        }
        throw new Error(d.error || "Produktion fehlgeschlagen");
      }
      toast.success(d.message || "Gestartet");
      onGestartet(d.jobs ?? []);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Produktion fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  const knopfText = art === "bild" ? "Bild erzeugen" : option ? `Bestätigen: ${option.credits} Credits` : "Bestätigen";

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Produzieren</DialogTitle>
          <DialogDescription className="break-words">{vorschlag.titel}</DialogDescription>
        </DialogHeader>

        <Auswahl<ProduktionsArt> label="Was entsteht" werte={["bild", "video"]} wert={art} onWahl={setArt} anzeige={(w) => (w === "bild" ? "Bild" : "Video")} disabled={busy} />

        {art === "bild" && (
          <div className="space-y-2 text-sm">
            <p className="text-muted-foreground">NanoBanana erzeugt ein Bild aus Bildidee, Hook und der Bildsprache des Markenprofils. Es landet als Entwurf in den Creatives, dort gibst du frei.</p>
            {voranschlag && (
              <p>
                Kosten etwa <span className="font-medium tabular-nums">{centAlsDollar(voranschlag.bild.kostenCents)}</span> vom Zovany-Guthaben.
                {voranschlag.startbildDa && " Das Creative hat schon ein Bild, das neue ersetzt es."}
              </p>
            )}
            {voranschlag && !voranschlag.bild.verfuegbar && <Hinweis text={voranschlag.bild.hinweis ?? "Kein NanoBanana-Schlüssel."} link />}
          </div>
        )}

        {art === "video" && (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">KnightVision bewegt das Startbild. Das Motiv kommt aus dem Bild, der Prompt steuert nur die Bewegung.</p>
            <Auswahl label="Länge" werte={LAENGEN} wert={sekunden as (typeof LAENGEN)[number]} onWahl={setSekunden} anzeige={(w) => `${w} s`} disabled={busy} />
            <Auswahl label="Qualität" werte={VIDEO_QUALITAETEN} wert={qualitaet} onWahl={setQualitaet} disabled={busy} />
            <Auswahl label="Format" werte={VIDEO_FORMATE} wert={format} onWahl={setFormat} disabled={busy} />

            {voranschlag && !voranschlag.video.verfuegbar && <Hinweis text="KnightVision-Schlüssel unter Einstellungen eintragen." link />}
            {voranschlag?.video.verfuegbar && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-muted-foreground">Modell</div>
                {voranschlag.video.optionen.length === 0 && !laedt && <Hinweis text={voranschlag.video.hinweis ?? "Kein passendes Modell."} />}
                <div role="radiogroup" aria-label="Modell" className="space-y-1.5">
                  {voranschlag.video.optionen.map((o) => (
                    <button
                      key={o.modell}
                      type="button"
                      role="radio"
                      aria-checked={o.modell === modell}
                      disabled={busy}
                      onClick={() => setModell(o.modell)}
                      className={cn(
                        "flex min-h-11 w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-9",
                        o.modell === modell ? "border-foreground bg-muted/60" : "hover:bg-muted/40",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="font-medium">{o.label}</span>
                        <span className="text-muted-foreground"> · {o.dauer} s{o.hinweis ? ` · ${o.hinweis}` : ""}</span>
                      </span>
                      <span className="shrink-0 tabular-nums">{o.credits} Credits</span>
                    </button>
                  ))}
                </div>
                {option && (
                  <div className={cn("rounded-md border px-3 py-2", guthabenReicht ? "bg-muted/30" : "border-red-500/40 bg-red-500/5 text-red-800")}>
                    <span className="font-medium">{option.label}, {option.dauer} s, {option.credits} Credits</span>
                    {guthaben !== null && <span className="tabular-nums">, Guthaben {guthaben}</span>}
                    {!guthabenReicht && <div className="mt-1 text-xs">Das Guthaben reicht nicht. Im KnightVision-Dashboard aufladen.</div>}
                  </div>
                )}
              </div>
            )}
            {bildNoetig && (
              <p className="text-muted-foreground">
                Noch kein Startbild: zuerst entsteht das Bild mit NanoBanana (etwa {centAlsDollar(voranschlag?.bild.kostenCents ?? 0)}), das Video startet, sobald das Bild da ist.
                {!kannBild && " Dafür fehlt der NanoBanana-Schlüssel."}
              </p>
            )}
          </div>
        )}

        {laedt && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> Kosten werden geprüft
          </div>
        )}
        {kostenFehler && <Hinweis text={kostenFehler} />}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Abbrechen
          </Button>
          <Button onClick={starten} disabled={!kannStarten} className="gap-1.5">
            {busy ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> : null} {knopfText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Hinweis({ text, link }: { text: string; link?: boolean }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-sm text-amber-800">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 break-words">
        {text}
        {link && (
          <>
            {" "}
            <Link href="/settings?tab=api-keys" className="underline underline-offset-2">
              Zu den Einstellungen
            </Link>
          </>
        )}
      </span>
    </div>
  );
}

// ---------- Aufträge am Vorschlag ----------

const STATUS_TEXT: Record<ProduktionsJobAnsicht["status"], string> = { wartet: "wartet", laeuft: "läuft", fertig: "fertig", fehler: "Fehler" };
const STATUS_CLASS: Record<ProduktionsJobAnsicht["status"], string> = {
  wartet: "border-border text-muted-foreground",
  laeuft: "border-sky-500/30 bg-sky-500/10 text-sky-700",
  fertig: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700",
  fehler: "border-red-500/30 bg-red-500/10 text-red-700",
};

export function JobListe({ clientId, jobs }: { clientId: string; jobs: ProduktionsJobAnsicht[] }) {
  if (!jobs.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {jobs.map((j) => (
        <JobZeile key={j.id} clientId={clientId} j={j} />
      ))}
    </div>
  );
}

function JobZeile({ clientId, j }: { clientId: string; j: ProduktionsJobAnsicht }) {
  const details = [
    j.modellLabel,
    j.art === "video" && j.sekunden ? `${j.sekunden} s` : null,
    j.art === "video" ? j.qualitaet : null,
    j.art === "video" ? j.format : null,
    j.kostenCredits !== null ? `${j.kostenCredits} Credits` : null,
    j.kostenCents !== null ? centAlsDollar(j.kostenCents) : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-2.5 rounded-lg border bg-muted/20 p-2.5 sm:flex-row sm:items-start">
      <Vorschau j={j} />
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {j.art === "video" ? <Clapperboard className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden /> : <ImageIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
          <span className="font-medium">{j.art === "video" ? "Video" : "Bild"}</span>
          <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium", STATUS_CLASS[j.status])}>
            {aktiv(j) && <Loader2 className="h-3 w-3 motion-safe:animate-spin" aria-hidden />}
            {STATUS_TEXT[j.status]}
          </span>
          <span className="min-w-0 break-words text-xs text-muted-foreground">{details.join(" · ")}</span>
        </div>
        {j.status === "laeuft" && j.fortschritt !== null && (
          <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(j.fortschritt)} aria-label="Fortschritt">
            <div className="h-full rounded-full bg-sky-600 transition-[width] duration-500" style={{ width: `${Math.max(3, Math.min(100, j.fortschritt))}%` }} />
          </div>
        )}
        {j.status !== "fehler" && <div className="text-xs text-muted-foreground">{j.stand}</div>}
        {j.fehler && <div className="break-words text-xs text-red-700">{j.fehler}</div>}
        {j.creativeId && ALTE_OBERFLAECHE && (
          <Link href={`/clients/${clientId}?tab=creatives`} className="inline-flex items-center gap-1 text-xs underline underline-offset-2 hover:text-foreground">
            In Creatives öffnen <ExternalLink className="h-3 w-3" aria-hidden />
          </Link>
        )}
      </div>
    </div>
  );
}

function Vorschau({ j }: { j: ProduktionsJobAnsicht }) {
  if (j.art === "video" && j.videoUrl) {
    return <video src={j.videoUrl} poster={j.bildUrl ?? undefined} controls muted playsInline preload="metadata" className="max-h-48 w-full max-w-full rounded-md bg-black object-contain sm:max-h-40 sm:w-24" />;
  }
  if (j.bildUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={j.bildUrl} alt={j.art === "video" ? "Startbild des Videos" : "Erzeugtes Bild"} className="max-h-48 w-full max-w-full rounded-md object-contain sm:max-h-40 sm:w-24" loading="lazy" />;
  }
  return null;
}
