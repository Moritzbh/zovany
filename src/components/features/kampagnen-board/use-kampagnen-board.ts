"use client";

/**
 * KAMPAGNEN-BOARD · Laden und Speichern.
 *
 * Jede Änderung ist eine Funktion auf dem Plan-Dokument. Sie wird sofort angewendet (die Seite zeigt sie),
 * in eine Warteschlange gelegt und als ganzes Dokument mit Version gespeichert (PUT). Mehrere schnelle
 * Änderungen laufen nacheinander, nie zwei Anfragen gleichzeitig.
 *
 * 409 heißt: jemand hat den Plan inzwischen geändert. Dann lädt die Seite den neuen Stand und hält die eigenen
 * Änderungen fest, damit man sie auf den neuen Stand erneut anwenden kann. Nichts wird still verworfen.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardAnsicht, PlanDokument, ScreenshotAntwort, Vorbild } from "@/types/kampagnen-board";
import { planInAnsicht } from "./plan-ansicht";

export type Zeitraum = "7" | "28" | "seit_start";
export type Aenderung = (doc: PlanDokument) => void | PlanDokument;
type Offen = { fn: Aenderung; beschreibung: string };

/**
 * Woher die Ansicht kommt. Ohne Angabe `/kampagnen-board`. Das Whiteboard lädt über `/whiteboard`, dessen Antwort
 * die BoardAnsicht enthält; den Rest (Freigaben, Positionen, Kommentare, Bewertungen) bekommt es über `onDaten`.
 */
export interface BoardQuelle {
  pfad: (clientId: string, zeitraum: Zeitraum) => string;
  /** BoardAnsicht aus der Antwort holen; null heißt: Antwort unbrauchbar */
  auspacken: (roh: unknown) => BoardAnsicht | null;
  /** Nach jedem erfolgreichen Laden, mit dem Zeitpunkt, zu dem die Anfrage gestartet ist */
  onDaten?: (roh: unknown, gestartetAm: number) => void;
}

export type SpeicherStand =
  | { art: "ruhe"; gespeichertAm: Date | null }
  | { art: "laeuft" }
  | { art: "fehler"; meldung: string }
  | { art: "konflikt"; beschreibungen: string[] };

