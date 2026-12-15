/**
 * Adressen aus fremden Daten (Anzeigen aus Meta) nur durchlassen, wenn sie ungefährlich sind:
 * Links nur mit https, Medien zusätzlich nur von bekannten Hosts (eigener Blob-Speicher, Metas CDN).
 * Alles andere wird null und erscheint in der Oberfläche als „kein Link“ bzw. „kein Vorschaubild“.
 */

const MEDIEN_HOSTS = [/\.public\.blob\.vercel-storage\.com$/, /(^|\.)fbcdn\.net$/, /(^|\.)facebook\.com$/, /(^|\.)cdninstagram\.com$/];

export function sichereUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function sichereMedienUrl(u: string | null | undefined): string | null {
  const s = sichereUrl(u);
  if (!s) return null;
  const host = new URL(s).hostname;
  return MEDIEN_HOSTS.some((h) => h.test(host)) ? s : null;
}
