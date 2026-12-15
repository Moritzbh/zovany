/**
 * CREATIVE-SCHLÜSSEL
 *
 * Ein Creative ist das Medium, nicht die Anzeige. Dieselbe Datei läuft oft in mehreren Anzeigen, Anzeigengruppen und
 * Kampagnen; für die Frage „funktioniert dieses Creative?“ gehören ihre Zahlen zusammen. Der Schlüssel fasst sie:
 *   v:<videoId>        Einzelvideo
 *   i:<imageHash>      Einzelbild (Meta vergibt je Bildinhalt denselben Hash, auch bei erneutem Hochladen)
 *   k:<hash>           Karussell, Reihenfolge der Karten zählt
 *   d:<hash>           dynamisches Creative (Asset Feed), Menge der Medien ohne Reihenfolge
 *   a:<id>             nichts Auswertbares gefunden, Anzeige bleibt für sich
 *
 * Grenze: Wird dasselbe Video zweimal hochgeladen, vergibt Meta zwei Video-IDs. Das erkennt der Schlüssel nicht.
 */

import { createHash } from "node:crypto";

export interface CreativeSchluesselQuelle {
  adId: string;
  creativeId?: string | null;
  mediaType?: string | null;
  imageHash?: string | null;
  videoId?: string | null;
  /** Karten mit imageHash / videoId (MetaAd.carousel bzw. geparste Karten) */
  carousel?: unknown;
  /** creative.asset_feed_spec */
  assetFeedSpec?: unknown;
}

const kurz = (teile: string[]) => createHash("sha1").update(teile.join("|")).digest("hex").slice(0, 16);

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function liste(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Record<string, unknown>[]) : [];
}

export function creativeSchluessel(q: CreativeSchluesselQuelle): string {
  const karten = liste(q.carousel)
    .map((k) => (str(k.videoId) ? `v:${k.videoId}` : str(k.imageHash) ? `i:${k.imageHash}` : null))
    .filter((x): x is string => x !== null);
  if (q.mediaType === "carousel" && karten.length > 0) return `k:${kurz(karten)}`;

  const afs = q.assetFeedSpec && typeof q.assetFeedSpec === "object" ? (q.assetFeedSpec as Record<string, unknown>) : null;
  if (afs) {
    const medien = [
      ...liste(afs.videos).map((v) => str(v.video_id)).filter(Boolean).map((id) => `v:${id}`),
      ...liste(afs.images).map((i) => str(i.hash)).filter(Boolean).map((h) => `i:${h}`),
    ];
    const menge = [...new Set(medien)].sort();
    if (menge.length === 1) return menge[0];
    if (menge.length > 1) return `d:${kurz(menge)}`;
  }

  if (str(q.videoId)) return `v:${q.videoId}`;
  if (str(q.imageHash)) return `i:${q.imageHash}`;
  return `a:${q.creativeId || q.adId}`;
}