async function json<T>(res: Response): Promise<T & { error?: string; message?: string }> {
  return (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
}

function anwenden(doc: PlanDokument, fn: Aenderung): PlanDokument {
  const kopie = structuredClone(doc);
  const r = fn(kopie);
  return r ?? kopie;
}

export function useKampagnenBoard(clientId: string, zeitraum: Zeitraum, quelle?: BoardQuelle) {
  const [ansicht, setAnsicht] = useState<BoardAnsicht | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [stand, setStand] = useState<SpeicherStand>({ art: "ruhe", gespeichertAm: null });
  const [kontoLaeuft, setKontoLaeuft] = useState(false);
  /** URLs, für die gerade ein Screenshot läuft (bleibt beim Wechsel zwischen Board und Liste erhalten) */
  const [screenshotLaeuft, setScreenshotLaeuft] = useState<Record<string, true>>({});

  const ansichtRef = useRef<BoardAnsicht | null>(null);
  const docRef = useRef<PlanDokument | null>(null);
  const versionRef = useRef(0);
  const offenRef = useRef<Offen[]>([]);
  const laeuftRef = useRef<Promise<void> | null>(null);
  const konfliktRef = useRef(false);
  const anfrageNr = useRef(0);
  const clientRef = useRef(clientId);
  const zeitraumRef = useRef(zeitraum);
  // Die Quelle gilt für die ganze Lebensdauer (beim Kundenwechsel wird neu montiert)
  const quelleRef = useRef(quelle);

  const zeige = useCallback((a: BoardAnsicht) => {
    ansichtRef.current = a;
    setAnsicht(a);
  }, []);

  /**
   * GET der Ansicht. `ersetzen`: auch mit offenen Änderungen den Server-Stand als Grundlage nehmen (nach 409).
   * Ohne `ersetzen` werden offene Änderungen über die neue Ansicht gelegt.
   */
  const laden = useCallback(
    async (opt?: { still?: boolean; ersetzen?: boolean }) => {
      const cid = clientRef.current;
      if (!cid) return;
      const nr = ++anfrageNr.current;
      if (!opt?.still) setLaedt(true);
      try {
        const q = quelleRef.current;
        const gestartetAm = Date.now();
        const res = await fetch(q ? q.pfad(cid, zeitraumRef.current) : `/api/clients/${cid}/kampagnen-board?zeitraum=${zeitraumRef.current}`);
        const roh = await json<BoardAnsicht>(res);
        if (nr !== anfrageNr.current || cid !== clientRef.current) return;
        if (!res.ok) {
          setFehler(roh.error || roh.message || "Das Board konnte nicht geladen werden.");
          return;
        }
        const d = q ? q.auspacken(roh) : roh;
        if (!d) {
          setFehler("Das Board konnte nicht geladen werden: die Antwort ist unvollständig.");
          return;
        }
        setFehler(null);
        const hatOffenes = offenRef.current.length > 0 || laeuftRef.current !== null;
        if (hatOffenes && !opt?.ersetzen && docRef.current) {
          zeige(planInAnsicht(d, docRef.current));
        } else {
          docRef.current = d.plan.dokument;
          versionRef.current = d.plan.version;
          zeige(d);
        }
        q?.onDaten?.(roh, gestartetAm);
      } catch {
        if (nr === anfrageNr.current) setFehler("Das Board konnte nicht geladen werden. Verbindung prüfen und neu laden.");
      } finally {
        if (nr === anfrageNr.current) setLaedt(false);
      }
    },
    [zeige]
  );

  // Erstes Laden. Beim Kundenwechsel wird der ganze Bereich neu montiert (key = Kunde), dadurch startet alles leer.
  useEffect(() => {
    clientRef.current = clientId;
    if (clientId) void laden();
  }, [clientId, laden]);

  // Zeitraum gewechselt: nur neu laden, der Plan bleibt
  useEffect(() => {
    if (zeitraumRef.current === zeitraum) return;
    zeitraumRef.current = zeitraum;
    if (clientRef.current) void laden({ still: !!ansichtRef.current });
  }, [zeitraum, laden]);

  const abarbeiten = useCallback((): Promise<void> => {
    if (laeuftRef.current) return laeuftRef.current;
    const cid = clientRef.current;
    const lauf = (async () => {
      setStand({ art: "laeuft" });
      while (offenRef.current.length > 0 && docRef.current && cid === clientRef.current) {
        const n = offenRef.current.length;
        const dokument = docRef.current;
        let res: Response;
        try {
          res = await fetch(`/api/clients/${cid}/kampagnen-board/plan`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ version: versionRef.current, dokument }),
          });
        } catch {
          setStand({ art: "fehler", meldung: "Keine Verbindung. Deine Änderung ist nur hier auf der Seite." });
          return;
        }
        const d = await json<{ version?: number; aktuelleVersion?: number }>(res);
        if (cid !== clientRef.current) return;
        if (res.status === 409) {
          konfliktRef.current = true;
          setStand({ art: "konflikt", beschreibungen: offenRef.current.map((o) => o.beschreibung) });
          return;
        }
        if (!res.ok || typeof d.version !== "number") {
          setStand({ art: "fehler", meldung: d.error || d.message || `Speichern fehlgeschlagen (${res.status}).` });
          return;
        }
        versionRef.current = d.version;
        offenRef.current.splice(0, n);
      }
      setStand({ art: "ruhe", gespeichertAm: new Date() });
    })().finally(() => {
      laeuftRef.current = null;
    });
    laeuftRef.current = lauf;
    return lauf.then(() => {
      // Nach dem Speichern rechnet der Server Abgleich und Status neu
      if (!konfliktRef.current && offenRef.current.length === 0 && cid === clientRef.current) void laden({ still: true });
      else if (konfliktRef.current) void laden({ still: true, ersetzen: true });
    });
  }, [laden]);

  /** Änderung anwenden und speichern. Gibt false zurück, wenn gerade ein Konflikt offen ist. */
  const aendern = useCallback(
    (beschreibung: string, fn: Aenderung): boolean => {
      if (!docRef.current || !ansichtRef.current) return false;
      if (konfliktRef.current) return false;
      docRef.current = anwenden(docRef.current, fn);
      zeige(planInAnsicht(ansichtRef.current, docRef.current));
      offenRef.current.push({ fn, beschreibung });
      void abarbeiten();
      return true;
    },
    [abarbeiten, zeige]
  );

  /** Nach 409: eigene Änderungen auf den neuen Stand legen und speichern */
  const erneutAnwenden = useCallback(() => {
    if (!docRef.current || !ansichtRef.current) return;
    let doc = docRef.current;
    for (const o of offenRef.current) doc = anwenden(doc, o.fn);
    docRef.current = doc;
    konfliktRef.current = false;
    zeige(planInAnsicht(ansichtRef.current, doc));
    void abarbeiten();
  }, [abarbeiten, zeige]);

  /** Nach 409 oder Fehler: eigene Änderungen verwerfen, Server-Stand zeigen */
  const verwerfen = useCallback(() => {
    offenRef.current = [];
    konfliktRef.current = false;
    setStand({ art: "ruhe", gespeichertAm: null });
    void laden({ still: true, ersetzen: true });
  }, [laden]);

  /** Nach einem Fehler (nicht 409) nochmal senden */
  const nochmal = useCallback(() => {
    void abarbeiten();
  }, [abarbeiten]);

  const ungespeichert = stand.art !== "ruhe";

  /** Warten, bis alles gespeichert ist. Wirft, wenn ein Konflikt oder Fehler offen ist. */
  const bisGespeichert = useCallback(async () => {
    if (laeuftRef.current) await laeuftRef.current;
    if (konfliktRef.current || offenRef.current.length > 0) throw new Error("Erst die offene Änderung speichern, dann weiter.");
  }, []);

  /**
   * Server-Aktion, die den Plan selbst ändert (z. B. Idee planen): wartet auf offene Speicherungen, gibt die aktuelle
   * Version mit und lädt danach neu. Die Version wird nicht von Hand hochgezählt: kam in der Zwischenzeit eine eigene
   * Änderung dazu, meldet ihr Speichern einen Konflikt, statt den neuen Entwurf still zu überschreiben.
   */
  const planAktion = useCallback(
    async <T,>(fn: (version: number) => Promise<T>): Promise<T> => {
      await bisGespeichert();
      try {
        return await fn(versionRef.current);
      } finally {
        void laden({ still: true });
      }
    },
    [bisGespeichert, laden]
  );

  /** POST …/vorbilder: der Server legt das Vorbild an und erhöht die Version */
  const vorbildMerken = useCallback(
    async (body: { url?: string; wettbewerbsAnzeigeId?: string; notiz?: string; bildId?: string }): Promise<Vorbild> => {
      await bisGespeichert();
      const cid = clientRef.current;
      const res = await fetch(`/api/clients/${cid}/kampagnen-board/vorbilder`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await json<{ vorbild?: Vorbild; version?: number }>(res);
      if (!res.ok || !d.vorbild) throw new Error(d.error || d.message || "Vorbild konnte nicht gemerkt werden.");
      if (cid === clientRef.current && docRef.current && ansichtRef.current) {
        const v = d.vorbild;
        const doc = structuredClone(docRef.current);
        if (!doc.vorbilder.some((x) => x.id === v.id)) doc.vorbilder.unshift(v);
        docRef.current = doc;
        if (typeof d.version === "number") versionRef.current = d.version;
        zeige(planInAnsicht(ansichtRef.current, doc));
        void laden({ still: true });
      }
      return d.vorbild;
    },
    [bisGespeichert, laden, zeige]
  );

  /** POST …/bilder (multipart, Feld „datei“, bis 2 MB) */
  const bildHochladen = useCallback(async (datei: File): Promise<{ bildId: string; url: string }> => {
    if (!datei.type.startsWith("image/")) throw new Error("Nur Bilder (JPG, PNG, WebP).");
    if (datei.size > 2 * 1024 * 1024) throw new Error("Das Bild ist größer als 2 MB. Bitte verkleinern.");
    const form = new FormData();
    form.append("datei", datei);
    const res = await fetch(`/api/clients/${clientRef.current}/kampagnen-board/bilder`, { method: "POST", body: form });
    const d = await json<{ bildId?: string; url?: string }>(res);
    if (!res.ok || !d.bildId || !d.url) throw new Error(d.error || d.message || "Bild konnte nicht hochgeladen werden.");
    return { bildId: d.bildId, url: d.url };
  }, []);

  /**
   * POST …/funnel/screenshot: Handy-Screenshot einer Seite (Zielseite oder Folgeschritt). Dauert bis zu einer Minute,
   * deshalb ohne eigene Zeitgrenze. Danach zeigt die Seite das Bild sofort und lädt still neu.
   */
  const screenshotAufnehmen = useCallback(
    async (url: string): Promise<{ ok: boolean; meldung?: string }> => {
      const cid = clientRef.current;
      setScreenshotLaeuft((s) => ({ ...s, [url]: true }));
      try {
        const res = await fetch(`/api/clients/${cid}/kampagnen-board/funnel/screenshot`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const d = await json<Partial<ScreenshotAntwort>>(res);
        if (!res.ok || !d.url) return { ok: false, meldung: d.error || d.message || `Screenshot fehlgeschlagen (${res.status}).` };
        const a = ansichtRef.current;
        if (cid === clientRef.current && a) {
          const bild = d.url;
          const stand = d.stand ?? new Date().toISOString();
          // Schritte mit eigenem Bild behalten es; nur Schritte ohne bildId zeigen den neuen Screenshot
          const eigeneBilder = new Set((docRef.current?.funnels ?? []).flatMap((f) => f.schritte.filter((x) => x.bildId).map((x) => x.id)));
          zeige({
            ...a,
            funnels: (a.funnels ?? []).map((f) => ({
              ...f,
              ...(f.url === url ? { screenshotUrl: bild, screenshotStand: stand } : {}),
              schritte: f.schritte.map((x) => (x.url === url && !eigeneBilder.has(x.id) ? { ...x, bildUrl: bild } : x)),
            })),
          });
          void laden({ still: true });
        }
        return { ok: true };
      } catch {
        return { ok: false, meldung: "Keine Verbindung. Der Screenshot wurde nicht aufgenommen." };
      } finally {
        setScreenshotLaeuft((s) => {
          const n = { ...s };
          delete n[url];
          return n;
        });
      }
    },
    [laden, zeige]
  );

  /** POST …/konto: Meta-Konto neu lesen, danach die Ansicht neu laden */
  const kontoNeuLesen = useCallback(async (): Promise<{ ok: boolean; meldung: string }> => {
    const cid = clientRef.current;
    setKontoLaeuft(true);
    try {
      const res = await fetch(`/api/clients/${cid}/kampagnen-board/konto`, { method: "POST" });
      const d = await json<{ ok?: boolean; letzterImport?: string | null }>(res);
      await laden({ still: true });
      if (!res.ok || d.ok === false) return { ok: false, meldung: d.error || d.message || "Das Konto konnte nicht gelesen werden." };
      return { ok: true, meldung: "Konto neu gelesen" };
    } catch {
      return { ok: false, meldung: "Keine Verbindung. Das Konto wurde nicht gelesen." };
    } finally {
      setKontoLaeuft(false);
    }
  }, [laden]);

  return {
    ansicht,
    laedt,
    fehler,
    stand,
    ungespeichert,
    kontoLaeuft,
    laden,
    aendern,
    erneutAnwenden,
    verwerfen,
    nochmal,
    planAktion,
    vorbildMerken,
    bildHochladen,
    kontoNeuLesen,
    screenshotLaeuft,
    screenshotAufnehmen,
  };
}

export type KampagnenBoard = ReturnType<typeof useKampagnenBoard>;
