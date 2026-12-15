"use client";

/**
 * KAMPAGNEN-BOARD · Einstellungen: was für alle Kampagnen gilt, in Worten (Plan) und geprüft gegen das Konto (Ist je Objekt).
 * Das Soll macht einen Punkt prüfbar; ohne Soll steht nur der Text da und der Status heißt „nicht prüfbar“.
 */

import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { EINSTELLUNG_SCHLUESSEL, type Einstellung, type EinstellungAnsicht, type EinstellungSchluessel, type EinstellungSoll } from "@/types/kampagnen-board";
import { Abschnitt, Auswahl, BearbeitenKnopf, Feld, LoeschenKnopf, Pill, ReihenfolgeKnoepfe, TabelleRahmen, type PillTon, Textfeld } from "./bausteine";
import { DialogRahmen } from "./dialog-rahmen";
import { EINSTELLUNG_STATUS_LABEL, SCHLUESSEL_LABEL, parseZahl, zahlEingabe } from "./format";
import { useBoard } from "./kontext";
import { entfernen, neueId, verschieben } from "./plan-ansicht";

const STATUS_TON: Record<EinstellungAnsicht["status"], PillTon> = { passt: "live", abweichung: "schlecht", nicht_pruefbar: "leise", keine_live_daten: "leise" };

