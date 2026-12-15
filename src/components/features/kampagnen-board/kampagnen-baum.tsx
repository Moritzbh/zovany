"use client";

/**
 * KAMPAGNEN-BOARD · Baum: Kampagne, darunter Ad Sets, darunter Anzeigen als Karten.
 * Filter nach Status: passt eine Ebene, erscheint sie mit allem darunter; sonst nur die passenden Teile mit ihrem Rahmen.
 */

import { useState } from "react";
import { AlertTriangle, ChevronRight, ExternalLink, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { AdSetAnsicht, BoardStatus, KampagneAnsicht, PlanStatus } from "@/types/kampagnen-board";
import { AnzeigeKarte } from "./anzeige-karte";
import { AbgleichText, Abschnitt, BearbeitenKnopf, Feld, LoeschenKnopf, Pill, ReihenfolgeKnoepfe, StatusPill, ZahlenReihe } from "./bausteine";
import { DialogRahmen } from "./dialog-rahmen";
import { BUCKET_LABEL, KEINE_DATEN, geldKurz, spanne } from "./format";
import { useBoard } from "./kontext";
import { AdSetDialog, AnzeigeDialog, KampagneDialog } from "./plan-dialoge";
import { entfernen, findeAdSet, findeKampagne, verschieben } from "./plan-ansicht";

type Filter = "alle" | "live" | "geplant" | "entwurf" | "pausiert";
const FILTER: readonly (readonly [Filter, string])[] = [
  ["alle", "Alle"],
  ["live", "Live"],
  ["geplant", "Geplant"],
  ["entwurf", "Entwürfe"],
  ["pausiert", "Pausiert"],
];

const GEBOT: Record<string, string> = {
  LOWEST_COST_WITHOUT_CAP: "niedrigste Kosten",
  LOWEST_COST_WITH_BID_CAP: "Gebotsobergrenze",
  COST_CAP: "Kostenobergrenze",
  LOWEST_COST_WITH_MIN_ROAS: "Mindest-ROAS",
};

/**
 * Filter nach Status. Gezeigt wird, was selbst passt, und der Rahmen darum: eine Kampagne erscheint, wenn sie selbst
 * oder etwas darin passt; darin nur die passenden Ad Sets und Anzeigen.
 */
function filtern(kampagnen: KampagneAnsicht[], f: Filter): KampagneAnsicht[] {
  // Beendete Kampagnen, die nur im Konto stehen, zeigt das Archiv
  const sichtbar = kampagnen.filter((k) => !(k.quelle === "konto" && k.status === "archiviert"));
  if (f === "alle") return sichtbar;
  const passt = (s: BoardStatus) => s === f;
  return sichtbar.flatMap((k) => {
    const sets = k.adsets.flatMap((s) => {
      const anz = s.anzeigen.filter((a) => passt(a.status));
      return passt(s.status) || anz.length ? [{ ...s, anzeigen: anz }] : [];
    });
    return passt(k.status) || sets.length ? [{ ...k, adsets: sets }] : [];
  });
}

const OHNE_STRECKE = "Ohne Strecke";

function anzeigenZaehlen(kampagnen: KampagneAnsicht[]): Record<BoardStatus, number> {
  const z: Record<BoardStatus, number> = { entwurf: 0, geplant: 0, live: 0, pausiert: 0, archiviert: 0 };
  for (const k of kampagnen) for (const s of k.adsets) for (const a of s.anzeigen) z[a.status] += 1;
  return z;
}

type Gruppe = { strecke: string | null; kampagnen: KampagneAnsicht[] };

/**
 * Kampagnen je Strecke (Marke oder Geschäftsstrecke aus dem Plan), in der Reihenfolge, in der die Strecken im Plan
 * zuerst vorkommen. Kampagnen ohne Strecke (auch alles, was nur im Konto läuft) zuletzt.
 */
function gruppieren(kampagnen: KampagneAnsicht[]): Gruppe[] {
  const je = new Map<string | null, KampagneAnsicht[]>();
  for (const k of kampagnen) {
    const s = k.strecke || null;
    const g = je.get(s);
    if (g) g.push(k);
    else je.set(s, [k]);
  }
  const ohne = je.get(null);
  je.delete(null);
  const gruppen: Gruppe[] = [...je.entries()].map(([strecke, ks]) => ({ strecke, kampagnen: ks }));
  if (ohne) gruppen.push({ strecke: null, kampagnen: ohne });
  return gruppen;
}

/** „3 live, 12 geplant, 2 Entwürfe“: live steht immer, der Rest nur, wenn es etwas davon gibt */
function streckenZeile(z: Record<BoardStatus, number>, kampagnen: number): string {
  const teile = [`${z.live} live`];
  if (z.geplant) teile.push(`${z.geplant} geplant`);
  if (z.entwurf) teile.push(`${z.entwurf} ${z.entwurf === 1 ? "Entwurf" : "Entwürfe"}`);
  if (z.pausiert) teile.push(`${z.pausiert} pausiert`);
  return `${kampagnen} ${kampagnen === 1 ? "Kampagne" : "Kampagnen"} · Anzeigen: ${teile.join(", ")}`;
}

type Dialog =
  | { art: "kampagne"; id: string | null }
  | { art: "adset"; kampagneId: string; id: string | null }
  | { art: "anzeige"; adsetId: string; id: string | null }
  | { art: "namensschema" };

export function KampagnenBaum({ onOeffnen }: { onOeffnen: (key: string, liste: string[]) => void }) {
  const { ansicht, planen, doc } = useBoard();
  const [filter, setFilter] = useState<Filter>("alle");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const liste = filtern(ansicht.kampagnen, filter);
  const gruppen = gruppieren(liste);
  // Zahlen je Strecke immer über alles Sichtbare, nicht über den Filter: die Zeile sagt, was es gibt, der Filter, was man sieht
  const zahlenJeStrecke = new Map(gruppieren(filtern(ansicht.kampagnen, "alle")).map((g) => [g.strecke, { zahlen: anzeigenZaehlen(g.kampagnen), kampagnen: g.kampagnen.length }]));
  const mitStrecken = gruppen.some((g) => g.strecke !== null);
  const schema = doc.namensschema;
  // Blättern in der Detailansicht: alle Anzeigen, die gerade in der Liste stehen, in ihrer Reihenfolge
  const reihe = liste.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen.map((a) => a.key)));
  const oeffnen = (key: string) => onOeffnen(key, reihe);

  return (
    <Abschnitt
      titel="Kampagnen"
      beschreibung={
        schema && (schema.adset || schema.anzeige) ? (
          <>
            Namensschema: Ad Set <span className="text-slate-700">{schema.adset || "offen"}</span>, Anzeige <span className="text-slate-700">{schema.anzeige || "offen"}</span>
          </>
        ) : undefined
      }
      aktionen={
        <>
          <div role="radiogroup" aria-label="Kampagnen filtern" className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
            {FILTER.map(([f, l]) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "min-h-9 rounded-md px-2 text-[13px] font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 sm:min-h-7 sm:px-3",
                  filter === f && "bg-white text-slate-900 shadow-sm"
                )}
              >
                {l}
              </button>
            ))}
          </div>
          {planen && (
            <>
              <Button variant="outline" size="sm" onClick={() => setDialog({ art: "namensschema" })}>
                Namensschema
              </Button>
              <Button size="sm" onClick={() => setDialog({ art: "kampagne", id: null })}>
                <Plus /> Kampagne
              </Button>
            </>
          )}
        </>
      }
    >
      {liste.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
          {filter === "alle"
            ? planen
              ? "Noch keine Kampagne im Plan und nichts im Konto. Über „Kampagne“ die erste anlegen."
              : "Noch keine Kampagne im Plan und nichts im Konto. Über „Plan bearbeiten“ die erste anlegen."
            : `Nichts mit Status ${FILTER.find((x) => x[0] === filter)?.[1]}.`}
        </p>
      ) : (
        <div className={mitStrecken ? "space-y-10" : "space-y-6"}>
          {gruppen.map((g) => {
            const z = zahlenJeStrecke.get(g.strecke);
            return (
              <section key={g.strecke ?? "ohne"} aria-label={g.strecke ?? OHNE_STRECKE}>
                {mitStrecken && (
                  <header className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-2 border-slate-900 pb-2">
                    <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">{g.strecke ?? OHNE_STRECKE}</h3>
                    {z && <p className="text-xs tabular-nums text-slate-500">{streckenZeile(z.zahlen, z.kampagnen)}</p>}
                  </header>
                )}
                <div className="space-y-6">
                  {g.kampagnen.map((k) => (
                    <KampagneBlock key={k.key} k={k} gefiltert={filter !== "alle"} setDialog={setDialog} oeffnen={oeffnen} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {dialog?.art === "kampagne" && <KampagneDialog kampagneId={dialog.id} onSchliessen={() => setDialog(null)} />}
      {dialog?.art === "adset" && <AdSetDialog kampagneId={dialog.kampagneId} adsetId={dialog.id} onSchliessen={() => setDialog(null)} />}
      {dialog?.art === "anzeige" && <AnzeigeDialog adsetId={dialog.adsetId} anzeigeId={dialog.id} onSchliessen={() => setDialog(null)} />}
      {dialog?.art === "namensschema" && <NamensschemaDialog onSchliessen={() => setDialog(null)} />}
    </Abschnitt>
  );
}

/**
 * Budget Plan gegen Ist. Ohne Plan (nur im Konto) nur das Ist. Bei ABO steht das Budget in den Ad Sets,
 * bei CBO in der Kampagne: dort heißt ein leerer Wert nicht „keine Daten“, sondern „liegt eine Ebene höher oder tiefer“.
 */
function BudgetText({ plan, istTag, istLaufzeit, ebene, imKonto, imPlan, ebeneOben }: { plan: string | null; istTag: number | null; istLaufzeit: number | null; ebene?: "CBO" | "ABO" | null; imKonto: boolean; imPlan: boolean; ebeneOben?: "CBO" | "ABO" | null }) {
  const { waehrung } = useBoard();
  let ist: string = KEINE_DATEN;
  let leer = true;
  if (istTag !== null) {
    ist = `${geldKurz(istTag, waehrung)} am Tag`;
    leer = false;
  } else if (istLaufzeit !== null) {
    ist = `${geldKurz(istLaufzeit, waehrung)} Laufzeit`;
    leer = false;
  } else if (ebene === "ABO") ist = "in den Ad Sets";
  else if (ebeneOben === "CBO") ist = "im Kampagnenbudget";
  return (
    <span className="tabular-nums">
      <span className="text-muted-foreground">Budget </span>
      {imPlan && (
        <>
          <span className="text-muted-foreground">Plan </span>
          <span className="font-medium text-slate-900">{plan || "offen"}</span>
        </>
      )}
      {imKonto && (
        <>
          <span className="text-muted-foreground">{imPlan ? ", Ist " : "Ist "}</span>
          <span className={cn("font-medium text-slate-900", leer && "font-normal text-muted-foreground")}>{ist}</span>
        </>
      )}
      {ebene && <span className="text-muted-foreground"> ({ebene})</span>}
    </span>
  );
}

function StatusUmschalter({ status, planId, was, anwenden }: { status: BoardStatus; planId: string | null; was: string; anwenden: (s: PlanStatus) => void }) {
  if (!planId || (status !== "entwurf" && status !== "geplant")) return null;
  return (
    <Button type="button" variant="ghost" size="sm" className="h-11 sm:h-8" onClick={() => anwenden(status === "entwurf" ? "geplant" : "entwurf")} aria-label={`${was}: ${status === "entwurf" ? "auf geplant setzen" : "zurück zu Entwurf"}`}>
      {status === "entwurf" ? "Auf geplant" : "Zurück zu Entwurf"}
    </Button>
  );
}

function KampagneBlock({ k, gefiltert, setDialog, oeffnen }: { k: KampagneAnsicht; gefiltert: boolean; setDialog: (d: Dialog) => void; oeffnen: (key: string) => void }) {
  const { planen, aendern, doc, waehrung, zielCpaKonto } = useBoard();
  const idx = k.planId ? doc.kampagnen.findIndex((x) => x.id === k.planId) : -1;
  const planId = k.planId;

  return (
    <article className="border-t border-slate-300 pt-3">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h3 className="text-base font-semibold text-slate-900 [overflow-wrap:anywhere]">{k.name}</h3>
            <StatusPill status={k.status} />
            {k.quelle === "konto" && <Pill ton="hinweis">läuft, nicht im Plan</Pill>}
            {k.bucket && (
              <Pill ton="leise" punkt={false}>
                {BUCKET_LABEL[k.bucket]}
              </Pill>
            )}
          </div>
          {k.zweck && <p className="max-w-[75ch] text-sm text-muted-foreground">{k.zweck}</p>}
        </div>
        {planen && planId && (
          <div className="flex flex-wrap items-center">
            <StatusUmschalter status={k.status} planId={planId} was={k.name} anwenden={(s) => aendern(`${k.name} auf ${s}`, (d) => { const f = findeKampagne(d, planId); if (f) f.status = s; })} />
            <BearbeitenKnopf label={`${k.name} bearbeiten`} onClick={() => setDialog({ art: "kampagne", id: planId })} />
            <ReihenfolgeKnoepfe was={k.name} erstes={idx <= 0} letztes={idx === doc.kampagnen.length - 1} onHoch={() => aendern("Kampagne verschoben", (d) => verschieben(d.kampagnen, planId, -1))} onRunter={() => aendern("Kampagne verschoben", (d) => verschieben(d.kampagnen, planId, 1))} />
            <LoeschenKnopf was={k.name} frage="Kampagne mit allen Ad Sets und Anzeigen aus dem Plan löschen?" onLoeschen={() => aendern(`${k.name} gelöscht`, (d) => entfernen(d.kampagnen, planId))} />
          </div>
        )}
      </header>

      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <BudgetText plan={k.budget.plan} istTag={k.budget.istTag} istLaufzeit={k.budget.istLaufzeit} ebene={k.budget.ebene} imKonto={!!k.meta} imPlan={!!k.planId} />
        <span className="text-muted-foreground">
          {k.adsets.length} {k.adsets.length === 1 ? "Ad Set" : "Ad Sets"}
        </span>
        {k.meta ? (
          <span className="text-muted-foreground">
            {k.abgleich ? <AbgleichText abgleich={k.abgleich} /> : "im Konto"}
            {k.meta.objective ? `, Ziel ${k.meta.objective}` : ""}
            {spanne(k.meta.start, k.meta.stop) ? `, ${spanne(k.meta.start, k.meta.stop)}` : ""}
          </span>
        ) : (
          <span className="text-muted-foreground">noch nicht im Konto</span>
        )}
      </div>

      {k.meta && <ZahlenReihe zahlen={k.zahlen} waehrung={waehrung} zielCpa={zielCpaKonto} klicks className="mt-3 max-w-3xl" />}

      <div className="mt-4 space-y-3">
        {k.adsets.map((s) => (
          <AdSetBlock key={s.key} s={s} kampagnePlanId={planId} ebeneOben={k.budget.ebene} gefiltert={gefiltert} setDialog={setDialog} oeffnen={oeffnen} />
        ))}
        {k.adsets.length === 0 && <p className="rounded-xl border border-dashed px-4 py-4 text-sm text-muted-foreground">{gefiltert ? "Kein Ad Set mit diesem Status." : "Noch kein Ad Set."}</p>}
        {planen && planId && (
          <Button variant="outline" size="sm" onClick={() => setDialog({ art: "adset", kampagneId: planId, id: null })}>
            <Plus /> Ad Set in {k.name.length > 32 ? "dieser Kampagne" : k.name}
          </Button>
        )}
      </div>
    </article>
  );
}

function Einstellungskurz({ meta }: { meta: NonNullable<AdSetAnsicht["meta"]> }) {
  const paare: [string, string | null][] = [
    ["Ziel", [meta.optimizationGoal, meta.event].filter(Boolean).join(", ") || null],
    ["Gebot", meta.bidStrategy ? GEBOT[meta.bidStrategy] ?? meta.bidStrategy : null],
    ["Attribution", meta.attribution],
    ["Targeting", meta.targetingKurz],
    ["Platzierungen", meta.platzierungen],
    ["Laufzeit", spanne(meta.start, meta.ende)],
  ];
  return (
    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {paare.map(([l, w]) => (
        <div key={l} className="flex min-w-0 gap-1">
          <dt className="shrink-0 text-muted-foreground">{l}</dt>
          <dd className={cn("min-w-0 text-slate-700 [overflow-wrap:anywhere]", !w && "text-muted-foreground")}>{w ?? KEINE_DATEN}</dd>
        </div>
      ))}
    </dl>
  );
}

function AdSetBlock({ s, kampagnePlanId, ebeneOben, gefiltert, setDialog, oeffnen }: { s: AdSetAnsicht; kampagnePlanId: string | null; ebeneOben: "CBO" | "ABO" | null; gefiltert: boolean; setDialog: (d: Dialog) => void; oeffnen: (key: string) => void }) {
  const { planen, aendern, doc, waehrung, zielCpaKonto } = useBoard();
  const planId = s.planId;
  const ort = findeAdSet(doc, planId);
  const idx = ort ? ort.kampagne.adsets.findIndex((x) => x.id === planId) : -1;
  const planAnzeigen = ort?.adset.anzeigen ?? [];
  // Detail auf Anforderung: bei Ad Sets mit Zahlen reichen die Zahlen, die Anzeigen-Karten klappt man auf.
  // Geplante Ad Sets (ohne Konto), Filter und Planen-Modus zeigen die Karten sofort.
  const [kartenOffen, setKartenOffen] = useState(false);
  const kartenSichtbar = kartenOffen || planen || gefiltert || !s.meta || s.anzeigen.length === 0;

  return (
    <section className={cn("border-l-2 border-slate-200 py-1 pl-3 sm:pl-4", s.abweichungen.length > 0 && "border-red-300")} aria-label={`Ad Set ${s.name}`}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h4 className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{s.name}</h4>
            <StatusPill status={s.status} />
            {!planId && <Pill ton="hinweis">nicht im Plan</Pill>}
            {s.abweichungen.length > 0 && (
              <Pill ton="schlecht">
                {s.abweichungen.length} {s.abweichungen.length === 1 ? "Abweichung" : "Abweichungen"}
              </Pill>
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <BudgetText plan={s.budget.plan} istTag={s.budget.istTag} istLaufzeit={s.budget.istLaufzeit} imKonto={!!s.meta} imPlan={!!s.planId} ebeneOben={ebeneOben} />
            {s.stufe && <span className="text-muted-foreground">{s.stufe}</span>}
            {s.zielseite && (
              <a href={s.zielseite.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1 font-medium text-indigo-700 underline-offset-2 hover:underline">
                <span className="truncate">{s.zielseite.label}</span>
                <ExternalLink className="size-3 shrink-0" aria-hidden />
              </a>
            )}
          </div>
        </div>
        {planen && planId && kampagnePlanId && (
          <div className="flex flex-wrap items-center">
            <StatusUmschalter status={s.status} planId={planId} was={s.name} anwenden={(st) => aendern(`${s.name} auf ${st}`, (d) => { const f = findeAdSet(d, planId); if (f) f.adset.status = st; })} />
            <BearbeitenKnopf label={`${s.name} bearbeiten`} onClick={() => setDialog({ art: "adset", kampagneId: kampagnePlanId, id: planId })} />
            <ReihenfolgeKnoepfe
              was={s.name}
              erstes={idx <= 0}
              letztes={!ort || idx === ort.kampagne.adsets.length - 1}
              onHoch={() => aendern("Ad Set verschoben", (d) => { const f = findeAdSet(d, planId); if (f) verschieben(f.kampagne.adsets, planId, -1); })}
              onRunter={() => aendern("Ad Set verschoben", (d) => { const f = findeAdSet(d, planId); if (f) verschieben(f.kampagne.adsets, planId, 1); })}
            />
            <LoeschenKnopf was={s.name} frage="Ad Set mit allen Anzeigen aus dem Plan löschen?" onLoeschen={() => aendern(`${s.name} gelöscht`, (d) => { const f = findeAdSet(d, planId); if (f) entfernen(f.kampagne.adsets, planId); })} />
          </div>
        )}
      </header>

      {s.meta && (
        <details className="group mt-1.5">
          <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-1 rounded text-xs text-slate-500 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-3.5 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden /> Einstellungen im Konto
          </summary>
          <div className="pb-1 pl-4 pt-1">
            <Einstellungskurz meta={s.meta} />
          </div>
        </details>
      )}

      {s.abweichungen.length > 0 && (
        <div role="note" className="mt-3 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm">
          <p className="flex items-center gap-1.5 font-medium text-red-800">
            <AlertTriangle className="size-4 shrink-0" aria-hidden /> Weicht vom Plan ab
          </p>
          <ul className="mt-1 space-y-0.5">
            {s.abweichungen.map((w, i) => (
              <li key={`${w.schluessel}-${i}`} className="[overflow-wrap:anywhere]">
                <span className="font-medium">{w.label}:</span> Plan {w.soll}, im Konto <span className="font-medium text-red-800">{w.ist}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {s.meta && <ZahlenReihe zahlen={s.zahlen} waehrung={waehrung} zielCpa={zielCpaKonto} klicks className="mt-3 max-w-3xl" />}

      <div className="mt-3">
        {!kartenSichtbar ? (
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setKartenOffen(true)}
            className="inline-flex min-h-9 items-center gap-1 rounded text-[13px] font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <ChevronRight className="size-4" aria-hidden /> {s.anzeigen.length === 1 ? "Die Anzeige zeigen" : `${s.anzeigen.length} Anzeigen zeigen`}
          </button>
        ) : s.anzeigen.length > 0 ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-3">
            {s.anzeigen.map((a) => {
              const i = a.planId ? planAnzeigen.findIndex((x) => x.id === a.planId) : -1;
              return (
                <AnzeigeKarte key={a.key} a={a} erstes={i <= 0} letztes={i === planAnzeigen.length - 1} onBearbeiten={(id) => planId && setDialog({ art: "anzeige", adsetId: planId, id })} onOeffnen={() => oeffnen(a.key)} />
              );
            })}
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-4 text-sm text-muted-foreground">{gefiltert ? "Keine Anzeige mit diesem Status." : s.leerText || "Noch keine Anzeigen."}</p>
        )}
        {kartenOffen && !planen && !gefiltert && s.meta && s.anzeigen.length > 0 && (
          <button
            type="button"
            aria-expanded
            onClick={() => setKartenOffen(false)}
            className="mt-2 inline-flex min-h-9 items-center gap-1 rounded text-[13px] font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          >
            <ChevronRight className="size-4 rotate-90" aria-hidden /> Anzeigen ausblenden
          </button>
        )}
        {planen && planId && (
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setDialog({ art: "anzeige", adsetId: planId, id: null })}>
            <Plus /> Anzeige
          </Button>
        )}
      </div>
    </section>
  );
}

function NamensschemaDialog({ onSchliessen }: { onSchliessen: () => void }) {
  const { doc, aendernDialog } = useBoard();
  const [adset, setAdset] = useState(doc.namensschema?.adset ?? "");
  const [anzeige, setAnzeige] = useState(doc.namensschema?.anzeige ?? "");
  return (
    <DialogRahmen
      offen
      breit={false}
      onSchliessen={onSchliessen}
      titel="Namensschema"
      beschreibung="Steht als Vorlage in den Namensfeldern, damit Anzeigen im Konto über den Namen gefunden werden."
      onSpeichern={() => {
        return aendernDialog("Namensschema", (d) => {
          d.namensschema = { adset: adset.trim(), anzeige: anzeige.trim() };
        });
      }}
    >
      <Feld label="Ad Sets">{(id) => <Input id={id} value={adset} onChange={(e) => setAdset(e.target.value)} placeholder="KW · T1 · A-Presell · 2026-09-xx" />}</Feld>
      <Feld label="Anzeigen" hinweis="Die Kennung vorne, dann „ · “: so greift der Abgleich über den Namen.">
        {(id) => <Input id={id} value={anzeige} onChange={(e) => setAnzeige(e.target.value)} placeholder="HE-03 · Dinner-TV74 · lp-presell" />}
      </Feld>
    </DialogRahmen>
  );
}
