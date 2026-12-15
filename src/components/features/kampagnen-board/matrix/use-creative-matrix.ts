"use client";

/**
 * CREATIVE-MATRIX · Zustand der Seite. Zellen werden sofort gezeigt und einzeln gespeichert (PATCH je Zelle); schlägt
 * das fehl, kommt der alte Wert zurück. Die Auswertung rechnet im Browser mit, damit sie nach jeder Änderung stimmt.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lesbar, werteAus } from "@/lib/creative-matrix-logik";
import type { AusfuellenErgebnis, MatrixAnsicht, MatrixSpalte, ZeileAnsicht } from "@/types/creative-matrix";

/** Stand von „Automatisch ausfüllen“ für die Anzeige (Fortschritt, Ergebnis, fehlender Schlüssel) */
export type AusfuellStand =
  | { art: "ruhe" }
  | { art: "laeuft"; fertig: number; gesamt: number }
  | { art: "fertig"; felder: number; regelFelder: number; kiZeilen: number }
  | { art: "kein_claude"; regelFelder: number; offen: number }
  | { art: "fehler"; meldung: string };

type Zellwert = string | number | null;

async function antwort<T>(r: Response): Promise<T> {
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(j.error || `Fehler ${r.status}`);
  return j;
}

export function useCreativeMatrix(clientId: string) {
  const [ansicht, setAnsicht] = useState<MatrixAnsicht | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const basis = `/api/clients/${clientId}/creative-matrix`;
  const aktuell = useRef<MatrixAnsicht | null>(null);
  aktuell.current = ansicht;

  const laden = useCallback(async () => {
    setLaedt(true);
    try {
      setAnsicht(await antwort<MatrixAnsicht>(await fetch(basis, { cache: "no-store" })));
      setFehler(null);
    } catch (e) {
      setFehler(e instanceof Error ? e.message : "Matrix konnte nicht geladen werden");
    } finally {
      setLaedt(false);
    }
  }, [basis]);

  useEffect(() => {
    void laden();
  }, [laden]);

  const ersetzeZeile = useCallback((z: ZeileAnsicht) => {
    setAnsicht((a) => (a ? { ...a, zeilen: a.zeilen.map((x) => (x.id === z.id ? z : x)) } : a));
  }, []);

  /** Neue Optionen (von anderen oder per API) kommen nur mit einem Neuladen der Spalten; hier reicht die Zeile. */
  const setzeZelle = useCallback(
    async (zeileId: string, spalte: MatrixSpalte, wert: Zellwert): Promise<string | null> => {
      const a = aktuell.current;
      const alt = a?.zeilen.find((z) => z.id === zeileId);
      if (!a || !alt) return "Zeile nicht gefunden";
      const werte = { ...alt.werte };
      if (wert === null || wert === "") delete werte[spalte.id];
      else werte[spalte.id] = wert;
      ersetzeZeile({ ...alt, werte, lesbar: lesbar(a.matrix.spalten, werte) });
      try {
        const r = await antwort<{ zeile: ZeileAnsicht }>(
          await fetch(`${basis}/zeilen/${zeileId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              werte: { [spalte.id]: wert === "" ? null : wert },
            }),
          }),
        );
        ersetzeZeile(r.zeile);
        return null;
      } catch (e) {
        ersetzeZeile(alt);
        return e instanceof Error ? e.message : "Nicht gespeichert";
      }
    },
    [basis, ersetzeZeile],
  );

  const aendereZeile = useCallback(
    async (
      zeileId: string,
      felder: {
        titel?: string | null;
        monat?: string | null;
        kennung?: string | null;
        adId?: string | null;
        notiz?: string | null;
      },
    ): Promise<string | void> => {
      try {
        const r = await antwort<{ zeile: ZeileAnsicht }>(
          await fetch(`${basis}/zeilen/${zeileId}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(felder),
          }),
        );
        ersetzeZeile(r.zeile);
      } catch (e) {
        return e instanceof Error ? e.message : "Nicht gespeichert";
      }
    },
    [basis, ersetzeZeile],
  );

  const legeAn = useCallback(
    async (felder: { titel?: string | null; monat?: string | null; kennung?: string | null; adId?: string | null; notiz?: string | null }): Promise<string | void> => {
      try {
        const r = await antwort<{ zeilen: ZeileAnsicht[] }>(
          await fetch(`${basis}/zeilen`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ zeilen: [felder] }),
          }),
        );
        setAnsicht((a) => (a ? { ...a, zeilen: [...r.zeilen, ...a.zeilen] } : a));
      } catch (e) {
        return e instanceof Error ? e.message : "Nicht angelegt";
      }
    },
    [basis],
  );

  const loesche = useCallback(
    async (zeileId: string): Promise<string | null> => {
      const a = aktuell.current;
      const alt = a?.zeilen;
      setAnsicht((x) => (x ? { ...x, zeilen: x.zeilen.filter((z) => z.id !== zeileId) } : x));
      try {
        await antwort(await fetch(`${basis}/zeilen/${zeileId}`, { method: "DELETE" }));
        return null;
      } catch (e) {
        if (alt) setAnsicht((x) => (x ? { ...x, zeilen: alt } : x));
        return e instanceof Error ? e.message : "Nicht gelöscht";
      }
    },
    [basis],
  );

  const [ausfuellStand, setAusfuellStand] = useState<AusfuellStand>({ art: "ruhe" });

  /**
   * Füllt leere Zellen: Server macht je Anfrage Regeln plus bis zu 24 Zeilen mit Claude; solange etwas offen ist und es
   * vorangeht, wird weiter angefragt. Die Matrix lädt nach jedem Schritt neu, damit man zusehen kann.
   */
  const ausfuellen = useCallback(
    async (opt: { zeilenIds?: string[]; erneut?: boolean } = {}): Promise<AusfuellStand> => {
      let regelFelder = 0;
      let kiZeilen = 0;
      let kiFelder = 0;
      let gesamt = 0;
      let erneut = opt.erneut;
      try {
        for (let runde = 0; runde < 30; runde++) {
          const r = await antwort<AusfuellenErgebnis>(
            await fetch(`${basis}/ausfuellen`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ zeilenIds: opt.zeilenIds, erneut }) }),
          );
          erneut = false; // nur beim ersten Aufruf freigeben
          regelFelder += r.regelFelder;
          kiZeilen += r.kiZeilen;
          kiFelder += r.kiFelder;
          if (!gesamt) gesamt = r.offen + r.kiZeilen;
          await laden();
          if (r.grund === "kein_claude") {
            const st: AusfuellStand = { art: "kein_claude", regelFelder, offen: r.offen };
            setAusfuellStand(st);
            return st;
          }
          if (r.offen === 0 || r.kiZeilen === 0) break;
          setAusfuellStand({ art: "laeuft", fertig: kiZeilen, gesamt });
        }
        const st: AusfuellStand = { art: "fertig", felder: regelFelder + kiFelder, regelFelder, kiZeilen };
        setAusfuellStand(st);
        return st;
      } catch (e) {
        const st: AusfuellStand = { art: "fehler", meldung: e instanceof Error ? e.message : "Ausfüllen fehlgeschlagen" };
        setAusfuellStand(st);
        await laden();
        return st;
      }
    },
    [basis, laden],
  );

  const uebernehmen = useCallback(async (): Promise<{
    ok: boolean;
    meldung: string;
  }> => {
    try {
      const r = await antwort<{ angelegt: number; uebersprungen: number; zeilenIds: string[] }>(
        await fetch(`${basis}/uebernehmen`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        }),
      );
      await laden();
      // Neue Zeilen gleich weiter ausfüllen (Claude, wenn eingerichtet)
      if (r.zeilenIds?.length) {
        setAusfuellStand({ art: "laeuft", fertig: 0, gesamt: r.zeilenIds.length });
        void ausfuellen({ zeilenIds: r.zeilenIds });
      }
      return {
        ok: true,
        meldung: r.angelegt ? `${r.angelegt} ${r.angelegt === 1 ? "Anzeige" : "Anzeigen"} übernommen` : "Keine neuen Anzeigen mit Spend in den letzten 90 Tagen",
      };
    } catch (e) {
      return {
        ok: false,
        meldung: e instanceof Error ? e.message : "Übernehmen fehlgeschlagen",
      };
    }
  }, [basis, laden, ausfuellen]);

  const speichereSpalten = useCallback(
    async (spalten: MatrixSpalte[]): Promise<string | void> => {
      const a = aktuell.current;
      if (!a) return "Noch nicht geladen";
      const r = await fetch(`${basis}/spalten`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ version: a.matrix.version, spalten }),
      });
      if (r.status === 409) {
        await laden();
        return "Jemand hat die Spalten gerade geändert. Die Seite zeigt jetzt den neuen Stand, bitte nochmal anpassen.";
      }
      try {
        await antwort(r);
      } catch (e) {
        return e instanceof Error ? e.message : "Nicht gespeichert";
      }
      await laden();
    },
    [basis, laden],
  );

  const auswertung = useMemo(() => (ansicht ? werteAus(ansicht.matrix.spalten, ansicht.zeilen) : []), [ansicht]);

  return {
    ausfuellen,
    ausfuellStand,
    setAusfuellStand,
    ansicht,
    laedt,
    fehler,
    laden,
    setzeZelle,
    aendereZeile,
    legeAn,
    loesche,
    uebernehmen,
    speichereSpalten,
    auswertung,
  };
}

export type CreativeMatrixZustand = ReturnType<typeof useCreativeMatrix>;