export function Einstellungen() {
  const { ansicht, planen, aendern } = useBoard();
  const [dialog, setDialog] = useState<string | "neu" | null>(null);
  const liste = ansicht.einstellungen;
  const abweichend = liste.filter((e) => e.status === "abweichung").length;

  if (!liste.length && !planen) return null;

  return (
    <Abschnitt
      id="einstellungen"
      titel="Einstellungen"
      aufklappbar
      oeffnen={planen}
      kurz={abweichend > 0 ? <span className="font-medium text-red-700">{abweichend === 1 ? "eine weicht im Konto ab" : `${abweichend} weichen im Konto ab`}</span> : `${liste.length} für alle Kampagnen, passt zum Konto`}
      beschreibung="Plan in Worten, daneben was im Konto steht."
      aktionen={
        planen && (
          <Button variant="outline" size="sm" onClick={() => setDialog("neu")}>
            <Plus /> Einstellung
          </Button>
        )
      }
    >
      {liste.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-5 text-sm text-muted-foreground">Noch keine Einstellungen. Ziel, Gebot, Attribution, Targeting und Platzierungen gehören hierher.</p>
      ) : (
        <>
          {/* Handy: gestapelt, damit „Ist im Konto“ nicht aus dem Bild läuft */}
          <ul className="space-y-3 md:hidden">
            {liste.map((e, i) => (
              <li key={e.id} className={cn("rounded-xl border bg-white p-3", e.status === "abweichung" && "border-red-200 bg-red-50")}>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-slate-900">{e.label}</span>
                  <Pill ton={STATUS_TON[e.status]}>{EINSTELLUNG_STATUS_LABEL[e.status]}</Pill>
                </div>
                <p className="mt-1 text-sm text-slate-700">{e.text}</p>
                <div className="mt-2 text-sm">
                  <span className="text-xs font-medium text-muted-foreground">Ist im Konto</span>
                  <IstListe e={e} />
                </div>
                {planen && (
                  <div className="mt-2 flex flex-wrap items-center justify-end">
                    <BearbeitenKnopf label={`${e.label} bearbeiten`} onClick={() => setDialog(e.id)} />
                    <ReihenfolgeKnoepfe was={e.label} erstes={i === 0} letztes={i === liste.length - 1} onHoch={() => aendern("Einstellung verschoben", (d) => verschieben(d.einstellungen, e.id, -1))} onRunter={() => aendern("Einstellung verschoben", (d) => verschieben(d.einstellungen, e.id, 1))} />
                    <LoeschenKnopf was={e.label} onLoeschen={() => aendern(`${e.label} gelöscht`, (d) => entfernen(d.einstellungen, e.id))} />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
        <TabelleRahmen label="Einstellungen" minBreite={planen ? 860 : 720}>
          <thead>
            <tr>
              <th className="w-40">Einstellung</th>
              <th>Plan</th>
              <th>Ist im Konto</th>
              <th className="w-32">Status</th>
              {planen && <th className="w-44"><span className="sr-only">Bearbeiten</span></th>}
            </tr>
          </thead>
          <tbody>
            {liste.map((e, i) => (
              <tr key={e.id} className={cn(e.status === "abweichung" && "bg-red-50")}>
                <td className="font-medium text-slate-900">{e.label}</td>
                <td className="max-w-[28rem] text-slate-700">{e.text}</td>
                <td>
                  <IstListe e={e} />
                </td>
                <td>
                  <Pill ton={STATUS_TON[e.status]}>{EINSTELLUNG_STATUS_LABEL[e.status]}</Pill>
                </td>
                {planen && (
                  <td>
                    <div className="flex flex-wrap items-center justify-end">
                      <BearbeitenKnopf label={`${e.label} bearbeiten`} onClick={() => setDialog(e.id)} />
                      <ReihenfolgeKnoepfe was={e.label} erstes={i === 0} letztes={i === liste.length - 1} onHoch={() => aendern("Einstellung verschoben", (d) => verschieben(d.einstellungen, e.id, -1))} onRunter={() => aendern("Einstellung verschoben", (d) => verschieben(d.einstellungen, e.id, 1))} />
                      <LoeschenKnopf was={e.label} onLoeschen={() => aendern(`${e.label} gelöscht`, (d) => entfernen(d.einstellungen, e.id))} />
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </TabelleRahmen>
          </div>
        </>
      )}
      {dialog && <EinstellungDialog id={dialog === "neu" ? null : dialog} onSchliessen={() => setDialog(null)} />}
    </Abschnitt>
  );
}

/** Ist-Werte je Objekt (Ad Set, Anzeige) mit Haken oder Kreuz */
function IstListe({ e }: { e: EinstellungAnsicht }) {
  if (e.ist.length === 0) {
    return <span className="block text-muted-foreground">{e.status === "keine_live_daten" ? "nichts live" : "keine Daten"}</span>;
  }
  return (
    <ul className="space-y-0.5">
      {e.ist.map((x, j) => (
        <li key={`${x.objekt}-${j}`} className="flex items-start gap-1.5">
          {x.passt === true && <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-700" aria-label="passt" />}
          {x.passt === false && <X className="mt-0.5 size-3.5 shrink-0 text-red-700" aria-label="weicht ab" />}
          {x.passt === null && <span className="mt-0.5 size-3.5 shrink-0" aria-hidden />}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className="text-muted-foreground">{x.objekt}: </span>
            <span className={cn(x.passt === false && "font-medium text-red-800")}>{x.wert}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ─────────────── Bearbeiten ───────────────

type Drei = "" | "ja" | "nein";
const zuDrei = (b: boolean | undefined): Drei => (b === undefined ? "" : b ? "ja" : "nein");
const ausDrei = (d: Drei): boolean | undefined => (d === "" ? undefined : d === "ja");
const kommaListe = (s: string): string[] | undefined => {
  const l = s.split(",").map((x) => x.trim()).filter(Boolean);
  return l.length ? l : undefined;
};

/** Soll-Felder je Schlüssel, passend zu EinstellungSollSchema */
function SollFelder({ schluessel, soll, setSoll }: { schluessel: EinstellungSchluessel; soll: EinstellungSoll; setSoll: (s: EinstellungSoll) => void }) {
  const set = <K extends keyof EinstellungSoll>(k: K, v: EinstellungSoll[K]) => {
    const n = { ...soll, [k]: v };
    if (v === undefined) delete n[k];
    setSoll(n);
  };
  const [texte, setTexte] = useState<Record<string, string>>({
    laender: (soll.laender ?? []).join(", "),
    plattformen: (soll.plattformen ?? []).join(", "),
    positionen: (soll.positionen ?? []).join(", "),
    pflicht: (soll.pflicht ?? []).join(", "),
    klickTage: zahlEingabe(soll.klickTage),
    viewTage: zahlEingabe(soll.viewTage),
    engagedViewTage: zahlEingabe(soll.engagedViewTage),
    alterMin: zahlEingabe(soll.alterMin),
    alterMax: zahlEingabe(soll.alterMax),
  });
  const listeFeld = (k: "laender" | "plattformen" | "positionen" | "pflicht", label: string, beispiel: string) => (
    <Feld label={label} hinweis={`Mit Komma getrennt, z. B. ${beispiel}`}>
      {(id) => (
        <Input
          id={id}
          value={texte[k]}
          onChange={(e) => {
            setTexte((t) => ({ ...t, [k]: e.target.value }));
            set(k, kommaListe(e.target.value));
          }}
        />
      )}
    </Feld>
  );
  const zahlFeld = (k: "klickTage" | "viewTage" | "engagedViewTage" | "alterMin" | "alterMax", label: string) => (
    <Feld label={label}>
      {(id) => (
        <Input
          id={id}
          inputMode="numeric"
          value={texte[k]}
          onChange={(e) => {
            setTexte((t) => ({ ...t, [k]: e.target.value }));
            set(k, parseZahl(e.target.value) ?? undefined);
          }}
          className="tabular-nums"
        />
      )}
    </Feld>
  );
  const dreiFeld = (k: "broad" | "ausschlussNoetig" | "aktiv", label: string, ja: string, nein: string) => (
    <Feld label={label}>{(id) => <Auswahl<Drei> id={id} value={zuDrei(soll[k])} onChange={(v) => set(k, ausDrei(v))} optionen={[["", "nicht prüfen"], ["ja", ja], ["nein", nein]]} />}</Feld>
  );
  const abo = (k: "testing" | "umsatz", label: string) => (
    <Feld label={label}>{(id) => <Auswahl<"" | "ABO" | "CBO"> id={id} value={soll[k] ?? ""} onChange={(v) => set(k, v || undefined)} optionen={[["", "nicht prüfen"], ["ABO", "ABO, Budget im Ad Set"], ["CBO", "CBO, Budget in der Kampagne"]]} />}</Feld>
  );

  switch (schluessel) {
    case "ziel":
      return (
        <Feld label="Conversion-Event" hinweis="Meta-Wert, z. B. PURCHASE">
          {(id) => <Input id={id} value={soll.event ?? ""} onChange={(e) => set("event", e.target.value.trim() || undefined)} />}
        </Feld>
      );
    case "budgetEbene":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          {abo("testing", "Testing-Kampagnen")}
          {abo("umsatz", "Umsatz-Kampagnen")}
        </div>
      );
    case "gebot":
      return (
        <Feld label="Gebotsstrategie">
          {(id) => (
            <Auswahl
              id={id}
              value={soll.bidStrategy ?? ""}
              onChange={(v) => set("bidStrategy", v || undefined)}
              optionen={[
                ["", "nicht prüfen"],
                ["LOWEST_COST_WITHOUT_CAP", "niedrigste Kosten"],
                ["COST_CAP", "Kostenobergrenze"],
                ["LOWEST_COST_WITH_BID_CAP", "Gebotsobergrenze"],
                ["LOWEST_COST_WITH_MIN_ROAS", "Mindest-ROAS"],
              ]}
            />
          )}
        </Feld>
      );
    case "attribution":
      return (
        <div className="grid gap-4 sm:grid-cols-3">
          {zahlFeld("klickTage", "Klick, Tage")}
          {zahlFeld("viewTage", "View, Tage (0 heißt aus)")}
          {zahlFeld("engagedViewTage", "Engaged View, Tage")}
        </div>
      );
    case "land":
      return listeFeld("laender", "Länder (ISO)", "US, CA");
    case "alter":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          {zahlFeld("alterMin", "Alter ab")}
          {zahlFeld("alterMax", "Alter bis (65 heißt 65+)")}
        </div>
      );
    case "targeting":
      return dreiFeld("broad", "Broad (keine Interessen, keine Lookalikes)", "muss broad sein", "darf nicht broad sein");
    case "ausschluss":
      return dreiFeld("ausschlussNoetig", "Ausgeschlossene Zielgruppe", "mindestens eine nötig", "keine nötig");
    case "platzierungen":
      return (
        <div className="grid gap-4 sm:grid-cols-2">
          {listeFeld("plattformen", "Plattformen", "facebook, instagram")}
          {listeFeld("positionen", "Positionen", "feed, stream, reels")}
        </div>
      );
    case "advantageCreative":
      return dreiFeld("aktiv", "Advantage+ Creative", "muss an sein", "muss aus sein");
    case "utm":
      return listeFeld("pflicht", "Pflicht-Parameter in url_tags", "utm_campaign, utm_content");
    default:
      return <p className="text-sm text-muted-foreground">Für {SCHLUESSEL_LABEL[schluessel]} liest Zovany nichts aus dem Konto. Der Text steht im Board, der Status bleibt „nicht prüfbar“.</p>;
  }
}

function EinstellungDialog({ id, onSchliessen }: { id: string | null; onSchliessen: () => void }) {
  const { doc, aendernDialog } = useBoard();
  const vorhanden = id ? doc.einstellungen.find((e) => e.id === id) ?? null : null;
  const [e, setE] = useState<Einstellung>(() => (vorhanden ? structuredClone(vorhanden) : { id: neueId(), schluessel: "ziel", label: SCHLUESSEL_LABEL.ziel, text: "", soll: null }));
  const [sollSchluessel, setSollSchluessel] = useState(e.schluessel);

  return (
    <DialogRahmen
      offen
      onSchliessen={onSchliessen}
      titel={vorhanden ? `${vorhanden.label} bearbeiten` : "Neue Einstellung"}
      beschreibung="Der Text ist die Ansage. Das Soll ist optional und macht den Punkt gegen das Konto prüfbar."
      onSpeichern={() => {
        if (!e.label.trim()) return "Die Einstellung braucht eine Bezeichnung.";
        if (!e.text.trim()) return "Bitte die Ansage in Worten eintragen.";
        const soll = e.soll && Object.keys(e.soll).length ? e.soll : null;
        const fertig: Einstellung = { ...e, label: e.label.trim(), text: e.text.trim(), soll };
        return aendernDialog(`${fertig.label} gespeichert`, (d) => {
          const i = d.einstellungen.findIndex((x) => x.id === fertig.id);
          if (i >= 0) d.einstellungen[i] = fertig;
          else d.einstellungen.push(fertig);
        });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Feld label="Art">
          {(fid) => (
            <Auswahl
              id={fid}
              value={e.schluessel}
              onChange={(v) => {
                // Neue Art: Bezeichnung mitziehen, wenn sie noch der Standard war; altes Soll passt nicht mehr
                setE((x) => ({ ...x, schluessel: v, label: x.label === SCHLUESSEL_LABEL[x.schluessel] || !x.label ? SCHLUESSEL_LABEL[v] : x.label, soll: null }));
                setSollSchluessel(v);
              }}
              optionen={EINSTELLUNG_SCHLUESSEL.map((s) => [s, SCHLUESSEL_LABEL[s]] as const)}
            />
          )}
        </Feld>
        <Feld label="Bezeichnung">{(fid) => <Input id={fid} value={e.label} onChange={(ev) => setE((x) => ({ ...x, label: ev.target.value }))} />}</Feld>
      </div>
      <Feld label="Plan in Worten">{(fid) => <Textfeld id={fid} value={e.text} onChange={(ev) => setE((x) => ({ ...x, text: ev.target.value }))} rows={2} placeholder="z. B. 7 Tage Klick, 1 Tag View, im Report getrennt" />}</Feld>
      <fieldset className="space-y-3 rounded-lg border bg-slate-50 p-3">
        <legend className="px-1 text-xs font-medium text-slate-600">Soll für die Prüfung gegen das Konto</legend>
        <SollFelder key={sollSchluessel} schluessel={e.schluessel} soll={e.soll ?? {}} setSoll={(s) => setE((x) => ({ ...x, soll: s }))} />
      </fieldset>
    </DialogRahmen>
  );
}
