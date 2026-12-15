/**
 * Namen der Facebook-Seiten (Absender), unter denen Anzeigen laufen.
 *
 * Die Seiten-ID steht je Anzeige im Creative (`object_story_spec.page_id`), der Name nicht. Er kommt einmal je Seite
 * über die Graph-API und bleibt sechs Stunden im Speicher der Instanz. Fehlt der Zugriff oder antwortet Meta nicht,
 * bleibt der Name null und das Board zeigt die ID.
 */

import { getMetaCredentials } from "@/lib/meta-credentials";

const GRAPH = "https://graph.facebook.com/v25.0";
const HALTBAR_MS = 6 * 3_600_000;
const ZEITLIMIT_MS = 4_000;

const merker = new Map<string, { name: string | null; bis: number }>();

export async function seitenNamen(clientId: string, ids: Iterable<string>): Promise<Map<string, string | null>> {
  const jetzt = Date.now();
  const aus = new Map<string, string | null>();
  const fehlen: string[] = [];
  for (const id of new Set(ids)) {
    const m = merker.get(id);
    if (m && m.bis > jetzt) aus.set(id, m.name);
    else fehlen.push(id);
  }
  if (!fehlen.length) return aus;

  const creds = await getMetaCredentials(clientId).catch(() => null);
  if (!creds) {
    for (const id of fehlen) aus.set(id, null);
    return aus;
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ZEITLIMIT_MS);
  try {
    // Höchstens 50 IDs je Abfrage (Graph-Grenze für ?ids=)
    for (let i = 0; i < fehlen.length; i += 50) {
      const teil = fehlen.slice(i, i + 50);
      const res = await fetch(`${GRAPH}/?ids=${teil.map(encodeURIComponent).join(",")}&fields=name`, {
        headers: { Authorization: `Bearer ${creds.accessToken}` },
        cache: "no-store",
        signal: ctrl.signal,
      });
      const d = (await res.json().catch(() => null)) as Record<string, { name?: unknown } | undefined> | null;
      for (const id of teil) {
        const roh = res.ok && d ? d[id]?.name : undefined;
        const name = typeof roh === "string" && roh.trim() ? roh.trim() : null;
        aus.set(id, name);
        // Ohne Namen nur kurz merken, damit ein Fehler nicht sechs Stunden hängen bleibt
        merker.set(id, { name, bis: jetzt + (name ? HALTBAR_MS : 10 * 60_000) });
      }
    }
  } catch {
    for (const id of fehlen) if (!aus.has(id)) aus.set(id, null);
  } finally {
    clearTimeout(t);
  }
  return aus;
}
