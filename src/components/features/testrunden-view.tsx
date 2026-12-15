"use client";

/**
 * TESTRUNDEN · Darstellung.
 *
 * Frage der Seite: Welcher Test hat gewonnen, was haben wir gelernt?
 * Aufbau nach APP-STRUKTUR-DOKTRIN Teil B:
 *   1. Antwort: Gewinn nach Werbung über alle Runden (Hauptzahl), Werbung, Käufe, Gewinner, Runden.
 *   2. Aufschlüsselung: was gewonnen hat (Anzeigen im Plus), dann die Runden als Liste mit Learning.
 *   3. Detail auf Anforderung: eine Runde im Seitenpanel mit Frage, Aufbau, Ergebnis, Learning, Baum
 *      Kampagne, Gruppe, Anzeige und Urteil je Anzeige. Werbung ohne Runde aufklappbar.
 * Zahlen kommen aus denselben Tagesreports wie die Profitabilität. Nichts hier greift auf Meta zu.
 */

import { useMemo, useState } from "react";
import { ChevronRight, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Abschnitt, Hinweis, Kennzahlen, tabelle, type Kennzahl } from "@/components/app/baukasten";
import { SeitenKopf } from "@/components/layout/seiten-kopf";
import { Aufklapper, DetailPanel, ErsterSchritt, FehlerZeile, LadeZeile } from "@/components/features/werkzeuge/zustaende";
import { TON_TEXT, geldFormat, int, pct, tag, tonVon } from "@/components/features/werkzeuge/format";
import type { ProfitEbene } from "@/types/profitabilitaet";
import type { Testrunde, Testrunden, TestUrteil } from "@/types/testrunden";
import { TEST_URTEILE, TEST_URTEIL_LABEL } from "@/types/testrunden";

/** Zahlenzelle, die nicht umbricht */
const ZAHL = `${tabelle.tdZahl} whitespace-nowrap`;

const eur = geldFormat("EUR");

export interface TestrundenViewProps {
  clientId: string;
  /** Name der aktiven Brand für den Seitenkopf */
  brandName: string;
  data: Testrunden | null;
  loading: boolean;
  error: string | null;
  onReload: () => void;
}

type Panel = { art: "neu" } | { art: "runde"; id: string; bearbeiten?: boolean } | null;

export function TestrundenView(p: TestrundenViewProps) {
  const { clientId, data, loading, error, onReload } = p;
  const [panel, setPanel] = useState<Panel>(null);

  const kampagnenVorschlaege = useMemo(() => {
    const s = new Set<string>();
    data?.runden.forEach((r) => r.kampagnen.forEach((k) => s.add(k)));
    data?.ohneRunde.kampagnen.forEach((k) => s.add(k.name));
    return [...s].sort();
  }, [data]);

  const offeneRunde = panel?.art === "runde" ? (data?.runden.find((r) => r.id === panel.id) ?? null) : null;
  const leer = !!data && data.runden.length === 0;

  return (
    <>
      <SeitenKopf
        titel="Testrunden"
        text={<>Welcher Test bei {p.brandName} gewonnen hat und was ihr daraus gelernt habt.</>}
        aktionen={
          leer ? undefined : (
            <Button size="sm" onClick={() => setPanel({ art: "neu" })}>
              <Plus aria-hidden /> Neue Runde
            </Button>
          )
        }
      />

      <div className="space-y-10">
        {error && <FehlerZeile text={error} onNeu={onReload} />}
        {loading && !data && <LadeZeile text="Rechne Runden aus den Tagesreports …" />}

        {data && leer && <ErsterSchrittRunden data={data} onNeu={() => setPanel({ art: "neu" })} />}
        {data && !leer && (
          <div className={cn("space-y-10 transition-opacity motion-reduce:transition-none", loading && "opacity-60")}>
            <Antwort data={data} />
            <WasGewonnenHat data={data} onRunde={(id) => setPanel({ art: "runde", id })} />
            <RundenListe runden={data.runden} onOeffnen={(id) => setPanel({ art: "runde", id })} />
            <OhneRunde data={data} />
          </div>
        )}
      </div>

      <DetailPanel
        offen={panel?.art === "neu"}
        onSchliessen={() => setPanel(null)}
        titel="Neue Testrunde"
        untertitel="Fenster und Kampagnen legen fest, welche Zahlen zählen. Frage, Aufbau, Ergebnis und Learning weiß kein System."
      >
        {panel?.art === "neu" && (
          <RundeForm
            clientId={clientId}
            kampagnenVorschlaege={kampagnenVorschlaege}
            onDone={() => {
              setPanel(null);
              onReload();
            }}
            onCancel={() => setPanel(null)}
          />
        )}
      </DetailPanel>

      <DetailPanel
        offen={!!offeneRunde}
        onSchliessen={() => setPanel(null)}
        breit
        titel={offeneRunde?.name ?? "Runde"}
        untertitel={offeneRunde ? rundeZeitraum(offeneRunde) : undefined}
      >
        {offeneRunde &&
          (panel?.art === "runde" && panel.bearbeiten ? (
            <RundeForm
              clientId={clientId}
              runde={offeneRunde}
              kampagnenVorschlaege={kampagnenVorschlaege}
              onDone={() => {
                setPanel({ art: "runde", id: offeneRunde.id });
                onReload();
              }}
              onCancel={() => setPanel({ art: "runde", id: offeneRunde.id })}
            />
          ) : (
            <RundeDetail
              clientId={clientId}
              runde={offeneRunde}
              onChanged={onReload}
              onBearbeiten={() => setPanel({ art: "runde", id: offeneRunde.id, bearbeiten: true })}
              onGeloescht={() => {
                setPanel(null);
                onReload();
              }}
            />
          ))}
      </DetailPanel>
    </>
  );
}

