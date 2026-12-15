"use client";

/**
 * SEITEN-ANALYSE · „Stimmt die Messung?“
 *
 * Verbindung und Import-Stand, fehlende Tage, Einwilligung, an wie vielen Tagen jeder Schritt gemessen wurde, welche
 * Ereignisse ankommen und welche Kennungen zu keiner Anzeige passen. Hier entscheidet sich, wie weit den Zahlen der
 * anderen Reiter zu trauen ist.
 */

import { CircleCheck, CircleMinus, CircleX, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FUNNEL_SCHRITT_LABEL } from "@/types/seiten-funnel";
import type { MessungBlock } from "@/types/seiten-analyse";
import { QUOTEN_SCHRITTE, anzahl, prozent } from "../../kampagnen-board/seiten-funnel/daten";
import { tag, zeitpunkt } from "../../kampagnen-board/format";
import { Block, BlockLeer, DatenTabelle, Name, type Spalte } from "../teile";
import type { FragenKontext } from "./spalten";

type Ereignis = MessungBlock["ereignisse"][number];

export interface MessungAktionen {
  onImport?: () => void;
  importLaeuft?: boolean;
  onVerbinden?: () => void;
}

function Zustand({ art, children }: { art: "gut" | "teils" | "fehlt"; children: React.ReactNode }) {
  const Icon = art === "gut" ? CircleCheck : art === "teils" ? CircleMinus : CircleX;
  const farbe = art === "gut" ? "text-emerald-800" : art === "teils" ? "text-amber-800" : "text-red-800";
  return (
    <span className="inline-flex items-start gap-1.5">
      <Icon className={`mt-0.5 size-4 shrink-0 ${farbe}`} aria-hidden />
      <span>{children}</span>
    </span>
  );
}

