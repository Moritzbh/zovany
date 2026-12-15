"use client";

/**
 * MORGENBRIEF · Darstellung.
 *
 * Frage der Seite: Was sollen wir heute entscheiden?
 * Aufbau nach APP-STRUKTUR-DOKTRIN Teil B, Fläche „papier“ (eine Sache zur Zeit, Lesetext):
 *   1. Antwort: offene Entscheidungen (Hauptzahl), der Brief in der Lese-Schrift, Warnungen ruhig darunter.
 *   2. Zu entscheiden: links die Reihe nach Priorität, rechts genau ein Vorschlag im Fokus mit Befund, Beleg
 *      (Anzeigenbild, Verlauf der letzten Tage, Belegzahlen), was sich nach Übernahme ändert, und nur den Aktionen,
 *      die sein Typ erlaubt. J und K blättern. Mobil liegt die Reihe oben und scrollt quer.
 *   3. Aufschlüsselung: was gestern passiert ist, je Kampagne mit den auffälligen Anzeigen darunter.
 *   4. Detail auf Anforderung: Learnings mit Beleg, Creatives aus Vorschlägen, entschiedene Vorschläge, frühere Briefe.
 * Nichts läuft von allein: Übernehmen legt eine Testrunde an oder gibt eine Anzeige zur Pause frei (mit Rückfrage in
 * der Seite), Verwerfen schließt den Vorschlag. „Produzieren“ macht aus einem Brief ein Bild oder Video (Kosten werden
 * vorher gezeigt und bestätigt).
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Abschnitt, Hinweis, Kennzahlen, tabelle, type Kennzahl } from "@/components/app/baukasten";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { Aufklapper, ErsterSchritt, FehlerZeile, LadeZeile } from "@/components/features/werkzeuge/zustaende";
import { int, tag, tagMitWochentag, zeitpunkt } from "@/components/features/werkzeuge/format";
import type { Learning, MorgenbriefAnsicht, MorgenbriefAnzeige, MorgenbriefVerlaufTag, VorschlagAnsicht, VorschlagTyp, Warnung } from "@/types/growth-loop";
import type { ProduktionsJobAnsicht } from "@/types/produktion";
import { JobListe, ProduzierenKnopf, useProduktionsJobs } from "@/components/features/produktion-am-vorschlag";

const TYP_LABEL: Record<VorschlagTyp, string> = {
  angle: "Neuer Angle",
  hook: "Neuer Hook",
  brief: "Creative-Brief",
  testrunde: "Testrunde",
  stop: "Pausieren",
  skalieren: "Skalieren",
  warnung: "Ansehen",
};

const HERVOR_LABEL: Record<string, string> = {
  gewinner: "Gewinner",
  kandidat: "Kandidat",
  verlierer: "Verlierer",
  beobachten: "beobachten",
};

const WARNUNG_LABEL: Record<Warnung["art"], string> = {
  verlust: "Verlust",
  stop_loss: "Stop-Loss",
  frequenz: "Frequenz",
  erstattung: "Erstattung",
  daten: "Daten",
};

/** Alltagsnamen der Belegzahlen, wie Claude sie als Schlüssel schreibt */
const ZAHL_LABEL: Record<string, string> = {
  werbung: "Werbung",
  kaeufe: "Käufe",
  gewinn: "Gewinn",
  marge: "Marge",
  cpa: "Kosten je Kauf",
  roas: "ROAS",
  umsatz: "Umsatz",
  checkouts: "Checkouts",
  erstattungen: "Erstattungen",
  frequenz: "Frequenz",
  hookrate: "Hook-Rate",
  hook_rate: "Hook-Rate",
  ctr: "Klickrate",
  klickrate: "Klickrate",
};

const zahlLabel = (k: string) => ZAHL_LABEL[k.toLowerCase()] ?? (k.charAt(0).toUpperCase() + k.slice(1)).replace(/_/g, " ");
const zahlWert = (v: number) => v.toLocaleString("de-DE", { maximumFractionDigits: 2 });

function zahlenText(z: Record<string, number | null>): string {
  return Object.entries(z)
    .filter(([, v]) => v !== null)
    .map(([k, v]) => `${k} ${typeof v === "number" ? v.toLocaleString("de-DE", { maximumFractionDigits: 2 }) : v}`)
    .join(", ");
}

/** Die Knöpfe, die ein Vorschlag heute erlaubt. Gleiche Regeln wie das Backend. */
function erlaubt(v: VorschlagAnsicht) {
  const pausieren = v.typ === "stop" && !!v.beleg?.adIds?.length;
  const testrunde = v.typ === "testrunde" || v.typ === "angle" || v.typ === "hook" || v.typ === "brief" || v.typ === "skalieren";
  return { pausieren, testrunde, creative: v.typ === "brief" && !!v.brief, produzieren: !!v.brief, erledigt: !pausieren && !testrunde };
}

export interface MorgenbriefViewProps {
  clientId: string;
  /** Name der aktiven Brand für den Seitenkopf */
  brandName: string;
  briefe: MorgenbriefAnsicht[];
  vorschlaege: VorschlagAnsicht[];
  /** Bild und Einordnung der Anzeigen aus dem Meta-Import, Schlüssel ist die Meta-ID */
  anzeigen?: Record<string, MorgenbriefAnzeige>;
  /** Tageszahlen der letzten 14 Tage je Anzeige offener Vorschläge */
  verlauf?: Record<string, MorgenbriefVerlaufTag[]>;
  claude: boolean;
  markenprofil: { version: number; summary: string; stand: string } | null;
  /** erst nach dem ersten Laden wahr, damit der erste Schritt nicht kurz aufblitzt */
  geladen: boolean;
  loading: boolean;
  error: string | null;
  onReload: () => void;
}