/** Runden, die der Kreis beim Upload aus dem Morgenbrief anlegt. Nur sie beurteilt der Morgenlauf automatisch. */
const istZovanyRunde = (r: Testrunde) => r.schluessel.startsWith("zv-");

function rundeZeitraum(r: Testrunde): string {
  return `${tag(r.von)} bis ${r.bis ? tag(r.bis) : `heute, läuft (gerechnet bis ${tag(r.bisGerechnet)})`}`;
}

// ── Erster Schritt ───────────────────────────────────────────────────────────

function ErsterSchrittRunden({ data, onNeu }: { data: Testrunden; onNeu: () => void }) {
  const hatReports = data.ohneRunde.spend > 0 || data.ohneRunde.kampagnen.length > 0;
  return (
    <div className="space-y-8">
      <ErsterSchritt
        titel="Noch keine Testrunde"
        text={
          <>
            Eine Runde ist ein Zeitfenster plus die Kampagnen, die darin getestet werden, mit Frage, Ergebnis und Urteil je Anzeige. Die Zahlen rechnet Zovany aus dem Tagesreport,
            du hältst fest, was ihr wissen wolltet und was herauskam.
          </>
        }
        voraussetzungen={[
          { text: hatReports ? "Tagesreport liefert Zahlen je Kampagne" : "Tagesreport läuft (einmal täglich, braucht Meta und den Shop)", erfuellt: hatReports, href: "/tagesreport", linkText: "Tagesreport öffnen" },
          { text: "Testkampagnen in Meta angelegt, Namen wie im Tagesreport" },
          { text: "Runde anlegen: Name, Startdatum, Kampagnen und die Frage" },
        ]}
        aktion={
          <Button size="sm" onClick={onNeu}>
            <Plus aria-hidden /> Erste Runde anlegen
          </Button>
        }
      />
      {data.ohneRunde.kampagnen.length > 0 && (
        <Abschnitt titel="Kampagnen, die schon laufen" text="Liegen in keiner Runde. Sie lassen sich beim Anlegen einer Runde direkt auswählen.">
          <KampagnenOhneRunde data={data} />
        </Abschnitt>
      )}
    </div>
  );
}

// ── Antwort oben ─────────────────────────────────────────────────────────────

