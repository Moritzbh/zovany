/**
 * ZEITZONE: Tagesgrenzen und Zeitstempel in der Zone des Shops (seit Stufe 2, 03.10.2026).
 *
 * Vorher rechnete der Tagesreport mit Venon fest in Europe/Berlin (`utcNachBerlin`, `heuteBerlin`), siehe Audit
 * P1-4, P2-4, P2-5. Reine Funktionen, keine Abhängigkeiten, getestet unter src/services/__tests__/.
 */

const RUECKFALL_ZONE = "Europe/Berlin";

export function zeitzoneGueltig(zeitzone: string | null | undefined): boolean {
  if (!zeitzone) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zeitzone });
    return true;
  } catch {
    return false;
  }
}

function sicher(zeitzone: string | null | undefined): string {
  return zeitzoneGueltig(zeitzone) ? (zeitzone as string) : RUECKFALL_ZONE;
}

/** Heute als JJJJ-MM-TT in der Zone, Rückfall Europe/Berlin bei unbekannter Zone. */
export function heuteIn(zeitzone: string | null | undefined, jetzt: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: sicher(zeitzone) }).format(jetzt);
}

export function tagVerschieben(tag: string, delta: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Zeitpunkt als "JJJJ-MM-TT HH:MM:SS" in der Zone (sv-SE formatiert genau so). */
export function zeitInZone(d: Date, zeitzone: string | null | undefined): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: sicher(zeitzone), year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(d);
}

/**
 * Venon-Zeitstempel aus /orders (UTC, "JJJJ-MM-TT HH:MM:SS.ffffff") in die Zone des Shops. Nicht lesbare Stempel
 * bleiben unverändert.
 */
export function utcNachZone(ts: string, zeitzone: string | null | undefined): string {
  const d = new Date(`${ts.trim().replace(" ", "T").replace(/\.\d+$/, "")}Z`);
  if (Number.isNaN(d.getTime())) return ts;
  return zeitInZone(d, zeitzone);
}

/** ISO-Zeitpunkt (Shopify createdAt) in die Zone des Shops, gleiche Form wie Venons attribution/orders. */
export function isoNachZone(iso: string, zeitzone: string | null | undefined): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.replace("T", " ").slice(0, 19);
  return zeitInZone(d, zeitzone);
}

/** Der lokale Tag eines Zeitstempels "JJJJ-MM-TT …" */
export function tagVon(ts: string): string {
  return ts.slice(0, 10);
}

/**
 * Offset der Zone zu einem bestimmten Zeitpunkt, z. B. "+02:00". Über den Zeitpunkt selbst, nicht über 12:00 des
 * Tages, damit an einem Umstelltag jede Tagesgrenze ihren eigenen Offset bekommt (Audit P2-4).
 */
export function offsetZu(zeitpunkt: Date, zeitzone: string | null | undefined): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: sicher(zeitzone), timeZoneName: "longOffset" }).formatToParts(zeitpunkt);
  const tz = parts.find((p) => p.type === "timeZoneName")?.value || "GMT";
  if (tz === "GMT") return "+00:00";
  const m = tz.match(/([+-])(\d{1,2}):?(\d{2})?/);
  if (!m) return "+00:00";
  return `${m[1]}${m[2].padStart(2, "0")}:${m[3] ?? "00"}`;
}

function offsetMinuten(offset: string): number {
  const m = offset.match(/([+-])(\d{2}):(\d{2})/);
  if (!m) return 0;
  return (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

/**
 * Lokale Wanduhrzeit ("JJJJ-MM-TT", "HH:MM:SS") in der Zone als UTC-Zeitpunkt. Zwei Näherungen reichen, weil der
 * Offset sich zwischen den beiden Schätzungen höchstens einmal ändert (Umstelltag).
 */
export function lokalNachUtc(tag: string, uhrzeit: string, zeitzone: string | null | undefined): Date {
  let schaetzung = new Date(`${tag}T${uhrzeit}Z`);
  for (let i = 0; i < 2; i++) {
    const off = offsetMinuten(offsetZu(schaetzung, zeitzone));
    schaetzung = new Date(new Date(`${tag}T${uhrzeit}Z`).getTime() - off * 60_000);
  }
  return schaetzung;
}

/** Offset der Zone an einer lokalen Tagesgrenze, z. B. 25.10.2026 Europe/Berlin: 00:00 "+02:00", 23:59:59 "+01:00". */
export function offsetAnTagesgrenze(tag: string, uhrzeit: "00:00:00" | "23:59:59", zeitzone: string | null | undefined): string {
  return offsetZu(lokalNachUtc(tag, uhrzeit, zeitzone), zeitzone);
}
