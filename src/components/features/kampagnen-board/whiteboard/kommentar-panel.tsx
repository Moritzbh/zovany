"use client";

/**
 * WHITEBOARD · Seitenpanel zu einer Karte: Bewertung mit Notiz (bei Anzeigen, Creatives, Vorbildern) und der
 * Kommentar-Faden (neu, erledigt abhaken, eigene bearbeiten und löschen). Beide Teile nutzt auch die Detailansicht.
 */

import { useEffect, useId, useState } from "react";
import { Check, Loader2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { BEWERTUNG_ASPEKTE, BEWERTUNG_STUFEN, type BewertungAspekt, type KommentarAnsicht } from "@/types/whiteboard";
import { Textfeld } from "../bausteine";
import { zeitpunkt } from "../format";
import { BewertungReihe, type KommentarZiel, useWb } from "./teile";

export function KommentarPanel({ ziel, onSchliessen }: { ziel: KommentarZiel | null; onSchliessen: () => void }) {
  return (
    <Sheet open={!!ziel} onOpenChange={(o) => !o && onSchliessen()}>
      <SheetContent side="right" className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        {ziel && <Faden key={ziel.schluessel} ziel={ziel} />}
      </SheetContent>
    </Sheet>
  );
}

function Faden({ ziel }: { ziel: KommentarZiel }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <SheetHeader className="border-b px-5 pb-3 pt-5 pr-12">
        <SheetTitle className="text-base font-semibold">{ziel.bewertbar ? "Bewertung und Kommentare" : "Kommentare"}</SheetTitle>
        <SheetDescription className="truncate" title={ziel.titel}>
          {ziel.titel}
        </SheetDescription>
      </SheetHeader>

      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-4">
        {ziel.bewertbar && <BewertungNotizen schluessel={ziel.schluessel} titel={ziel.titel} />}
        <KommentarFaden schluessel={ziel.schluessel} />
      </div>
    </div>
  );
}

/** Kommentar-Faden einer Karte: Liste (erledigt abhaken, eigene bearbeiten und löschen) und darunter ein neuer Kommentar */
export function KommentarFaden({ schluessel }: { schluessel: string }) {
  const { wb } = useWb();
  const [liste, setListe] = useState<KommentarAnsicht[] | null>(null);
  const [ladeFehler, setLadeFehler] = useState<string | null>(null);
  const [versuch, setVersuch] = useState(0);
  const [text, setText] = useState("");
  const [sendet, setSendet] = useState(false);
  const [sendeFehler, setSendeFehler] = useState<string | null>(null);
  const neuId = useId();
  const { kommentareLaden, zaehlerSetzen } = wb;

  useEffect(() => {
    let aktiv = true;
    kommentareLaden(schluessel)
      .then((l) => {
        if (!aktiv) return;
        setListe(l);
        setLadeFehler(null);
        zaehlerSetzen(schluessel, l);
      })
      .catch((e: unknown) => aktiv && setLadeFehler(e instanceof Error ? e.message : "Kommentare konnten nicht geladen werden."));
    return () => {
      aktiv = false;
    };
  }, [kommentareLaden, zaehlerSetzen, schluessel, versuch]);

  function uebernehmen(neu: KommentarAnsicht[]) {
    setListe(neu);
    wb.zaehlerSetzen(schluessel, neu);
  }

  async function senden() {
    const t = text.trim();
    if (!t) {
      setSendeFehler("Bitte erst etwas schreiben.");
      return;
    }
    setSendet(true);
    setSendeFehler(null);
    try {
      const k = await wb.kommentarSchreiben(schluessel, t);
      uebernehmen([...(liste ?? []), k]);
      setText("");
    } catch (e) {
      setSendeFehler(e instanceof Error ? e.message : "Kommentar nicht gespeichert.");
    } finally {
      setSendet(false);
    }
  }

  return (
    <section aria-labelledby={`${neuId}-faden`} className="space-y-3">
      <h3 id={`${neuId}-faden`} className="text-sm font-semibold text-slate-900">
        Kommentare
      </h3>
      {ladeFehler && (
        <div role="alert" className="space-y-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <p>{ladeFehler}</p>
          <Button size="sm" variant="outline" onClick={() => setVersuch((v) => v + 1)}>
            Neu laden
          </Button>
        </div>
      )}
      {!liste && !ladeFehler && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Lade Kommentare …
        </p>
      )}
      {liste && liste.length === 0 && <p className="text-sm text-muted-foreground">Noch kein Kommentar.</p>}
      {liste && liste.length > 0 && (
        <ol className="space-y-3">
          {liste.map((k) => (
            <KommentarEintrag key={k.id} k={k} onGeaendert={(n) => uebernehmen(liste.map((x) => (x.id === n.id ? n : x)))} onGeloescht={() => uebernehmen(liste.filter((x) => x.id !== k.id))} />
          ))}
        </ol>
      )}

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          void senden();
        }}
      >
        <label htmlFor={neuId} className="block text-xs font-medium text-slate-600">
          Neuer Kommentar
        </label>
        <Textfeld
          id={neuId}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void senden();
            }
          }}
          rows={3}
          maxLength={4000}
          placeholder="Was fällt dir auf?"
        />
        {sendeFehler && (
          <p role="alert" className="text-xs text-red-700">
            {sendeFehler}
          </p>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Strg oder Cmd und Enter sendet</span>
          <Button type="submit" size="sm" disabled={sendet}>
            {sendet && <Loader2 className="animate-spin" />} Kommentieren
          </Button>
        </div>
      </form>
    </section>
  );
}

