"use client";

/**
 * KAMPAGNEN-BOARD · Detailansicht „Anzeige öffnen“ (Board und Liste).
 *
 * Absicht: Du willst eine Anzeige so beurteilen, wie sie im Feed steht, und den ganzen Sales Letter in Ruhe lesen,
 * dann Creative und Hook bewerten, kommentieren und zur nächsten Anzeige weiter. Links das Medium in voller Größe,
 * rechts eine Lesespalte (rund 65 Zeichen, 16 bis 17 px, Zeilenabstand 1,6). Technik (Kennung, UTM, Meta, Ad Set)
 * steht eingeklappt unten, Zahlen nur, wenn die Ansicht aus der Liste kommt. „Auf der Seite“ (PostHog, 7 Tage) zeigt
 * beide Ansichten, bei ABO-Sammelkarten als Summe der Mitglieder.
 *
 * Seitenpanel, auf dem Handy Vollbild. Pfeile oben oder die Pfeiltasten blättern im selben Bereich.
 */

import "./board.css";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Pencil, Volume2, VolumeX, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CTA_LABELS } from "@/components/ui/meta-ad-preview";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { AdSetAnsicht, AnzeigeAnsicht, BoardStatus, FunnelAnsicht, Zielseite } from "@/types/kampagnen-board";
import type { CreativeKarte } from "@/types/whiteboard";
import { Pill, type PillTon, StatusPill, ZahlenReihe } from "./bausteine";
import { ABGLEICH_LABEL, KEINE_DATEN, spanne, zeitpunkt } from "./format";
import { FunnelMini, eintragKeys, funnelFuer } from "./funnel";
import { useBoard } from "./kontext";
import { AufDerSeite } from "./seiten-funnel/detail";
import { eintragSchluessel, kennungOhneName, kurzUrl, zitat, type AboGruppe, type AnzeigeEintrag } from "./whiteboard/eintraege";
import { FreigabeSteuerung, freigabeStatus } from "./whiteboard/freigabe-steuerung";
import { BewertungNotizen, KommentarFaden } from "./whiteboard/kommentar-panel";

export type DetailEintrag = { art: "anzeige"; e: AnzeigeEintrag } | { art: "creative"; c: CreativeKarte };

export function detailKey(d: DetailEintrag): string {
  return d.art === "anzeige" ? d.e.key : `creative:${d.c.id}`;
}

/** Was die Ansicht zeigt, gleich für Anzeigen und Creatives zur Freigabe */
interface Inhalt {
  titel: string;
  untertitel: string | null;
  schluessel: string;
  status: { text?: string; ton?: PillTon; board?: BoardStatus };
  bildUrl: string | null;
  videoUrl: string | null;
  hook: string | null;
  hookAusText: boolean;
  winkel: string | null;
  headline: string | null;
  primaryText: string | null;
  beschreibung: string | null;
  cta: string | null;
  zielseite: Zielseite | null;
  funnelKeys: string[];
}

function inhaltVon(d: DetailEintrag): Inhalt {
  if (d.art === "creative") {
    const c = d.c;
    const st = freigabeStatus(c);
    return {
      titel: c.name || "Creative",
      untertitel: "Zur Freigabe",
      schluessel: `creative:${c.id}`,
      status: st ? { text: st.text, ton: st.ton } : { text: "wartet auf Freigabe", ton: "plan" },
      bildUrl: c.bildUrl,
      videoUrl: c.mediaType === "video" ? c.videoUrl : null,
      hook: c.hook ?? null,
      hookAusText: !!c.hookAusText,
      winkel: c.angle,
      headline: c.headline || null,
      primaryText: c.primaryText || null,
      beschreibung: null,
      cta: c.cta || null,
      zielseite: c.zielUrl ? { label: kurzUrl(c.zielUrl), url: c.zielUrl } : null,
      funnelKeys: [],
    };
  }
  const { a, k } = d.e;
  return {
    titel: kennungOhneName(a) || a.name,
    untertitel: [kennungOhneName(a) ? a.name : null, k?.name].filter(Boolean).join(" · ") || null,
    schluessel: eintragSchluessel(d.e),
    status: { board: d.e.status },
    bildUrl: a.bildUrl,
    videoUrl: a.videoUrl ?? null,
    hook: a.hook,
    hookAusText: !!a.hookAusText,
    winkel: a.winkel,
    headline: a.headline,
    primaryText: a.primaryText,
    beschreibung: a.beschreibung ?? null,
    cta: a.cta,
    zielseite: a.zielseite ?? (a.meta?.linkUrl ? { label: kurzUrl(a.meta.linkUrl), url: a.meta.linkUrl } : null),
    funnelKeys: eintragKeys(d.e),
  };
}

