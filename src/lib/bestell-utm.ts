/**
 * UTM DER BESTELLUNG — die UTM-Werte, die eine Shopify-Bestellung als Notiz-Attribut trägt.
 *
 * Bei Alpenquell schreibt eine App beim Einstieg die UTM der Anzeige in die Bestellung (_ppuh_utm_source,
 * _ppuh_utm_content …). Damit lässt sich eine Bestellung einer Meta-Anzeige zuordnen, auch wenn weder Venon
 * noch Meta den Kauf zuordnen (Fall vom 15.09.2026: Anzeige AG8-K-01-tom, Meta und Venon ohne Zuordnung).
 * Quelle: Shopify direkt (customAttributes) oder Klaviyos „Placed Order“ ($extra.note_attributes).
 * Übernommen werden ausschließlich die sechs UTM-Werte, keine Kundendaten.
 */

export interface BestellUtm {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  /** bei Meta-Anzeigen die Ad-Set-ID */
  term: string | null;
  /** bei Meta-Anzeigen die Kampagnen-ID */
  id: string | null;
}

type UtmFeld = keyof BestellUtm;

const UTM_KEY = /(?:^|_)utm_(source|medium|campaign|content|term|id)$/i;
const MAX_LAENGE = 200;

/** UTM aus Notiz-Attributen lesen: Shopify customAttributes ({ key, value }) oder Klaviyo note_attributes ({ name, value }). */
export function utmAusAttributen(attrs: unknown): BestellUtm | null {
  if (!Array.isArray(attrs)) return null;
  const utm: BestellUtm = { source: null, medium: null, campaign: null, content: null, term: null, id: null };
  let gefunden = false;
  for (const a of attrs) {
    if (!a || typeof a !== "object") continue;
    const rec = a as Record<string, unknown>;
    const key = typeof rec.key === "string" ? rec.key : typeof rec.name === "string" ? rec.name : "";
    const m = key.trim().match(UTM_KEY);
    if (!m) continue;
    const feld = m[1].toLowerCase() as UtmFeld;
    const wert =
      typeof rec.value === "string" ? rec.value.trim().slice(0, MAX_LAENGE) : typeof rec.value === "number" ? String(rec.value) : "";
    if (!wert || utm[feld]) continue;
    utm[feld] = wert;
    gefunden = true;
  }
  return gefunden ? utm : null;
}

const META_QUELLEN = new Set(["meta", "facebook", "fb", "instagram", "ig"]);
const BEZAHLT = new Set(["paid", "cpc", "ppc", "paid_social", "paidsocial", "paid-social", "ads"]);

/** Kam die Bestellung über eine bezahlte Meta-Anzeige? Quelle Meta, Medium leer oder bezahlt. */
export function istMetaUtm(utm: BestellUtm | null | undefined): boolean {
  if (!utm?.source) return false;
  if (!META_QUELLEN.has(utm.source.trim().toLowerCase())) return false;
  const medium = (utm.medium ?? "").trim().toLowerCase();
  return medium === "" || BEZAHLT.has(medium);
}

export interface MetaAnzeigeZeile {
  ad_id: string;
  ad_name: string;
  adset_id?: string;
}

/**
 * Anzeige zur UTM: zuerst über den Anzeigennamen (utm_content), sonst über die Ad-Set-ID (utm_term),
 * wenn das Ad Set genau eine ausliefernde Anzeige hat. Ohne Treffer zählt die Bestellung in den Summen,
 * aber bei keiner Anzeige, und als Anzeige steht ein fester Text: der rohe UTM-Text wird nie gespeichert.
 */
export function anzeigeZuUtm(utm: BestellUtm, zeilen: MetaAnzeigeZeile[]): { anzeige: string; adId: string | null } {
  const name = utm.content?.trim();
  const term = utm.term?.trim();
  // Gleiche Regel wie utm_anzeige im Python-Original: tragen mehrere Anzeigen den Namen, entscheidet das Ad Set
  let treffer = name ? zeilen.filter((z) => z.ad_name.trim() === name) : [];
  if (treffer.length > 1 && term) {
    const imSet = treffer.filter((z) => z.adset_id === term);
    if (imSet.length > 0) treffer = imSet;
  }
  if (treffer.length === 0 && term) treffer = zeilen.filter((z) => z.adset_id === term);
  if (treffer.length === 1) return { anzeige: treffer[0].ad_name, adId: treffer[0].ad_id };
  return { anzeige: "Meta laut UTM der Bestellung", adId: null };
}

/**
 * Aus einem Klaviyo-Ereignis „Placed Order“ (Shopify-Integration) nur Bestellnummer und UTM lesen.
 * Das Ereignis enthält Name, Adresse, E-Mail, Telefon und IP. Nichts davon verlässt diese Funktion.
 */
export function utmAusKlaviyoEreignis(props: unknown): { nr: string; utm: BestellUtm } | null {
  if (!props || typeof props !== "object") return null;
  const extra = (props as Record<string, unknown>)["$extra"];
  if (!extra || typeof extra !== "object") return null;
  const ex = extra as Record<string, unknown>;
  const roh = typeof ex.name === "string" ? ex.name : ex.order_number != null ? `#${String(ex.order_number)}` : "";
  const nr = roh.trim();
  if (!nr || nr.length > 40) return null;
  const utm = utmAusAttributen(ex.note_attributes);
  return utm ? { nr, utm } : null;
}
