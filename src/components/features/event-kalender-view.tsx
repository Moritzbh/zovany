"use client";

/**
 * EVENT-KALENDER · Darstellung.
 *
 * Frage der Seite: Welche Anlässe kommen in unserem Markt, und was machen wir dazu?
 * Aufbau nach APP-STRUKTUR-DOKTRIN Teil B:
 *   1. Antwort: nächster Anlass (Hauptzahl), fällige Vorbereitung, offene Entscheidungen, Zusagen.
 *   2. Aufschlüsselung: Jahresleiste über zwölf Monate, darunter die Anlässe je Monat mit Entscheidung in der Zeile.
 *   3. Detail auf Anforderung: ein Anlass im Seitenpanel (Angebot, Fenster, Vorlauf, Notiz). Anlässe ohne festen
 *      Termin und Vergangenes aufklappbar.
 * Termine rechnet der Katalog, der Markt kommt aus dem Meta-Spend je Land. Festlegen von Hand in den Brand-Einstellungen.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Abschnitt, Hinweis, Kennzahlen, type Kennzahl } from "@/components/app/baukasten";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { Aufklapper, DetailPanel, FehlerZeile, LadeZeile } from "@/components/features/werkzeuge/zustaende";
import { pct, tag } from "@/components/features/werkzeuge/format";
import { AnlassPlanForm, EntscheidungWahl } from "@/components/features/event-plan-form";
import type { Anlass, AnlassEingabeRoh as AnlassEingabe, AnlassVorlage, Entscheidung, EventKalender, Markt } from "@/types/event-kalender";
import { ENTSCHEIDUNG_LABEL, landName } from "@/types/event-kalender";

export interface EventKalenderViewProps {
  clientId: string;
  brandName: string;
  data: EventKalender | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
  onData: (k: EventKalender) => void;
}

type Panel = { art: "anlass"; id: string } | { art: "neu"; vorlage?: AnlassVorlage } | null;

// ── Format ──

const utc = (t: string) => new Date(`${t}T12:00:00Z`);
const kurzTag = (t: string) => utc(t).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "UTC" });
const monatName = (ym: string) => utc(`${ym}-01`).toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "UTC" });
const monatKurz = (ym: string) => utc(`${ym}-01`).toLocaleDateString("de-DE", { month: "short", timeZone: "UTC" }).replace(".", "");

function zeitraum(von: string, bis: string): string {
  return von === bis ? kurzTag(von) : `${kurzTag(von)} bis ${kurzTag(bis)}`;
}

function wann(a: Anlass): string {
  if (a.laeuft) return "läuft";
  if (a.inTagen === 0) return "heute";
  if (a.inTagen === 1) return "morgen";
  return `in ${a.inTagen} Tagen`;
}

/** Stand des Plans in einer Zeile, leer solange nichts geplant ist */
function planStand(a: Anlass): string {
  const teile: string[] = [];
  const n = (zahl: number, eins: string, viele: string) => `${zahl} ${zahl === 1 ? eins : viele}`;
  if (a.plan.phasen.length) teile.push(n(a.plan.phasen.length, "Phase", "Phasen"));
  if (a.kampagnen.length) teile.push(n(a.kampagnen.length, "Kampagne", "Kampagnen"));
  if (a.plan.aufgaben.length) teile.push(`${a.plan.aufgaben.filter((x) => x.erledigt).length} von ${a.plan.aufgaben.length} Aufgaben erledigt`);
  return teile.join(", ");
}

function marktSatz(m: Markt): React.ReactNode {
  const namen = m.laender.map(landName).join(" und ");
  if (m.quelle === "hand") return <>Markt {namen}, von Hand festgelegt.</>;
  if (m.quelle === "meta") {
    return (
      <>
        Markt {namen}: {m.anteile.filter((a) => m.laender.includes(a.land)).map((a) => `${pct(a.anteil)} ${landName(a.land)}`).join(", ")} vom Meta-Spend der letzten {m.fensterTage} Tage.
      </>
    );
  }
  if (m.quelle === "shop") return <>Markt {namen}, nach dem Land des Shops. Meta liefert noch keine Zahlen je Land.</>;
  return <>Markt {namen} als Ausgangswert, weil weder Meta-Zahlen je Land noch ein Shop vorliegen.</>;
}

/** Die zwölf Monate ab heute als JJJJ-MM */
function zwoelfMonate(heute: string): string[] {
  const j = Number(heute.slice(0, 4));
  const m = Number(heute.slice(5, 7));
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(j, m - 1 + i, 1, 12));
    return d.toISOString().slice(0, 7);
  });
}

const PUNKT: Record<Entscheidung, string> = {
  dabei: "bg-slate-900",
  offen: "border border-slate-400 bg-transparent",
  auslassen: "bg-slate-200",
};