// ─────────────── Hülle ───────────────

export function AnzeigeDetail({
  eintraege,
  aktiv,
  onAktiv,
  onSchliessen,
  zahlen = false,
  onBearbeiten,
}: {
  eintraege: DetailEintrag[];
  /** Schlüssel des offenen Eintrags (detailKey), null = zu */
  aktiv: string | null;
  onAktiv: (key: string) => void;
  onSchliessen: () => void;
  /** Zahlen zeigen (nur im Reiter Liste) */
  zahlen?: boolean;
  /** Plan-Anzeige bearbeiten (Ad-Set-Plan-ID, Anzeigen-Plan-ID) */
  onBearbeiten?: (adsetId: string, anzeigeId: string) => void;
}) {
  const index = aktiv ? eintraege.findIndex((d) => detailKey(d) === aktiv) : -1;
  const d = index >= 0 ? eintraege[index] : null;
  // Beim Schließen bleibt der letzte Inhalt stehen, bis das Panel ausgeblendet ist
  const [zuletzt, setZuletzt] = useState<{ d: DetailEintrag; index: number } | null>(null);
  if (d && (zuletzt?.d !== d || zuletzt.index !== index)) setZuletzt({ d, index });
  const zeigen = d ?? zuletzt?.d ?? null;
  const zeigeIndex = d ? index : zuletzt?.index ?? 0;

  // Eintrag ist verschwunden (z. B. hochgeladen): Ansicht schließen
  useEffect(() => {
    if (aktiv && index < 0) onSchliessen();
  }, [aktiv, index, onSchliessen]);

  const vorher = index > 0 ? detailKey(eintraege[index - 1]) : null;
  const nachher = index >= 0 && index < eintraege.length - 1 ? detailKey(eintraege[index + 1]) : null;

  function taste(e: React.KeyboardEvent) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if ((e.target as HTMLElement).closest("input, textarea, select, video, [contenteditable='true']")) return;
    const ziel = e.key === "ArrowLeft" ? vorher : e.key === "ArrowRight" ? nachher : null;
    if (!ziel) return;
    e.preventDefault();
    onAktiv(ziel);
  }

  const inhalt = zeigen ? inhaltVon(zeigen) : null;
  const planbar = zeigen?.art === "anzeige" && !zeigen.e.abo && !!zeigen.e.a.planId && !!zeigen.e.s?.planId && (zeigen.e.a.status === "entwurf" || zeigen.e.a.status === "geplant");
  const knopf = "size-11 text-slate-600 hover:text-slate-900 sm:size-9";

  return (
    <Sheet open={!!d} onOpenChange={(o) => !o && onSchliessen()}>
      <SheetContent
        side="right"
        showCloseButton={false}
        onKeyDown={taste}
        className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl data-[side=right]:lg:max-w-[1024px]"
      >
        {zeigen && inhalt && (
          <>
            <header className="flex min-w-0 items-center gap-1 border-b py-1.5 pl-1.5 pr-1.5 sm:gap-2 sm:pl-3 sm:pr-3">
              <div role="group" aria-label="Blättern" className="flex shrink-0 items-center">
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Vorherige Anzeige" title="Vorherige Anzeige (Pfeil links)" disabled={!vorher} onClick={() => vorher && onAktiv(vorher)} className={knopf}>
                  <ChevronLeft />
                </Button>
                <span className="min-w-[4.5rem] text-center text-xs tabular-nums text-slate-600" aria-live="polite">
                  {zeigeIndex + 1} von {eintraege.length || 1}
                </span>
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Nächste Anzeige" title="Nächste Anzeige (Pfeil rechts)" disabled={!nachher} onClick={() => nachher && onAktiv(nachher)} className={knopf}>
                  <ChevronRight />
                </Button>
              </div>
              <div className="min-w-0 flex-1 px-1">
                <SheetTitle className="truncate text-base font-semibold text-slate-900" title={inhalt.titel}>
                  {inhalt.titel}
                </SheetTitle>
                <SheetDescription className={cn("truncate text-xs", !inhalt.untertitel && "sr-only")} title={inhalt.untertitel ?? undefined}>
                  {inhalt.untertitel ?? "Anzeige"}
                </SheetDescription>
              </div>
              {planbar && onBearbeiten && zeigen.art === "anzeige" && (
                <Button type="button" variant="outline" size="sm" className="hidden h-9 sm:inline-flex" onClick={() => onBearbeiten(zeigen.e.s!.planId!, zeigen.e.a.planId!)}>
                  <Pencil /> Bearbeiten
                </Button>
              )}
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Schließen" title="Schließen" onClick={onSchliessen} className={knopf}>
                <X />
              </Button>
            </header>
            <DetailKoerper key={detailKey(zeigen)} d={zeigen} inhalt={inhalt} zahlen={zahlen} onBearbeiten={planbar ? onBearbeiten : undefined} />
            {zeigen.art === "creative" && (
              <footer className="border-t bg-white px-4 py-3 sm:px-6">
                <FreigabeSteuerung c={zeigen.c} className="mx-auto max-w-xl" />
              </footer>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

// ─────────────── Inhalt ───────────────

function DetailKoerper({ d, inhalt, zahlen, onBearbeiten }: { d: DetailEintrag; inhalt: Inhalt; zahlen: boolean; onBearbeiten?: (adsetId: string, anzeigeId: string) => void }) {
  const { ansicht, waehrung, zielCpaKonto } = useBoard();
  const funnel = funnelFuer(ansicht.funnels, inhalt.funnelKeys, inhalt.zielseite?.url);
  const e = d.art === "anzeige" ? d.e : null;
  const adIds = e ? (e.abo ? e.abo.mitglieder.map((m) => m.a.meta?.adId) : [e.a.meta?.adId]).filter((x): x is string => !!x) : [];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="px-4 py-5 sm:px-6 lg:grid lg:grid-cols-[400px_minmax(0,1fr)] lg:gap-10 lg:px-8 lg:py-8">
        <div className="lg:sticky lg:top-8 lg:self-start">
          <DetailMedium bildUrl={inhalt.bildUrl} videoUrl={inhalt.videoUrl} alt={`Anzeige ${inhalt.titel}`} />
        </div>

        {/* Rechte Spalte so breit wie die Lesespalte (rund 65 Zeichen bei 17 px), damit alles an einer Kante endet */}
        <div className="mt-6 min-w-0 max-w-[32.5rem] space-y-10 lg:mt-0">
          <section aria-label="Hook">
            {inhalt.hook ? (
              <p className="font-heading text-[22px] font-semibold leading-[1.35] tracking-[-0.01em] text-slate-900 [overflow-wrap:anywhere] sm:text-2xl">
                <mark className="box-decoration-clone bg-(--wb-markierung) px-1 text-inherit">{zitat(inhalt.hook)}</mark>
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">Kein Hook hinterlegt</p>
            )}
            {inhalt.hookAusText && <p className="mt-2 text-xs text-slate-600">Hook aus dem Text abgeleitet</p>}
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              {inhalt.status.board ? <StatusPill status={inhalt.status.board} /> : <Pill ton={inhalt.status.ton ?? "neutral"}>{inhalt.status.text}</Pill>}
              {inhalt.winkel && (
                <Pill ton="leise" punkt={false}>
                  {inhalt.winkel}
                </Pill>
              )}
              {e?.abo && <Pill ton="primaer" punkt={false}>{`ABO · in ${e.abo.anzahlSets} Anzeigengruppen`}</Pill>}
            </div>
            {onBearbeiten && e && (
              <Button type="button" variant="outline" size="sm" className="mt-4 h-11 sm:hidden" onClick={() => onBearbeiten(e.s!.planId!, e.a.planId!)}>
                <Pencil /> Bearbeiten
              </Button>
            )}
          </section>

          <SalesLetter headline={inhalt.headline} text={inhalt.primaryText} beschreibung={inhalt.beschreibung} cta={inhalt.cta} />

          <BewertungNotizen schluessel={inhalt.schluessel} titel={inhalt.titel} />

          <ZielseiteBlock zielseite={inhalt.zielseite} funnel={funnel} />

          {adIds.length > 0 && <AufDerSeite adIds={[...new Set(adIds)]} titel={inhalt.titel} />}

          {e?.abo && <AboBlock abo={e.abo} />}

          {zahlen && e && (
            <section aria-label="Zahlen" className="space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Zahlen</h3>
              <ZahlenReihe zahlen={e.a.zahlen} waehrung={waehrung} zielCpa={zielCpaKonto} klicks className="sm:grid-cols-3" />
            </section>
          )}

          <KommentarFaden schluessel={inhalt.schluessel} />

          <Technik d={d} />
        </div>
      </div>
    </div>
  );
}

/** Sales Letter: Headline, Absätze wie geschrieben, darunter Beschreibung und CTA */
function SalesLetter({ headline, text, beschreibung, cta }: { headline: string | null; text: string | null; beschreibung: string | null; cta: string | null }) {
  const absaetze = (text ?? "")
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <article aria-label="Anzeigentext" className="text-base leading-[1.6] sm:text-[17px]">
      {headline ? <h3 className="font-heading text-xl font-semibold leading-snug tracking-[-0.01em] text-slate-900 [overflow-wrap:anywhere]">{headline}</h3> : <p className="text-sm text-muted-foreground">Keine Headline</p>}
      {absaetze.length > 0 ? (
        <div className="mt-4 space-y-[1em] text-slate-800">
          {absaetze.map((p, i) => (
            <p key={i} className="whitespace-pre-line [overflow-wrap:anywhere]">
              {p}
            </p>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Kein Primary Text</p>
      )}
      {(beschreibung || cta) && (
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4">
          {beschreibung && <p className="min-w-0 flex-1 text-sm leading-6 text-slate-600 [overflow-wrap:anywhere]">{beschreibung}</p>}
          {cta && (
            <span title={`Knopf der Anzeige (CTA ${cta})`} className="inline-flex h-9 shrink-0 items-center rounded-md border border-slate-300 bg-slate-100 px-3 text-sm font-semibold text-slate-800">
              {CTA_LABELS[cta] ?? cta}
            </span>
          )}
        </div>
      )}
    </article>
  );
}

function ZielseiteBlock({ zielseite, funnel }: { zielseite: Zielseite | null; funnel: FunnelAnsicht | null }) {
  const hid = useId();
  return (
    <section aria-labelledby={hid} className="space-y-3">
      <h3 id={hid} className="text-sm font-semibold text-slate-900">
        Zielseite
      </h3>
      {zielseite ? (
        <a href={zielseite.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-sm font-medium text-indigo-700 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
          <span className="truncate">{zielseite.label}</span>
          <ExternalLink className="size-3.5 shrink-0" aria-hidden />
        </a>
      ) : (
        <p className="text-sm text-muted-foreground">Keine Zielseite hinterlegt</p>
      )}
      {funnel && <FunnelMini f={funnel} />}
    </section>
  );
}

function AboBlock({ abo }: { abo: AboGruppe }) {
  const hid = useId();
  const jeSet = new Map<string, { s: AdSetAnsicht; anzeigen: AnzeigeAnsicht[] }>();
  for (const m of abo.mitglieder) {
    const x = jeSet.get(m.s.key) ?? { s: m.s, anzeigen: [] };
    x.anzeigen.push(m.a);
    jeSet.set(m.s.key, x);
  }
  return (
    <section aria-labelledby={hid} className="space-y-3">
      <h3 id={hid} className="text-sm font-semibold text-slate-900">
        ABO · in {abo.anzahlSets} Anzeigengruppen
      </h3>
      <ul className="divide-y rounded-lg border bg-white">
        {[...jeSet.values()].map(({ s, anzeigen }) => (
          <li key={s.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
            <span className="min-w-0 flex-1 font-medium text-slate-900 [overflow-wrap:anywhere]">{s.name}</span>
            <StatusPill status={s.status} />
            {s.stufe && <span className="w-full text-xs text-slate-600 [overflow-wrap:anywhere]">{s.stufe}</span>}
            <span className="w-full text-xs tabular-nums text-slate-600 [overflow-wrap:anywhere]">
              {anzeigen.map((a) => a.meta?.adId ?? a.kennung ?? "noch nicht im Konto").join(", ")}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ─────────────── Technik ───────────────

function Technik({ d }: { d: DetailEintrag }) {
  const zeilen: [string, React.ReactNode][] = [];
  const wert = (w: string | null | undefined) => w || KEINE_DATEN;
  if (d.art === "creative") {
    const c = d.c;
    zeilen.push(["Name", c.name || KEINE_DATEN], ["Angelegt", wert(zeitpunkt(c.createdAt))], ["Upload", wert(c.uploadStatus)]);
    if (c.vorschlag) zeilen.push(["Vorschlag", c.vorschlag.titel]);
    if (c.zielUrl) zeilen.push(["Ziel-URL", c.zielUrl]);
  } else {
    const { a, s, k } = d.e;
    zeilen.push(["Kennung", a.kennung ?? "ohne Kennung"], ["Name", a.name], ["UTM", wert(a.utm)]);
    zeilen.push(["Verknüpfung", a.abgleich ? `verknüpft ${ABGLEICH_LABEL[a.abgleich]}` : a.planId ? "noch nicht im Konto" : "nur im Konto, nicht im Plan"]);
    if (a.meta) {
      zeilen.push(["Status in Meta", wert(a.meta.effectiveStatus)], ["Angelegt in Meta", wert(zeitpunkt(a.meta.createdTime))], ["Meta-Anzeigen-ID", a.meta.adId]);
      if (a.meta.urlTags) zeilen.push(["URL-Parameter", a.meta.urlTags]);
    }
    if (k) zeilen.push(["Kampagne", k.name]);
    if (s && !d.e.abo) {
      zeilen.push(["Ad Set", s.name]);
      if (s.meta) zeilen.push(["Targeting", wert(s.meta.targetingKurz)], ["Platzierungen", wert(s.meta.platzierungen)], ["Laufzeit", wert(spanne(s.meta.start, s.meta.ende))]);
    }
    if (d.e.abo) {
      const erstes = d.e.abo.mitglieder.find((m) => m.s.meta)?.s.meta;
      if (erstes) zeilen.push(["Targeting (erstes Ad Set)", wert(erstes.targetingKurz)], ["Platzierungen", wert(erstes.platzierungen)]);
    }
    if (a.vorbild)
      zeilen.push([
        "Vorbild",
        <a key="v" href={a.vorbild.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-indigo-700 underline-offset-2 hover:underline">
          {a.vorbild.seite || "Ad Library"} <ExternalLink className="size-3" aria-hidden />
        </a>,
      ]);
  }
  return (
    <details className="group rounded-lg border bg-white">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-4 text-slate-500 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
        Technik
      </summary>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 border-t px-3 py-3 text-sm sm:grid-cols-[max-content_minmax(0,1fr)] sm:gap-y-1.5">
        {zeilen.map(([l, w]) => (
          <div key={l} className="contents">
            <dt className="text-slate-600">{l}</dt>
            <dd className="mb-1.5 min-w-0 text-slate-900 [overflow-wrap:anywhere] sm:mb-0">{w}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

// ─────────────── Medium ───────────────

function abonnieren(fn: () => void) {
  const m = window.matchMedia("(prefers-reduced-motion: reduce)");
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}

function useRuhig(): boolean {
  return useSyncExternalStore(
    abonnieren,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => true
  );
}

/** Bild in Originalgröße (höchstens so breit wie die Spalte, nie größer), Video mit Ton-Knopf */
function DetailMedium({ bildUrl, videoUrl, alt }: { bildUrl: string | null; videoUrl: string | null; alt: string }) {
  if (videoUrl) return <DetailVideo videoUrl={videoUrl} poster={bildUrl} alt={alt} />;
  if (!bildUrl) return <div className="flex h-48 items-center justify-center rounded-lg bg-(--wb-medien) text-sm text-slate-500">kein Bild</div>;
  return (
    <div className="flex justify-center rounded-lg bg-(--wb-medien)">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={bildUrl} alt={alt} className="block h-auto max-h-[70vh] w-auto max-w-full rounded-lg" />
    </div>
  );
}

function DetailVideo({ videoUrl, poster, alt }: { videoUrl: string; poster: string | null; alt: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const ruhig = useRuhig();
  // Startet stumm (sonst spielt der Browser nicht von selbst ab); der Knopf und die Video-Steuerung schalten den Ton
  const [stumm, setStumm] = useState(true);

  function umschalten() {
    const v = ref.current;
    if (!v) return;
    v.muted = !v.muted;
    setStumm(v.muted);
    if (!v.muted && v.paused) void v.play().catch(() => {});
  }

  return (
    <div className="space-y-2">
      <div className="flex justify-center rounded-lg bg-(--wb-medien)">
        <video ref={ref} src={videoUrl} poster={poster ?? undefined} controls playsInline loop muted autoPlay={!ruhig} preload="metadata" aria-label={alt} onVolumeChange={(e) => setStumm(e.currentTarget.muted)} className="block max-h-[70vh] w-full rounded-lg object-contain" />
      </div>
      <Button type="button" variant="outline" size="sm" aria-pressed={!stumm} onClick={umschalten} className="h-11 sm:h-9">
        {stumm ? <VolumeX /> : <Volume2 />} {stumm ? "Ton an" : "Ton aus"}
      </Button>
    </div>
  );
}
