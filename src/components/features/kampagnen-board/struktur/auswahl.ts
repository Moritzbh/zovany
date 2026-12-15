/**
 * KAMPAGNEN-BOARD · Struktur: welche Kampagnen, Ad Sets und Anzeigen in welchem Reiter stehen (rein, ohne React).
 *
 * Live: was gerade ausgeliefert wird. Geplant: Entwürfe und geplante Anzeigen, auch leere geplante Ad Sets (dort
 * hinein zieht man Creatives aus der Freigabe). Vergangenheit: alles, was nicht mehr läuft (pausiert oder beendet),
 * auch einzelne Anzeigen aus Kampagnen, die noch laufen.
 */

import type { AdSetAnsicht, BoardStatus, KampagneAnsicht } from "@/types/kampagnen-board";

export type StrukturReiter = "live" | "geplant" | "vergangenheit";

const STATI: Record<StrukturReiter, ReadonlySet<BoardStatus>> = {
  live: new Set(["live"]),
  geplant: new Set(["geplant", "entwurf"]),
  vergangenheit: new Set(["pausiert", "archiviert"]),
};

function adSetBehalten(s: AdSetAnsicht, reiter: StrukturReiter, anzeigen: number): boolean {
  if (anzeigen > 0) return true;
  // Leere geplante Ad Sets bleiben als Ziel für neue Anzeigen
  return reiter === "geplant" && !!s.planId && STATI.geplant.has(s.status);
}

/** Kampagnen auf die Anzeigen eines Reiters zuschneiden; Kampagnen ohne passende Anzeige fallen weg */
export function zuschneiden(kampagnen: KampagneAnsicht[], reiter: StrukturReiter): KampagneAnsicht[] {
  const erlaubt = STATI[reiter];
  const aus: KampagneAnsicht[] = [];
  for (const k of kampagnen) {
    const adsets: AdSetAnsicht[] = [];
    for (const s of k.adsets) {
      const anzeigen = s.anzeigen.filter((a) => erlaubt.has(a.status));
      if (adSetBehalten(s, reiter, anzeigen.length)) adsets.push({ ...s, anzeigen });
    }
    const leerGeplant = reiter === "geplant" && !!k.planId && erlaubt.has(k.status) && !k.adsets.length;
    if (adsets.length || leerGeplant) aus.push({ ...k, adsets });
  }
  return aus;
}

/** Ende einer Kampagne für die Sortierung: Stopp, sonst die jüngste Anzeige, sonst der Start */
export function kampagnenEnde(k: KampagneAnsicht): string {
  const anzeigen = k.adsets.flatMap((s) => s.anzeigen.map((a) => a.meta?.createdTime ?? "")).filter(Boolean).sort();
  return k.meta?.stop ?? k.adsets.map((s) => s.meta?.ende ?? "").filter(Boolean).sort().at(-1) ?? anzeigen.at(-1) ?? k.meta?.start ?? "";
}

/** Vergangenheit: Board-Kampagnen und die volle Struktur beendeter Kampagnen zusammen, je Kampagne einmal, neueste zuerst */
export function vergangenheitListe(kampagnen: KampagneAnsicht[], beendet: KampagneAnsicht[]): KampagneAnsicht[] {
  const jeKey = new Map<string, KampagneAnsicht>();
  for (const k of kampagnen) jeKey.set(k.key, k);
  // Die Whiteboard-Antwort trägt die volle Struktur (auch archivierte Anzeigen ohne Zahlen im Zeitraum)
  for (const k of beendet) jeKey.set(k.key, k);
  return zuschneiden([...jeKey.values()], "vergangenheit").sort((a, b) => kampagnenEnde(b).localeCompare(kampagnenEnde(a)));
}

/** „September 2026“, ohne Datum „ohne Datum“ */
export function monatVon(iso: string): string {
  if (!iso) return "ohne Datum";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return "ohne Datum";
  return d.toLocaleDateString("de-DE", { month: "long", year: "numeric", timeZone: "Europe/Berlin" });
}

export function anzahlAnzeigen(k: KampagneAnsicht): number {
  return k.adsets.reduce((n, s) => n + s.anzeigen.length, 0);
}

/** Art der Zielseite einer Anzeige, für die Beschriftung im Funnel */
export function zielArt(url: string): string {
  try {
    const u = new URL(url);
    const pfad = u.pathname.toLowerCase().replace(/\/+$/, "");
    if (/\/products\/[^/]+$/.test(pfad)) return u.searchParams.get("view") && !/pdp|produkt|product/i.test(u.searchParams.get("view") ?? "") ? "Presale / Editorial" : "Produktseite";
    if (/\/collections\//.test(pfad)) return "Kollektion";
    if (!pfad || /^\/[a-z]{2}(-[a-z]{2})?$/.test(pfad)) return "Startseite";
    return "Presale / Editorial";
  } catch {
    return "Zielseite";
  }
}

/** Plan-Schritte nach dem Kauf (Upsell, Danke-Seite): die erreicht der automatische Durchlauf nie */
export const NACH_DEM_KAUF = /(upsell|post.?purchase|nach dem kauf|danke|thank|bestätigung|confirmation|one.?click)/i;

/** „vor 5 Std.“, „vor 2 Tagen“ */
export function vorZeit(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (min < 60) return min <= 1 ? "gerade eben" : `vor ${min} Min.`;
  const std = Math.round(min / 60);
  if (std < 24) return `vor ${std} Std.`;
  const tage = Math.round(std / 24);
  return tage === 1 ? "vor 1 Tag" : `vor ${tage} Tagen`;
}
