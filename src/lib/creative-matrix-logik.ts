/**
 * CREATIVE-MATRIX · reine Logik ohne Datenbank (Server und Oberfläche).
 */
import type { AuswertungSpalte, Bedeutung, MatrixSpalte } from "@/types/creative-matrix";

type Gespeichert = Record<string, string | number>;

/** Gespeicherte Werte lesbar: Spaltenname → Optionsname | Text | Zahl. Unbekannte Spalten und Options-IDs fallen weg. */
export function lesbar(spalten: MatrixSpalte[], werte: Gespeichert): Record<string, string | number> {
  const aus: Record<string, string | number> = {};
  for (const s of spalten) {
    const w = werte[s.id];
    if (w === undefined) continue;
    if (s.typ === "auswahl") {
      const o = s.optionen?.find((x) => x.id === w);
      if (o) aus[s.name] = o.wert;
    } else aus[s.name] = w;
  }
  return aus;
}

export function bedeutungVon(spalten: MatrixSpalte[], werte: Gespeichert): Bedeutung | null {
  const p = spalten.find((s) => s.rolle === "performance" && s.typ === "auswahl");
  if (!p) return null;
  const o = p.optionen?.find((x) => x.id === werte[p.id]);
  return o?.bedeutung ?? (o ? null : "offen");
}

/** Je Auswahlspalte (außer Performance): Anzahl je Option und wie viele davon Winner, Breakthrough, Loser, offen sind. */
export function werteAus(spalten: MatrixSpalte[], zeilen: { werte: Gespeichert }[]): AuswertungSpalte[] {
  const perf = spalten.find((s) => s.rolle === "performance" && s.typ === "auswahl");
  if (!perf) return [];
  return spalten
    .filter((s) => s.typ === "auswahl" && s.id !== perf.id)
    .map((s) => {
      const optionen = (s.optionen ?? []).map((o) => {
        let anzahl = 0,
          winner = 0,
          breakthrough = 0,
          loser = 0,
          offen = 0;
        for (const z of zeilen) {
          if (z.werte[s.id] !== o.id) continue;
          anzahl++;
          const b = bedeutungVon(spalten, z.werte);
          if (b === "winner") winner++;
          else if (b === "breakthrough") breakthrough++;
          else if (b === "loser") loser++;
          else offen++;
        }
        return { optionId: o.id, wert: o.wert, anzahl, winner, breakthrough, loser, offen };
      });
      return { spalteId: s.id, name: s.name, gruppe: s.gruppe, optionen };
    })
    .filter((a) => a.optionen.some((o) => o.anzahl > 0));
}
