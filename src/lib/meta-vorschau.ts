/**
 * Vorschaubilder aus dem Meta-Import, gemeinsam für Import (`meta-import-service.ts`) und Kampagnen-Board.
 *
 * Meta liefert `creative.thumbnail_url` ohne Angabe in 64 × 64 px. Der Import fordert es seit 26.09.2026 über die
 * Feldexpansion `creative.thumbnail_width(1080).thumbnail_height(1080)` in 1080 px an und kopiert es als
 * `vorschau-<id>.jpg` nach Vercel Blob. Ältere Kopien heißen `thumb-<id>.jpg` und sind meist 64 px.
 */

export const BLOB_HOST = "blob.vercel-storage.com";

/** Kantenlänge, in der der Import das Vorschaubild anfordert */
export const VORSCHAU_KANTE = 1080;

/** Dateiname der Blob-Kopie des großen Vorschaubilds */
export const VORSCHAU_PRAEFIX = "vorschau-";

/** Ist die URL eine Blob-Kopie des großen Vorschaubilds? */
export function istGrosseVorschauKopie(url: string | null | undefined): boolean {
  return !!url && url.includes(BLOB_HOST) && url.includes(`/${VORSCHAU_PRAEFIX}`);
}
