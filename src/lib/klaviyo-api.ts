/**
 * KLAVIYO API — nur lesen. Findet die Metrik „Placed Order“ der Shopify-Integration und holt je Tag die
 * Kauf-Ereignisse. Klaviyo liefert das ganze Ereignis, auch Name, E-Mail, Telefon, Anschrift und IP. Übernommen
 * werden daraus nur Bestellnummer und UTM-Werte (lib/bestell-utm.ts), der Rest wird sofort verworfen.
 * Privater Schlüssel mit genau den Rechten Metriken: Lesen und Events: Lesen.
 */

import { berlinOffset } from "@/lib/shopify-api";
import { utmAusKlaviyoEreignis, type BestellUtm } from "@/lib/bestell-utm";

const BASE = "https://a.klaviyo.com/api";
/** Neueste zuerst. Klaviyo stellt alte Revisionen nach rund zwei Jahren ab; lehnt Klaviyo eine ab, nimmt der Client die nächste. */
const REVISIONEN = ["2025-07-15", "2025-04-15", "2024-10-15"];
const MAX_SEITEN = 25;

export class KlaviyoApiError extends Error {
  constructor(
    message: string,
    public status: number
  ) {
    super(message);
    this.name = "KlaviyoApiError";
  }
}

/** Gelesene Seiten und Ereignisse, fürs Zugriffsprotokoll (auch wenn eine spätere Seite abbricht) */
export interface KlaviyoLesezaehler {
  seiten: number;
  ereignisse: number;
}

function naechsterTag(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** ISO in UTC ohne Millisekunden, so wie Klaviyos Filter es erwartet */
function isoUtc(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "+00:00");
}

/** Nur der Fehlercode aus Klaviyos Antwort, nie deren Freitext */
async function fehlercode(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { errors?: Array<{ code?: unknown }> };
    const code = body.errors?.[0]?.code;
    return typeof code === "string" && /^[a-z_]{1,60}$/.test(code) ? code : "";
  } catch {
    return "";
  }
}

export function createKlaviyoClient(apiKey: string) {
  let revision = 0;

  async function anfrage(pfad: string, attempt = 1): Promise<Response> {
    const url = pfad.startsWith("https://") ? pfad : `${BASE}${pfad}`;
    // Der Schlüssel geht nur an Klaviyo, auch beim Weiterblättern über links.next; Weiterleitungen werden nicht befolgt
    if (!url.startsWith(`${BASE}/`)) throw new KlaviyoApiError("Klaviyo: unerwartete Adresse", 400);
    const res = await fetch(url, {
      headers: { Authorization: `Klaviyo-API-Key ${apiKey}`, revision: REVISIONEN[revision], accept: "application/vnd.api+json" },
      cache: "no-store",
      redirect: "error",
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      const retry = Number(res.headers.get("retry-after")) || 0;
      await new Promise((r) => setTimeout(r, Math.max(retry * 1000, 1500 * attempt)));
      return anfrage(pfad, attempt + 1);
    }
    return res;
  }

  async function get<T>(pfad: string): Promise<T> {
    for (;;) {
      const res = await anfrage(pfad);
      if (res.ok) return (await res.json()) as T;
      const code = await fehlercode(res);
      // Revision abgelehnt oder abgestellt: mit der nächsten versuchen
      if ((res.status === 410 || (res.status === 400 && code.includes("revision"))) && revision < REVISIONEN.length - 1) {
        revision++;
        continue;
      }
      throw new KlaviyoApiError(`Klaviyo-Fehler ${res.status}${code ? ` (${code})` : ""}`, res.status);
    }
  }

  return {
    /** Prüft den Schlüssel und liefert die ID der Metrik „Placed Order“ aus der Shopify-Integration. */
    async placedOrderMetricId(): Promise<string | null> {
      const filter = encodeURIComponent('equals(integration.name,"Shopify")');
      const d = await get<{ data: Array<{ id: string; attributes?: { name?: string } }> }>(
        `/metrics/?filter=${filter}&fields%5Bmetric%5D=name`
      );
      return d.data.find((m) => m.attributes?.name === "Placed Order")?.id ?? null;
    },

    /**
     * Darf der Schlüssel mehr als Metriken und Events lesen? Geprüft über Profile und Listen: beide Abrufe müssen
     * 403 liefern. Abgefragt wird nur ein Datum, keine Kundenangabe, und die Antwort wird nicht gelesen.
     */
    async zuVieleRechte(): Promise<boolean> {
      for (const pfad of ["/profiles/?fields%5Bprofile%5D=created&page%5Bsize%5D=1", "/lists/?fields%5Blist%5D=created"]) {
        const res = await anfrage(pfad);
        if (res.ok) return true;
        if (res.status !== 403) throw new KlaviyoApiError(`Klaviyo-Fehler ${res.status}`, res.status);
      }
      return false;
    },

    /**
     * UTM der Bestellungen eines Tages (Europe/Berlin). Schlüssel ist die Bestellnummer wie bei Venon („#1001“).
     * Das Fenster reicht zwei Stunden vor und sechs Stunden nach dem Tag, gezählt wird ohnehin nur, was
     * Venon als Bestellung dieses Tages führt.
     */
    async bestellUtmFuerTag(day: string, metricId: string, zaehler?: KlaviyoLesezaehler): Promise<Map<string, BestellUtm>> {
      if (!/^[A-Za-z0-9]{3,32}$/.test(metricId)) throw new KlaviyoApiError("Klaviyo: ungültige Metrik-ID", 400);
      const next = naechsterTag(day);
      const start = new Date(`${day}T00:00:00${berlinOffset(day)}`).getTime() - 2 * 3600_000;
      const ende = new Date(`${next}T00:00:00${berlinOffset(next)}`).getTime() + 6 * 3600_000;
      const filter = `and(equals(metric_id,"${metricId}"),greater-or-equal(datetime,${isoUtc(start)}),less-than(datetime,${isoUtc(ende)}))`;
      let pfad: string | null = `/events/?filter=${encodeURIComponent(filter)}&fields%5Bevent%5D=event_properties&page%5Bsize%5D=200`;
      const out = new Map<string, BestellUtm>();
      for (let i = 0; pfad && i < MAX_SEITEN; i++) {
        const d: { data: Array<{ attributes?: { event_properties?: unknown } }>; links?: { next?: string | null } } = await get(pfad);
        if (zaehler) {
          zaehler.seiten += 1;
          zaehler.ereignisse += (d.data || []).length;
        }
        for (const e of d.data || []) {
          const r = utmAusKlaviyoEreignis(e.attributes?.event_properties);
          if (r && !out.has(r.nr)) out.set(r.nr, r.utm);
        }
        const weiter = d.links?.next ?? null;
        pfad = weiter && weiter.startsWith(`${BASE}/`) ? weiter : null;
      }
      return out;
    },
  };
}