export function MorgenbriefView(p: MorgenbriefViewProps) {
  const { clientId, briefe, vorschlaege, claude, markenprofil, loading, error, onReload } = p;
  const anzeigen = p.anzeigen ?? {};
  const verlauf = p.verlauf ?? {};
  const [busy, setBusy] = useState(false);
  const heute = briefe[0] ?? null;
  const offene = vorschlaege.filter((v) => v.status === "offen").sort((a, b) => a.prioritaet - b.prioritaet);
  const inProduktion = vorschlaege.filter((v) => v.status !== "offen" && !!v.uebernommenAls?.creativeId);
  const entschieden = vorschlaege.filter((v) => v.status !== "offen" && !v.uebernommenAls?.creativeId);
  const { jobs, hinzufuegen } = useProduktionsJobs(clientId, vorschlaege);
  const jobsZu = (vid: string) => jobs.filter((j) => j.vorschlagId === vid);
  const nachStart = (neu: ProduktionsJobAnsicht[]) => {
    hinzufuegen(neu);
    onReload();
  };
  const leer = p.geladen && !heute && offene.length === 0 && inProduktion.length === 0 && entschieden.length === 0;

  async function neuRechnen(force: boolean) {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/morgenbrief`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ force }) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || d.message || "Morgenlauf fehlgeschlagen");
      toast.success(d.message || "Morgenbrief erstellt");
      onReload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Morgenlauf fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  const erstellenKnopf = (
    <Button size="sm" variant={heute ? "outline" : "default"} onClick={() => neuRechnen(!!heute)} disabled={busy || !clientId || !claude} title={!claude ? "Braucht einen Anthropic-Schlüssel" : undefined}>
      {busy && <Loader2 className="animate-spin" aria-hidden />} {heute ? "Neu rechnen" : "Morgenbrief jetzt erstellen"}
    </Button>
  );

  const claudeFehlt = !claude && (
    <Hinweis ton="warnung">
      Claude ist nicht eingerichtet, deshalb gibt es keinen Morgenbrief.{" "}
      <Link href="/settings?tab=api-keys" className="font-medium underline underline-offset-4 hover:text-amber-950">
        Anthropic-Schlüssel hinterlegen
      </Link>
    </Hinweis>
  );

  return (
    <>
      <SeitenKopf
        titel="Morgenbrief"
        text={<>Was bei {p.brandName} heute zu entscheiden ist, aus dem Tagesreport von gestern. Ohne dein Ja passiert nichts.</>}
        aktionen={leer ? undefined : erstellenKnopf}
      />

      <div className="space-y-10">
        {error && <FehlerZeile text={error} onNeu={onReload} />}
        {loading && !p.geladen && <LadeZeile />}

        {leer && (
          <ErsterSchritt
            titel="Noch kein Morgenbrief"
            text={
              <>
                Jeden Morgen liest Zovany den Tagesreport von gestern, fasst in drei bis sechs Sätzen zusammen, was passiert ist, und legt dir Entscheidungen hin: pausieren,
                skalieren, neuer Angle, neue Testrunde. Der Morgenlauf läuft danach täglich von allein.
              </>
            }
            voraussetzungen={[
              { text: "Tagesreport läuft (Meta und Shop verbunden)", href: "/tagesreport", linkText: "Tagesreport öffnen" },
              { text: "Claude eingerichtet (Anthropic-Schlüssel)", erfuellt: claude, href: "/settings?tab=api-keys", linkText: "Schlüssel hinterlegen" },
              { text: "Markenprofil erstellt, schärft Angles und Briefs (optional)", erfuellt: !!markenprofil, href: "/brand#daten", linkText: "Markenprofil erstellen" },
            ]}
            aktion={
              <>
                {erstellenKnopf}
                {!claude && <span className="text-[12px] text-slate-500">Geht, sobald der Anthropic-Schlüssel hinterlegt ist.</span>}
              </>
            }
          />
        )}

        {!leer && p.geladen && (
          <div className={cn("space-y-10 transition-opacity motion-reduce:transition-none", loading && "opacity-60")}>
            <div className="space-y-5">
              <div className="space-y-1">
                {claudeFehlt}
                {heute ? (
                  <Hinweis>
                    Brief für {tagMitWochentag(heute.tag)}, erstellt {zeitpunkt(heute.createdAt)}
                    {heute.model ? ` mit ${heute.model}` : ""}, Kosten {(heute.costCents / 100).toFixed(2).replace(".", ",")} $. Grundlage: Tagesreport von gestern und die Zahlen der
                    letzten Tage.
                    {claude && !markenprofil && (
                      <>
                        {" "}
                        Ohne Markenprofil bleiben Angles und Briefs vorsichtig.{" "}
                        <Link href="/brand#daten" className="font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900">
                          Markenprofil erstellen
                        </Link>
                      </>
                    )}
                  </Hinweis>
                ) : (
                  <Hinweis>Noch kein Brief für heute. Die offenen Vorschläge unten kommen aus dem Radar oder aus früheren Läufen.</Hinweis>
                )}
              </div>
              <Antwort heute={heute} offene={offene} />
            </div>

            <Abschnitt
              titel="Zu entscheiden"
              text="Wichtigstes zuerst. Übernehmen legt eine Testrunde an oder gibt eine Anzeige zur Pause frei. Nichts geht ohne dein Ja auf Meta. J und K blättern."
            >
              {offene.length === 0 ? (
                <p className="text-[13px] text-slate-500">Nichts offen. Neue Vorschläge kommen mit dem nächsten Morgenlauf.</p>
              ) : (
                <Entscheiden
                  clientId={clientId}
                  offene={offene}
                  alle={vorschlaege}
                  heuteTag={heute?.tag ?? null}
                  anzeigen={anzeigen}
                  verlauf={verlauf}
                  jobsZu={jobsZu}
                  onChanged={onReload}
                  onProduktion={nachStart}
                />
              )}
            </Abschnitt>

            {heute && heute.status !== "error" && <Gestern heute={heute} anzeigen={anzeigen} />}

            <div>
              {heute && heute.learnings.length > 0 && (
                <Aufklapper titel="Learnings mit Beleg" zusatz={int(heute.learnings.length)}>
                  <Learnings learnings={heute.learnings} />
                </Aufklapper>
              )}
              {inProduktion.length > 0 && (
                <Aufklapper titel="Creatives aus Vorschlägen" zusatz={int(inProduktion.length)}>
                  <ul className="divide-y divide-slate-100">
                    {inProduktion.map((v) => (
                      <li key={v.id} className="py-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 text-[13px]">
                            <div className="break-words font-medium text-slate-900">{v.titel}</div>
                            <div className="text-slate-500">
                              {TYP_LABEL[v.typ]}, Creative-Entwurf{v.uebernommenAls?.testrundeId ? ", auf Meta, Testrunde läuft" : ""}
                              {v.entschiedenAt ? `, ${tag(v.entschiedenAt)}` : ""}
                            </div>
                          </div>
                          {v.brief && <ProduzierenKnopf clientId={clientId} vorschlag={v} onGestartet={nachStart} />}
                        </div>
                        <JobListe clientId={clientId} jobs={jobsZu(v.id)} />
                      </li>
                    ))}
                  </ul>
                </Aufklapper>
              )}
              {entschieden.length > 0 && (
                <Aufklapper titel="Entschiedene Vorschläge" zusatz={int(entschieden.length)}>
                  <ul className="divide-y divide-slate-100 text-[13px]">
                    {entschieden.map((v) => (
                      <li key={v.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
                        <span className="min-w-0 break-words text-slate-800">{v.titel}</span>
                        <span className="shrink-0 text-slate-500">
                          {v.status === "verworfen"
                            ? "verworfen"
                            : `übernommen${v.uebernommenAls?.testrundeId ? " als Testrunde" : v.uebernommenAls?.brainActionId ? ", zur Pause freigegeben" : ""}`}
                          {v.entschiedenAt ? `, ${tag(v.entschiedenAt)}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Aufklapper>
              )}
              {briefe.length > 1 && (
                <Aufklapper titel="Frühere Briefe" zusatz={int(briefe.length - 1)}>
                  <ul className="space-y-4">
                    {briefe.slice(1).map((b) => (
                      <li key={b.id} className="text-[13px]">
                        <div className="font-medium text-slate-900">{tagMitWochentag(b.tag)}</div>
                        <p className={cn("lese mt-0.5 max-w-[68ch] whitespace-pre-wrap text-[15px] leading-relaxed", b.status === "error" ? "text-red-700" : "text-slate-700")}>
                          {b.status === "error" ? `Fehler: ${b.error}` : b.brief}
                        </p>
                      </li>
                    ))}
                  </ul>
                </Aufklapper>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// ── Antwort oben ─────────────────────────────────────────────────────────────

function Antwort({ heute, offene }: { heute: MorgenbriefAnsicht | null; offene: VorschlagAnsicht[] }) {
  const zuerst = offene.filter((v) => v.prioritaet === 1).length;
  const warnungen = heute?.warnungen ?? [];
  const werte: Kennzahl[] = [
    { label: "Zu entscheiden", wert: int(offene.length), zusatz: zuerst > 0 ? `${zuerst} davon zuerst` : offene.length ? "keiner dringend" : "alles entschieden", haupt: true },
    { label: "Warnungen", wert: int(warnungen.length), zusatz: warnungen.length ? "stehen unter dem Brief" : "keine" },
    { label: "Learnings mit Beleg", wert: int(heute?.learnings.length ?? 0), zusatz: "fließen ins Brain" },
    { label: "Auffällige Anzeigen", wert: int(heute?.auswertung?.anzeigen?.length ?? 0), zusatz: "je Kampagne unten" },
  ];
  return (
    <div className="space-y-6">
      <div className="@container">
        <Kennzahlen werte={werte} className="@3xl:grid-cols-4" />
      </div>
      {heute?.status === "error" && <FehlerZeile text={`Morgenlauf fehlgeschlagen: ${heute.error ?? "unbekannter Fehler"}`} />}
      {heute?.brief && <p className="lese max-w-[66ch] whitespace-pre-wrap text-[17px] leading-[1.6] text-slate-900 sm:text-[19px]">{heute.brief}</p>}
      {heute?.error && heute.status !== "error" && <Hinweis ton="warnung">{heute.error}</Hinweis>}
      {warnungen.length > 0 && (
        <ul aria-label="Warnungen" className="max-w-[78ch] space-y-1.5">
          {warnungen.map((w, i) => (
            <li key={i} className="grid gap-x-3 text-[13px] sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:items-baseline">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">{WARNUNG_LABEL[w.art] ?? w.art}</span>
              <span className="text-slate-700">
                {w.text}
                {w.kampagne && <span className="text-slate-500"> ({w.kampagne})</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Zu entscheiden: Reihe und ein Vorschlag im Fokus ─────────────────────────

function Entscheiden({
  clientId,
  offene,
  alle,
  heuteTag,
  anzeigen,
  verlauf,
  jobsZu,
  onChanged,
  onProduktion,
}: {
  clientId: string;
  offene: VorschlagAnsicht[];
  alle: VorschlagAnsicht[];
  heuteTag: string | null;
  anzeigen: Record<string, MorgenbriefAnzeige>;
  verlauf: Record<string, MorgenbriefVerlaufTag[]>;
  jobsZu: (vid: string) => ProduktionsJobAnsicht[];
  onChanged: () => void;
  onProduktion: (jobs: ProduktionsJobAnsicht[]) => void;
}) {
  const [gewaehlt, setGewaehlt] = useState<string | null>(null);
  const index = Math.max(
    0,
    offene.findIndex((v) => v.id === gewaehlt),
  );
  const aktiv = offene[index];
  const vorher = offene[index - 1] ?? null;
  const nachher = offene[index + 1] ?? null;

  // Fortschritt über die Vorschläge des heutigen Laufs, ohne Brief über alle
  const vonHeute = heuteTag ? alle.filter((v) => v.tag === heuteTag) : [];
  const erledigtHeute = vonHeute.filter((v) => v.status !== "offen").length;

  // J und K blättern. Nie in Eingabefeldern, nie bei offenem Dialog, nie mit Zusatztaste.
  useEffect(() => {
    function taste(e: KeyboardEvent) {
      const k = e.key.toLowerCase();
      if (k !== "j" && k !== "k") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || t.closest("input, textarea, select, [role='dialog']"))) return;
      if (document.querySelector("[role='dialog']")) return;
      const ziel = k === "j" ? nachher : vorher;
      if (!ziel) return;
      e.preventDefault();
      setGewaehlt(ziel.id);
    }
    window.addEventListener("keydown", taste);
    return () => window.removeEventListener("keydown", taste);
  }, [vorher, nachher]);

  return (
    <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <nav aria-label="Offene Vorschläge" className="min-w-0 lg:sticky lg:top-4 lg:self-start">
        {vonHeute.length > 0 && (
          <div className="mb-2 hidden px-2.5 text-[12px] text-slate-500 lg:block">
            {int(erledigtHeute)} von {int(vonHeute.length)} heute entschieden
            <div className="mt-1.5 h-[3px] overflow-hidden rounded-full bg-slate-200" aria-hidden>
              <div className="h-full rounded-full bg-slate-900" style={{ width: `${(erledigtHeute / vonHeute.length) * 100}%` }} />
            </div>
          </div>
        )}
        <ol className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-2 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0 lg:pb-0">
          {offene.map((v) => {
            const an = v.id === aktiv.id;
            return (
              <li key={v.id} className="shrink-0 lg:shrink">
                <button
                  type="button"
                  onClick={() => setGewaehlt(v.id)}
                  aria-current={an ? "true" : undefined}
                  className={cn(
                    "grid min-h-11 w-[13.5rem] grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 rounded-md border px-2.5 py-2 text-left transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 lg:w-full",
                    an ? "border-slate-200 bg-white text-slate-900 shadow-sm" : "border-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 max-lg:border-slate-100",
                  )}
                >
                  <span className="line-clamp-2 break-words text-[13px] font-medium leading-snug">{v.titel}</span>
                  {v.prioritaet === 1 ? <span className="pt-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-900">zuerst</span> : <span />}
                  <span className="col-span-2 text-[11.5px] text-slate-500">{TYP_LABEL[v.typ]}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <VorschlagFokus
        key={aktiv.id}
        clientId={clientId}
        v={aktiv}
        anzeigen={anzeigen}
        verlauf={verlauf}
        jobs={jobsZu(aktiv.id)}
        onChanged={() => {
          // nach der Entscheidung rückt der nächste offene Vorschlag nach
          setGewaehlt(nachher?.id ?? vorher?.id ?? null);
          onChanged();
        }}
        onProduktion={onProduktion}
        vorher={vorher ? () => setGewaehlt(vorher.id) : null}
        nachher={nachher ? () => setGewaehlt(nachher.id) : null}
      />
    </div>
  );
}

function VorschlagFokus({
  clientId,
  v,
  anzeigen,
  verlauf,
  jobs,
  onChanged,
  onProduktion,
  vorher,
  nachher,
}: {
  clientId: string;
  v: VorschlagAnsicht;
  anzeigen: Record<string, MorgenbriefAnzeige>;
  verlauf: Record<string, MorgenbriefVerlaufTag[]>;
  jobs: ProduktionsJobAnsicht[];
  onChanged: () => void;
  onProduktion: (jobs: ProduktionsJobAnsicht[]) => void;
  vorher: (() => void) | null;
  nachher: (() => void) | null;
}) {
  const [busy, setBusy] = useState(false);
  const [mehr, setMehr] = useState<"begruendung" | "brief" | null>(null);
  const [testrundeForm, setTestrundeForm] = useState(false);
  const [pauseFragen, setPauseFragen] = useState(false);
  const adId = v.beleg?.adIds?.[0] ?? null;
  const anzeige = adId ? (anzeigen[adId] ?? null) : null;
  const tage = adId ? (verlauf[adId] ?? []) : [];
  const [name, setName] = useState(v.titel);
  const [von, setVon] = useState("");
  const [kampagnen, setKampagnen] = useState(anzeige?.kampagne ?? "");
  const [hypothese, setHypothese] = useState(v.hypothese ?? v.text);
  const [aufbau, setAufbau] = useState(v.aufbau ?? "");

  async function entscheiden(body: Record<string, unknown>, erfolg: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/vorschlaege/${v.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Fehlgeschlagen");
      toast.success(d.message || erfolg);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  const k = erlaubt(v);
  const hatBegruendung = !!(v.begruendung || v.beleg || v.radar || v.hypothese || v.aufbau);
  const zahlen = Object.entries(v.beleg?.zahlen ?? {}).filter((e): e is [string, number] => typeof e[1] === "number");
  const kontext = anzeige ? `${anzeige.kampagne}, ${anzeige.adset}` : v.radar ? "aus dem Radar" : v.angle ? `Angle ${v.angle}` : null;
  const fid = `vs-${v.id}`;

  const aenderungen: [string, string, string][] = [];
  if (k.pausieren) {
    const n = v.beleg?.adIds?.length ?? 0;
    aenderungen.push([anzeige ? anzeige.name : `Anzeige ${adId}`, anzeige ? (anzeige.status === "ACTIVE" ? "aktiv" : anzeige.status.toLowerCase()) : "läuft", "zur Pause freigegeben, geht über die Freigabe an Meta"]);
    if (n > 1) aenderungen.push(["Weitere Anzeigen im Beleg", `${n - 1}`, "bleiben unverändert"]);
  }
  if (k.testrunde) aenderungen.push(["Testrunde", "keine", "neue Runde mit Name, Start, Kampagnen, Hypothese und Aufbau"]);
  if (k.creative) aenderungen.push(["Creative-Entwurf", "keiner", "mit „In Creatives“ als Entwurf, Freigabe dort"]);
  if (k.produzieren) aenderungen.push(["Bild oder Video", "keins", "mit „Produzieren“, erst nach Kostenvoranschlag"]);
  if (v.typ === "skalieren") aenderungen.push(["Budget auf Meta", "unverändert", "Zovany ändert kein Budget, das setzt du selbst"]);

  return (
    <article aria-labelledby={`${fid}-titel`} className="min-w-0 max-w-[48rem]">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-slate-500">
        <span className="font-medium text-slate-700">{TYP_LABEL[v.typ]}</span>
        {v.prioritaet === 1 && <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-900">zuerst</span>}
        {kontext && <span className="min-w-0 break-words">{kontext}</span>}
      </div>
      <h3 id={`${fid}-titel`} className="mt-2 break-words text-[15px] font-semibold text-slate-900">
        {v.titel}
      </h3>
      <p className="lese mt-2 text-balance text-[21px] leading-[1.35] text-slate-900 sm:text-[25px]">{v.text}</p>

      {/* Beleg: Bild zuerst, dann Verlauf, sonst die Zahlen, auf die sich der Vorschlag stützt */}
      {(anzeige?.bildUrl || tage.length >= 3 || zahlen.length > 0 || v.radar) && (
        <div className={cn("mt-5 grid gap-4", anzeige?.bildUrl && "sm:grid-cols-[9rem_minmax(0,1fr)]")}>
          {anzeige?.bildUrl && (
            <figure className="m-0 w-28 min-w-0 sm:w-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={anzeige.bildUrl} alt={`Anzeige ${anzeige.name}`} loading="lazy" className="w-full rounded-md bg-slate-100 object-cover" />
              <figcaption className="mt-1 break-words text-[11px] text-slate-500">
                {anzeige.video ? "Video, Vorschaubild" : "Bild"}
              </figcaption>
            </figure>
          )}
          <div className="min-w-0 space-y-3">
            {tage.length >= 3 && <VerlaufChart tage={tage} />}
            {zahlen.length > 0 && (
              <div className="rounded-md border border-slate-200 bg-white px-3 py-2.5">
                <div className="flex flex-wrap justify-between gap-x-3 text-[11.5px] text-slate-500">
                  <span>Beleg</span>
                  {v.beleg && (
                    <span>
                      {tag(v.beleg.zeitraum.von)} bis {tag(v.beleg.zeitraum.bis)}
                    </span>
                  )}
                </div>
                <dl className="mt-1.5 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-3">
                  {zahlen.map(([key, wert]) => (
                    <div key={key} className="min-w-0">
                      <dt className="truncate text-[11.5px] text-slate-500">{zahlLabel(key)}</dt>
                      <dd className="zahl text-[17px] text-slate-900">{zahlWert(wert)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
            {v.radar && (
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-md border border-slate-200 bg-white px-3 py-2.5 text-[13px]">
                <dt className="text-slate-500">Wettbewerber</dt>
                <dd className="break-words text-slate-900">{v.radar.wettbewerber ?? "unbekannt"}</dd>
                {v.radar.aktivTage !== null && (
                  <>
                    <dt className="text-slate-500">Aktiv seit</dt>
                    <dd className="zahl text-slate-900">{v.radar.aktivTage} Tagen</dd>
                  </>
                )}
                <dt className="text-slate-500">Quelle</dt>
                <dd>
                  <a href={v.radar.libraryUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-800 underline underline-offset-2 hover:text-slate-950">
                    In der Ad Library ansehen
                  </a>
                </dd>
              </dl>
            )}
          </div>
        </div>
      )}

      {/* Was sich nach Übernahme ändert, abgeleitet aus dem, was die Übernahme wirklich tut */}
      <div className="mt-5">
        {aenderungen.length > 0 ? (
          <div className="overflow-hidden rounded-md border border-slate-200 text-[13px]">
            <div className="hidden grid-cols-[minmax(0,11rem)_minmax(0,7rem)_1rem_minmax(0,1fr)] gap-x-3 bg-slate-50 px-3 py-1.5 text-[11.5px] text-slate-500 sm:grid">
              <span>Was</span>
              <span>Jetzt</span>
              <span />
              <span>Nach Übernahme</span>
            </div>
            <ul className="divide-y divide-slate-100">
              {aenderungen.map(([was, jetzt, danach]) => (
                <li key={was} className="grid gap-x-3 gap-y-0.5 px-3 py-2 sm:grid-cols-[minmax(0,11rem)_minmax(0,7rem)_1rem_minmax(0,1fr)] sm:items-baseline">
                  <span className="break-words font-medium text-slate-900">{was}</span>
                  <span className="text-slate-500 line-through decoration-slate-300 max-sm:hidden">{jetzt}</span>
                  <ArrowRight className="hidden h-3.5 w-3.5 self-center text-slate-400 sm:block" aria-hidden />
                  <span className="text-slate-800">{danach}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="rounded-md border border-slate-200 bg-white px-3 py-2.5 text-[13px] text-slate-600">Auf Meta ändert sich nichts. Erledigt schließt den Punkt, sobald du ihn angesehen hast.</p>
        )}
      </div>

      {(hatBegruendung || v.brief) && (
        <div className="mt-4">
          <div role="group" aria-label="Mehr zum Vorschlag" className="flex flex-wrap gap-4 text-[13px]">
            {hatBegruendung && (
              <button
                type="button"
                aria-pressed={mehr === "begruendung"}
                onClick={() => setMehr((m) => (m === "begruendung" ? null : "begruendung"))}
                className={cn(
                  "min-h-8 rounded-sm font-medium underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
                  mehr === "begruendung" ? "text-slate-900 underline" : "text-slate-600 hover:text-slate-900 hover:underline",
                )}
              >
                Begründung und Beleg
              </button>
            )}
            {v.brief && (
              <button
                type="button"
                aria-pressed={mehr === "brief"}
                onClick={() => setMehr((m) => (m === "brief" ? null : "brief"))}
                className={cn(
                  "min-h-8 rounded-sm font-medium underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
                  mehr === "brief" ? "text-slate-900 underline" : "text-slate-600 hover:text-slate-900 hover:underline",
                )}
              >
                Brief
              </button>
            )}
          </div>

          {mehr === "begruendung" && (
            <div className="mt-2 max-w-[68ch] space-y-2 border-l-2 border-slate-200 pl-4 text-[13px] leading-relaxed text-slate-700">
              {v.begruendung && (
                <p>
                  <span className="font-medium text-slate-900">Warum: </span>
                  {v.begruendung}
                </p>
              )}
              {v.beleg && (
                <p className="text-[12px] text-slate-500">
                  Beleg: {tag(v.beleg.zeitraum.von)} bis {tag(v.beleg.zeitraum.bis)}
                  {v.beleg.adIds.length ? `, Anzeigen ${v.beleg.adIds.join(", ")}` : ""}
                  {Object.keys(v.beleg.zahlen).length ? `, ${zahlenText(v.beleg.zahlen)}` : ""}
                </p>
              )}
              {v.radar && (
                <p className="text-[12px] text-slate-500">
                  Aus dem Radar: {v.radar.wettbewerber ?? "Wettbewerber"}
                  {v.radar.aktivTage !== null ? `, seit ${v.radar.aktivTage} Tagen aktiv` : ""}.
                </p>
              )}
              {v.hypothese && (
                <p>
                  <span className="font-medium text-slate-900">Hypothese: </span>
                  {v.hypothese}
                </p>
              )}
              {v.aufbau && (
                <p>
                  <span className="font-medium text-slate-900">Aufbau: </span>
                  {v.aufbau}
                </p>
              )}
            </div>
          )}
          {mehr === "brief" && v.brief && (
            <div className="mt-2 max-w-[68ch] space-y-1 border-l-2 border-slate-200 pl-4 text-[13px] text-slate-700">
              <div className="text-[12px] text-slate-500">
                Creative-Brief, {v.brief.format}, {v.brief.funnel}
                {v.brief.produkt ? `, ${v.brief.produkt}` : ""}
              </div>
              <div className="text-[14px] font-semibold text-slate-900">{v.brief.headline}</div>
              <p className="whitespace-pre-wrap leading-relaxed">{v.brief.primaryText}</p>
              <p className="text-[12px] text-slate-500">
                Bildidee: {v.brief.bildidee}. Angle: {v.brief.angle}. Hook: {v.brief.hook}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Genau die Aktionen, die der Typ heute erlaubt */}
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
        {k.pausieren &&
          (pauseFragen ? (
            <>
              <Button size="sm" variant="destructive" disabled={busy} onClick={() => entscheiden({ als: "pausieren" }, "Zur Pause freigegeben")} autoFocus>
                {busy && <Loader2 className="animate-spin" aria-hidden />} Ja, pausieren
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setPauseFragen(false)}>
                Abbrechen
              </Button>
            </>
          ) : (
            <Button size="sm" disabled={busy} onClick={() => setPauseFragen(true)}>
              Pausieren
            </Button>
          ))}
        {k.testrunde && !testrundeForm && (
          <Button size="sm" variant={k.pausieren ? "outline" : "default"} disabled={busy} onClick={() => setTestrundeForm(true)}>
            Als Testrunde
          </Button>
        )}
        {k.creative && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => entscheiden({ als: "creative" }, "Als Creative-Entwurf übernommen")}>
            In Creatives
          </Button>
        )}
        {k.produzieren && <ProduzierenKnopf clientId={clientId} vorschlag={v} onGestartet={onProduktion} disabled={busy} />}
        {k.erledigt && (
          <Button size="sm" disabled={busy} onClick={() => entscheiden({ als: "erledigt" }, "Erledigt")}>
            Erledigt
          </Button>
        )}
        <Button size="sm" variant="ghost" className="text-slate-500" disabled={busy} onClick={() => entscheiden({ als: "verwerfen" }, "Verworfen")}>
          Verwerfen
        </Button>
        <span className="ml-auto flex gap-1">
          <Button size="sm" variant="outline" className="h-9 w-9 p-0" disabled={!vorher} onClick={() => vorher?.()} aria-label="Vorheriger Vorschlag (Taste K)" title="Vorheriger Vorschlag, Taste K">
            <ChevronLeft aria-hidden />
          </Button>
          <Button size="sm" variant="outline" className="h-9 w-9 p-0" disabled={!nachher} onClick={() => nachher?.()} aria-label="Nächster Vorschlag (Taste J)" title="Nächster Vorschlag, Taste J">
            <ChevronRight aria-hidden />
          </Button>
        </span>
      </div>

      {k.pausieren && pauseFragen && (
        <p className="mt-2 text-[12px] text-slate-600" role="status">
          Die Anzeige wird über die Freigabe-Warteschlange auf Meta pausiert.
        </p>
      )}

      {testrundeForm && (
        <form
          className="mt-4 max-w-2xl space-y-3 border-t border-slate-200 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void entscheiden(
              {
                als: "testrunde",
                testrunde: {
                  name,
                  von: von || undefined,
                  kampagnen: kampagnen
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
                  hypothese,
                  aufbau,
                },
              },
              "Testrunde angelegt",
            );
          }}
        >
          <div className="text-[13px] font-medium text-slate-900">Als Testrunde anlegen</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1">
              <label htmlFor={`${fid}-name`} className="text-[12px] text-slate-600">
                Name der Runde
              </label>
              <Input id={`${fid}-name`} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${fid}-von`} className="text-[12px] text-slate-600">
                Start
              </label>
              <Input id={`${fid}-von`} type="date" value={von} onChange={(e) => setVon(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1">
            <label htmlFor={`${fid}-kamp`} className="text-[12px] text-slate-600">
              Kampagnen, mit Komma getrennt (Namen wie im Tagesreport)
            </label>
            <Input id={`${fid}-kamp`} value={kampagnen} onChange={(e) => setKampagnen(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${fid}-hyp`} className="text-[12px] text-slate-600">
              Hypothese
            </label>
            <Textarea id={`${fid}-hyp`} value={hypothese} onChange={(e) => setHypothese(e.target.value)} rows={2} />
          </div>
          <div className="space-y-1">
            <label htmlFor={`${fid}-auf`} className="text-[12px] text-slate-600">
              Aufbau
            </label>
            <Textarea id={`${fid}-auf`} value={aufbau} onChange={(e) => setAufbau(e.target.value)} rows={2} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setTestrundeForm(false)} disabled={busy}>
              Abbrechen
            </Button>
            <Button type="submit" size="sm" disabled={busy || !name.trim()}>
              {busy && <Loader2 className="animate-spin" aria-hidden />} Runde anlegen
            </Button>
          </div>
        </form>
      )}

      <JobListe clientId={clientId} jobs={jobs} />
    </article>
  );
}

// ── Verlauf der Anzeige: Kosten je Kauf je Tag ───────────────────────────────

const H = 116;
const RAND = { l: 6, r: 6, o: 16, u: 18 };

/** Breite des Elements in Pixeln, damit Schrift und Marken im SVG nicht mit der Breite wachsen */
function useBreite<T extends HTMLElement>(start: number): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [breite, setBreite] = useState(start);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBreite(Math.max(160, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, breite];
}

function VerlaufChart({ tage }: { tage: MorgenbriefVerlaufTag[] }) {
  const [ref, B] = useBreite<HTMLDivElement>(320);
  // Beträge in der Währung des Werbekontos, deshalb ohne Währungszeichen
  const eur = (x: number) => x.toLocaleString("de-DE", { minimumFractionDigits: x >= 100 ? 0 : 2, maximumFractionDigits: x >= 100 ? 0 : 2 });
  const punkte = tage.map((t) => ({ ...t, cpa: t.kaeufe > 0 ? t.werbung / t.kaeufe : null }));
  const werbung = tage.reduce((s, t) => s + t.werbung, 0);
  const kaeufe = tage.reduce((s, t) => s + t.kaeufe, 0);
  const schnitt = kaeufe > 0 ? werbung / kaeufe : null;
  const ohneKauf = punkte.filter((t) => t.werbung > 0.5 && t.kaeufe === 0);
  const werte = punkte.map((t) => t.cpa).filter((x): x is number => x !== null);
  const max = Math.max(1, ...werte, schnitt ?? 0) * 1.1;
  const x = (i: number) => RAND.l + (i / Math.max(1, tage.length - 1)) * (B - RAND.l - RAND.r);
  const y = (w: number) => RAND.o + (1 - w / max) * (H - RAND.o - RAND.u);
  // Linie nur zwischen benachbarten Tagen mit Kauf, Lücken bleiben Lücken
  const segmente: string[] = [];
  let lauf: string[] = [];
  punkte.forEach((t, i) => {
    if (t.cpa === null) {
      if (lauf.length > 1) segmente.push(lauf.join(" "));
      lauf = [];
    } else lauf.push(`${x(i).toFixed(1)},${y(t.cpa).toFixed(1)}`);
  });
  if (lauf.length > 1) segmente.push(lauf.join(" "));
  const kurz = (t: string) => `${t.slice(8, 10)}.${t.slice(5, 7)}.`;

  return (
    <figure className="m-0 rounded-md border border-slate-200 bg-white px-3 pb-2 pt-2.5">
      <figcaption className="flex flex-wrap justify-between gap-x-3 text-[11.5px] text-slate-500">
        <span>Kosten je Kauf je Tag, laut Meta, in Kontowährung</span>
        <span>
          {kurz(tage[0].tag)} bis {kurz(tage[tage.length - 1].tag)}
        </span>
      </figcaption>
      <div ref={ref} className="mt-1">
      <svg
        viewBox={`0 0 ${B} ${H}`}
        width={B}
        height={H}
        className="block overflow-visible"
        role="img"
        aria-label={`Kosten je Kauf je Tag: ${punkte.map((t) => `${kurz(t.tag)} ${t.cpa === null ? (t.werbung > 0.5 ? "kein Kauf" : "keine Werbung") : eur(t.cpa)}`).join(", ")}`}
      >
        <line x1={RAND.l} x2={B - RAND.r} y1={H - RAND.u} y2={H - RAND.u} stroke="var(--color-slate-200)" strokeWidth="1" />
        {schnitt !== null && <line x1={RAND.l} x2={B - RAND.r} y1={y(schnitt)} y2={y(schnitt)} stroke="var(--color-slate-400)" strokeWidth="1" strokeDasharray="3 3" />}
        {segmente.map((s, i) => (
          <polyline key={i} points={s} fill="none" stroke="var(--color-slate-800)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {punkte.map((t, i) =>
          t.cpa !== null ? (
            <circle key={t.tag} cx={x(i)} cy={y(t.cpa)} r="3.5" fill="var(--color-slate-800)" stroke="var(--z-card)" strokeWidth="2">
              <title>{`${kurz(t.tag)}: ${eur(t.cpa)} je Kauf, ${t.kaeufe} ${t.kaeufe === 1 ? "Kauf" : "Käufe"}, ${eur(t.werbung)} Werbung`}</title>
            </circle>
          ) : t.werbung > 0.5 ? (
            <g key={t.tag} stroke="var(--color-red-600)" strokeWidth="1.8" strokeLinecap="round">
              <title>{`${kurz(t.tag)}: ${eur(t.werbung)} Werbung, kein Kauf`}</title>
              <line x1={x(i) - 3.5} x2={x(i) + 3.5} y1={RAND.o - 9} y2={RAND.o - 2} />
              <line x1={x(i) - 3.5} x2={x(i) + 3.5} y1={RAND.o - 2} y2={RAND.o - 9} />
              <rect x={x(i) - 8} y={RAND.o - 13} width="16" height="16" fill="transparent" stroke="none" />
            </g>
          ) : null,
        )}
        <text x={RAND.l} y={H - 4} fontSize="9.5" fill="var(--color-slate-500)">
          {kurz(tage[0].tag)}
        </text>
        <text x={B - RAND.r} y={H - 4} textAnchor="end" fontSize="9.5" fill="var(--color-slate-500)">
          {kurz(tage[tage.length - 1].tag)}
        </text>
      </svg>
      </div>
      <p className="mt-1 text-[11.5px] text-slate-500">
        {ohneKauf.length > 0 ? (
          <>
            <span className="font-medium text-red-700">×</span> {ohneKauf.length} {ohneKauf.length === 1 ? "Tag" : "Tage"} mit Werbung ohne Kauf
            {`, zusammen ${eur(ohneKauf.reduce((s, t) => s + t.werbung, 0))}`}.{" "}
          </>
        ) : null}
        {int(kaeufe)} {kaeufe === 1 ? "Kauf" : "Käufe"} bei {eur(werbung)} Werbung
        {schnitt !== null ? `, gestrichelt der Schnitt von ${eur(schnitt)} je Kauf` : ""}. Käufe im 7-Tage-Klick-Fenster.
      </p>
    </figure>
  );
}

// ── Aufschlüsselung: gestern je Kampagne ─────────────────────────────────────

function Gestern({ heute, anzeigen }: { heute: MorgenbriefAnsicht; anzeigen: Record<string, MorgenbriefAnzeige> }) {
  const kampagnen = heute.auswertung?.kampagnen ?? [];
  const alleAnzeigen = heute.auswertung?.anzeigen ?? [];
  if (kampagnen.length === 0 && alleAnzeigen.length === 0) return null;
  const namen = new Set(kampagnen.map((k) => k.name));
  const ohneKampagne = alleAnzeigen.filter((a) => !namen.has(a.kampagne));
  return (
    <Abschnitt titel="Was gestern passiert ist" text="Je Kampagne ein Satz, darunter die Anzeigen, die auffallen. Die Zahlen dazu stehen im Tagesreport.">
      <div className={tabelle.huelle}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={cn(tabelle.th, "w-[34%]")}>Kampagne, Anzeige</th>
              <th className={tabelle.th}>Einordnung</th>
            </tr>
          </thead>
          <tbody>
            {kampagnen.map((k) => (
              <GesternKampagne key={k.name} name={k.name} einordnung={k.einordnung} anzeigen={alleAnzeigen.filter((a) => a.kampagne === k.name)} bilder={anzeigen} />
            ))}
            {ohneKampagne.length > 0 && <GesternKampagne name="Weitere Anzeigen" einordnung="" anzeigen={ohneKampagne} bilder={anzeigen} zeigeKampagne />}
          </tbody>
        </table>
      </div>
      <div className="mt-3">
        <Link href="/tagesreport" className="text-[13px] font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900">
          Zahlen im Tagesreport ansehen
        </Link>
      </div>
    </Abschnitt>
  );
}

const HERVOR_TON: Record<string, string> = { gewinner: "text-emerald-700", verlierer: "text-red-700" };

function GesternKampagne({
  name,
  einordnung,
  anzeigen,
  bilder,
  zeigeKampagne,
}: {
  name: string;
  einordnung: string;
  anzeigen: MorgenbriefAnsicht["auswertung"]["anzeigen"];
  bilder: Record<string, MorgenbriefAnzeige>;
  zeigeKampagne?: boolean;
}) {
  return (
    <>
      <tr className={tabelle.zeile}>
        <td className={cn(tabelle.td, "break-words font-medium text-slate-900")}>{name}</td>
        <td className={tabelle.td}>{einordnung}</td>
      </tr>
      {anzeigen.map((a, i) => {
        const bild = a.adId ? bilder[a.adId]?.bildUrl : null;
        return (
          <tr key={`${a.adId ?? i}`} className={cn(tabelle.zeile, "bg-slate-50/60")}>
            <td className={tabelle.td}>
              <span className="flex items-start gap-2 pl-4">
                {bild && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={bild} alt="" loading="lazy" className="h-9 w-7 shrink-0 rounded-sm bg-slate-100 object-cover" />
                )}
                <span className="min-w-0">
                  <span className="block break-words">{a.anzeige}</span>
                  {zeigeKampagne && <span className={tabelle.neben}>{a.kampagne}</span>}
                </span>
              </span>
            </td>
            <td className={tabelle.td}>
              <span className={cn("font-medium text-slate-900", HERVOR_TON[a.hervorhebung])}>{HERVOR_LABEL[a.hervorhebung] ?? a.hervorhebung}</span>
              <span className="text-slate-600">: {a.grund}</span>
            </td>
          </tr>
        );
      })}
    </>
  );
}

// ── Detail: Learnings ────────────────────────────────────────────────────────

function Learnings({ learnings }: { learnings: Learning[] }) {
  return (
    <div className="space-y-3">
      <Hinweis>Nur, was mehrere Tage oder mehrere Anzeigen stützen. Fließt ins Brain dieser Brand.</Hinweis>
      <ul className="divide-y divide-slate-100">
        {learnings.map((l, i) => (
          <li key={i} className="py-2.5 text-[13px]">
            <div className="text-slate-800">{l.text}</div>
            <div className="mt-0.5 text-[12px] text-slate-500">
              Sicherheit {l.konfidenz}, {tag(l.beleg.zeitraum.von)} bis {tag(l.beleg.zeitraum.bis)}
              {l.beleg.adIds.length ? `, ${l.beleg.adIds.length} ${l.beleg.adIds.length === 1 ? "Anzeige" : "Anzeigen"}` : ""}
              {Object.keys(l.beleg.zahlen).length ? `, ${zahlenText(l.beleg.zahlen)}` : ""}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
