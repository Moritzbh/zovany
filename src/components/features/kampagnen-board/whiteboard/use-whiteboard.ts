"use client";

/**
 * WHITEBOARD · Zustand und Server-Aufrufe.
 *
 * Die Antwort von GET …/whiteboard kommt über den Board-Hook herein (`aufnehmen`), damit es nur eine Anfrage gibt.
 * Eigene Änderungen (Positionen, Zettel, Bewertungen, Kommentar-Zähler, Freigaben) liegen als Überlagerung darüber,
 * bis eine Antwort eintrifft, deren Anfrage nach dem Speichern gestartet ist. So springt nichts zurück, wenn ein
 * älteres Laden später ankommt.
 *
 * Positionen: gebündelt und entprellt (600 ms nach dem letzten Loslassen) per PUT …/whiteboard/karten. Schreibende
 * Aufrufe auf Karten laufen nacheinander (erst speichern, dann löschen). Fehler bleiben stehen, bis „Erneut
 * speichern“ oder die nächste Bewegung sie erneut sendet.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KampagneAnsicht } from "@/types/kampagnen-board";
import type { BewertungAspekt, BewertungSumme, CreativeKarte, KartePosition, KommentarAnsicht, WhiteboardAnsicht } from "@/types/whiteboard";

/** Noch nicht bestätigt: bleibt, egal was geladen wird */
const OFFEN = Number.POSITIVE_INFINITY;

export type WbSpeicherStand = { art: "ruhe"; am: Date | null } | { art: "wartet" } | { art: "laeuft" } | { art: "fehler"; meldung: string };
export type Stufe = 1 | 2 | 3;
export type Zaehler = { offen: number; gesamt: number };

interface Grund {
  vergangenheit: KampagneAnsicht[];
  bewertungen: WhiteboardAnsicht["bewertungen"];
  freigaben: CreativeKarte[];
  karten: KartePosition[];
  kommentare: WhiteboardAnsicht["kommentare"];
  freigabeLaedtHoch: boolean;
}

type Ueberlagerung<T> = Record<string, { wert: T; am: number }>;