export function FrageMessung({ d, onFilter, onImport, importLaeuft, onVerbinden }: FragenKontext & MessungAktionen) {
  const m = d.messung;
  const v = m.verbindung;
  const tage = m.tageImportiert;

  const spalten: Spalte<Ereignis>[] = [
    { id: "name", kopf: "Ereignis", links: true, sortWert: (e) => e.name, zelle: (e) => <Name text={e.name} unter={e.ereignisse === 0 ? "kam im Zeitraum nie an" : null} /> },
    { id: "ereignisse", kopf: "Ereignisse", sortWert: (e) => e.ereignisse, zelle: (e) => anzahl(e.ereignisse) },
    { id: "sitzungen", kopf: "Sitzungen", titel: "Sitzungen mit mindestens einem solchen Ereignis", sortWert: (e) => e.sitzungen, zelle: (e) => anzahl(e.sitzungen) },
  ];

  return (
    <Block
      titel="Verbindung, Import und Messung"
      beschreibung="Wie vollständig die Zahlen dieser Seite sind."
      aktionen={
        <>
          {onVerbinden && (
            <Button variant="ghost" size="sm" className="h-11 sm:h-8" onClick={onVerbinden}>
              Verbindung ändern
            </Button>
          )}
          {onImport && (
            <Button variant="outline" size="sm" className="h-11 sm:h-8" onClick={onImport} disabled={importLaeuft}>
              {importLaeuft ? <Loader2 className="animate-spin motion-reduce:animate-none" /> : <RefreshCw />} {importLaeuft ? "Importiert …" : "Zeitraum neu importieren"}
            </Button>
          )}
        </>
      }
      quelle={m.quelle}
    >
      <div className="space-y-8">
        <dl className="grid gap-x-10 gap-y-5 rounded-xl border bg-white p-4 text-sm sm:p-5 @3xl:grid-cols-2">
          <Eintrag label="Verbindung">
            <Zustand art={v.verbunden ? "gut" : "fehlt"}>
              {v.verbunden ? `PostHog ${v.region?.toUpperCase() ?? ""}${v.projektId ? `, Projekt ${v.projektId}` : ""}${v.zeitzone ? `, Tage in ${v.zeitzone}` : ""}` : "PostHog ist nicht verbunden"}
            </Zustand>
          </Eintrag>

          <Eintrag label="Letzter Import">
            <Zustand art={v.importStatus === "ok" ? "gut" : v.importStatus === "fehler" ? "fehlt" : "teils"}>
              {v.importStatus === "fehler" ? `Fehlgeschlagen: ${(v.importFehler ?? "ohne Meldung").replace(/[.\s]+$/, "")}. Die Zahlen sind vom letzten erfolgreichen Import${v.letzterImport ? ` am ${zeitpunkt(v.letzterImport)}` : ""}.` : v.letzterImport ? `${zeitpunkt(v.letzterImport)}, ohne Fehler` : "Noch nie importiert"}
            </Zustand>
          </Eintrag>

          <Eintrag label="Importierte Tage">
            <Zustand art={m.tageImportiert >= m.tageGesamt ? "gut" : m.tageImportiert > 0 ? "teils" : "fehlt"}>
              <span className="tabular-nums">
                {anzahl(m.tageImportiert)} von {anzahl(m.tageGesamt)} Tagen
              </span>
              {m.fehlendeTage.length > 0 && (
                <span className="block text-slate-600">
                  Es {m.fehlendeTage.length === 1 ? "fehlt" : "fehlen"}:{" "}
                  <span className="tabular-nums">
                    {m.fehlendeTage
                      .slice(0, 10)
                      .map((t) => tag(t))
                      .join(", ")}
                    {m.fehlendeTage.length > 10 ? ` und ${anzahl(m.fehlendeTage.length - 10)} weitere` : ""}
                  </span>
                </span>
              )}
            </Zustand>
          </Eintrag>

          <Eintrag label="Einwilligung">
            <span className="tabular-nums">
              {anzahl(m.ohneZustimmung.sitzungen)} Sitzungen ohne Zustimmung{m.ohneZustimmung.anteil !== null ? ` (${prozent(m.ohneZustimmung.anteil)})` : ""}
            </span>
            <span className="block text-slate-600">Sie zählen ohne Cookie: Besuch und Klicks ja, Käufe lassen sich ihnen nicht zuordnen.</span>
          </Eintrag>

          <Eintrag label="Gemessene Schritte">
            <ul className="space-y-1">
              {QUOTEN_SCHRITTE.map((s) => {
                const n = m.gemessen[s];
                return (
                  <li key={s}>
                    <Zustand art={tage > 0 && n >= tage ? "gut" : n > 0 ? "teils" : "fehlt"}>
                      {FUNNEL_SCHRITT_LABEL[s]}:{" "}
                      <span className="tabular-nums">
                        an {anzahl(n)} von {anzahl(tage)} importierten Tagen
                      </span>
                    </Zustand>
                  </li>
                );
              })}
            </ul>
          </Eintrag>

          <Eintrag label="Kennungen ohne Anzeige">
            {m.unzugeordnet.sitzungen === 0 ? (
              <Zustand art="gut">Jede Kennung passt zu einer Meta-Anzeige.</Zustand>
            ) : (
              <>
                <Zustand art="teils">
                  <span className="tabular-nums">{anzahl(m.unzugeordnet.sitzungen)} Sitzungen</span> mit utm_content, der zu keiner Meta-Anzeige passt.
                </Zustand>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {m.unzugeordnet.kennungen.map((k) => (
                    <li key={k}>
                      <button type="button" onClick={() => onFilter({ kennung: k })} title={`${k}\nNur diese Kennung zeigen`} className="inline-flex min-h-11 max-w-[16rem] items-center rounded-md bg-slate-100 px-2 font-mono text-xs text-slate-800 hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-7">
                        <span className="truncate">{k}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <span className="mt-2 block text-slate-600">
              <span className="tabular-nums">{anzahl(m.ausgeschlossen)}</span> Sitzungen sind ausgeschlossen (Test-Einstieg oder ohne gültige Einstiegsseite).
            </span>
          </Eintrag>
        </dl>

        <div>
          <h3 className="mb-1 text-sm font-semibold text-slate-900">Ereignisse im Zeitraum</h3>
          <p className="mb-3 text-sm text-slate-600">Kommt ein Ereignis nie an, bleibt der Block dazu leer.</p>
          {m.ereignisse.length ? (
            <DatenTabelle label="Ereignisse im Zeitraum" spalten={spalten} zeilen={m.ereignisse} schluessel={(e) => e.name} minBreite={460} grenze={12} was="Ereignisse" leer="" />
          ) : (
            <BlockLeer>Im Zeitraum kam kein Ereignis an. Prüfe, ob das PostHog-Snippet im Shop geladen wird.</BlockLeer>
          )}
        </div>
      </div>
    </Block>
  );
}

function Eintrag({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 text-xs text-slate-600">{label}</dt>
      <dd className="text-slate-900 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
