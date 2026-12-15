"use client";

/**
 * KAMPAGNEN-BOARD · gemeinsamer Zustand für alle Teile der Ansicht (Plan, Speichern, Planen an oder aus).
 */

import { createContext, useCallback, useContext, useMemo } from "react";
import { toast } from "sonner";
import type { BoardAnsicht, PlanDokument } from "@/types/kampagnen-board";
import type { Aenderung, KampagnenBoard } from "./use-kampagnen-board";

interface BoardKontextWert {
  board: KampagnenBoard;
  ansicht: BoardAnsicht;
  doc: PlanDokument;
  clientId: string;
  /** Planen-Modus: Knöpfe zum Anlegen, Bearbeiten, Verschieben und Löschen sind sichtbar */
  planen: boolean;
  /** Kontowährung, null wenn unbekannt */
  waehrung: string | null;
  /** Ziel-CPA als Zahl, nur wenn er in Kontowährung vorliegt (sonst kein Vergleich) */
  zielCpaKonto: number | null;
  aendern: (beschreibung: string, fn: Aenderung) => boolean;
  /** Für Dialoge: gibt eine Fehlermeldung zurück, statt zu melden, damit der Dialog mit der Eingabe offen bleibt */
  aendernDialog: (beschreibung: string, fn: Aenderung) => string | void;
}

const Kontext = createContext<BoardKontextWert | null>(null);

export function BoardKontext({ board, ansicht, planen, children }: { board: KampagnenBoard; ansicht: BoardAnsicht; planen: boolean; children: React.ReactNode }) {
  const { aendern: roh } = board;
  const aendern = useCallback(
    (beschreibung: string, fn: Aenderung) => {
      const ok = roh(beschreibung, fn);
      if (!ok) toast.error("Erst den Hinweis oben lösen: der Plan wurde inzwischen geändert.");
      return ok;
    },
    [roh]
  );
  const aendernDialog = useCallback(
    (beschreibung: string, fn: Aenderung): string | void => {
      if (!roh(beschreibung, fn)) return "Der Plan wurde inzwischen geändert. Erst den Hinweis oben auf der Seite lösen, dann nochmal speichern.";
    },
    [roh]
  );
  const waehrung = ansicht.client.waehrung;
  const z = ansicht.kopf.zielCpa;
  const zielCpaKonto = z && z.wert !== null && waehrung && z.waehrung.toUpperCase() === waehrung.toUpperCase() ? z.wert : null;
  const wert = useMemo<BoardKontextWert>(
    () => ({ board, ansicht, doc: ansicht.plan.dokument, clientId: ansicht.client.id, planen, waehrung, zielCpaKonto, aendern, aendernDialog }),
    [board, ansicht, planen, waehrung, zielCpaKonto, aendern, aendernDialog]
  );
  return <Kontext.Provider value={wert}>{children}</Kontext.Provider>;
}

export function useBoard(): BoardKontextWert {
  const k = useContext(Kontext);
  if (!k) throw new Error("useBoard nur innerhalb von <BoardKontext>");
  return k;
}