function KommentarEintrag({ k, onGeaendert, onGeloescht }: { k: KommentarAnsicht; onGeaendert: (k: KommentarAnsicht) => void; onGeloescht: () => void }) {
  const { wb } = useWb();
  const [bearbeiten, setBearbeiten] = useState(false);
  const [text, setText] = useState(k.text);
  const [fragen, setFragen] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const feldId = useId();

  async function aendern(patch: { erledigt?: boolean; text?: string }) {
    setLaeuft(true);
    try {
      onGeaendert(await wb.kommentarAendern(k, patch));
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Kommentar nicht geändert.");
      return false;
    } finally {
      setLaeuft(false);
    }
  }

  async function loeschen() {
    setLaeuft(true);
    try {
      await wb.kommentarLoeschen(k);
      onGeloescht();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Kommentar nicht gelöscht.");
      setLaeuft(false);
    }
  }

  return (
    <li className={cn("rounded-lg border bg-white px-3 py-2.5", k.erledigt && "bg-slate-50")}>
      <div className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={k.erledigt}
          disabled={laeuft}
          onChange={(e) => void aendern({ erledigt: e.target.checked })}
          aria-label={k.erledigt ? "Wieder öffnen" : "Als erledigt abhaken"}
          title={k.erledigt ? "Wieder öffnen" : "Als erledigt abhaken"}
          className="mt-0.5 size-5 shrink-0 accent-slate-900"
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-slate-700">{k.autorName || "Unbekannt"}</span>
            {zeitpunkt(k.createdAt) ? `, ${zeitpunkt(k.createdAt)}` : ""}
            {k.erledigt ? ", erledigt" : ""}
          </p>
          {bearbeiten ? (
            <form
              className="mt-1 space-y-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const t = text.trim();
                if (!t) return;
                if (await aendern({ text: t })) setBearbeiten(false);
              }}
            >
              <label htmlFor={feldId} className="sr-only">
                Kommentar bearbeiten
              </label>
              <Textfeld id={feldId} value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} autoFocus />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => { setText(k.text); setBearbeiten(false); }}>
                  Abbrechen
                </Button>
                <Button type="submit" size="sm" disabled={laeuft || !text.trim()}>
                  Speichern
                </Button>
              </div>
            </form>
          ) : (
            <p className={cn("mt-0.5 whitespace-pre-wrap text-sm text-slate-900 [overflow-wrap:anywhere]", k.erledigt && "text-slate-500")}>{k.text}</p>
          )}
        </div>
      </div>
      {k.eigener && !bearbeiten && (
        <div className="mt-1 flex items-center justify-end gap-1">
          {fragen ? (
            <span role="group" aria-label="Kommentar löschen?" className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2 py-1">
              <span className="text-xs text-red-800">Löschen?</span>
              <Button type="button" size="xs" variant="destructive" className="h-8 sm:h-6" disabled={laeuft} onClick={() => void loeschen()}>
                Löschen
              </Button>
              <Button type="button" size="xs" variant="ghost" className="h-8 sm:h-6" onClick={() => setFragen(false)}>
                Behalten
              </Button>
            </span>
          ) : (
            <>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Kommentar bearbeiten" title="Bearbeiten" className="size-11 text-slate-500 sm:size-8" onClick={() => setBearbeiten(true)}>
                <Pencil />
              </Button>
              <Button type="button" size="icon-sm" variant="ghost" aria-label="Kommentar löschen" title="Löschen" className="size-11 text-slate-500 hover:text-red-700 sm:size-8" onClick={() => setFragen(true)}>
                <Trash2 />
              </Button>
            </>
          )}
        </div>
      )}
    </li>
  );
}