// ── Seite ──

export function EventKalenderView(p: EventKalenderViewProps) {
  const { clientId, data, loading, error, onReload, onData } = p;
  const [panel, setPanel] = useState<Panel>(null);
  const [speichert, setSpeichert] = useState<string | null>(null);

  const monate = useMemo(() => (data ? zwoelfMonate(data.heute) : []), [data]);
  const jeMonat = useMemo(() => {
    const m = new Map<string, Anlass[]>();
    for (const a of data?.kommend ?? []) {
      // laufende Anlässe stehen im Monat von heute, nicht im Monat ihres Starts
      const ym = (a.laeuft ? data!.heute : a.angebotVon).slice(0, 7);
      m.set(ym, [...(m.get(ym) ?? []), a]);
    }
    return m;
  }, [data]);

  const offenerAnlass = panel?.art === "anlass" ? ([...(data?.kommend ?? []), ...(data?.vergangen ?? [])].find((a) => a.id === panel.id) ?? null) : null;

  async function sende(eingabe: AnlassEingabe, merker: string): Promise<boolean> {
    setSpeichert(merker);
    try {
      const res = await fetch(`/api/clients/${clientId}/event-kalender`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(eingabe),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(d?.error || "Speichern fehlgeschlagen");
        return false;
      }
      onData(d.kalender);
      return true;
    } catch {
      toast.error("Speichern fehlgeschlagen");
      return false;
    } finally {
      setSpeichert(null);
    }
  }

  const schluesselVon = (a: Anlass): AnlassEingabe => (a.eigen ? { eigenId: a.id.slice(6) } : { schluessel: a.schluessel!, jahr: a.jahr, von: a.von });

  async function entscheide(a: Anlass, entscheidung: Entscheidung) {
    if (a.entscheidung === entscheidung) return;
    await sende({ ...schluesselVon(a), entscheidung }, a.id);
  }

  async function loesche(a: Anlass) {
    setSpeichert(a.id);
    try {
      const res = await fetch(`/api/clients/${clientId}/event-kalender?anlass=${encodeURIComponent(a.id)}`, { method: "DELETE" });
      const d = await res.json().catch(() => null);
      if (!res.ok) return toast.error(d?.error || "Löschen fehlgeschlagen");
      onData(d.kalender);
      setPanel(null);
      toast.success(a.eigen ? "Anlass gelöscht" : "Zurückgesetzt");
    } catch {
      toast.error("Löschen fehlgeschlagen");
    } finally {
      setSpeichert(null);
    }
  }

  const z = data?.zahlen;
  const kennzahlen: Kennzahl[] = z
    ? [
        {
          label: "Nächster Anlass",
          wert: z.naechster?.name ?? "keiner",
          zusatz: z.naechster ? `${zeitraum(z.naechster.angebotVon, z.naechster.angebotBis)}, ${wann(z.naechster)}` : "in den nächsten zwölf Monaten",
          haupt: true,
        },
        { label: "Vorbereitung fällig", wert: String(z.faellig), zusatz: "Vorlauf hat begonnen", ton: z.faellig > 0 ? "schlecht" : "neutral" },
        { label: "Noch offen", wert: String(z.offen90), zusatz: "in den nächsten 90 Tagen" },
        { label: "Zugesagt", wert: String(z.dabei), zusatz: "in den nächsten zwölf Monaten" },
      ]
    : [];

  return (
    <>
      <SeitenKopf
        titel="Event-Kalender"
        text={<>Welche Anlässe für {p.brandName} anstehen und was ihr dazu macht.</>}
        aktionen={
          data ? (
            <Button size="sm" onClick={() => setPanel({ art: "neu" })}>
              <Plus aria-hidden /> Eigener Anlass
            </Button>
          ) : undefined
        }
      />

      <div className="space-y-10">
        {error && <FehlerZeile text={error} onNeu={onReload} />}
        {loading && !data && <LadeZeile text="Rechne Termine für euren Markt …" />}

        {data && (
          <>
            <div className="space-y-4">
              <Kennzahlen werte={kennzahlen} className="@3xl:grid-cols-4" />
              <Hinweis>
                {marktSatz(data.markt)}{" "}
                <Link href="/brand#markt" className="font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900">
                  Markt ändern
                </Link>
              </Hinweis>
            </div>

            <Jahresleiste monate={monate} jeMonat={jeMonat} />

            <Abschnitt titel="Kommende Anlässe" text="Entscheidung direkt in der Zeile. Ein Klick auf den Namen öffnet den Plan: Angebot, Ablauf, Kampagnen, Aufgaben.">
              {data.kommend.length === 0 ? (
                <Hinweis>In den nächsten zwölf Monaten steht nichts an.</Hinweis>
              ) : (
                <div className="space-y-8">
                  {monate
                    .filter((ym) => jeMonat.has(ym))
                    .map((ym) => (
                      <section key={ym} id={`monat-${ym}`} aria-label={monatName(ym)} className="scroll-mt-24">
                        <h3 className="mb-1 text-[13px] font-semibold text-slate-900">{monatName(ym)}</h3>
                        <ul className="@container divide-y divide-slate-100 border-y border-slate-100">
                          {jeMonat.get(ym)!.map((a) => (
                            <AnlassZeile key={a.id} a={a} beschaeftigt={speichert === a.id} onOeffnen={() => setPanel({ art: "anlass", id: a.id })} onEntscheidung={(e) => entscheide(a, e)} />
                          ))}
                        </ul>
                      </section>
                    ))}
                </div>
              )}
            </Abschnitt>

            <div>
              <Aufklapper titel="Anlässe ohne festen Termin" zusatz={`${data.vorlagen.length}`}>
                <p className="mb-3 max-w-[62ch] text-[13px] text-slate-600">
                  Diese Termine kann niemand rechnen. Setzt das Datum selbst, dann stehen sie im Kalender wie jeder andere Anlass.
                </p>
                <ul className="divide-y divide-slate-100">
                  {data.vorlagen.map((v) => (
                    <li key={v.schluessel} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                      <div className="min-w-0 flex-1 basis-64">
                        <p className="text-[14px] font-medium text-slate-900">{v.name}</p>
                        <p className="text-[12px] text-slate-500">
                          {v.kaufanlass} {v.terminHinweis}
                        </p>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => setPanel({ art: "neu", vorlage: v })}>
                        Termin setzen
                      </Button>
                    </li>
                  ))}
                </ul>
              </Aufklapper>

              <Aufklapper titel="Vergangen" zusatz={`${data.vergangen.length}`} className="border-b">
                {data.vergangen.length === 0 ? (
                  <Hinweis>Noch nichts vergangen.</Hinweis>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {data.vergangen.map((a) => (
                      <li key={a.id}>
                        <button
                          type="button"
                          onClick={() => setPanel({ art: "anlass", id: a.id })}
                          className="flex min-h-11 w-full flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2.5 text-left text-[13px] hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                        >
                          <span className="w-44 shrink-0 tabular-nums text-slate-500">{tag(a.angebotVon)}</span>
                          <span className="min-w-0 flex-1 font-medium text-slate-800">{a.name}</span>
                          <span className="text-slate-500">
                            {ENTSCHEIDUNG_LABEL[a.entscheidung]}
                            {a.angebot ? `, ${a.angebot}` : ""}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </Aufklapper>
            </div>
          </>
        )}
      </div>

      <DetailPanel
        offen={!!offenerAnlass}
        onSchliessen={() => setPanel(null)}
        breit
        titel={offenerAnlass?.name ?? "Anlass"}
        untertitel={offenerAnlass ? `${zeitraum(offenerAnlass.von, offenerAnlass.bis)} ${offenerAnlass.von.slice(0, 4)}${offenerAnlass.laender.length ? `, ${offenerAnlass.laender.map(landName).join(" und ")}` : ""}` : undefined}
      >
        {offenerAnlass && (
          <AnlassPlanForm
            key={offenerAnlass.id}
            anlass={offenerAnlass}
            heute={data!.heute}
            waehrung={data!.waehrung}
            brand={data!.brand}
            clientId={clientId}
            beschaeftigt={speichert !== null}
            onSpeichern={async (e) => {
              if (await sende({ ...schluesselVon(offenerAnlass), ...e }, "panel")) {
                toast.success("Gespeichert");
                setPanel(null);
              }
            }}
            onLoeschen={() => loesche(offenerAnlass)}
          />
        )}
      </DetailPanel>

      <DetailPanel
        offen={panel?.art === "neu"}
        onSchliessen={() => setPanel(null)}
        breit
        titel={panel?.art === "neu" && panel.vorlage ? panel.vorlage.name : "Eigener Anlass"}
        untertitel={panel?.art === "neu" && panel.vorlage ? panel.vorlage.terminHinweis : "Ein Anlass, den nur eure Brand hat: Geburtstag, Launch, Lagerräumung."}
      >
        {panel?.art === "neu" && (
          <AnlassPlanForm
            key={panel.vorlage?.schluessel ?? "neu"}
            vorlage={panel.vorlage}
            heute={data!.heute}
            waehrung={data!.waehrung}
            brand={data!.brand}
            clientId={clientId}
            beschaeftigt={speichert !== null}
            onSpeichern={async (e) => {
              if (await sende(e, "panel")) {
                toast.success("Anlass angelegt");
                setPanel(null);
              }
            }}
          />
        )}
      </DetailPanel>
    </>
  );
}

// ── Jahresleiste: zwölf Monate, ein Punkt je Anlass. Zeigt auf einen Blick, wo sich das Jahr ballt. ──

function Jahresleiste({ monate, jeMonat }: { monate: string[]; jeMonat: Map<string, Anlass[]> }) {
  return (
    <nav aria-label="Anlässe je Monat" className="border-t border-slate-100 pt-6">
      <ol className="grid grid-cols-6 gap-y-4 sm:grid-cols-12">
        {monate.map((ym) => {
          const liste = jeMonat.get(ym) ?? [];
          const inhalt = (
            <>
              <span className="flex h-12 flex-col-reverse flex-wrap content-center items-center justify-start gap-1" aria-hidden>
                {liste.map((a) => (
                  <span key={a.id} className={cn("h-2 w-2 rounded-full", PUNKT[a.entscheidung], a.faellig && a.entscheidung !== "auslassen" && "ring-2 ring-amber-400 ring-offset-1")} />
                ))}
              </span>
              <span className="mt-1.5 block border-t border-slate-200 pt-1.5 text-[11px] tabular-nums text-slate-500 group-hover:text-slate-900">{monatKurz(ym)}</span>
            </>
          );
          return (
            <li key={ym} className="min-w-0 text-center">
              {liste.length > 0 ? (
                <a
                  href={`#monat-${ym}`}
                  aria-label={`${monatName(ym)}, ${liste.length} ${liste.length === 1 ? "Anlass" : "Anlässe"}`}
                  className="group block rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                >
                  {inhalt}
                </a>
              ) : (
                <span className="block" aria-label={`${monatName(ym)}, kein Anlass`}>
                  {inhalt}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className={cn("h-2 w-2 rounded-full", PUNKT.dabei)} aria-hidden /> dabei
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className={cn("h-2 w-2 rounded-full", PUNKT.offen)} aria-hidden /> offen
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className={cn("h-2 w-2 rounded-full", PUNKT.auslassen)} aria-hidden /> ausgelassen
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full border border-slate-400 ring-2 ring-amber-400 ring-offset-1" aria-hidden /> Vorbereitung fällig
        </span>
      </p>
    </nav>
  );
}

// ── Zeile ──

function AnlassZeile({ a, beschaeftigt, onOeffnen, onEntscheidung }: { a: Anlass; beschaeftigt: boolean; onOeffnen: () => void; onEntscheidung: (e: Entscheidung) => void }) {
  const aus = a.entscheidung === "auslassen";
  return (
    <li className="grid grid-cols-1 gap-x-5 gap-y-2 py-3.5 @2xl:grid-cols-[9.5rem_minmax(0,1fr)_auto] @2xl:items-center">
      <p className={cn("text-[13px] tabular-nums", aus ? "text-slate-400" : "text-slate-600")}>
        {kurzTag(a.angebotVon)}
        {a.angebotBis !== a.angebotVon && <span className="block text-[12px] text-slate-400">bis {kurzTag(a.angebotBis)}</span>}
      </p>

      <div className="min-w-0">
        <button
          type="button"
          onClick={onOeffnen}
          className={cn(
            "rounded-sm text-left text-[15px] font-semibold tracking-tight underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
            aus ? "text-slate-400" : "text-slate-900",
          )}
        >
          {a.name}
          {a.laender.length > 0 && <span className="ml-2 text-[12px] font-normal text-slate-500">{a.laender.map(landName).join(", ")}</span>}
        </button>
        <p className={cn("text-[12px] leading-relaxed", aus ? "text-slate-400" : "text-slate-500")}>
          {a.angebot ? <span className="text-slate-800">{a.angebot}</span> : a.kaufanlass}
        </p>
        {!aus && planStand(a) && <p className="mt-0.5 text-[12px] tabular-nums text-slate-700">{planStand(a)}</p>}
        {!aus && (
          <p className="mt-0.5 text-[12px] tabular-nums text-slate-500">
            {wann(a)}
            {!a.laeuft && (
              <>
                , Vorbereitung ab {tag(a.vorbereitungAb)}
                {a.faellig && <span className="ml-1.5 font-medium text-amber-800">fällig</span>}
              </>
            )}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <EntscheidungWahl label={`Entscheidung zu ${a.name}`} wert={a.entscheidung} onWahl={onEntscheidung} />
        <span className="w-4" aria-live="polite">
          {beschaeftigt && <Loader2 className="h-4 w-4 animate-spin text-slate-400 motion-reduce:animate-none" aria-label="Speichert" />}
        </span>
      </div>
    </li>
  );
}
