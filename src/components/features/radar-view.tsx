"use client";

/**
 * RADAR · Darstellung.
 *
 * Frage der Seite: Was macht der Wettbewerb, was können wir übernehmen?
 * Aufbau nach APP-STRUKTUR-DOKTRIN Teil B:
 *   1. Antwort: Lücken (Angles, die die Konkurrenz seit Wochen fährt und du nicht) als Hauptzahl, Dauerläufer,
 *      Wettbewerber, was schon im Morgenbrief steht. Darunter die Lücken als Liste, die man übernehmen kann.
 *   2. Aufschlüsselung: die Anzeigen der Konkurrenz nach Laufzeit, als Galerie (Fläche Galerie: wiedererkennen) mit
 *      deutlicher Laufzeit-Marke auf jeder Kachel und einem Laufzeit-Balken auf gemeinsamer Skala, oder als Liste.
 *   3. Detail auf Anforderung: eine Anzeige im Seitenpanel (Text, Analyse, alle Aktionen), Wettbewerber verwalten
 *      und Links von Hand einfügen aufklappbar.
 * Bilder fremder Anzeigen liefert die Ad Library API nicht (nur einen Link mit Zugangstoken). Die Kachel zeigt deshalb
 * den echten Hook bzw. Text der Anzeige auf einer ruhigen Fläche im Farbton des Wettbewerbers, nie ein erfundenes Motiv.
 * Nichts kostet ohne dein Ja: Analysen fragen nach dem Preis, Vorschläge landen erst im Morgenbrief, wenn du sie übernimmst.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, ExternalLink, Loader2, Play, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { SkalenBalken } from "@/components/flaeche/skalen-balken";
import { cn } from "@/lib/utils";
import { Abschnitt, Hinweis, Kennzahlen, tabelle, type Kennzahl } from "@/components/app/baukasten";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { Aufklapper, ErsterSchritt, FehlerZeile, LadeZeile, Umschalter } from "@/components/features/werkzeuge/zustaende";
import { int, tag, zeitpunkt } from "@/components/features/werkzeuge/format";
import type { AnalyseVoranschlag, KandidatenErgebnis, FormatLuecke, Luecke, RadarUebersicht, SeitenKandidat, WettbewerberAnsicht, WettbewerbsAnzeigeAnsicht } from "@/types/radar";

/** Zahlenzelle, die nicht umbricht */
const ZAHL = `${tabelle.tdZahl} whitespace-nowrap`;

const PLATTFORM: Record<string, string> = { facebook: "Facebook", instagram: "Instagram", messenger: "Messenger", audience_network: "Audience Network", threads: "Threads" };
const FORMAT: Record<string, string> = { bild: "Bild", video: "Video", karussell: "Karussell", ugc: "UGC", sonstiges: "Sonstiges", unklar: "Format unklar" };
const PROFIL: Record<string, string> = { laeuft: "läuft bei dir", ungetestet: "bei dir ungetestet", ausgereizt: "bei dir ausgereizt" };
const ANSICHTEN = ["Dauerläufer", "Alle"] as const;
const DARSTELLUNGEN = ["Galerie", "Liste"] as const;
const FELD_LABEL = "text-[12px] font-medium text-slate-600";

type Preis = AnalyseVoranschlag & { warnung?: string };

async function anfrage<T = Record<string, unknown>>(url: string, init?: { method?: string; body?: unknown }): Promise<T & { message?: string }> {
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const d = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!res.ok) throw new Error(d.error || d.message || `Fehler ${res.status}`);
  return d;
}

function vorschlagText(v: WettbewerbsAnzeigeAnsicht["vorschlag"]): string | null {
  if (!v) return null;
  return v.status === "offen" ? "im Morgenbrief" : v.status === "verworfen" ? "verworfen" : "übernommen";
}

export interface RadarViewProps {
  clientId: string;
  /** Name der aktiven Brand für den Seitenkopf */
  brandName: string;
  data: RadarUebersicht | null;
  loading: boolean;
  error: string | null;
  onReload: (opt?: { pruefen?: boolean }) => void;
}