const ASPEKT_LABEL: Record<BewertungAspekt, string> = { creative: "Creative", hook: "Hook" };

/** Eigene Bewertung mit Notiz je Aspekt und die Notizen im Team */
export function BewertungNotizen({ schluessel, titel }: { schluessel: string; titel: string }) {
  const hid = useId();
  return (
    <section aria-labelledby={hid} className="space-y-4">
      <h3 id={hid} className="text-sm font-semibold text-slate-900">
        Bewertung
      </h3>
      {BEWERTUNG_ASPEKTE.map((a) => (
        <AspektNotiz key={a} schluessel={schluessel} aspekt={a} titel={titel} />
      ))}
    </section>
  );
}

function AspektNotiz({ schluessel, aspekt, titel }: { schluessel: string; aspekt: BewertungAspekt; titel: string }) {
  const { wb } = useWb();
  const s = wb.bewertung(schluessel, aspekt);
  const [notiz, setNotiz] = useState(s?.eigeneNotiz ?? "");
  const [laeuft, setLaeuft] = useState(false);
  const [gespeichert, setGespeichert] = useState(false);
  const feldId = useId();
  const eigene = s?.eigene ?? null;
  const geaendert = notiz.trim() !== (s?.eigeneNotiz ?? "");

  async function speichern() {
    if (!eigene) return;
    setLaeuft(true);
    const ok = await wb.bewerten(schluessel, aspekt, eigene, notiz.trim());
    setLaeuft(false);
    if (ok) setGespeichert(true);
    else toast.error("Notiz nicht gespeichert. Bitte nochmal.");
  }

  const andere = (s?.notizen ?? []).filter((n) => n.notiz.trim());
  return (
    <div className="space-y-2 rounded-lg border bg-white p-3">
      <BewertungReihe schluessel={schluessel} aspekt={aspekt} was={titel} />
      <div className="space-y-1">
        <label htmlFor={feldId} className="block text-xs font-medium text-slate-600">
          Deine Notiz zum {ASPEKT_LABEL[aspekt]}
        </label>
        <Textfeld
          id={feldId}
          value={notiz}
          disabled={!eigene}
          onChange={(e) => {
            setNotiz(e.target.value);
            setGespeichert(false);
          }}
          rows={2}
          maxLength={1000}
          placeholder={eigene ? "Warum so?" : "Erst bewerten, dann Notiz"}
        />
        <div className="flex items-center justify-end gap-2">
          {gespeichert && !geaendert && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-700" aria-live="polite">
              <Check className="size-3.5" aria-hidden /> gespeichert
            </span>
          )}
          <Button type="button" size="sm" variant="outline" disabled={!eigene || !geaendert || laeuft} onClick={() => void speichern()}>
            {laeuft && <Loader2 className="animate-spin" />} Notiz speichern
          </Button>
        </div>
      </div>
      {andere.length > 0 && (
        <ul className="space-y-1.5 border-t pt-2">
          {andere.map((n, i) => (
            <li key={`${n.autorName}-${i}`} className="text-sm">
              <span className="font-medium text-slate-800">{n.autorName || "Unbekannt"}</span> <span className="text-muted-foreground">({BEWERTUNG_STUFEN[n.wert]})</span>
              <p className="whitespace-pre-wrap text-slate-700 [overflow-wrap:anywhere]">{n.notiz}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
