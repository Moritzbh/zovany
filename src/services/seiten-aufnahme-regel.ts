/**
 * SEITEN-AUFNAHME · wann Screenshot und Seitenkarte einer Zielseite neu aufgenommen werden (rein, getestet).
 */
import { AUFNAHME_FRISCH_TAGE } from "@/types/seiten-analyse";

/** Ist die Aufnahme fällig? Zeiten als ISO, null = fehlt. */
export function aufnahmeFaellig(e: { screenshot: string | null; seitenkarte: string | null; letzteAenderung: string | null; jetzt?: number; frischTage?: number }): boolean {
  if (!e.screenshot || !e.seitenkarte) return true;
  const jetzt = e.jetzt ?? Date.now();
  const grenze = jetzt - (e.frischTage ?? AUFNAHME_FRISCH_TAGE) * 86_400_000;
  const bild = Date.parse(e.screenshot);
  const karte = Date.parse(e.seitenkarte);
  if (!Number.isFinite(bild) || !Number.isFinite(karte)) return true;
  if (bild < grenze || karte < grenze) return true;
  const aenderung = e.letzteAenderung ? Date.parse(e.letzteAenderung) : NaN;
  return Number.isFinite(aenderung) && (bild < aenderung || karte < aenderung);
}