export function RadarView({ clientId, brandName, data, loading, error, onReload }: RadarViewProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const [ansicht, setAnsicht] = useState<(typeof ANSICHTEN)[number]>("Dauerläufer");
  const [darstellung, setDarstellung] = useState<(typeof DARSTELLUNGEN)[number]>("Galerie");
  const [preis, setPreis] = useState<Preis | null>(null);
  const [anzeigeId, setAnzeigeId] = useState<string | null>(null);
  const [verwaltenOffen, setVerwaltenOffen] = useState(false);

  const anzeigen = useMemo(() => data?.anzeigen ?? [], [data]);
  const dauer = anzeigen.filter((a) => a.aktiv && a.dauerlaeufer);
  const sichtbar = ansicht === "Dauerläufer" ? dauer : anzeigen;
  const offenEinzuordnen = anzeigen.filter((a) => !a.angle && (a.auszug || a.analyse)).length;
  const gesperrt = data?.adLibrary.status === "gesperrt";
  const ersteId = anzeigen[0]?.id;
  const offeneAnzeige = anzeigeId ? (anzeigen.find((a) => a.id === anzeigeId) ?? null) : null;
  const leer = !!data && data.wettbewerber.length === 0 && anzeigen.length === 0;

  // Preis einer Analyse einmal laden (GET /credits bei KnightVision, kostenlos)
  useEffect(() => {
    if (!data?.knightvision || !ersteId) return;
    let aktiv = true;
    anfrage<Preis>(`/api/clients/${clientId}/radar/anzeigen/${ersteId}/analyse`)
      .then((p) => aktiv && setPreis(p))
      .catch(() => aktiv && setPreis(null));
    return () => {
      aktiv = false;
    };
  }, [clientId, data?.knightvision, ersteId]);

  // Laufende Analysen im Hintergrund abfragen, auch wenn das Panel zu ist (alle 12 Sekunden, höchstens zehn Minuten)
  const laufendeIds = anzeigen.filter((a) => a.analyseStatus === "laeuft").map((a) => a.id).join(",");
  useEffect(() => {
    if (!laufendeIds) return;
    let n = 0;
    const t = setInterval(async () => {
      n++;
      if (n > 50) return clearInterval(t);
      const stati = await Promise.all(
        laufendeIds.split(",").map((id) =>
          anfrage<{ status: WettbewerbsAnzeigeAnsicht["analyseStatus"]; meldung: string | null }>(`/api/clients/${clientId}/radar/anzeigen/${id}/analyse/status`).catch(() => null),
        ),
      );
      const fertig = stati.filter((s) => s && s.status !== "laeuft");
      if (fertig.length) {
        if (fertig.some((s) => s?.status === "fertig")) toast.success("Analyse fertig");
        for (const s of fertig) if (s?.status === "fehler") toast.error(s.meldung ?? "Analyse fehlgeschlagen");
        onReload();
      }
    }, 12000);
    return () => clearInterval(t);
  }, [laufendeIds, clientId, onReload]);

  async function aktion(name: string, fn: () => Promise<{ message?: string }>) {
    setBusy(name);
    try {
      const d = await fn();
      if (d.message) toast.success(d.message);
      onReload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehlgeschlagen");
    } finally {
      setBusy(null);
    }
  }

  const verwaltenZeigen = () => {
    setVerwaltenOffen(true);
    requestAnimationFrame(() => document.getElementById("wettbewerber")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const ohneSeite = !!data && data.wettbewerber.filter((w) => w.aktiv && w.pageId).length === 0;
  const kopfAktionen =
    data && !leer ? (
      <>
        <Button variant="ghost" size="sm" onClick={verwaltenZeigen}>
          Wettbewerber ({data.wettbewerber.length})
        </Button>
        <Button
          size="sm"
          disabled={!!busy || gesperrt || ohneSeite}
          title={gesperrt ? "Die Ad Library ist gesperrt, Anzeigen kommen nur über eingefügte Links" : ohneSeite ? "Braucht einen Wettbewerber mit Seiten-ID" : undefined}
          onClick={() => aktion("aktualisieren", () => anfrage(`/api/clients/${clientId}/radar/aktualisieren`, { method: "POST", body: {} }))}
        >
          {busy === "aktualisieren" && <Loader2 className="animate-spin" aria-hidden />} Anzeigen neu abrufen
        </Button>
      </>
    ) : undefined;

  const letzteAbfrage = data?.wettbewerber.map((w) => w.letzteAbfrage).filter((x): x is string => !!x).sort().pop() ?? null;

  return (
    <>
      <SeitenKopf titel="Radar" text={<>Was die Konkurrenz von {brandName} seit Wochen fährt und welche Angles du davon übernehmen kannst.</>} aktionen={kopfAktionen} />

      <div className="space-y-10">
        {error && <FehlerZeile text={error} onNeu={() => onReload()} />}
        {loading && !data && <LadeZeile text="Lade Radar …" />}

        {data && (gesperrt || data.adLibrary.status === "fehler" || data.adLibrary.hinweisLaender) && (
          <div className="space-y-1">
            {gesperrt && <SperrHinweis data={data} onPruefen={() => onReload({ pruefen: true })} />}
            {!gesperrt && data.adLibrary.status === "fehler" && <Hinweis ton="warnung">Ad Library gerade nicht erreichbar: {data.adLibrary.meldung}</Hinweis>}
            {data.adLibrary.hinweisLaender && <Hinweis>{data.adLibrary.hinweisLaender}</Hinweis>}
          </div>
        )}

        {data && leer && (
          <div className="space-y-2">
            <ErsterSchritt
              titel="Noch kein Wettbewerber im Radar"
              text={
                <>
                  Das Radar liest die Anzeigen deiner Konkurrenz aus der Meta Ad Library und zeigt, welche seit Wochen laufen: wer so lange zahlt, verdient vermutlich daran. Mit deinem
                  Markenprofil daneben siehst du, welche Angles du noch nie getestet hast. Übernimmst du einen, steht er im Morgenbrief.
                </>
              }
              voraussetzungen={[
                { text: "Ersten Wettbewerber anlegen: Link aus der Ad Library, Facebook-Seite oder Name" },
                { text: "Markenprofil erstellt, damit Lücken sichtbar werden", erfuellt: data.markenprofil, href: "/brand#daten", linkText: "Markenprofil erstellen" },
                { text: "Claude eingerichtet, ordnet Angle, Hook und Format ein", erfuellt: data.claude, href: "/settings?tab=api-keys", linkText: "Schlüssel hinterlegen" },
              ]}
              aktion={
                <div className="w-full max-w-xl">
                  <WettbewerberAnlegen clientId={clientId} data={data} onChanged={() => onReload()} />
                </div>
              }
            />
            <Aufklapper titel="Ad-Library-Links von Hand einfügen" zusatz="geht auch ohne API-Zugang">
              <LinksEinfuegen clientId={clientId} wettbewerber={data.wettbewerber} gesperrt={gesperrt} onChanged={() => onReload()} />
            </Aufklapper>
          </div>
        )}

        {data && !leer && (
          <div className={cn("space-y-10 transition-opacity motion-reduce:transition-none", loading && "opacity-60")}>
            <Antwort data={data} dauer={dauer.length} letzteAbfrage={letzteAbfrage} />

            <Luecken luecken={data.luecken} formatLuecken={data.formatLuecken} anzeigen={anzeigen} markenprofil={data.abgleich} dauerlaeuferTage={data.dauerlaeuferTage} hatDauer={dauer.length > 0} onZeigen={setAnzeigeId} />

            <Abschnitt
              titel="Anzeigen der Konkurrenz"
              text={`Nach Laufzeit. Dauerläufer sind seit mindestens ${data.dauerlaeuferTage} Tagen aktiv, die Linie im Balken markiert die Grenze. Die Kachel zeigt Hook und Text, das Motiv öffnet die Ad Library. Klick öffnet Text, Analyse und Aktionen.`}
              aktionen={
                <>
                  {data.claude && offenEinzuordnen > 0 && (
                    <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => aktion("einordnen", () => anfrage(`/api/clients/${clientId}/radar/einordnen`, { method: "POST", body: {} }))}>
                      {busy === "einordnen" && <Loader2 className="animate-spin" aria-hidden />} {offenEinzuordnen} einordnen
                    </Button>
                  )}
                  {anzeigen.length > 0 && <Umschalter label="Anzeigen filtern" werte={ANSICHTEN} wert={ansicht} onWahl={setAnsicht} />}
                  {anzeigen.length > 0 && <Umschalter label="Darstellung" werte={DARSTELLUNGEN} wert={darstellung} onWahl={setDarstellung} />}
                </>
              }
            >
              {!data.claude && offenEinzuordnen > 0 && (
                <div className="mb-3">
                  <Hinweis>
                    Angle, Hook und Format ordnet Claude ein. Ohne Anthropic-Schlüssel bleiben die Felder leer.{" "}
                    <Link href="/settings?tab=api-keys" className="font-medium text-slate-700 underline underline-offset-4">
                      Schlüssel hinterlegen
                    </Link>
                  </Hinweis>
                </div>
              )}
              {anzeigen.length === 0 ? (
                <p className="text-[13px] text-slate-500">
                  {gesperrt ? "Noch keine Anzeigen. Solange die Ad Library gesperrt ist, kommen sie nur über eingefügte Links herein." : "Noch keine Anzeigen. „Anzeigen neu abrufen“ holt sie für alle Wettbewerber mit Seiten-ID."}
                </p>
              ) : sichtbar.length === 0 ? (
                <p className="text-[13px] text-slate-500">
                  Noch keine Anzeige läuft {data.dauerlaeuferTage} Tage oder länger.{" "}
                  <button type="button" className="font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900" onClick={() => setAnsicht("Alle")}>
                    Alle {anzeigen.length} zeigen
                  </button>
                </p>
              ) : (
                darstellung === "Galerie" ? (
                  <AnzeigenGalerie anzeigen={sichtbar} alle={anzeigen} dauerlaeuferTage={data.dauerlaeuferTage} onOeffnen={setAnzeigeId} />
                ) : (
                  <AnzeigenTabelle anzeigen={sichtbar} onOeffnen={setAnzeigeId} />
                )
              )}
            </Abschnitt>

            <div>
              <Aufklapper id="wettbewerber" titel="Wettbewerber verwalten" zusatz={`${data.wettbewerber.length} beobachtet`} offen={verwaltenOffen} onOffen={setVerwaltenOffen}>
                <WettbewerberVerwaltung clientId={clientId} data={data} onChanged={() => onReload()} />
              </Aufklapper>
              <Aufklapper titel="Ad-Library-Links von Hand einfügen" zusatz="geht auch ohne API-Zugang">
                <LinksEinfuegen clientId={clientId} wettbewerber={data.wettbewerber} gesperrt={gesperrt} onChanged={() => onReload()} />
              </Aufklapper>
            </div>
          </div>
        )}
      </div>

      <GaleriePanel
        offen={!!offeneAnzeige}
        onSchliessen={() => setAnzeigeId(null)}
        titel={offeneAnzeige?.wettbewerber ?? "Anzeige"}
        untertitel={offeneAnzeige ? laufzeitText(offeneAnzeige) : undefined}
      >
        {offeneAnzeige && data && (
          <AnzeigeDetail
            key={offeneAnzeige.id}
            clientId={clientId}
            a={offeneAnzeige}
            wettbewerber={data.wettbewerber}
            knightvision={data.knightvision}
            preis={preis}
            dauerlaeuferTage={data.dauerlaeuferTage}
            onChanged={() => onReload()}
            onEntfernt={() => setAnzeigeId(null)}
          />
        )}
      </GaleriePanel>
    </>
  );
}

function laufzeitText(a: WettbewerbsAnzeigeAnsicht): string {
  const teile = [
    a.seit ? `${a.aktivTage} Tage ${a.aktiv ? "aktiv" : "gelaufen"}, seit ${tag(a.seit)}` : "Startdatum fehlt",
    !a.aktiv && a.bis ? `beendet ${tag(a.bis)}` : null,
    a.plattformen.length ? a.plattformen.map((p) => PLATTFORM[p] ?? p).join(", ") : null,
    a.quelle === "link" ? "von Hand eingefügt" : null,
  ];
  return teile.filter(Boolean).join(", ");
}

// ── Antwort oben ─────────────────────────────────────────────────────────────

function Antwort({ data, dauer, letzteAbfrage }: { data: RadarUebersicht; dauer: number; letzteAbfrage: string | null }) {
  const aktiveAnzeigen = data.anzeigen.filter((a) => a.aktiv).length;
  const imBrief = data.anzeigen.filter((a) => a.vorschlag?.status === "offen").length;
  const beobachtet = data.wettbewerber.filter((w) => w.aktiv).length;
  const werte: Kennzahl[] = [
    {
      label: "Lücken",
      wert: data.abgleich || data.formatLuecken.length ? int((data.abgleich ? data.luecken.length : 0) + data.formatLuecken.length) : "offen",
      zusatz: data.abgleich ? "Angles und Formate, die du nicht fährst" : data.formatLuecken.length ? "Formate, die du nicht fährst; Angles brauchen das Markenprofil" : "Angles brauchen das Markenprofil",
      haupt: true,
    },
    { label: "Dauerläufer", wert: int(dauer), zusatz: `von ${int(aktiveAnzeigen)} aktiven Anzeigen` },
    { label: "Wettbewerber", wert: int(data.wettbewerber.length), zusatz: beobachtet === data.wettbewerber.length ? "alle beobachtet" : `${beobachtet} beobachtet` },
    { label: "Im Morgenbrief", wert: int(imBrief), zusatz: "übernommen, noch nicht entschieden" },
  ];
  return (
    <div className="space-y-5">
      <Hinweis>
        Quelle: Meta Ad Library, {data.laender.join(", ")}, letzte Abfrage {zeitpunkt(letzteAbfrage)}. Dauerläufer heißt aktiv seit mindestens {data.dauerlaeuferTage} Tagen: ein Hinweis, dass
        es sich rechnet, kein Beweis. Lücken sind Angles, die im Markenprofil fehlen oder dort als ungetestet stehen, und Formate, die du in 90 Tagen nicht geschaltet hast.
      </Hinweis>
      <div className="@container"><Kennzahlen werte={werte} className={werte.length === 4 ? "@3xl:grid-cols-4" : undefined} /></div>
    </div>
  );
}

// ── Lücken ───────────────────────────────────────────────────────────────────

function Luecken({
  luecken,
  formatLuecken,
  anzeigen,
  markenprofil,
  dauerlaeuferTage,
  hatDauer,
  onZeigen,
}: {
  luecken: Luecke[];
  formatLuecken: FormatLuecke[];
  anzeigen: WettbewerbsAnzeigeAnsicht[];
  markenprofil: boolean;
  dauerlaeuferTage: number;
  hatDauer: boolean;
  onZeigen: (id: string) => void;
}) {
  return (
    <Abschnitt titel="Was du übernehmen kannst" text="Angles und Formate, die die Konkurrenz am längsten fährt und du nicht. Öffne die Anzeige und übernimm sie als Vorschlag in den Morgenbrief.">
      {!hatDauer ? (
        <p className="text-[13px] text-slate-500">Noch kein Dauerläufer. Lücken zeigen sich, sobald eine Anzeige der Konkurrenz {dauerlaeuferTage} Tage läuft.</p>
      ) : (
        <div className="space-y-5">
          {markenprofil && luecken.length === 0 && formatLuecken.length === 0 && (
            <p className="text-[13px] text-slate-500">Keine Lücke: jeden Angle und jedes Format der Dauerläufer hast du schon getestet.</p>
          )}
          {markenprofil && luecken.length > 0 && (
            <div>
              {formatLuecken.length > 0 && <h3 className="mb-1 text-[13px] font-semibold text-slate-700">Angles</h3>}
              <ul className="divide-y divide-slate-100 border-y border-slate-100">
                {luecken.map((l) => (
                  <li key={l.angle}>
                    <button
                      type="button"
                      onClick={() => onZeigen(l.anzeigeId)}
                      className="group flex w-full items-center gap-4 rounded-sm py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                    >
                      <Beleg anzeigen={anzeigen} id={l.anzeigeId} dauerlaeuferTage={dauerlaeuferTage} />
                      <span className="w-16 shrink-0 text-right tabular-nums">
                        <span className="text-[20px] font-semibold text-slate-900">{l.tage}</span> <span className="text-[12px] text-slate-500">Tage</span>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-[14px] font-medium text-slate-900 underline-offset-4 group-hover:underline">{l.angle}</span>
                        <span className="block text-[12px] text-slate-500">
                          {l.wettbewerber.join(", ")}, {l.grund === "ungetestet" ? "bei dir im Profil, nie getestet" : "fehlt in deinem Profil"}
                        </span>
                      </span>
                      <span className="shrink-0 text-[13px] text-slate-500 group-hover:text-slate-900">Ansehen</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {formatLuecken.length > 0 && <FormatLueckenListe formatLuecken={formatLuecken} anzeigen={anzeigen} dauerlaeuferTage={dauerlaeuferTage} onZeigen={onZeigen} />}
          {!markenprofil && (
            <p className="text-[13px] text-slate-500">
              Angle-Lücken brauchen einen Abgleich mit deinen eigenen Angles.{" "}
              <Link href="/brand#daten" className="font-medium text-slate-700 underline underline-offset-4 hover:text-slate-900">
                Markenprofil erstellen
              </Link>
            </p>
          )}
        </div>
      )}
    </Abschnitt>
  );
}

/** Kleine Vorschau der Anzeige, die eine Lücke belegt */
function Beleg({ anzeigen, id, dauerlaeuferTage }: { anzeigen: WettbewerbsAnzeigeAnsicht[]; id: string; dauerlaeuferTage: number }) {
  const a = anzeigen.find((x) => x.id === id);
  return a ? (
    <span className="w-11 shrink-0">
      <AnzeigenKachel a={a} dauerlaeuferTage={dauerlaeuferTage} klein />
    </span>
  ) : null;
}

/** Formate, die Dauerläufer der Konkurrenz nutzen und die eigene Brand in 90 Tagen nicht geschaltet hat. */
function FormatLueckenListe({ formatLuecken, anzeigen, dauerlaeuferTage, onZeigen }: {
  formatLuecken: FormatLuecke[];
  anzeigen: WettbewerbsAnzeigeAnsicht[];
  dauerlaeuferTage: number;
  onZeigen: (id: string) => void;
}) {
  return (
    <div>
      <h3 className="mb-1 text-[13px] font-semibold text-slate-700">Formate, die du in 90 Tagen nicht geschaltet hast</h3>
      <ul className="divide-y divide-slate-100 border-y border-slate-100">
        {formatLuecken.map((f) => (
          <li key={f.format}>
            <button
              type="button"
              onClick={() => onZeigen(f.anzeigeId)}
              className="group flex w-full items-center gap-4 rounded-sm py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
            >
              <Beleg anzeigen={anzeigen} id={f.anzeigeId} dauerlaeuferTage={dauerlaeuferTage} />
              <span className="w-16 shrink-0 text-right tabular-nums">
                <span className="text-[20px] font-semibold text-slate-900">{f.tage}</span> <span className="text-[12px] text-slate-500">Tage</span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-slate-900 underline-offset-4 group-hover:underline">{f.format}</span>
                <span className="block text-[12px] text-slate-500">
                  {f.anzahl} Dauerläufer bei {f.wettbewerber.join(", ")}
                </span>
              </span>
              <span className="shrink-0 text-[13px] text-slate-500 group-hover:text-slate-900">Ansehen</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ── Anzeigen als ruhige Tabelle ──────────────────────────────────────────────

function AnzeigenTabelle({ anzeigen, onOeffnen }: { anzeigen: WettbewerbsAnzeigeAnsicht[]; onOeffnen: (id: string) => void }) {
  return (
    <div className="@container">
      <div className={tabelle.huelle}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={cn(tabelle.thZahl, "w-16")}>Tage</th>
              <th className={tabelle.th}>Wettbewerber, Angle</th>
              <th className={cn(tabelle.th, "hidden @2xl:table-cell")}>Hook</th>
              <th className={cn(tabelle.th, "hidden @lg:table-cell")}>Stand</th>
            </tr>
          </thead>
          <tbody>
            {anzeigen.map((a) => {
              const stand = a.analyseStatus === "laeuft" ? "Analyse läuft" : vorschlagText(a.vorschlag);
              return (
                <tr key={a.id} onClick={() => onOeffnen(a.id)} className={cn(tabelle.zeile, "cursor-pointer hover:bg-slate-50", !a.aktiv && "text-slate-400")}>
                  <td className={cn(ZAHL, "text-[15px] font-semibold", !a.dauerlaeufer && "text-slate-400")}>{a.seit ? a.aktivTage : "?"}</td>
                  <td className={tabelle.td}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOeffnen(a.id);
                      }}
                      className="rounded-sm text-left font-medium text-slate-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
                    >
                      {a.wettbewerber}
                    </button>
                    <span className={tabelle.neben}>
                      {a.angle ? (
                        <>
                          {a.angle}
                          {a.angleImProfil ? `, ${PROFIL[a.angleImProfil]}` : a.angle !== "unklar" ? ", neu für dich" : ""}
                        </>
                      ) : (
                        "noch nicht eingeordnet"
                      )}
                      {a.format ? `, ${FORMAT[a.format] ?? a.format}` : ""}
                      {!a.aktiv ? ", beendet" : ""}
                    </span>
                    {stand && <span className={cn(tabelle.neben, "@lg:hidden")}>{stand}</span>}
                  </td>
                  <td className={cn(tabelle.td, "hidden max-w-[22rem] @2xl:table-cell")}>
                    <span className="line-clamp-2 text-slate-600">{a.hook ? `„${a.hook}“` : a.auszug ?? ""}</span>
                  </td>
                  <td className={cn(tabelle.td, "hidden whitespace-nowrap text-[12px] text-slate-500 @lg:table-cell")}>
                    <span className="inline-flex items-center gap-1">
                      {stand ?? ""}
                      <ChevronRight className="h-3.5 w-3.5 text-slate-300" aria-hidden />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Anzeigen als Galerie ─────────────────────────────────────────────────────

/** Farbton je Wettbewerber, damit Kacheln derselben Marke zusammen erkennbar sind. */
function farbton(name: string): number {
  let h = 7;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0;
  // Goldener Winkel streut ähnliche Namen weit über den Farbkreis
  return Math.round(Math.abs(h) * 137.508) % 360;
}

function AnzeigenGalerie({
  anzeigen,
  alle,
  dauerlaeuferTage,
  onOeffnen,
}: {
  anzeigen: WettbewerbsAnzeigeAnsicht[];
  /** alle Anzeigen, damit die Skala beim Filtern gleich bleibt */
  alle: WettbewerbsAnzeigeAnsicht[];
  dauerlaeuferTage: number;
  onOeffnen: (id: string) => void;
}) {
  // Gemeinsame Skala: mindestens doppelte Dauerläufer-Grenze, sonst die längste Laufzeit
  const max = Math.max(dauerlaeuferTage * 2, ...alle.map((a) => (a.seit ? a.aktivTage : 0)));
  return (
    <ul className="grid list-none grid-cols-2 gap-x-4 gap-y-6 p-0 sm:grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">
      {anzeigen.map((a) => {
        const stand = a.analyseStatus === "laeuft" ? "Analyse läuft" : vorschlagText(a.vorschlag);
        return (
          <li key={a.id} className="flex min-w-0 flex-col gap-2">
            <button
              type="button"
              onClick={() => onOeffnen(a.id)}
              aria-label={`Anzeige von ${a.wettbewerber} öffnen`}
              className="block w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
            >
              <AnzeigenKachel a={a} dauerlaeuferTage={dauerlaeuferTage} />
            </button>
            <SkalenBalken
              wert={a.seit ? a.aktivTage : null}
              max={max}
              marke={dauerlaeuferTage}
              ton={a.dauerlaeufer && a.aktiv ? "neutral" : "leise"}
              text={a.seit ? `${a.aktivTage} T` : "?"}
              label={a.seit ? `${a.aktivTage} Tage Laufzeit, Linie bei ${dauerlaeuferTage} Tagen` : "Startdatum fehlt"}
            />
            <h3 className={cn("text-[13px] font-medium leading-snug", a.aktiv ? "text-slate-900" : "text-slate-500")}>{a.wettbewerber}</h3>
            <p className="-mt-1 text-[11.5px] text-slate-500">
              {a.angle ? (
                <>
                  {a.angle}
                  {a.angleImProfil ? `, ${PROFIL[a.angleImProfil]}` : a.angle !== "unklar" ? ", neu für dich" : ""}
                </>
              ) : (
                "noch nicht eingeordnet"
              )}
              {!a.aktiv ? ", beendet" : ""}
            </p>
            {stand && <span className="self-start rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-600">{stand}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Kachel einer fremden Anzeige im Feed-Format 4:5: Absender, Hook bzw. Anfang des Textes, Format und die Laufzeit als
 * deutliche Marke oben rechts (weiß bei Dauerläufern). Beendete Anzeigen entsättigt. Feste Farben nur hier, weil die
 * Kachel für eine Anzeige steht und in beiden Themes gleich aussieht.
 */
function AnzeigenKachel({ a, dauerlaeuferTage, klein = false }: { a: WettbewerbsAnzeigeAnsicht; dauerlaeuferTage: number; klein?: boolean }) {
  const h = farbton(a.wettbewerber);
  const text = a.hook ?? a.auszug ?? a.texte?.bodies[0] ?? null;
  const dauer = a.aktiv && a.seit !== null && a.aktivTage >= dauerlaeuferTage;
  const video = a.format === "video" || a.format === "ugc";
  return (
    <span
      className={cn("@container relative block aspect-[4/5] w-full overflow-hidden text-white", klein ? "rounded-md" : "rounded-xl", !a.aktiv && "grayscale-[.75] brightness-[.85]")}
      style={{ background: `linear-gradient(160deg, hsl(${h} 24% 36%), hsl(${(h + 24) % 360} 28% 15%))` }}
      role={klein ? undefined : "img"}
      aria-hidden={klein || undefined}
      aria-label={klein ? undefined : `Anzeige von ${a.wettbewerber}, ${a.seit ? `${a.aktivTage} Tage ${a.aktiv ? "aktiv" : "gelaufen"}` : "Startdatum fehlt"}`}
    >
      {!klein && (
        <>
          <span className="absolute left-[5cqw] top-[5cqw] right-[34cqw] flex items-center gap-[2.5cqw]">
            <b className="grid size-[10cqw] shrink-0 place-items-center rounded-full text-[5cqw] font-semibold" style={{ background: "rgba(255,255,255,.18)" }}>
              {a.wettbewerber.slice(0, 1).toUpperCase()}
            </b>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[5.5cqw] font-semibold">{a.wettbewerber}</span>
              <span className="text-[4.5cqw]" style={{ color: "rgba(255,255,255,.7)" }}>
                Gesponsert
              </span>
            </span>
          </span>
          <span
            className="zahl absolute right-[5cqw] top-[5cqw] z-10 whitespace-nowrap rounded-[2cqw] px-[3cqw] py-[1.8cqw] text-[max(11px,6cqw)] font-semibold leading-none"
            style={dauer ? { background: "#FFFFFF", color: "#141414" } : { background: "rgba(0,0,0,.55)", color: "#FFFFFF" }}
          >
            {a.seit ? `${a.aktivTage} Tage` : "Start fehlt"}
          </span>
          <span className="absolute inset-x-[6cqw] bottom-[18cqw] line-clamp-5 text-[7cqw] font-semibold leading-[1.5]">
            {text ? (
              <span className="box-decoration-clone rounded-[1cqw] px-[1.5cqw] py-[.4cqw]" style={{ background: "#FFFFFF", color: "#141414" }}>
                {text}
              </span>
            ) : (
              <span style={{ color: "rgba(255,255,255,.75)" }}>Kein Text geladen</span>
            )}
          </span>
          <span className="absolute bottom-[5cqw] left-[5cqw] inline-flex items-center rounded-[2cqw] px-[2.5cqw] py-[1.2cqw] text-[4.8cqw] font-medium" style={{ background: "rgba(0,0,0,.45)" }}>
            {video && <Play className="mr-[1.5cqw] inline size-[4.5cqw] fill-current align-[-0.1em]" aria-hidden />}
            {a.format ? (FORMAT[a.format] ?? a.format) : "Format offen"}
            {!a.aktiv ? ", beendet" : ""}
          </span>
        </>
      )}
    </span>
  );
}

/** Seitenpanel auf der Galerie-Fläche (neutrales Grau), sonst wie DetailPanel. */
function GaleriePanel({
  offen,
  onSchliessen,
  titel,
  untertitel,
  children,
}: {
  offen: boolean;
  onSchliessen: () => void;
  titel: string;
  untertitel?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Sheet open={offen} onOpenChange={(o) => !o && onSchliessen()}>
      <SheetContent side="right" showCloseButton={false} data-flaeche="galerie" className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        <div className="flex items-start gap-3 border-b border-slate-200 py-3 pl-5 pr-2">
          <div className="min-w-0 flex-1 pt-1">
            <SheetTitle className="text-[17px] font-semibold tracking-tight text-slate-900">{titel}</SheetTitle>
            <SheetDescription className={cn("mt-0.5 text-[13px] text-slate-500", !untertitel && "sr-only")}>{untertitel ?? titel}</SheetDescription>
          </div>
          <Button variant="ghost" size="icon-sm" className="size-11 text-slate-600 sm:size-9" aria-label="Schließen" title="Schließen" onClick={onSchliessen}>
            <X />
          </Button>
        </div>
        <div className="@container min-h-0 flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </SheetContent>
    </Sheet>
  );
}

// ── Ad Library gesperrt ──────────────────────────────────────────────────────

function SperrHinweis({ data, onPruefen }: { data: RadarUebersicht; onPruefen: () => void }) {
  const [offen, setOffen] = useState(false);
  return (
    <div className="space-y-1">
      <Hinweis ton="warnung">
        Automatischer Abruf aus der Ad Library ist gesperrt. {data.adLibrary.meldung}
        {data.adLibrary.metaMeldung ? ` Meta sagt: ${data.adLibrary.metaMeldung}` : ""}{" "}
        <button type="button" onClick={() => setOffen((x) => !x)} aria-expanded={offen} className="font-medium underline underline-offset-4 hover:text-amber-950">
          So wird es freigeschaltet
        </button>
        {", "}
        <button type="button" onClick={onPruefen} className="font-medium underline underline-offset-4 hover:text-amber-950">
          erneut prüfen
        </button>{" "}
        (geprüft {zeitpunkt(data.adLibrary.geprueftAm)})
      </Hinweis>
      {offen && (
        <ol className="list-decimal space-y-1 pl-5 text-[12px] text-amber-900">
          {data.adLibrary.schritte.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ── Eine Anzeige im Panel ────────────────────────────────────────────────────

function AnzeigeDetail({
  clientId,
  a,
  wettbewerber,
  knightvision,
  preis,
  dauerlaeuferTage,
  onChanged,
  onEntfernt,
}: {
  clientId: string;
  a: WettbewerbsAnzeigeAnsicht;
  wettbewerber: WettbewerberAnsicht[];
  knightvision: boolean;
  preis: Preis | null;
  dauerlaeuferTage: number;
  onChanged: () => void;
  onEntfernt: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [bestaetigen, setBestaetigen] = useState(false);
  const [aktuellerPreis, setAktuellerPreis] = useState<Preis | null>(null);
  const [status, setStatus] = useState(a.analyseStatus);
  const [seit, setSeit] = useState("");
  const [loeschen, setLoeschen] = useState(false);
  const [gemerkt, setGemerkt] = useState(false);

  useEffect(() => {
    setStatus(a.analyseStatus);
  }, [a.analyseStatus]);

  const tun = useCallback(
    async (name: string, fn: () => Promise<{ message?: string }>, danach?: () => void) => {
      setBusy(name);
      try {
        const d = await fn();
        if (d.message) toast.success(d.message);
        onChanged();
        danach?.();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Fehlgeschlagen");
      } finally {
        setBusy(null);
      }
    },
    [onChanged],
  );

  /** Als Vorbild ins Kampagnen-Board (Merkliste). Legt nichts im Konto an. */
  async function alsVorbildMerken() {
    setBusy("vorbild");
    try {
      await anfrage(`/api/clients/${clientId}/kampagnen-board/vorbilder`, { method: "POST", body: { wettbewerbsAnzeigeId: a.id } });
      setGemerkt(true);
      toast.success("Als Vorbild im Kampagnen-Board gemerkt");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Vorbild konnte nicht gemerkt werden");
    } finally {
      setBusy(null);
    }
  }

  async function analyseFragen() {
    setBusy("preis");
    try {
      const p = await anfrage<Preis>(`/api/clients/${clientId}/radar/anzeigen/${a.id}/analyse`);
      setAktuellerPreis(p);
      setBestaetigen(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Preis nicht abrufbar");
    } finally {
      setBusy(null);
    }
  }

  async function analyseStarten() {
    if (!aktuellerPreis?.erwartet) return;
    setBusy("analyse");
    try {
      const d = await anfrage<{ status: string; message?: string }>(`/api/clients/${clientId}/radar/anzeigen/${a.id}/analyse`, {
        method: "POST",
        body: { bestaetigteCredits: aktuellerPreis.erwartet, erneut: a.analyseStatus === "fertig" },
      });
      toast.success(d.message ?? "Analyse gestartet");
      setBestaetigen(false);
      setStatus("laeuft");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Analyse nicht gestartet");
    } finally {
      setBusy(null);
    }
  }

  const credits = preis?.erwartet ?? null;
  const texte = a.texte;
  const langerText = texte?.bodies[0] ?? a.auszug;
  // Umhängen nur bei eingefügten Links: Anzeigen aus der Ad Library hängen an ihrer Seite
  const umhaengen = a.quelle === "link" && wettbewerber.length > 1;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-5 @lg:grid-cols-[200px_minmax(0,1fr)]">
      <div className="w-full max-w-[220px]">
        <AnzeigenKachel a={a} dauerlaeuferTage={dauerlaeuferTage} />
      </div>
      <div className="min-w-0 space-y-5">
      {/* Hauptaktion zuerst */}
      <div className="flex flex-wrap items-center gap-2">
        {a.vorschlag ? (
          <span className="text-[13px] text-slate-600">
            Vorschlag {vorschlagText(a.vorschlag)}.{" "}
            {a.vorschlag.status === "offen" && (
              <Link href="/morgenbrief" className="font-medium text-slate-900 underline underline-offset-4">
                Zum Morgenbrief
              </Link>
            )}
          </span>
        ) : (
          <Button size="sm" disabled={!!busy} onClick={() => tun("vorschlag", () => anfrage(`/api/clients/${clientId}/radar/anzeigen/${a.id}/vorschlag`, { method: "POST" }))}>
            {busy === "vorschlag" ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />} In den Morgenbrief übernehmen
          </Button>
        )}
        <a
          href={a.libraryUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[13px] font-medium text-slate-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden /> In der Ad Library öffnen
        </a>
      </div>

      {(a.angle || a.hook || a.format) && (
        <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13px]">
          {a.angle && (
            <>
              <dt className="text-slate-500">Angle</dt>
              <dd className="text-slate-900">
                <span className="font-medium">{a.angle}</span>
                {a.angleImProfil ? <span className="text-slate-500">, {PROFIL[a.angleImProfil]}</span> : a.angle !== "unklar" ? <span className="text-slate-500">, neu für dich</span> : null}
              </dd>
            </>
          )}
          {a.hook && (
            <>
              <dt className="text-slate-500">Hook</dt>
              <dd className="text-slate-900">„{a.hook}“</dd>
            </>
          )}
          {a.format && (
            <>
              <dt className="text-slate-500">Format</dt>
              <dd className="text-slate-900">{FORMAT[a.format] ?? a.format}</dd>
            </>
          )}
        </dl>
      )}

      {langerText ? (
        <div className="space-y-2 text-[14px] leading-relaxed text-slate-700">
          <p className="whitespace-pre-wrap break-words">{langerText}</p>
          {texte && (texte.titles.length > 0 || texte.descriptions.length > 0) && <p className="text-[12px] text-slate-500">Überschrift: {[...texte.titles, ...texte.descriptions].join(", ")}</p>}
        </div>
      ) : (
        !a.analyse && <p className="text-[13px] text-slate-500">Kein Text geladen. In der Ad Library ansehen oder analysieren lassen.</p>
      )}

      {!a.seit && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (seit) void tun("seit", () => anfrage(`/api/clients/${clientId}/radar/anzeigen/${a.id}`, { method: "PATCH", body: { seit } }));
          }}
        >
          <div className="space-y-1">
            <label htmlFor={`seit-${a.id}`} className={FELD_LABEL}>
              Aktiv seit (aus der Ad Library)
            </label>
            <Input id={`seit-${a.id}`} type="date" value={seit} onChange={(e) => setSeit(e.target.value)} className="h-9 w-44" />
          </div>
          <Button type="submit" size="sm" variant="outline" className="h-9" disabled={!seit || !!busy}>
            {busy === "seit" && <Loader2 className="animate-spin" aria-hidden />} Speichern
          </Button>
        </form>
      )}
      </div>
      </div>

      {/* Analyse */}
      {(knightvision || a.analyse) && (
        <section aria-label="Analyse" className="space-y-3 border-t border-slate-100 pt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-slate-900">Analyse von KnightVision</h3>
            {knightvision && status !== "laeuft" && status !== "fertig" && !bestaetigen && (
              <Button size="sm" variant="outline" disabled={!!busy} onClick={analyseFragen}>
                {busy === "preis" && <Loader2 className="animate-spin" aria-hidden />} {status === "fehler" ? "Nochmal analysieren" : "Analysieren"}
                {credits ? ` (${credits} Credits)` : ""}
              </Button>
            )}
            {status === "laeuft" && (
              <span className="inline-flex items-center gap-1.5 text-[13px] text-slate-500" aria-live="polite">
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> läuft, meist ein bis drei Minuten
              </span>
            )}
          </div>

          {bestaetigen && aktuellerPreis && (
            <div role="group" aria-label="Analyse bestätigen" className="space-y-2 text-[13px]">
              {aktuellerPreis.erwartet !== null ? (
                <p className="text-slate-700">
                  Die Analyse kostet voraussichtlich <strong className="tabular-nums">{aktuellerPreis.erwartet} Credits</strong>
                  {aktuellerPreis.basis !== null && aktuellerPreis.basis !== aktuellerPreis.erwartet ? ` (Listenpreis ${aktuellerPreis.basis} plus 10 Prozent Partneraufschlag)` : ""}. Guthaben:{" "}
                  <span className="tabular-nums">{aktuellerPreis.guthaben ?? "unbekannt"}</span>.
                </p>
              ) : (
                <p className="text-slate-700">{aktuellerPreis.hinweis}</p>
              )}
              {aktuellerPreis.warnung && <Hinweis>{aktuellerPreis.warnung}</Hinweis>}
              {!aktuellerPreis.reicht && aktuellerPreis.hinweis && <Hinweis ton="fehler">{aktuellerPreis.hinweis}</Hinweis>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={!aktuellerPreis.reicht || !aktuellerPreis.erwartet || busy === "analyse"} onClick={analyseStarten}>
                  {busy === "analyse" && <Loader2 className="animate-spin" aria-hidden />} Für {aktuellerPreis.erwartet ?? "?"} Credits analysieren
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setBestaetigen(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}

          {a.analyse ? (
            <div className="space-y-3 text-[13px]">
              {(
                [
                  ["Zusammenfassung", a.analyse.summary],
                  ["Analyse", a.analyse.analysis],
                  ["Transkript", a.analyse.transcription],
                  ["UGC-Skript", a.analyse.ugc_script],
                ] as const
              )
                .filter(([, t]) => !!t)
                .map(([titel, t]) => (
                  <div key={titel}>
                    <h4 className="text-[12px] font-medium text-slate-500">{titel}</h4>
                    <p className="mt-0.5 whitespace-pre-wrap break-words leading-relaxed text-slate-700">{t}</p>
                  </div>
                ))}
              <Hinweis>Vor dem Ableiten gegen die Anzeige in der Ad Library prüfen: KnightVision hat Ad-Library-Links schon einem fremden Creative zugeordnet.</Hinweis>
            </div>
          ) : (
            status !== "laeuft" && !bestaetigen && <p className="text-[13px] text-slate-500">Noch nicht analysiert. Die Analyse liefert Transkript, Aufbau und ein UGC-Skript.</p>
          )}
        </section>
      )}

      {/* Nebenaktionen */}
      <section aria-label="Weitere Aktionen" className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-5">
        {gemerkt ? (
          <Link href="/kampagnen-board?ansicht=liste#vorbilder" className="inline-flex min-h-8 items-center text-[13px] font-medium text-slate-700 underline underline-offset-4">
            Gemerkt, im Kampagnen-Board ansehen
          </Link>
        ) : (
          <Button size="sm" variant="outline" disabled={!!busy} onClick={alsVorbildMerken}>
            {busy === "vorbild" && <Loader2 className="animate-spin" aria-hidden />} Als Vorbild merken
          </Button>
        )}
        {umhaengen && (
          <>
            <label className="sr-only" htmlFor={`w-${a.id}`}>
              Wettbewerber ändern
            </label>
            <select
              id={`w-${a.id}`}
              value={a.wettbewerberId}
              disabled={!!busy}
              onChange={(e) => void tun("zuordnen", () => anfrage(`/api/clients/${clientId}/radar/anzeigen/${a.id}`, { method: "PATCH", body: { wettbewerberId: e.target.value } }))}
              className="h-8 max-w-[12rem] rounded-lg border border-slate-200 bg-white px-2 text-[13px] text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
              title="Wettbewerber ändern"
            >
              {wettbewerber.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </>
        )}
        <span className="ml-auto flex items-center gap-2">
          {loeschen ? (
            <>
              <Button size="sm" variant="ghost" onClick={() => setLoeschen(false)}>
                Behalten
              </Button>
              <Button size="sm" variant="destructive" disabled={!!busy} onClick={() => tun("loeschen", () => anfrage(`/api/clients/${clientId}/radar/anzeigen/${a.id}`, { method: "DELETE" }), onEntfernt)}>
                Aus dem Radar entfernen
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" className="text-slate-500" onClick={() => setLoeschen(true)}>
              Entfernen
            </Button>
          )}
        </span>
      </section>
    </div>
  );
}

// ── Wettbewerber ─────────────────────────────────────────────────────────────

/** Anlegen: Eingabe, Auswahl bei mehreren Treffern, Kandidatensuche. Auch der erste Schritt nutzt das. */
function WettbewerberAnlegen({ clientId, data, onChanged }: { clientId: string; data: RadarUebersicht; onChanged: () => void }) {
  const [eingabe, setEingabe] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [auswahl, setAuswahl] = useState<SeitenKandidat[] | null>(null);
  const [suchOffen, setSuchOffen] = useState(false);
  const [begriffe, setBegriffe] = useState(data.suchbegriffe.join(", "));
  const [kandidaten, setKandidaten] = useState<KandidatenErgebnis | null>(null);
  const gesperrt = data.adLibrary.status === "gesperrt";

  async function anlegen(body: Record<string, unknown>, name: string) {
    setBusy(name);
    try {
      const d = await anfrage<{ wettbewerber: WettbewerberAnsicht | null; kandidaten: SeitenKandidat[]; hinweis: string | null; message?: string }>(`/api/clients/${clientId}/radar/wettbewerber`, { method: "POST", body });
      if (d.wettbewerber) {
        toast.success(d.message ?? "Angelegt");
        if (d.hinweis) toast.info(d.hinweis);
        setEingabe("");
        setAuswahl(null);
        setKandidaten((k) => (k ? { ...k, kandidaten: k.kandidaten.filter((c) => c.pageId !== d.wettbewerber?.pageId) } : k));
        onChanged();
      } else {
        setAuswahl(d.kandidaten);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nicht angelegt");
    } finally {
      setBusy(null);
    }
  }

  async function suchen() {
    setBusy("suche");
    try {
      const q = begriffe.trim() ? `?begriffe=${encodeURIComponent(begriffe)}` : "";
      setKandidaten(await anfrage<KandidatenErgebnis>(`/api/clients/${clientId}/radar/kandidaten${q}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Suche fehlgeschlagen");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <form
        className="space-y-1"
        onSubmit={(e) => {
          e.preventDefault();
          if (eingabe.trim()) void anlegen({ eingabe }, "anlegen");
        }}
      >
        <label htmlFor="wettbewerber-eingabe" className={FELD_LABEL}>
          Wettbewerber hinzufügen: Ad-Library-Link („Alle Anzeigen“ mit view_all_page_id), Facebook-Seite, Seiten-ID oder Name
        </label>
        <div className="flex gap-2">
          <Input id="wettbewerber-eingabe" value={eingabe} onChange={(e) => setEingabe(e.target.value)} placeholder="Link, ID oder Name" className="min-w-0 flex-1" />
          <Button type="submit" disabled={!eingabe.trim() || !!busy}>
            {busy === "anlegen" ? <Loader2 className="animate-spin" aria-hidden /> : <Plus aria-hidden />} Hinzufügen
          </Button>
        </div>
      </form>

      {auswahl && (
        <div className="space-y-2 border-l-2 border-slate-200 pl-4">
          <p className="text-[13px] font-medium text-slate-900">Welche Seite ist gemeint?</p>
          <ul className="divide-y divide-slate-100">
            {auswahl.map((k) => (
              <KandidatZeile key={k.pageId} k={k} busy={!!busy} onWaehlen={() => anlegen({ eingabe: k.pageId, name: k.pageName, quelle: "ad_library_suche" }, `k-${k.pageId}`)} />
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => anlegen({ eingabe, ohneSuche: true }, "nurname")}>
              Nur als Namen anlegen
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setAuswahl(null)}>
              Abbrechen
            </Button>
          </div>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => setSuchOffen((x) => !x)}
          aria-expanded={suchOffen}
          className="inline-flex min-h-8 items-center gap-1 rounded-sm text-[13px] font-medium text-slate-700 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
        >
          <ChevronRight className={cn("h-3.5 w-3.5 transition-transform motion-reduce:transition-none", suchOffen && "rotate-90")} aria-hidden /> Kandidaten aus der Ad Library suchen
        </button>
        {suchOffen && (
          <div className="mt-2 space-y-2">
            {gesperrt ? (
              <Hinweis>Die Suche braucht die Ad Library API. Solange sie gesperrt ist, Wettbewerber von Hand anlegen.</Hinweis>
            ) : (
              <>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void suchen();
                  }}
                >
                  <label htmlFor="suchbegriffe" className="sr-only">
                    Suchbegriffe, mit Komma getrennt
                  </label>
                  <Input id="suchbegriffe" value={begriffe} onChange={(e) => setBegriffe(e.target.value)} placeholder="Suchbegriffe, mit Komma getrennt" className="min-w-0 flex-1" />
                  <Button type="submit" variant="outline" disabled={!!busy}>
                    {busy === "suche" && <Loader2 className="animate-spin" aria-hidden />} Suchen
                  </Button>
                </form>
                <Hinweis>Aus dem Markenprofil vorgeschlagen. Sucht aktive Anzeigen in {data.laender.join(", ")}, eigene Seite ausgenommen. Angelegt wird nur, was du auswählst.</Hinweis>
              </>
            )}
            {kandidaten && (
              <div className="space-y-2">
                {kandidaten.hinweis && <Hinweis ton="warnung">{kandidaten.hinweis}</Hinweis>}
                {!kandidaten.gesperrt && kandidaten.kandidaten.length === 0 && <p className="text-[13px] text-slate-500">Keine neuen Seiten zu „{kandidaten.begriffe.join(", ")}“.</p>}
                <ul className="divide-y divide-slate-100">
                  {kandidaten.kandidaten.map((k) => (
                    <KandidatZeile key={k.pageId} k={k} busy={!!busy} onWaehlen={() => anlegen({ eingabe: k.pageId, name: k.pageName, quelle: "ad_library_suche" }, `k-${k.pageId}`)} />
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function WettbewerberVerwaltung({ clientId, data, onChanged }: { clientId: string; data: RadarUebersicht; onChanged: () => void }) {
  return (
    <div className="space-y-5">
      <WettbewerberAnlegen clientId={clientId} data={data} onChanged={onChanged} />
      {data.wettbewerber.length > 0 && (
        <ul className="divide-y divide-slate-100 border-y border-slate-100">
          {data.wettbewerber.map((w) => (
            <WettbewerberZeile key={w.id} clientId={clientId} w={w} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </div>
  );
}

function KandidatZeile({ k, busy, onWaehlen }: { k: SeitenKandidat; busy: boolean; onWaehlen: () => void }) {
  return (
    <li className="flex items-start gap-3 py-2.5 text-[13px]">
      <div className="min-w-0 flex-1">
        <div className="font-medium text-slate-900">{k.pageName}</div>
        <div className="text-[12px] tabular-nums text-slate-500">
          {k.anzeigen} aktive Anzeigen, {k.dauerlaeufer} Dauerläufer, längste {k.laengsteTage} Tage
        </div>
        {k.beispiel && <p className="mt-0.5 line-clamp-2 text-[12px] text-slate-500">„{k.beispiel}“</p>}
        <a href={k.libraryUrl} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-slate-600 underline-offset-4 hover:underline">
          <ExternalLink className="h-3 w-3" aria-hidden /> Ad Library
        </a>
      </div>
      <Button size="sm" variant="outline" disabled={busy} onClick={onWaehlen}>
        Beobachten
      </Button>
    </li>
  );
}

function WettbewerberZeile({ clientId, w, onChanged }: { clientId: string; w: WettbewerberAnsicht; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [bearbeiten, setBearbeiten] = useState(false);
  const [name, setName] = useState(w.name);
  const [pageId, setPageId] = useState(w.pageId ?? "");
  const [notiz, setNotiz] = useState(w.notiz ?? "");
  const [loeschen, setLoeschen] = useState(false);

  async function tun(n: string, method: "PATCH" | "DELETE", body?: Record<string, unknown>) {
    setBusy(n);
    try {
      const d = await anfrage(`/api/clients/${clientId}/radar/wettbewerber/${w.id}`, { method, body });
      if (d.message) toast.success(d.message);
      setBearbeiten(false);
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Fehlgeschlagen");
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className={cn("py-3 text-[13px]", !w.aktiv && "text-slate-400")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-medium text-slate-900">
            {w.name}
            {!w.aktiv && <span className="font-normal text-slate-500">, pausiert</span>}
          </div>
          <div className="text-[12px] tabular-nums text-slate-500">
            {w.aktiveAnzeigen} aktiv, {w.dauerlaeufer} Dauerläufer, {w.pageId ? `Seite ${w.pageId}` : "ohne Seiten-ID"}
          </div>
          {w.letzterFehler && <p className="mt-0.5 text-[12px] text-amber-800">{w.letzterFehler}</p>}
          {w.notiz && !bearbeiten && <p className="mt-0.5 text-[12px] text-slate-500">{w.notiz}</p>}
        </div>
        {w.libraryUrl && (
          <a
            href={w.libraryUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Alle Anzeigen von ${w.name} in der Ad Library`}
            className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
          >
            <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
        )}
        <Button size="sm" variant="ghost" onClick={() => setBearbeiten((x) => !x)} aria-expanded={bearbeiten}>
          Bearbeiten
        </Button>
      </div>
      {bearbeiten && (
        <form
          className="mt-3 max-w-lg space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void tun("speichern", "PATCH", { name, pageId: pageId.trim() || null, notiz: notiz.trim() || null });
          }}
        >
          <div className="space-y-1">
            <label className={FELD_LABEL} htmlFor={`name-${w.id}`}>
              Name
            </label>
            <Input id={`name-${w.id}`} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className={FELD_LABEL} htmlFor={`page-${w.id}`}>
              Seiten-ID oder Ad-Library-Link mit view_all_page_id
            </label>
            <Input id={`page-${w.id}`} value={pageId} onChange={(e) => setPageId(e.target.value)} placeholder="z. B. 102938475610" />
          </div>
          <div className="space-y-1">
            <label className={FELD_LABEL} htmlFor={`notiz-${w.id}`}>
              Notiz
            </label>
            <Input id={`notiz-${w.id}`} value={notiz} onChange={(e) => setNotiz(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="submit" size="sm" disabled={!!busy || !name.trim()}>
              {busy === "speichern" && <Loader2 className="animate-spin" aria-hidden />} Speichern
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => tun("aktiv", "PATCH", { aktiv: !w.aktiv })}>
              {w.aktiv ? "Pausieren" : "Wieder beobachten"}
            </Button>
            {loeschen ? (
              <>
                <Button type="button" size="sm" variant="destructive" disabled={!!busy} onClick={() => tun("loeschen", "DELETE")}>
                  Mit {w.anzeigen} Anzeigen löschen
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setLoeschen(false)}>
                  Behalten
                </Button>
              </>
            ) : (
              <Button type="button" size="sm" variant="ghost" className="text-red-700" onClick={() => setLoeschen(true)}>
                Löschen
              </Button>
            )}
          </div>
        </form>
      )}
    </li>
  );
}

// ── Links einfügen ───────────────────────────────────────────────────────────

const AUTOMATISCH = "__automatisch";
const NEU = "__neu";

function LinksEinfuegen({ clientId, wettbewerber, gesperrt, onChanged }: { clientId: string; wettbewerber: WettbewerberAnsicht[]; gesperrt: boolean; onChanged: () => void }) {
  const [text, setText] = useState("");
  const [ziel, setZiel] = useState(AUTOMATISCH);
  const [neuName, setNeuName] = useState("");
  const [seit, setSeit] = useState("");
  const [busy, setBusy] = useState(false);
  const [hinweis, setHinweis] = useState<string | null>(null);

  async function einfuegen() {
    setBusy(true);
    setHinweis(null);
    try {
      const d = await anfrage<{ message?: string; hinweis: string | null; ungueltig: string[]; seiten: string[] }>(`/api/clients/${clientId}/radar/links`, {
        method: "POST",
        body: { text, wettbewerberId: ziel !== AUTOMATISCH && ziel !== NEU ? ziel : undefined, neuerWettbewerber: ziel === NEU ? neuName : undefined, seit: seit || undefined },
      });
      toast.success(d.message ?? "Eingefügt");
      const teile = [
        d.hinweis,
        d.ungueltig.length ? `${d.ungueltig.length} Link(s) ohne Ad-Library-ID übersprungen.` : null,
        d.seiten.length ? `${d.seiten.length} Seiten-Link(s) erkannt: die bitte als Wettbewerber anlegen.` : null,
      ].filter(Boolean);
      setHinweis(teile.length ? teile.join(" ") : null);
      setText("");
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Nicht eingefügt");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="max-w-2xl space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) void einfuegen();
      }}
    >
      <Hinweis>
        Einen Link je Zeile. „Aktiv seit …“ aus der Ad Library in dieselbe Zeile, dann zählt die Laufzeit.
        {gesperrt ? " Texte fehlen, bis die Ad Library frei ist oder die Anzeige analysiert wurde." : " Texte und Laufzeit lädt das Radar selbst."}
      </Hinweis>
      <label htmlFor="links-text" className="sr-only">
        Links
      </label>
      <Textarea
        id="links-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={4}
        placeholder={"https://www.facebook.com/ads/library/?id=1234567890123456  Aktiv seit 15. Juli 2026\nhttps://www.facebook.com/ads/library/?id=2345678901234567"}
        className="font-mono text-xs"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="links-ziel" className={FELD_LABEL}>
            Zuordnen zu
          </label>
          <select
            id="links-ziel"
            value={ziel}
            onChange={(e) => setZiel(e.target.value)}
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
          >
            <option value={AUTOMATISCH}>{gesperrt ? "Ohne Zuordnung (später umhängen)" : "Automatisch nach Seite"}</option>
            {wettbewerber.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
            <option value={NEU}>Neuer Wettbewerber …</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="links-seit" className={FELD_LABEL}>
            Aktiv seit (für alle ohne Datum in der Zeile)
          </label>
          <Input id="links-seit" type="date" value={seit} onChange={(e) => setSeit(e.target.value)} />
        </div>
      </div>
      {ziel === NEU && (
        <div className="space-y-1">
          <label htmlFor="links-neu" className={FELD_LABEL}>
            Name des neuen Wettbewerbers
          </label>
          <Input id="links-neu" value={neuName} onChange={(e) => setNeuName(e.target.value)} />
        </div>
      )}
      {hinweis && <Hinweis ton="warnung">{hinweis}</Hinweis>}
      <Button type="submit" variant="outline" disabled={!text.trim() || busy || (ziel === NEU && !neuName.trim())}>
        {busy && <Loader2 className="animate-spin" aria-hidden />} Einfügen
      </Button>
    </form>
  );
}
