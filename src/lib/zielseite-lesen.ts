/**
 * Zielseite einer Anzeige als Text lesen (Titel, Beschreibung, Überschriften, Anfang des Inhalts), damit der Angle
 * nicht nur aus der Anzeige, sondern aus dem ganzen Funnel gelesen wird. Nur öffentliche https-Seiten, kein eigenes
 * Netz, keine IP-Adressen, höchstens 1,5 MB und 8 Sekunden. Liefert null, wenn die Seite nicht lesbar ist.
 */
import * as cheerio from "cheerio";
import { istPrivaterHost } from "@/services/funnel-screenshot-service";

export interface ZielseiteText {
  url: string;
  titel: string | null;
  beschreibung: string | null;
  ueberschriften: string[];
  /** Anfang des sichtbaren Textes, gekürzt */
  text: string;
}

const MAX_BYTES = 1_500_000;
const sauber = (s: string) => s.replace(/\s+/g, " ").trim();

export function zielseiteErlaubt(url: string): URL | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
    const host = u.hostname.toLowerCase();
    if (istPrivaterHost(host) || /^[\d.]+$/.test(host) || host.includes(":")) return null;
    u.hash = "";
    return u;
  } catch {
    return null;
  }
}

/** Adresse ohne utm_… und fbclid, andere Parameter (z. B. view=vorsorge) bleiben, weil sie die Seite bestimmen. */
function ohneTracking(u: URL): string {
  const p = new URLSearchParams(u.search);
  for (const k of [...p.keys()]) if (/^utm_|^fbclid$|^gclid$/i.test(k)) p.delete(k);
  const q = p.toString();
  return `${u.origin}${u.pathname}${q ? `?${q}` : ""}`;
}

/** `maxZeichen` begrenzt den sichtbaren Text (Standard 1800, die Kongruenz-Prüfung liest mehr). */
export async function leseZielseite(url: string, maxZeichen = 1800): Promise<ZielseiteText | null> {
  const u = zielseiteErlaubt(url);
  if (!u) return null;
  try {
    // Weiterleitungen von Hand, damit jedes Ziel geprüft wird
    let ziel = u;
    let res: Response | null = null;
    for (let i = 0; i < 4; i++) {
      res = await fetch(ziel, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (compatible; ZovanyBot/1.0)", accept: "text/html" } });
      if (res.status < 300 || res.status >= 400) break;
      const weiter = res.headers.get("location");
      const n = weiter ? zielseiteErlaubt(new URL(weiter, ziel).toString()) : null;
      if (!n) return null;
      ziel = n;
    }
    if (!res || !res.ok || !(res.headers.get("content-type") ?? "").includes("text/html")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_BYTES) return null;
    const $ = cheerio.load(buf.toString("utf8"));
    // Technik, Navigation und alles, was ein Besucher nicht als Inhalt sieht (Warenkorb-Schublade, Dialoge, Texte nur für Screenreader)
    $(
      "script, style, noscript, svg, nav, footer, header, form, iframe, template, dialog, [role=dialog], [hidden], cart-drawer, cart-notification, cart-items, predictive-search, modal-opener, .visually-hidden, .sr-only, .skip-to-content-link, [class*=cart-drawer], [class*=drawer], [id*=cart], [class*=cookie], [id*=cookie]",
    ).remove();
    const ueberschriften: string[] = [];
    $("h1, h2").each((_, el) => {
      const t = sauber($(el).text());
      if (t && t.length <= 160 && !/warenkorb|cookie/i.test(t) && !ueberschriften.includes(t) && ueberschriften.length < 14) ueberschriften.push(t);
    });
    const haupt = $("main").length ? $("main") : $("body");
    return {
      url: ohneTracking(ziel),
      titel: sauber($("title").first().text()) || null,
      beschreibung: sauber($('meta[name="description"]').attr("content") ?? $('meta[property="og:description"]').attr("content") ?? "") || null,
      ueberschriften,
      text: sauber(haupt.text()).slice(0, maxZeichen),
    };
  } catch {
    return null;
  }
}