function Antwort({ data }: { data: Testrunden }) {
  const g = data.gesamt;
  const gewinner = data.runden.reduce((n, r) => n + Object.values(r.urteile).filter((u) => u.urteil === "gewinner").length, 0);
  const laufen = data.runden.filter((r) => r.laeuft).length;
  const werte: Kennzahl[] = [
    { label: "Gewinn nach Werbung", wert: eur(g.db2), zusatz: `Marge ${pct(g.db2Marge, 1)}`, ton: g.spend > 0 ? tonVon(g.db2) : "neutral", haupt: true },
    { label: "Gewinner", wert: int(gewinner), zusatz: `${int(data.signale.length)} ${data.signale.length === 1 ? "Anzeige" : "Anzeigen"} im Plus` },
    { label: "Werbung", wert: eur(g.spend), zusatz: data.von && data.bis ? `${tag(data.von)} bis ${tag(data.bis)}` : undefined },
    { label: "Käufe", wert: int(g.conversions), zusatz: `Kosten je Kauf ${eur(g.cpa)}` },
    { label: "Runden", wert: int(data.runden.length), zusatz: laufen > 0 ? `${laufen} ${laufen === 1 ? "läuft" : "laufen"} noch` : "alle abgeschlossen" },
  ];
  return (
    <div className="space-y-5">
      <Hinweis>
        Zahlen aus den gespeicherten Tagesreports, gleiche Rechnung wie die Profitabilität: Gewinn heißt DB1 minus Werbung, Käufe nach der Zählregel des Tagesreports. Eine Runde zählt nur
        ihre Kampagnen in ihrem Fenster.
      </Hinweis>
      <div className="@container"><Kennzahlen werte={werte} className={werte.length === 4 ? "@3xl:grid-cols-4" : undefined} /></div>
      {data.warnungen.length > 0 && (
        <div className="space-y-1">
          {data.warnungen.map((w, i) => (
            <Hinweis key={i} ton="warnung">
              {w}
            </Hinweis>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Was gewonnen hat ─────────────────────────────────────────────────────────

function WasGewonnenHat({ data, onRunde }: { data: Testrunden; onRunde: (id: string) => void }) {
  // gemeinsame Skala für den Gewinnbalken: die Länge vergleicht, die Zahl daneben liest man
  const max = Math.max(1, ...data.signale.map((s) => s.db2));
  return (
    <Abschnitt titel="Was gewonnen hat" text="Anzeigen, die in ihrer Runde Geld verdient haben, nach Gewinn. Das verdeckt eine Gesamtzahl.">
      {data.signale.length === 0 ? (
        <p className="text-[13px] text-slate-500">Noch keine Anzeige hat in ihrer Runde Gewinn gemacht.</p>
      ) : (
        <div className="@container">
          <div className={tabelle.huelle}>
            <table className={tabelle.tabelle}>
              <thead>
                <tr className={tabelle.kopf}>
                  <th className={tabelle.th}>Anzeige</th>
                  <th className={cn(tabelle.thZahl, "hidden @lg:table-cell")}>Werbung</th>
                  <th className={cn(tabelle.thZahl, "hidden @xl:table-cell")}>Käufe</th>
                  <th className={tabelle.thZahl}>Gewinn</th>
                  <th className={cn(tabelle.th, "hidden @lg:table-cell")}>Urteil</th>
                </tr>
              </thead>
              <tbody>
                {data.signale.map((s, i) => (
                  <tr key={`${s.rundeId}-${s.adId ?? i}`} className={tabelle.zeile}>
                    <td className={tabelle.td}>
                      <span className="block break-words font-medium text-slate-900">{s.anzeige}</span>
                      <span className={tabelle.neben}>
                        <button type="button" onClick={() => onRunde(s.rundeId)} className="underline-offset-4 hover:text-slate-700 hover:underline">
                          {s.runde}
                        </button>
                        , {s.kampagne}
                      </span>
                    </td>
                    <td className={cn(ZAHL, "hidden @lg:table-cell")}>{eur(s.spend)}</td>
                    <td className={cn(ZAHL, "hidden @xl:table-cell")}>
                      {int(s.conversions)}
                      <span className={tabelle.neben}>{eur(s.cpa)} je Kauf</span>
                    </td>
                    <td className={ZAHL}>
                      <span className="font-medium text-emerald-700">{eur(s.db2)}</span>
                      <span className={tabelle.neben}>Marge {pct(s.db2Marge, 1)}</span>
                      <span aria-hidden className="ml-auto mt-1.5 block h-1 rounded-full bg-emerald-600/70" style={{ width: `${Math.max(4, (s.db2 / max) * 96)}px` }} />
                    </td>
                    <td className={cn(tabelle.td, "hidden @lg:table-cell")}>{s.urteil ? TEST_URTEIL_LABEL[s.urteil] : <span className="text-slate-400">offen</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Abschnitt>
  );
}

// ── Runden als Liste ─────────────────────────────────────────────────────────

function RundenListe({ runden, onOeffnen }: { runden: Testrunde[]; onOeffnen: (id: string) => void }) {
  return (
    <Abschnitt titel="Runden" text="Je Runde die Frage und was ihr gelernt habt. Klick öffnet die Runde mit allen Anzeigen und Urteilen.">
      <ul className="divide-y divide-slate-100 border-y border-slate-100">
        {runden.map((r) => {
          const s = r.summe;
          const gelernt = r.learning || r.ergebnis;
          return (
            <li key={r.id} className="@container">
              <button
                type="button"
                onClick={() => onOeffnen(r.id)}
                className="group grid w-full gap-x-6 gap-y-2 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 rounded-sm @xl:grid-cols-[minmax(0,1fr)_auto]"
              >
                <span className="min-w-0 space-y-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-[15px] font-medium text-slate-900 group-hover:underline underline-offset-4">{r.name}</span>
                    <span className="text-[12px] text-slate-500">
                      {r.laeuft ? "läuft seit " + tag(r.von) : `${tag(r.von)} bis ${tag(r.bis)}`}, {r.kampagnen.length} {r.kampagnen.length === 1 ? "Kampagne" : "Kampagnen"}
                    </span>
                    {istZovanyRunde(r) && <span className="rounded-sm border border-slate-200 px-1.5 text-[11px] font-medium text-slate-600">Zovany-Runde, Urteil automatisch</span>}
                  </span>
                  {r.hypothese && <span className="block text-[13px] text-slate-600">Frage: {r.hypothese}</span>}
                  <span className={cn("block text-[13px]", gelernt ? "text-slate-800" : "text-slate-400")}>
                    {gelernt ? `${r.learning ? "Gelernt" : "Ergebnis"}: ${gelernt}` : "Noch kein Learning festgehalten"}
                  </span>
                </span>
                <span className="flex items-start gap-6 text-[13px] tabular-nums @xl:justify-end @xl:text-right">
                  <span>
                    <span className="block text-[12px] text-slate-500">Werbung</span>
                    <span className="text-slate-900">{eur(s.spend)}</span>
                  </span>
                  <span>
                    <span className="block text-[12px] text-slate-500">Gewinn</span>
                    <span className={cn("font-semibold", s.spend > 0 ? TON_TEXT[tonVon(s.db2)] : "text-slate-900")}>{eur(s.db2)}</span>
                  </span>
                  <span>
                    <span className="block text-[12px] text-slate-500">im Plus</span>
                    <span className="text-slate-900">
                      {int(r.anzeigenImPlus)} von {int(r.anzeigenMitSpend)}
                    </span>
                  </span>
                  <ChevronRight className="mt-3 hidden h-4 w-4 shrink-0 text-slate-300 group-hover:text-slate-500 @xl:block" aria-hidden />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Abschnitt>
  );
}

// ── Werbung ohne Runde ───────────────────────────────────────────────────────

function OhneRunde({ data }: { data: Testrunden }) {
  if (data.ohneRunde.kampagnen.length === 0) return null;
  return (
    <div>
      <Aufklapper titel="Werbung ohne Runde" zusatz={`${data.ohneRunde.kampagnen.length} Kampagnen, ${eur(data.ohneRunde.spend)}`}>
        <Hinweis>Kampagnen mit Werbung im Gesamtzeitraum, die in keiner Runde liegen. Steht hier, damit nichts still durchfällt.</Hinweis>
        <div className="mt-3">
          <KampagnenOhneRunde data={data} />
        </div>
      </Aufklapper>
    </div>
  );
}

function KampagnenOhneRunde({ data }: { data: Testrunden }) {
  return (
    <div className={tabelle.huelle}>
      <table className={tabelle.tabelle}>
        <thead>
          <tr className={tabelle.kopf}>
            <th className={tabelle.th}>Kampagne</th>
            <th className={tabelle.thZahl}>Werbung</th>
          </tr>
        </thead>
        <tbody>
          {data.ohneRunde.kampagnen.map((k) => (
            <tr key={k.name} className={tabelle.zeile}>
              <td className={tabelle.td}>
                <span className="block break-words">{k.name}</span>
                <span className={tabelle.neben}>
                  {tag(k.von)} bis {tag(k.bis)}
                </span>
              </td>
              <td className={ZAHL}>{eur(k.spend)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Runde anlegen oder ändern ────────────────────────────────────────────────

interface RundeFormProps {
  clientId: string;
  runde?: Testrunde;
  kampagnenVorschlaege: string[];
  onDone: () => void;
  onCancel: () => void;
}

const FELD_LABEL = "text-[12px] font-medium text-slate-600";

function RundeForm({ clientId, runde, kampagnenVorschlaege, onDone, onCancel }: RundeFormProps) {
  const [name, setName] = useState(runde?.name ?? "");
  const [von, setVon] = useState(runde?.von ?? "");
  const [bis, setBis] = useState(runde?.bis ?? "");
  const [kampagnen, setKampagnen] = useState<string[]>(runde?.kampagnen ?? []);
  const [kampagneNeu, setKampagneNeu] = useState("");
  const [hypothese, setHypothese] = useState(runde?.hypothese ?? "");
  const [aufbau, setAufbau] = useState(runde?.aufbau ?? "");
  const [ergebnis, setErgebnis] = useState(runde?.ergebnis ?? "");
  const [learning, setLearning] = useState(runde?.learning ?? "");
  const [busy, setBusy] = useState(false);
  const idp = runde?.id ?? "neu";

  const toggleKampagne = (k: string) => setKampagnen((cur) => (cur.includes(k) ? cur.filter((x) => x !== k) : [...cur, k]));
  const addKampagne = () => {
    const k = kampagneNeu.trim();
    if (!k) return;
    if (!kampagnen.includes(k)) setKampagnen((cur) => [...cur, k]);
    setKampagneNeu("");
  };

  async function speichern() {
    if (!name.trim()) return toast.error("Name fehlt");
    if (!von) return toast.error("Startdatum fehlt");
    if (!kampagnen.length) return toast.error("Mindestens eine Kampagne wählen");
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/testrunden`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schluessel: runde?.schluessel, name, von, bis: bis || null, kampagnen, hypothese, aufbau, ergebnis, learning, sortierung: runde?.sortierung ?? 0 }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Speichern fehlgeschlagen");
      toast.success(d.message || "Gespeichert");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        void speichern();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1 sm:col-span-3">
          <label htmlFor={`name-${idp}`} className={FELD_LABEL}>
            Name
          </label>
          <Input id={`name-${idp}`} value={name} onChange={(e) => setName(e.target.value)} placeholder="z. B. Runde 2, Tourengeher" />
        </div>
        <div className="space-y-1">
          <label htmlFor={`von-${idp}`} className={FELD_LABEL}>
            Von
          </label>
          <Input id={`von-${idp}`} type="date" value={von} onChange={(e) => setVon(e.target.value)} />
        </div>
        <div className="space-y-1">
          <label htmlFor={`bis-${idp}`} className={FELD_LABEL}>
            Bis (leer heißt: läuft)
          </label>
          <Input id={`bis-${idp}`} type="date" value={bis} onChange={(e) => setBis(e.target.value)} />
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className={FELD_LABEL}>Kampagnen (Namen wie im Tagesreport)</legend>
        {kampagnenVorschlaege.length + kampagnen.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {[...new Set([...kampagnenVorschlaege, ...kampagnen])].map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kampagnen.includes(k)}
                onClick={() => toggleKampagne(k)}
                className={cn(
                  "min-h-8 rounded-full border px-3 py-1 text-[12px] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
                  kampagnen.includes(k) ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50",
                )}
              >
                {k}
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <label htmlFor={`kneu-${idp}`} className="sr-only">
            Kampagne von Hand ergänzen
          </label>
          <Input
            id={`kneu-${idp}`}
            value={kampagneNeu}
            onChange={(e) => setKampagneNeu(e.target.value)}
            placeholder="Kampagne von Hand ergänzen"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addKampagne();
              }
            }}
            className="min-w-0 flex-1"
          />
          <Button type="button" variant="outline" size="sm" className="h-9" onClick={addKampagne}>
            Hinzufügen
          </Button>
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        {(
          [
            ["hyp", "Frage (Hypothese)", hypothese, setHypothese, "Was wollten wir wissen?"],
            ["auf", "Aufbau", aufbau, setAufbau, "Welche Anzeigen, welches Budget, wie lange?"],
            ["erg", "Ergebnis", ergebnis, setErgebnis, "Was kam heraus?"],
            ["lea", "Learning", learning, setLearning, "Was nehmen wir mit?"],
          ] as const
        ).map(([k, label, wert, setzen, platz]) => (
          <div key={k} className="space-y-1">
            <label htmlFor={`${k}-${idp}`} className={FELD_LABEL}>
              {label}
            </label>
            <Textarea id={`${k}-${idp}`} value={wert} onChange={(e) => setzen(e.target.value)} rows={3} placeholder={platz} />
          </div>
        ))}
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          Abbrechen
        </Button>
        <Button type="submit" size="sm" disabled={busy}>
          {busy && <Loader2 className="animate-spin" aria-hidden />} Speichern
        </Button>
      </div>
    </form>
  );
}

// ── Eine Runde im Panel ──────────────────────────────────────────────────────

function RundeDetail({ clientId, runde, onChanged, onBearbeiten, onGeloescht }: { clientId: string; runde: Testrunde; onChanged: () => void; onBearbeiten: () => void; onGeloescht: () => void }) {
  const [busy, setBusy] = useState(false);
  const [loeschen, setLoeschen] = useState(false);
  const s = runde.summe;

  async function loeschenJetzt() {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/testrunden/${runde.id}`, { method: "DELETE" });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Löschen fehlgeschlagen");
      toast.success("Runde gelöscht");
      onGeloescht();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Löschen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  const werte: Kennzahl[] = [
    { label: "Gewinn nach Werbung", wert: eur(s.db2), zusatz: `Marge ${pct(s.db2Marge, 1)}`, ton: s.spend > 0 ? tonVon(s.db2) : "neutral", haupt: true },
    { label: "Werbung", wert: eur(s.spend) },
    { label: "Käufe", wert: int(s.conversions), zusatz: `${eur(s.cpa)} je Kauf` },
    { label: "Anzeigen im Plus", wert: `${int(runde.anzeigenImPlus)} von ${int(runde.anzeigenMitSpend)}`, zusatz: `Gruppen ${int(runde.gruppenImPlus)} von ${int(runde.gruppenMitSpend)}` },
  ];

  return (
    <div className="space-y-8">
      <div className="@container"><Kennzahlen werte={werte} className={werte.length === 4 ? "@3xl:grid-cols-4" : undefined} /></div>
      <div className="space-y-1">
        <Hinweis>
          {runde.tageMitReport} von {runde.tage} Tagen mit Tagesreport. Kampagnen: {runde.kampagnen.join(", ")}.
        </Hinweis>
        {runde.tageFehlend.length > 0 && <Hinweis ton="warnung">Ohne Report: {runde.tageFehlend.map((t) => tag(t)).join(", ")}. Diese Tage fehlen in den Zahlen.</Hinweis>}
        {istZovanyRunde(runde) && (
          <Hinweis>
            Zovany-Runde: Das Urteil je Anzeige setzt der Morgenlauf nach dem Fenster automatisch. Du kannst jedes ändern. Selbst angelegte Runden beurteilt Zovany nie.
          </Hinweis>
        )}
      </div>

      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {(
          [
            ["Frage", runde.hypothese],
            ["Aufbau", runde.aufbau],
            ["Ergebnis", runde.ergebnis],
            ["Learning", runde.learning],
          ] as const
        ).map(([label, text]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[12px] font-medium text-slate-500">{label}</dt>
            <dd className={cn("mt-0.5 whitespace-pre-wrap text-[14px] leading-relaxed", text ? "text-slate-800" : "text-slate-400")}>{text || "noch leer"}</dd>
          </div>
        ))}
      </dl>

      <Abschnitt titel="Kampagne, Gruppe, Anzeige" text="Urteil und Learning je Anzeige hältst du hier fest. Sie tauchen oben unter „Was gewonnen hat“ wieder auf.">
        <RundeBaum clientId={clientId} runde={runde} onChanged={onChanged} />
      </Abschnitt>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
        {loeschen ? (
          <>
            <span className="mr-auto text-[13px] text-slate-600">Runde löschen? Die Tagesreports bleiben erhalten.</span>
            <Button size="sm" variant="ghost" onClick={() => setLoeschen(false)} disabled={busy}>
              Behalten
            </Button>
            <Button size="sm" variant="destructive" onClick={loeschenJetzt} disabled={busy}>
              {busy && <Loader2 className="animate-spin" aria-hidden />} Löschen
            </Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="ghost" className="mr-auto text-red-700" onClick={() => setLoeschen(true)}>
              Runde löschen
            </Button>
            <Button size="sm" variant="outline" onClick={onBearbeiten}>
              Runde ändern
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function RundeBaum({ clientId, runde, onChanged }: { clientId: string; runde: Testrunde; onChanged: () => void }) {
  const [urteilOffen, setUrteilOffen] = useState<string | null>(null);
  const zeilen: { ebene: ProfitEbene; tiefe: number }[] = [];
  for (const k of runde.baum) {
    zeilen.push({ ebene: k, tiefe: 0 });
    for (const g of k.kinder) {
      zeilen.push({ ebene: g, tiefe: 1 });
      for (const a of g.kinder) zeilen.push({ ebene: a, tiefe: 2 });
    }
  }
  if (!zeilen.length) return <p className="text-[13px] text-slate-500">Keine Anzeigen mit Werbung im Fenster.</p>;
  return (
    <div className="@container">
      <div className={tabelle.huelle}>
        <table className={tabelle.tabelle}>
          <thead>
            <tr className={tabelle.kopf}>
              <th className={tabelle.th}>Name</th>
              <th className={cn(tabelle.thZahl, "hidden @lg:table-cell")}>Werbung</th>
              <th className={cn(tabelle.thZahl, "hidden @xl:table-cell")}>Käufe</th>
              <th className={tabelle.thZahl}>Gewinn</th>
              <th className={tabelle.th}>Urteil</th>
            </tr>
          </thead>
          <tbody>
            {zeilen.map(({ ebene: e, tiefe }, i) => {
              const u = e.adId ? runde.urteile[e.adId] : undefined;
              const schluessel = `${e.kampagne}-${e.adset ?? ""}-${e.name}-${i}`;
              const diag = [e.diagnose?.ctr != null ? `Klickrate ${pct(e.diagnose.ctr, 1)}` : null, e.diagnose?.hookRate != null ? `Hook ${pct(e.diagnose.hookRate, 1)}` : null].filter(Boolean).join(", ");
              return (
                <RundeBaumZeile
                  key={schluessel}
                  e={e}
                  tiefe={tiefe}
                  diag={diag}
                  urteil={u}
                  offen={urteilOffen === schluessel}
                  onUmschalten={() => setUrteilOffen((x) => (x === schluessel ? null : schluessel))}
                  editor={
                    tiefe === 2 && e.adId ? (
                      <UrteilEditor
                        clientId={clientId}
                        rundeId={runde.id}
                        adId={e.adId}
                        anzeige={e.name}
                        vorhanden={u}
                        onGespeichert={() => {
                          setUrteilOffen(null);
                          onChanged();
                        }}
                      />
                    ) : null
                  }
                />
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RundeBaumZeile({
  e,
  tiefe,
  diag,
  urteil,
  offen,
  onUmschalten,
  editor,
}: {
  e: ProfitEbene;
  tiefe: number;
  diag: string;
  urteil?: { urteil: TestUrteil; learning: string | null };
  offen: boolean;
  onUmschalten: () => void;
  editor: React.ReactNode;
}) {
  return (
    <>
      <tr className={cn(tabelle.zeile, tiefe === 0 && "font-medium text-slate-900")}>
        <td className={tabelle.td}>
          <div style={{ paddingLeft: `${tiefe * 1}rem` }}>
            <span className={cn("block break-words", tiefe === 0 && "text-slate-900")}>{e.name}</span>
            {tiefe === 2 && urteil?.learning && <span className={cn(tabelle.neben, "text-slate-500")}>{urteil.learning}</span>}
            {tiefe === 2 && diag && <span className={tabelle.neben}>{diag}</span>}
          </div>
        </td>
        <td className={cn(ZAHL, "hidden @lg:table-cell")}>{eur(e.spend)}</td>
        <td className={cn(ZAHL, "hidden @xl:table-cell")}>
          {int(e.conversions)}
          {e.cpa !== null && <span className={tabelle.neben}>{eur(e.cpa)} je Kauf</span>}
        </td>
        <td className={ZAHL}>
          <span className={cn(tiefe === 2 && e.spend > 0 && TON_TEXT[tonVon(e.db2)])}>{eur(e.db2)}</span>
          {e.db2Marge !== null && <span className={tabelle.neben}>{pct(e.db2Marge, 1)}</span>}
        </td>
        <td className={cn(tabelle.td, "whitespace-nowrap")}>
          {editor ? (
            <button
              type="button"
              onClick={onUmschalten}
              aria-expanded={offen}
              className="min-h-8 rounded-sm text-left text-[13px] text-slate-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300"
            >
              {urteil ? TEST_URTEIL_LABEL[urteil.urteil] : <span className="text-slate-400">festlegen</span>}
            </button>
          ) : null}
        </td>
      </tr>
      {offen && editor && (
        <tr className="border-b border-slate-100 bg-slate-50/70">
          <td colSpan={5} className="px-3 py-3">
            {editor}
          </td>
        </tr>
      )}
    </>
  );
}

function UrteilEditor({
  clientId,
  rundeId,
  adId,
  anzeige,
  vorhanden,
  onGespeichert,
}: {
  clientId: string;
  rundeId: string;
  adId: string;
  anzeige: string;
  vorhanden?: { urteil: TestUrteil; learning: string | null };
  onGespeichert: () => void;
}) {
  const [urteil, setUrteil] = useState<TestUrteil>(vorhanden?.urteil ?? "offen");
  const [learning, setLearning] = useState(vorhanden?.learning ?? "");
  const [busy, setBusy] = useState(false);
  const geaendert = urteil !== (vorhanden?.urteil ?? "offen") || learning !== (vorhanden?.learning ?? "");

  async function speichern() {
    setBusy(true);
    try {
      const res = await fetch(`/api/clients/${clientId}/testrunden/${rundeId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adId, anzeige, urteil, learning }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Speichern fehlgeschlagen");
      toast.success("Urteil gespeichert");
      onGespeichert();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (geaendert) void speichern();
      }}
    >
      <div role="radiogroup" aria-label={`Urteil für ${anzeige}`} className="flex flex-wrap gap-1.5">
        {TEST_URTEILE.map((u) => (
          <button
            key={u}
            type="button"
            role="radio"
            aria-checked={urteil === u}
            onClick={() => setUrteil(u)}
            className={cn(
              "min-h-8 rounded-full border px-3 text-[12px] transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
              urteil === u ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100",
            )}
          >
            {TEST_URTEIL_LABEL[u]}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <label htmlFor={`learning-${adId}`} className="sr-only">
          Learning zu dieser Anzeige
        </label>
        <Input id={`learning-${adId}`} value={learning} onChange={(e) => setLearning(e.target.value)} placeholder="Learning zu dieser Anzeige" className="h-9 min-w-0 flex-1 text-[13px]" />
        <Button type="submit" size="sm" className="h-9" disabled={busy || !geaendert}>
          {busy && <Loader2 className="animate-spin" aria-hidden />} Speichern
        </Button>
      </div>
    </form>
  );
}