async function json<T>(res: Response): Promise<T & { error?: string; message?: string }> {
  return (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
}

function behalten<T>(u: Ueberlagerung<T>, gestartetAm: number): Ueberlagerung<T> {
  const n: Ueberlagerung<T> = {};
  for (const [k, v] of Object.entries(u)) if (v.am > gestartetAm) n[k] = v;
  return n;
}

function setzen<T>(u: Ueberlagerung<T>, eintraege: [string, T][], am: number): Ueberlagerung<T> {
  const n = { ...u };
  for (const [k, w] of eintraege) n[k] = { wert: w, am };
  return n;
}

const STUFE_NAME = { 1: "schwach", 2: "okay", 3: "stark" } as const;

export const LEERE_BEWERTUNG: BewertungSumme = { schnitt: null, anzahl: 0, verteilung: { stark: 0, okay: 0, schwach: 0 }, eigene: null, eigeneNotiz: null, notizen: [] };

/** Eigene Stimme austauschen und die Summe sofort neu rechnen (bis der Server antwortet) */
export function bewertungTauschen(alt: BewertungSumme | undefined, wert: Stufe | null): BewertungSumme {
  const s = alt ?? LEERE_BEWERTUNG;
  const v = { ...s.verteilung };
  if (s.eigene) v[STUFE_NAME[s.eigene]] = Math.max(0, v[STUFE_NAME[s.eigene]] - 1);
  if (wert) v[STUFE_NAME[wert]] += 1;
  const anzahl = v.stark + v.okay + v.schwach;
  return { ...s, verteilung: v, anzahl, schnitt: anzahl ? (3 * v.stark + 2 * v.okay + v.schwach) / anzahl : null, eigene: wert, eigeneNotiz: wert ? s.eigeneNotiz : null };
}

export function zaehlerAus(liste: KommentarAnsicht[]): Zaehler {
  return { offen: liste.filter((k) => !k.erledigt).length, gesamt: liste.length };
}

export function useWhiteboard(clientId: string) {
  const [grund, setGrund] = useState<Grund | null>(null);
  const [positionen, setPositionen] = useState<Ueberlagerung<KartePosition>>({});
  const [geloescht, setGeloescht] = useState<Ueberlagerung<true>>({});
  const [bewertungenLokal, setBewertungenLokal] = useState<Ueberlagerung<BewertungSumme>>({});
  const [zaehlerLokal, setZaehlerLokal] = useState<Ueberlagerung<Zaehler>>({});
  const [ausgeblendet, setAusgeblendet] = useState<Ueberlagerung<true>>({});
  const [creativeStatus, setCreativeStatus] = useState<Ueberlagerung<string>>({});
  const [stand, setStand] = useState<WbSpeicherStand>({ art: "ruhe", am: null });

  const cid = clientId;
  const offen = useRef(new Map<string, KartePosition>());
  const unterwegs = useRef(new Set<string>());
  const bekannt = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kette = useRef<Promise<void>>(Promise.resolve());
  const bewertungKette = useRef(new Map<string, Promise<unknown>>());
  /** Letzte Ansicht der Fläche, damit der Wechsel Liste, Board an derselben Stelle weitergeht */
  const ansichtRef = useRef<{ x: number; y: number; zoom: number } | null>(null);
  const ansichtMerken = useCallback((v: { x: number; y: number; zoom: number }) => {
    ansichtRef.current = v;
  }, []);
  const gemerkteAnsicht = useCallback(() => ansichtRef.current, []);

  // ─────────────── Laden ───────────────

  const aufnehmen = useCallback((roh: unknown, gestartetAm: number) => {
    const w = roh as Partial<WhiteboardAnsicht>;
    const karten = Array.isArray(w.karten) ? w.karten : [];
    bekannt.current = new Set(karten.map((k) => k.schluessel));
    setGrund({
      vergangenheit: Array.isArray(w.vergangenheit) ? w.vergangenheit : [],
      bewertungen: w.bewertungen ?? {},
      freigaben: Array.isArray(w.freigaben) ? w.freigaben : [],
      karten,
      kommentare: w.kommentare ?? {},
      freigabeLaedtHoch: !!w.freigabeLaedtHoch,
    });
    setPositionen((u) => {
      const n = behalten(u, gestartetAm);
      // Was noch nicht gespeichert ist, bleibt immer
      for (const [k, v] of Object.entries(u)) if (offen.current.has(k) || unterwegs.current.has(k)) n[k] = v;
      return n;
    });
    setGeloescht((u) => behalten(u, gestartetAm));
    setBewertungenLokal((u) => behalten(u, gestartetAm));
    setZaehlerLokal((u) => behalten(u, gestartetAm));
    setAusgeblendet((u) => behalten(u, gestartetAm));
    setCreativeStatus((u) => behalten(u, gestartetAm));
  }, []);

  // ─────────────── Positionen und Zettel ───────────────

  const senden = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (!offen.current.size) return;
    const paket = [...offen.current.values()];
    offen.current.clear();
    for (const k of paket) unterwegs.current.add(k.schluessel);
    setStand({ art: "laeuft" });
    kette.current = kette.current.then(async () => {
      let fehler: string | null = null;
      try {
        const res = await fetch(`/api/clients/${cid}/whiteboard/karten`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ karten: paket }),
        });
        if (!res.ok) {
          const d = await json<object>(res);
          fehler = d.error || d.message || `Speichern fehlgeschlagen (${res.status}).`;
        }
      } catch {
        fehler = "Keine Verbindung.";
      }
      for (const k of paket) unterwegs.current.delete(k.schluessel);
      if (fehler) {
        // Zurück in die Warteschlange, außer es gibt inzwischen einen neueren Stand
        for (const k of paket) if (!offen.current.has(k.schluessel)) offen.current.set(k.schluessel, k);
        setStand({ art: "fehler", meldung: fehler });
        return;
      }
      const jetzt = Date.now();
      for (const k of paket) bekannt.current.add(k.schluessel);
      setPositionen((u) => {
        const n = { ...u };
        for (const k of paket) if (n[k.schluessel]?.wert === k) n[k.schluessel] = { wert: k, am: jetzt };
        return n;
      });
      if (!offen.current.size && !unterwegs.current.size) setStand({ art: "ruhe", am: new Date() });
    });
  }, [cid]);

  /** Positionen oder Zettel-Inhalte merken und entprellt speichern */
  const vormerken = useCallback(
    (liste: KartePosition[]) => {
      if (!liste.length) return;
      setPositionen((u) => setzen(u, liste.map((k) => [k.schluessel, k]), OFFEN));
      for (const k of liste) offen.current.set(k.schluessel, k);
      setStand((s) => (s.art === "fehler" ? s : { art: "wartet" }));
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(senden, 600);
    },
    [senden]
  );

  /** Beim Verlassen (Kundenwechsel, Tab zu) noch Offenes absenden */
  useEffect(() => {
    const warteschlange = offen.current;
    const abschicken = () => {
      if (!warteschlange.size) return;
      const karten = [...warteschlange.values()];
      warteschlange.clear();
      void fetch(`/api/clients/${cid}/whiteboard/karten`, { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ karten }) }).catch(() => {});
    };
    window.addEventListener("pagehide", abschicken);
    return () => {
      window.removeEventListener("pagehide", abschicken);
      abschicken();
    };
  }, [cid]);

  const karten = useMemo(() => {
    const m = new Map<string, KartePosition>();
    for (const k of grund?.karten ?? []) m.set(k.schluessel, k);
    for (const [s, v] of Object.entries(positionen)) m.set(s, v.wert);
    for (const s of Object.keys(geloescht)) m.delete(s);
    return m;
  }, [grund, positionen, geloescht]);

  /** Zettel löschen: noch nie gespeichert heißt nur lokal weg, sonst DELETE nach den laufenden Speicherungen */
  const zettelLoeschen = useCallback(
    async (schluessel: string): Promise<boolean> => {
      offen.current.delete(schluessel);
      setGeloescht((u) => setzen(u, [[schluessel, true]], OFFEN));
      if (!bekannt.current.has(schluessel) && !unterwegs.current.has(schluessel)) {
        setPositionen((u) => {
          const n = { ...u };
          delete n[schluessel];
          return n;
        });
        return true;
      }
      let ok = false;
      kette.current = kette.current.then(async () => {
        try {
          const res = await fetch(`/api/clients/${cid}/whiteboard/karten/${encodeURIComponent(schluessel)}`, { method: "DELETE" });
          ok = res.ok || res.status === 404;
        } catch {
          ok = false;
        }
      });
      await kette.current;
      if (ok) {
        const jetzt = Date.now();
        setGeloescht((u) => setzen(u, [[schluessel, true]], jetzt));
        setPositionen((u) => {
          const n = { ...u };
          delete n[schluessel];
          return n;
        });
      } else {
        setGeloescht((u) => {
          const n = { ...u };
          delete n[schluessel];
          return n;
        });
      }
      return ok;
    },
    [cid]
  );

  // ─────────────── Bewertungen ───────────────

  const bewertung = useCallback(
    (schluessel: string, aspekt: BewertungAspekt): BewertungSumme | undefined => {
      const lokal = bewertungenLokal[`${schluessel}|${aspekt}`];
      return lokal ? lokal.wert : grund?.bewertungen[schluessel]?.[aspekt];
    },
    [bewertungenLokal, grund]
  );

  /** Eigene Bewertung setzen (null löscht). Pro Anzeige und Aspekt nacheinander, damit die letzte Wahl gilt. */
  const bewerten = useCallback(
    async (schluessel: string, aspekt: BewertungAspekt, wert: Stufe | null, notiz?: string): Promise<boolean> => {
      const id = `${schluessel}|${aspekt}`;
      const alt = bewertung(schluessel, aspekt);
      const vorher = alt ?? LEERE_BEWERTUNG;
      const neu = notiz === undefined ? bewertungTauschen(vorher, wert) : { ...bewertungTauschen(vorher, wert), eigeneNotiz: notiz || null };
      setBewertungenLokal((u) => setzen(u, [[id, neu]], OFFEN));
      const vorige = bewertungKette.current.get(id) ?? Promise.resolve();
      const lauf = vorige.then(async () => {
        try {
          const res = await fetch(`/api/clients/${cid}/whiteboard/bewertungen`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ schluessel, aspekt, wert, ...(notiz !== undefined ? { notiz } : {}) }),
          });
          const d = await json<{ bewertung?: BewertungSumme }>(res);
          if (!res.ok || !d.bewertung) throw new Error(d.error || d.message || "Bewertung nicht gespeichert.");
          const b = d.bewertung;
          setBewertungenLokal((u) => (u[id]?.wert === neu ? setzen(u, [[id, b]], Date.now()) : u));
          return true;
        } catch {
          setBewertungenLokal((u) => (u[id]?.wert === neu ? setzen(u, [[id, vorher]], Date.now()) : u));
          return false;
        }
      });
      bewertungKette.current.set(id, lauf);
      return lauf;
    },
    [bewertung, cid]
  );

  // ─────────────── Kommentare ───────────────

  const zaehler = useCallback(
    (schluessel: string): Zaehler => zaehlerLokal[schluessel]?.wert ?? grund?.kommentare[schluessel] ?? { offen: 0, gesamt: 0 },
    [zaehlerLokal, grund]
  );

  const zaehlerSetzen = useCallback((schluessel: string, liste: KommentarAnsicht[]) => {
    setZaehlerLokal((u) => setzen(u, [[schluessel, zaehlerAus(liste)]], Date.now()));
  }, []);

  const kommentareLaden = useCallback(
    async (schluessel: string): Promise<KommentarAnsicht[]> => {
      const res = await fetch(`/api/clients/${cid}/whiteboard/kommentare?schluessel=${encodeURIComponent(schluessel)}`);
      const d = await json<{ kommentare?: KommentarAnsicht[] }>(res);
      if (!res.ok || !Array.isArray(d.kommentare)) throw new Error(d.error || d.message || "Kommentare konnten nicht geladen werden.");
      return d.kommentare;
    },
    [cid]
  );

  const kommentarSchreiben = useCallback(
    async (schluessel: string, text: string): Promise<KommentarAnsicht> => {
      const res = await fetch(`/api/clients/${cid}/whiteboard/kommentare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ schluessel, text }),
      });
      const d = await json<{ kommentar?: KommentarAnsicht }>(res);
      if (!res.ok || !d.kommentar) throw new Error(d.error || d.message || "Kommentar nicht gespeichert.");
      return d.kommentar;
    },
    [cid]
  );

  const kommentarAendern = useCallback(
    async (k: KommentarAnsicht, patch: { erledigt?: boolean; text?: string }): Promise<KommentarAnsicht> => {
      const res = await fetch(`/api/clients/${cid}/whiteboard/kommentare/${encodeURIComponent(k.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const d = await json<{ kommentar?: KommentarAnsicht }>(res);
      if (!res.ok) throw new Error(d.error || d.message || "Kommentar nicht geändert.");
      return d.kommentar ?? { ...k, ...patch };
    },
    [cid]
  );

  const kommentarLoeschen = useCallback(
    async (k: KommentarAnsicht): Promise<void> => {
      const res = await fetch(`/api/clients/${cid}/whiteboard/kommentare/${encodeURIComponent(k.id)}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) {
        const d = await json<object>(res);
        throw new Error(d.error || d.message || "Kommentar nicht gelöscht.");
      }
    },
    [cid]
  );

  // ─────────────── Freigaben ───────────────

  const freigaben = useMemo(() => {
    const liste = (grund?.freigaben ?? []).filter((c) => !ausgeblendet[c.id]);
    return liste.map((c) => (creativeStatus[c.id] ? { ...c, approvalStatus: creativeStatus[c.id].wert } : c));
  }, [grund, ausgeblendet, creativeStatus]);

  /** Ein oder mehrere Creatives freigeben. Einzeln über die bestehende Route, mehrere über die Sammelfreigabe. */
  const freigeben = useCallback(
    async (ids: string[]): Promise<{ ok: string[]; fehler: { id: string; fehler: string }[] }> => {
      let ergebnisse: { id: string; ok: boolean; fehler?: string }[] = [];
      try {
        if (ids.length === 1) {
          const res = await fetch(`/api/creatives/${encodeURIComponent(ids[0])}/approve`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
          const d = await json<{ success?: boolean }>(res);
          const fehler = res.status === 404 ? "Creative nicht gefunden oder nicht in deiner Agentur." : d.error || d.message || `Freigabe fehlgeschlagen (${res.status}).`;
          ergebnisse = [{ id: ids[0], ok: res.ok, fehler: res.ok ? undefined : fehler }];
        } else {
          const res = await fetch(`/api/clients/${cid}/whiteboard/freigaben`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ creativeIds: ids }),
          });
          const d = await json<{ ergebnisse?: { id: string; ok: boolean; fehler?: string }[] }>(res);
          if (!res.ok || !Array.isArray(d.ergebnisse)) throw new Error(d.error || d.message || `Freigabe fehlgeschlagen (${res.status}).`);
          ergebnisse = d.ergebnisse;
        }
      } catch (e) {
        const meldung = e instanceof Error ? e.message : "Keine Verbindung.";
        ergebnisse = ids.map((id) => ({ id, ok: false, fehler: meldung }));
      }
      const ok = ergebnisse.filter((e) => e.ok).map((e) => e.id);
      // Freigegebene bleiben bis zum Upload im Bereich, nur in der zweiten Gruppe
      if (ok.length) setCreativeStatus((u) => setzen(u, ok.map((id) => [id, "approved"]), Date.now()));
      return { ok, fehler: ergebnisse.filter((e) => !e.ok).map((e) => ({ id: e.id, fehler: e.fehler || "Freigabe fehlgeschlagen." })) };
    },
    [cid]
  );

  /** Freigegebenes Creative pausiert zu Meta hochladen. Bei Videos dauert das bis zu drei Minuten, deshalb ohne eigene Zeitgrenze. */
  const hochladen = useCallback(async (id: string): Promise<{ ok: boolean; fehler?: string }> => {
    try {
      const res = await fetch(`/api/creatives/${encodeURIComponent(id)}/deploy-to-meta`, { method: "POST" });
      const d = await json<{ success?: boolean }>(res);
      if (!res.ok) return { ok: false, fehler: res.status === 404 ? "Creative nicht gefunden oder nicht in deiner Agentur." : d.error || d.message || `Upload fehlgeschlagen (${res.status}).` };
      setAusgeblendet((u) => setzen(u, [[id, true]], Date.now()));
      return { ok: true };
    } catch {
      return { ok: false, fehler: "Keine Verbindung. Bitte im Werbekonto nachsehen, ob die Anzeige schon angelegt ist, bevor du es nochmal versuchst." };
    }
  }, []);

  /** Änderung anfragen: Kommentar ans Creative (bestehende Route) und derselbe Text in den Faden der Karte */
  const aenderungAnfragen = useCallback(
    async (id: string, text: string): Promise<void> => {
      const res = await fetch(`/api/creatives/${encodeURIComponent(id)}/request-changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment: text }),
      });
      const d = await json<object>(res);
      if (!res.ok) throw new Error(d.error || d.message || "Änderung nicht angefragt.");
      setCreativeStatus((u) => setzen(u, [[id, "changes_requested"]], Date.now()));
      try {
        await kommentarSchreiben(`creative:${id}`, `Änderung angefragt: ${text}`);
        const z = zaehlerLokal[`creative:${id}`]?.wert ?? grund?.kommentare[`creative:${id}`] ?? { offen: 0, gesamt: 0 };
        setZaehlerLokal((u) => setzen(u, [[`creative:${id}`, { offen: z.offen + 1, gesamt: z.gesamt + 1 }]], Date.now()));
      } catch {
        // Die Anfrage selbst ist gespeichert; der Faden ist nur die Kopie auf dem Board
      }
    },
    [grund, kommentarSchreiben, zaehlerLokal]
  );

  return {
    geladen: !!grund,
    vergangenheit: grund?.vergangenheit ?? [],
    freigaben,
    freigabeLaedtHoch: grund?.freigabeLaedtHoch ?? false,
    karten,
    stand,
    ansichtMerken,
    gemerkteAnsicht,
    aufnehmen,
    vormerken,
    erneutSpeichern: senden,
    zettelLoeschen,
    bewertung,
    bewerten,
    zaehler,
    zaehlerSetzen,
    kommentareLaden,
    kommentarSchreiben,
    kommentarAendern,
    kommentarLoeschen,
    freigeben,
    hochladen,
    aenderungAnfragen,
  };
}

export type WhiteboardZustand = ReturnType<typeof useWhiteboard>;
