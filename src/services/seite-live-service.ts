/**
 * SEITE LIVE · die echte Seite frisch vom Shop, bereinigt und ohne Skripte, dazu ihr Fingerabdruck und ihre Versionen.
 *
 * Warum so: Shopify sendet `x-frame-options: DENY` und `frame-ancestors 'none'`, ein iframe direkt auf den Shop geht
 * nicht. Zovany holt das HTML deshalb selbst (bei jedem Aufruf frisch), nimmt alles heraus, was etwas ausführt oder
 * zählt, und liefert es unter eigener Adresse aus. Eingebettet wird es in `<iframe sandbox="allow-same-origin">` ohne
 * allow-scripts: kein Skript läuft, kein Pixel, kein PostHog, kein Besuch wird gezählt, aber die Seite darüber darf
 * das Dokument lesen und die Abschnitte messen.
 *
 * Bereinigung (`bereinigeHtml`, rein, getestet): `script`, `iframe`, `object`, `embed`, Vorladen von Skripten,
 * `meta http-equiv=refresh`, Ereignis-Attribute (on…), `javascript:`-Links, Tracking-Bilder und Tracking in
 * `noscript` fallen weg. Formulare behalten ihr Ziel nur als totes Kennzeichen (`about:blank#/cart/add`), damit der
 * Kaufblock erkennbar bleibt. `<base href>` zeigt auf die Seite im Shop, damit CSS, Bilder und Schriften von dort
 * laden. Links öffnen in einem neuen Tab. Ohne JavaScript sichtbar gemacht: `data-src` wird `src`, Stylesheets mit
 * `media="print"` und onload-Umschaltung gelten sofort, Einblend-Animationen stehen auf sichtbar, Cookie-Banner sind
 * ausgeblendet. Höhen in `vh` im Dokument selbst werden auf die Fensterhöhe des Geräts umgerechnet, weil das iframe so
 * hoch ist wie die ganze Seite.
 *
 * Fingerabdruck (`fingerabdruckAus`): Hash über Reihenfolge, Überschriften, Text, Bild-Dateinamen und Preise der
 * Abschnitte. Werte, die bei jedem Abruf wechseln (Tokens, Zeitstempel, Warenkorb-IDs, `?v=`), stehen nicht im Text
 * bzw. werden vorher entfernt. Ändert sich der Fingerabdruck, entsteht eine neue Version mit einer kurzen Liste, was
 * sich geändert hat. Gespeichert ohne neue Tabelle als `BoardBild` (mime application/json, Name
 * `seitenversion:<Schlüssel>:<Zeit>`).
 */
import { createHash } from "node:crypto";
import * as cheerio from "cheerio";
import { prisma } from "@/lib/prisma";
import { abschnittArt } from "@/lib/seite-lesen";
import { BoardFehler } from "@/services/kampagnen-board-service";
import { anfrageGesperrt, erlaubteZielseiten, istPrivaterHost, pruefeScreenshotUrl } from "@/services/funnel-screenshot-service";
import { heuteIn } from "@/services/tagesreport-service";
import { ABSCHNITT_ART_LABEL, ANSICHT_FENSTER, MAX_SEITENVERSIONEN, type AbschnittArt, type HeatmapGeraet, type LiveStand, type SeitenVersion, type VersionsAbschnitt } from "@/types/seiten-analyse";

export const LIVE_MAX_BYTES = 4 * 1024 * 1024;
export const LIVE_ZEITLIMIT_MS = 12_000;
/** Höchstens so viele Versionen bleiben je Seite gespeichert */
const VERSIONEN_BEHALTEN = 40;

const UA: Record<HeatmapGeraet, string> = {
  handy: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  desktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
};

/** Cookie-Banner bekannter Anbieter, nur ausgeblendet */
const COOKIE_BANNER = [
  "#onetrust-banner-sdk", "#onetrust-consent-sdk", "#CybotCookiebotDialog", "#CybotCookiebotDialogBodyUnderlay", "#usercentrics-root", "#usercentrics-cmp-ui",
  ".cc-window", ".cc-banner", "#cookie-law-info-bar", ".cky-consent-container", ".cky-overlay", "#shopify-pc__banner", "#shopify-pc__prefs",
  ".shopify-pc__banner__dialog", "#axeptio_overlay", "#didomi-host", ".klaro", "#cmpbox", "#cmpbox2", ".iubenda-cs-container", "#iubenda-cs-banner",
  "#truste-consent-track", ".osano-cm-window", "#gdpr-cookie-message", "#cookie-banner", "#cookie-notice", "#cookie-consent", "[data-cookie-banner]",
];

/** Eingefügtes Stylesheet: was sonst ein Skript sichtbar schaltet, steht hier auf sichtbar */
const LIVE_STIL = [
  "html{scroll-behavior:auto !important}",
  ".scroll-trigger,.scroll-trigger--offscreen,[class*='animate--'],[data-aos],[data-animate],.js-reveal,.reveal-on-scroll{opacity:1 !important;transform:none !important;animation:none !important;transition:none !important;visibility:visible !important}",
  "*,*::before,*::after{animation-play-state:paused !important}",
  `${COOKIE_BANNER.join(",")}{display:none !important;visibility:hidden !important}`,
].join("\n");

const sauber = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();
const kurzHash = (s: string): string => createHash("sha256").update(s).digest("hex").slice(0, 16);

// ─────────────────────────────── Bereinigung (rein, getestet) ───────────────────────────────

export interface Bereinigt {
  html: string;
  entfernt: LiveStand["entfernt"];
  struktur: VersionsAbschnitt[];
  fingerabdruck: string;
}

function absolut(wert: string | undefined, basis: string): string | null {
  if (!wert) return null;
  const w = wert.trim();
  if (!w || w.startsWith("data:") || w.startsWith("blob:") || w.startsWith("#") || w.startsWith("about:")) return null;
  try {
    return new URL(w, basis).toString();
  } catch {
    return null;
  }
}

/** Höhen in vh (auch svh, dvh, lvh) auf die Fensterhöhe des Geräts umrechnen: das iframe ist so hoch wie die Seite */
export function ohneVh(css: string, fensterHoehe: number): string {
  return css.replace(/(-?\d*\.?\d+)(?:s|d|l)?vh\b/gi, (_, zahl: string) => `${Math.round(Number(zahl) * fensterHoehe) / 100}px`);
}

/** Dateiname eines Bilds ohne Pfad, Query und Größen-Anhang von Shopify (`bild_800x.jpg` wird `bild.jpg`) */
export function bildDatei(url: string | undefined | null): string | null {
  if (!url) return null;
  const erste = url.split(",")[0].trim().split(/\s+/)[0];
  if (!erste || erste.startsWith("data:")) return null;
  const ohne = erste.split("#")[0].split("?")[0];
  const name = ohne.slice(ohne.lastIndexOf("/") + 1);
  if (!name) return null;
  return name.replace(/_(\d+x\d*|\d*x\d+|pico|icon|thumb|small|compact|medium|large|grande|master)(@\dx)?(?=\.[a-z0-9]+$)/i, "").slice(0, 120);
}

/** `shopify-section-template--25688883659131__faq` wird `faq`: die Nummer der Vorlage wechselt mit jedem Theme-Stand */
export function abschnittSchluessel(id: string | undefined | null): string | null {
  const s = (id ?? "").trim();
  if (!s) return null;
  return s.replace(/^shopify-section-/, "").replace(/^(template|sections)--\d+__/, "").replace(/-?\d{6,}/g, "").slice(0, 80) || null;
}

/** Text ohne Werte, die bei jedem Abruf wechseln: lange Zeichenketten aus Ziffern und Hex, Zeitstempel, Uhrzeiten eines Countdowns */
export function festerText(text: string): string {
  return sauber(text)
    .replace(/\b[0-9a-f]{24,}\b/gi, "")
    .replace(/\b\d{10,}\b/g, "")
    .replace(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[^\s]*/g, "")
    .replace(/\b\d{1,2}:\d{2}:\d{2}\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const PREIS = /(?:(?:€|\$|CHF)\s?\d[\d.,]*)|(?:\d[\d.,]*\s?(?:€|EUR|USD|CHF))/g;

/** Struktur der Seite für Fingerabdruck und Vergleich, aus dem bereinigten Dokument */
export function strukturAus($: cheerio.CheerioAPI): VersionsAbschnitt[] {
  let wurzeln = $("[id^='shopify-section']").toArray().filter((el) => $(el).parents("[id^='shopify-section']").length === 0);
  if (wurzeln.length < 3) {
    const main = $("main").first();
    const kinder = (main.length ? main.children() : $("body").children()).toArray().filter((el) => !/^(script|style|link|template|noscript)$/i.test(el.tagName ?? ""));
    const sektionen = $("section").toArray().filter((el) => $(el).parents("section").length === 0);
    wurzeln = sektionen.length >= 3 && sektionen.length > kinder.length ? sektionen : kinder.length ? kinder : wurzeln;
  }
  const gezaehlt = new Map<string, number>();
  const out: VersionsAbschnitt[] = [];
  for (const el of wurzeln) {
    const e = $(el);
    const klon = e.clone();
    klon.find("style, template, svg, [hidden], .visually-hidden, .sr-only, input[type='hidden'], cart-drawer, cart-notification, predictive-search, [id*='cart-drawer'], [class*='cart-drawer']").remove();
    const text = festerText(klon.text());
    const bilder: string[] = [];
    e.find("img, video, source").each((_, b) => {
      const d = bildDatei($(b).attr("src") ?? $(b).attr("srcset") ?? $(b).attr("poster"));
      if (d && !bilder.includes(d) && bilder.length < 40) bilder.push(d);
    });
    if (!text && !bilder.length) continue;
    const ueberschriften = klon
      .find("h1, h2, h3")
      .toArray()
      .map((h) => sauber($(h).text()).slice(0, 120))
      .filter(Boolean)
      .slice(0, 30);
    const klassen = sauber(`${e.attr("class") ?? ""} ${e.attr("id") ?? ""} ${e.children().toArray().slice(0, 8).map((k) => `${$(k).attr("class") ?? ""} ${$(k).attr("id") ?? ""} ${k.tagName ?? ""}`).join(" ")}`).toLowerCase();
    const kaufFormular = e.find("form[action*='/cart/add']").length > 0;
    const kaufLink = e.find("a[href]").toArray().some((a) => /\/cart\/\d+:\d+|\/checkouts?\//.test($(a).attr("href") ?? ""));
    const art: AbschnittArt = abschnittArt({
      klassen,
      ueberschrift: ueberschriften[0] ?? null,
      textLaenge: text.length,
      bilder: bilder.length,
      videos: e.find("video").length,
      kaufFormular,
      kaufLink,
      preis: PREIS.test(text),
      details: e.find("details").length,
      sterne: e.find("[class*='star'], [class*='rating'], [class*='stern']").length + (text.match(/★/g) ?? []).length,
      bewertungsWidget: e.find("[class*='review'], [id*='review'], [class*='jdgm'], [class*='loox'], [class*='trustpilot'], [class*='bewertung'], [class*='testimonial']").length > 0 || /review|jdgm|loox|trustpilot|bewertung|testimonial/.test(klassen),
      galerie: e.find("media-gallery, [data-ha-gal], [data-galerie], .product__media-list").length > 0,
      tabellen: e.find("table").length,
      formularFelder: e.find("form input[type='email'], form textarea").toArray().filter((f) => $(f).closest("form[action*='/cart']").length === 0).length,
      produktKarten: e.find("[class*='product-card'], [class*='card-product'], .card--product").length,
      imKopf: el.tagName === "header" || e.find("> header, > * > header").length > 0 || /header|announcement/.test((e.attr("id") ?? "").toLowerCase()),
      imFuss: el.tagName === "footer" || e.find("> footer, > * > footer").length > 0 || /footer/.test((e.attr("id") ?? "").toLowerCase()),
    });
    PREIS.lastIndex = 0;
    const basis = abschnittSchluessel(e.attr("id")) ?? art;
    const n = (gezaehlt.get(basis) ?? 0) + 1;
    gezaehlt.set(basis, n);
    out.push({
      schluessel: n > 1 ? `${basis}#${n}` : basis,
      art,
      ueberschrift: ueberschriften[0] ?? null,
      ueberschriften,
      kauf: kaufFormular || kaufLink,
      text: kurzHash(text),
      bilder,
      preise: [...new Set(text.match(PREIS) ?? [])].map((p) => sauber(p)).slice(0, 12),
    });
  }
  return out;
}

/** Hash über die Struktur: gleiche Seite zweimal gelesen ergibt denselben Wert */
export function fingerabdruckAus(struktur: VersionsAbschnitt[]): string {
  return kurzHash(JSON.stringify(struktur.map((a) => [a.schluessel, a.art, a.ueberschriften, a.text, a.bilder, a.preise, a.kauf])));
}

/**
 * HTML des Shops bereinigen. `seitenUrl` ist die Adresse der Seite im Shop (für `<base>`), `geraet` bestimmt die
 * Fensterhöhe für die Umrechnung von vh.
 */
export function bereinigeHtml(html: string, seitenUrl: string, geraet: HeatmapGeraet = "handy"): Bereinigt {
  // Skripte gelten als aus: so liest der Parser `noscript` als Elemente, wie der Browser im iframe ohne Skripte
  const $ = cheerio.load(html, { scriptingEnabled: false });
  const entfernt: Bereinigt["entfernt"] = { skripte: 0, iframes: 0, ereignisAttribute: 0, formulare: 0, tracking: 0 };
  const fenster = ANSICHT_FENSTER[geraet];
  const gesperrt = (wert: string | undefined): boolean => {
    const u = absolut(wert, seitenUrl);
    return !!u && anfrageGesperrt(u);
  };

  entfernt.skripte += $("script").length;
  $("script").remove();
  const vorladen = $("link[rel='preload'][as='script'], link[rel='modulepreload'], link[rel='prefetch'], link[rel='prerender'], link[rel='preconnect'], link[rel='dns-prefetch'], link[as='fetch'], link[rel='manifest']");
  entfernt.skripte += vorladen.length;
  vorladen.remove();
  const rahmen = $("iframe, frame, frameset, object, embed, portal, applet");
  entfernt.iframes += rahmen.length;
  rahmen.remove();
  $("meta[http-equiv]").each((_, el) => {
    if (/refresh|set-cookie|content-security-policy|x-frame-options/i.test($(el).attr("http-equiv") ?? "")) $(el).remove();
  });
  $("base").remove();

  // Tracking in noscript fällt weg, alles andere darin zeigt der Browser ohne Skripte selbst
  $("noscript").each((_, el) => {
    const e = $(el);
    const zaehlt = e.find("img, iframe, link, a").toArray().some((k) => gesperrt($(k).attr("src") ?? $(k).attr("href")));
    const roh = e.html() ?? "";
    if (zaehlt || /facebook\.com\/tr|googletagmanager|google-analytics|doubleclick|bat\.bing|analytics\.tiktok|ct\.pinterest/i.test(roh)) {
      entfernt.tracking++;
      e.remove();
    }
  });

  $("*").each((_, el) => {
    if (el.type !== "tag") return;
    const e = $(el);
    for (const name of Object.keys(el.attribs ?? {})) {
      if (/^on/i.test(name)) {
        // Dawn lädt Stylesheets mit media="print" und schaltet sie per onload um: ohne Skript gelten sie sofort
        if (el.tagName === "link" && /^onload$/i.test(name) && /media/i.test(el.attribs[name] ?? "")) e.attr("media", "all");
        e.removeAttr(name);
        entfernt.ereignisAttribute++;
      } else if (name === "ping" || name === "formaction") e.removeAttr(name);
    }
    const href = e.attr("href");
    if (href && /^\s*(javascript|vbscript|data):/i.test(href)) e.attr("href", "#");
    const stil = e.attr("style");
    if (stil && /vh\b/i.test(stil)) e.attr("style", ohneVh(stil, fenster.hoehe));
  });

  $("form").each((_, el) => {
    const e = $(el);
    const ziel = e.attr("action") ?? "";
    let pfad = "";
    try {
      pfad = new URL(ziel, seitenUrl).pathname;
    } catch {
      pfad = "";
    }
    e.attr("action", `about:blank#${pfad}`);
    e.removeAttr("target");
    entfernt.formulare++;
  });

  // Bilder: data-src nach src, Tracking-Bilder weg
  $("img, source, video, audio, picture, link[rel='stylesheet'], link[rel='icon']").each((_, el) => {
    const e = $(el);
    for (const [von, nach] of [["data-src", "src"], ["data-srcset", "srcset"], ["data-lazy-src", "src"], ["data-original", "src"]] as const) {
      const wert = e.attr(von);
      const jetzt = e.attr(nach);
      if (wert && !/\{width\}|\{\{/.test(wert) && (!jetzt || jetzt.startsWith("data:"))) e.attr(nach, wert);
    }
    if (gesperrt(e.attr("src") ?? e.attr("href"))) {
      entfernt.tracking++;
      e.remove();
      return;
    }
    if (el.tagName === "img") {
      const b = Number(e.attr("width"));
      const h = Number(e.attr("height"));
      if (b > 0 && b <= 2 && h > 0 && h <= 2) {
        entfernt.tracking++;
        e.remove();
      }
    }
    if (el.tagName === "video" || el.tagName === "audio") {
      e.removeAttr("autoplay");
      e.attr("preload", "none");
    }
  });

  $("a[href]").each((_, el) => {
    $(el).attr("target", "_blank").attr("rel", "noopener noreferrer");
  });
  $("style").each((_, el) => {
    const css = $(el).html() ?? "";
    if (/vh\b/i.test(css)) $(el).text(ohneVh(css, fenster.hoehe));
  });

  const struktur = strukturAus($);

  let basis = seitenUrl;
  try {
    const u = new URL(seitenUrl);
    basis = `${u.origin}${u.pathname}`;
  } catch {
    // die Adresse ist vorher geprüft
  }
  if (!$("head").length) $("html").prepend("<head></head>");
  $("head").prepend(`<meta charset="utf-8"><base href="${basis.replace(/"/g, "&quot;")}" target="_blank"><meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">`);
  $("head").append(`<style data-zovany-live>${LIVE_STIL}</style>`);
  $("html").attr("data-zovany-live", geraet);

  return { html: $.html(), entfernt, struktur, fingerabdruck: fingerabdruckAus(struktur) };
}

/** Content-Security-Policy des ausgelieferten Dokuments: nichts wird ausgeführt, nichts wird gesendet */
export function liveCsp(): string {
  return [
    "default-src 'none'",
    "script-src 'none'",
    "script-src-elem 'none'",
    "script-src-attr 'none'",
    "connect-src 'none'",
    "frame-src 'none'",
    "child-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "manifest-src 'none'",
    "form-action 'none'",
    "img-src https: data:",
    "media-src https: data:",
    "style-src https: 'unsafe-inline'",
    "font-src https: data:",
    "base-uri https:",
    "frame-ancestors 'self'",
    "sandbox allow-same-origin",
  ].join("; ");
}

// ─────────────────────────────── Vergleich zweier Versionen (rein, getestet) ───────────────────────────────

const nameVon = (a: VersionsAbschnitt): string => (a.ueberschrift ? `„${a.ueberschrift.length > 60 ? `${a.ueberschrift.slice(0, 59)}…` : a.ueberschrift}“` : `${ABSCHNITT_ART_LABEL[a.art]} (${a.schluessel})`);

/** Was sich zwischen zwei Fassungen geändert hat, in kurzen Sätzen, das Wichtigste zuerst, höchstens 8 */
export function vergleicheVersionen(alt: VersionsAbschnitt[], neu: VersionsAbschnitt[]): string[] {
  const out: string[] = [];
  const altMap = new Map(alt.map((a, i) => [a.schluessel, { a, i }]));
  const neuMap = new Map(neu.map((a, i) => [a.schluessel, { a, i }]));
  for (const a of neu) if (!altMap.has(a.schluessel)) out.push(`Abschnitt ${nameVon(a)} ist neu`);
  for (const a of alt) if (!neuMap.has(a.schluessel)) out.push(`Abschnitt ${nameVon(a)} wurde entfernt`);

  // Verschoben: Reihenfolge der gemeinsamen Abschnitte
  const gemeinsamAlt = alt.filter((a) => neuMap.has(a.schluessel)).map((a) => a.schluessel);
  const gemeinsamNeu = neu.filter((a) => altMap.has(a.schluessel)).map((a) => a.schluessel);
  const rangAlt = new Map(gemeinsamAlt.map((k, i) => [k, i]));
  const verschoben = gemeinsamNeu
    .map((k, i) => ({ k, um: (rangAlt.get(k) ?? i) - i }))
    .filter((x) => x.um !== 0)
    .sort((a, b) => Math.abs(b.um) - Math.abs(a.um));
  // Wer am weitesten wandert, wurde bewegt; die übrigen rücken nur nach
  const bewegt = verschoben.filter((x, _, liste) => Math.abs(x.um) === Math.abs(liste[0].um) || Math.abs(x.um) > 1).slice(0, 3);
  for (const x of bewegt) {
    const a = neuMap.get(x.k)?.a;
    if (a) out.push(`Abschnitt ${nameVon(a)} ${x.um > 0 ? "nach oben" : "nach unten"} verschoben (${Math.abs(x.um) === 1 ? "um einen Platz" : `um ${Math.abs(x.um)} Plätze`})`);
  }

  const kaufAlt = alt.findIndex((a) => a.kauf && a.art === "kaufblock");
  const kaufNeu = neu.findIndex((a) => a.kauf && a.art === "kaufblock");
  if (kaufAlt >= 0 && kaufNeu >= 0 && kaufAlt !== kaufNeu) out.push(`Kaufblock steht jetzt an Stelle ${kaufNeu + 1} der Seite, vorher an Stelle ${kaufAlt + 1}`);
  else if (kaufAlt < 0 && kaufNeu >= 0) out.push("Die Seite hat jetzt einen Kaufblock");
  else if (kaufAlt >= 0 && kaufNeu < 0) out.push("Die Seite hat keinen Kaufblock mehr");

  for (const n of neu) {
    const v = altMap.get(n.schluessel)?.a;
    if (!v) continue;
    const kopfAlt = v.ueberschriften.join("\n");
    const kopfNeu = n.ueberschriften.join("\n");
    if (kopfAlt !== kopfNeu) {
      if (v.ueberschriften.length === n.ueberschriften.length) {
        const i = n.ueberschriften.findIndex((u, k) => u !== v.ueberschriften[k]);
        const gleicheMenge = [...n.ueberschriften].sort().join("\n") === [...v.ueberschriften].sort().join("\n");
        out.push(gleicheMenge ? `Überschriften in ${nameVon(n)} umgestellt` : `Überschrift geändert: „${v.ueberschriften[i]}“ heißt jetzt „${n.ueberschriften[i]}“`);
      } else {
        const dazu = n.ueberschriften.filter((u) => !v.ueberschriften.includes(u));
        const weg = v.ueberschriften.filter((u) => !n.ueberschriften.includes(u));
        if (dazu.length) out.push(`Neue Überschrift in ${nameVon(n)}: „${dazu[0]}“${dazu.length > 1 ? ` und ${dazu.length - 1} weitere` : ""}`);
        if (weg.length) out.push(`Überschrift entfernt in ${nameVon(n)}: „${weg[0]}“${weg.length > 1 ? ` und ${weg.length - 1} weitere` : ""}`);
      }
    }
    const preisAlt = v.preise.join(" ");
    const preisNeu = n.preise.join(" ");
    if (preisAlt !== preisNeu) out.push(`Preise in ${nameVon(n)} geändert: ${preisAlt || "keine"} wird ${preisNeu || "keine"}`);
    const bildDazu = n.bilder.filter((b) => !v.bilder.includes(b)).length;
    const bildWeg = v.bilder.filter((b) => !n.bilder.includes(b)).length;
    if (bildDazu || bildWeg) out.push(`Bilder in ${nameVon(n)} geändert (${[bildDazu ? `${bildDazu} neu` : null, bildWeg ? `${bildWeg} entfernt` : null].filter(Boolean).join(", ")})`);
    else if (v.bilder.join("|") !== n.bilder.join("|")) out.push(`Reihenfolge der Bilder in ${nameVon(n)} geändert`);
    if (v.text !== n.text && kopfAlt === kopfNeu && preisAlt === preisNeu) out.push(`Text in ${nameVon(n)} geändert`);
  }
  if (!out.length) out.push("Inhalt geändert");
  return out.slice(0, 8);
}

// ─────────────────────────────── Versionen speichern und laden ───────────────────────────────

const VERSION_PRAEFIX = "seitenversion:";
export const versionName = (schluessel: string, zeit: string): string => `${VERSION_PRAEFIX}${schluessel}:${zeit}`;

interface GespeicherteVersion extends SeitenVersion {
  version: 1;
  schluessel: string;
  struktur: VersionsAbschnitt[];
}

function leseVersion(daten: Uint8Array | Buffer): GespeicherteVersion | null {
  try {
    const x = JSON.parse(Buffer.from(daten).toString("utf8")) as Partial<GespeicherteVersion>;
    if (x.version !== 1 || typeof x.schluessel !== "string" || typeof x.zeit !== "string" || typeof x.fingerabdruck !== "string" || !Array.isArray(x.struktur)) return null;
    return { version: 1, schluessel: x.schluessel, zeit: x.zeit, tag: typeof x.tag === "string" ? x.tag : x.zeit.slice(0, 10), fingerabdruck: x.fingerabdruck, etag: x.etag ?? null, erste: x.erste === true, aenderungen: Array.isArray(x.aenderungen) ? x.aenderungen.filter((a): a is string => typeof a === "string") : [], struktur: x.struktur };
  } catch {
    return null;
  }
}

const ohneStruktur = (v: GespeicherteVersion): SeitenVersion => ({ zeit: v.zeit, tag: v.tag, fingerabdruck: v.fingerabdruck, etag: v.etag, erste: v.erste, aenderungen: v.aenderungen });

async function zeitzoneDesKunden(clientId: string): Promise<string> {
  const c = await prisma.posthogConnection.findUnique({ where: { clientId }, select: { zeitzone: true } });
  return c?.zeitzone || "Europe/Berlin";
}

function tagIn(zeit: Date, zone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(zeit);
  } catch {
    return zeit.toISOString().slice(0, 10);
  }
}

/** Versionen aller Seiten eines Kunden, je Seite jüngste zuerst, höchstens MAX_SEITENVERSIONEN */
export async function ladeVersionen(clientId: string, schluessel?: string): Promise<Map<string, SeitenVersion[]>> {
  const zeilen = await prisma.boardBild.findMany({
    where: { clientId, mime: "application/json", name: { startsWith: schluessel ? `${VERSION_PRAEFIX}${schluessel}:` : VERSION_PRAEFIX } },
    select: { daten: true },
    orderBy: { createdAt: "desc" },
    take: 400,
  });
  const out = new Map<string, SeitenVersion[]>();
  for (const z of zeilen) {
    const v = leseVersion(z.daten);
    if (!v || (schluessel && v.schluessel !== schluessel)) continue;
    const liste = out.get(v.schluessel) ?? [];
    if (liste.length < MAX_SEITENVERSIONEN) liste.push(ohneStruktur(v));
    out.set(v.schluessel, liste);
  }
  for (const liste of out.values()) liste.sort((a, b) => b.zeit.localeCompare(a.zeit));
  return out;
}

/**
 * Fassung der Seite festhalten: die erste gelesene Fassung wird gespeichert, danach nur noch eine Fassung mit anderem
 * Fingerabdruck. Liefert die neue Version, null wenn sich nichts geändert hat.
 */
export async function haltVersionFest(clientId: string, e: { schluessel: string; fingerabdruck: string; etag: string | null; struktur: VersionsAbschnitt[]; jetzt?: Date }): Promise<SeitenVersion | null> {
  const letzte = await prisma.boardBild.findFirst({ where: { clientId, mime: "application/json", name: { startsWith: `${VERSION_PRAEFIX}${e.schluessel}:` } }, select: { daten: true }, orderBy: { createdAt: "desc" } });
  const davor = letzte ? leseVersion(letzte.daten) : null;
  if (davor && davor.schluessel === e.schluessel && davor.fingerabdruck === e.fingerabdruck) return null;
  if (!e.struktur.length) return null;
  const jetzt = e.jetzt ?? new Date();
  const zeit = jetzt.toISOString();
  const v: GespeicherteVersion = {
    version: 1,
    schluessel: e.schluessel,
    zeit,
    tag: tagIn(jetzt, await zeitzoneDesKunden(clientId)),
    fingerabdruck: e.fingerabdruck,
    etag: e.etag,
    erste: !davor,
    aenderungen: davor ? vergleicheVersionen(davor.struktur, e.struktur) : [],
    struktur: e.struktur,
  };
  const daten = Buffer.from(JSON.stringify(v), "utf8");
  await prisma.boardBild.create({ data: { clientId, name: versionName(e.schluessel, zeit), mime: "application/json", bytes: daten.length, daten: new Uint8Array(daten) } });
  const alle = await prisma.boardBild.findMany({ where: { clientId, mime: "application/json", name: { startsWith: `${VERSION_PRAEFIX}${e.schluessel}:` } }, select: { id: true }, orderBy: { createdAt: "desc" }, skip: VERSIONEN_BEHALTEN });
  if (alle.length) await prisma.boardBild.deleteMany({ where: { id: { in: alle.map((a) => a.id) } } });
  return ohneStruktur(v);
}

/** Einen Satz an die jüngste Version hängen (z. B. die Lage des Kaufknopfs nach der neuen Aufnahme) */
export async function ergaenzeVersion(clientId: string, schluessel: string, saetze: string[]): Promise<void> {
  if (!saetze.length) return;
  const letzte = await prisma.boardBild.findFirst({ where: { clientId, mime: "application/json", name: { startsWith: `${VERSION_PRAEFIX}${schluessel}:` } }, select: { id: true, daten: true }, orderBy: { createdAt: "desc" } });
  const v = letzte ? leseVersion(letzte.daten) : null;
  if (!letzte || !v || v.erste) return;
  const neu = [...v.aenderungen, ...saetze.filter((s) => !v.aenderungen.includes(s))].slice(0, 10);
  const daten = Buffer.from(JSON.stringify({ ...v, aenderungen: neu }), "utf8");
  await prisma.boardBild.update({ where: { id: letzte.id }, data: { bytes: daten.length, daten: new Uint8Array(daten) } });
}

// ─────────────────────────────── Holen ───────────────────────────────

export interface LiveSeite {
  html: string;
  stand: LiveStand;
}

export interface LiveOptionen {
  fetch?: typeof fetch;
  /** false = nur lesen, keine Version speichern */
  versionSpeichern?: boolean;
}

/** Adresse prüfen wie im Screenshot-Dienst und nur Zielseiten des Kunden zulassen */
export async function pruefeLiveSeite(clientId: string, seite: unknown): Promise<{ ladeUrl: string; schluessel: string }> {
  const { ladeUrl, schluessel } = pruefeScreenshotUrl(seite);
  const erlaubt = await erlaubteZielseiten(clientId);
  if (!erlaubt.has(schluessel)) throw new BoardFehler("Diese Seite kommt bei diesem Kunden weder als Zielseite einer Anzeige noch als Funnel-Schritt noch als Einstiegsseite einer Sitzung vor.", 400);
  return { ladeUrl, schluessel };
}

function erlaubteWeiterleitung(ziel: string): URL | null {
  try {
    const u = new URL(ziel);
    if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
    const host = u.hostname.toLowerCase();
    if (istPrivaterHost(host) || /^[\d.]+$/.test(host) || host.includes(":") || !host.includes(".")) return null;
    if (/^\/cart(\/|$)/i.test(u.pathname) || /\/checkouts?(\/|$)/i.test(u.pathname) || /^checkout\./i.test(host)) return null;
    return u;
  } catch {
    return null;
  }
}

/** HTML einer Adresse holen: Weiterleitungen von Hand (jedes Ziel geprüft), Zeitlimit, Größenlimit, nur text/html */
export async function holeHtml(url: string, geraet: HeatmapGeraet, holen: typeof fetch = fetch): Promise<{ html: string; url: string; etag: string | null; bytes: number }> {
  let ziel = erlaubteWeiterleitung(url);
  if (!ziel) throw new BoardFehler("Diese Adresse wird nicht geladen.", 400);
  const ende = Date.now() + LIVE_ZEITLIMIT_MS;
  let res: Response | null = null;
  for (let i = 0; i < 5; i++) {
    const rest = ende - Date.now();
    if (rest <= 0) throw new BoardFehler("Der Shop hat nicht rechtzeitig geantwortet.", 504);
    try {
      res = await holen(ziel, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(rest), headers: { "user-agent": UA[geraet], accept: "text/html,application/xhtml+xml", "accept-language": "de-DE,de;q=0.9,en;q=0.8" } });
    } catch (e) {
      throw new BoardFehler(e instanceof Error && /abort|timeout/i.test(`${e.name} ${e.message}`) ? "Der Shop hat nicht rechtzeitig geantwortet." : "Der Shop ist nicht erreichbar.", 502);
    }
    if (res.status < 300 || res.status >= 400) break;
    const weiter = res.headers.get("location");
    const n: URL | null = weiter ? erlaubteWeiterleitung(new URL(weiter, ziel).toString()) : null;
    if (!n) throw new BoardFehler("Die Seite leitet auf eine Adresse weiter, die nicht geladen wird (Warenkorb, Checkout oder fremdes Netz).", 400);
    ziel = n;
    res = null;
  }
  if (!res) throw new BoardFehler("Die Seite leitet zu oft weiter.", 502);
  if (!res.ok) throw new BoardFehler(`Der Shop antwortet mit ${res.status}.`, 502);
  if (!/text\/html|application\/xhtml/i.test(res.headers.get("content-type") ?? "")) throw new BoardFehler("Die Adresse liefert keine Seite (kein HTML).", 415);
  const laenge = Number(res.headers.get("content-length") ?? 0);
  if (laenge > LIVE_MAX_BYTES) throw new BoardFehler("Die Seite ist größer als 4 MB.", 413);
  // Stück für Stück lesen, damit eine Seite ohne Längenangabe das Limit nicht sprengt
  const teile: Uint8Array[] = [];
  let bytes = 0;
  const leser = res.body?.getReader();
  if (!leser) throw new BoardFehler("Der Shop hat keinen Inhalt geliefert.", 502);
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > LIVE_MAX_BYTES) {
      await leser.cancel().catch(() => undefined);
      throw new BoardFehler("Die Seite ist größer als 4 MB.", 413);
    }
    teile.push(value);
  }
  return { html: Buffer.concat(teile).toString("utf8"), url: ziel.toString(), etag: res.headers.get("etag"), bytes };
}

/** Die Seite frisch vom Shop, bereinigt. Hält dabei die Fassung fest. */
export async function holeLiveSeite(clientId: string, seite: unknown, geraet: HeatmapGeraet = "handy", opt: LiveOptionen = {}): Promise<LiveSeite> {
  const { ladeUrl, schluessel } = await pruefeLiveSeite(clientId, seite);
  const roh = await holeHtml(ladeUrl, geraet, opt.fetch);
  const b = bereinigeHtml(roh.html, roh.url, geraet);
  let version: SeitenVersion | null = null;
  if (opt.versionSpeichern !== false) {
    try {
      version = await haltVersionFest(clientId, { schluessel, fingerabdruck: b.fingerabdruck, etag: roh.etag, struktur: b.struktur });
    } catch (e) {
      console.error("[Seite live] Version nicht gespeichert", e instanceof Error ? e.message : e);
    }
  }
  const stand: LiveStand = { seite: schluessel, geraet, geladen: new Date().toISOString(), url: roh.url, etag: roh.etag, fingerabdruck: b.fingerabdruck, bytes: roh.bytes, entfernt: b.entfernt, neueVersion: !!version && !version.erste, version };
  return { html: mitStand(b.html, stand), stand };
}

/** Der Stand steht auch im Dokument selbst, damit die Seite darüber ihn ohne zweiten Abruf lesen kann */
export function mitStand(html: string, stand: LiveStand): string {
  const wert = (x: string): string => x.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const meta = `<meta name="zovany-live" content="1"><meta name="zovany-geladen" content="${wert(stand.geladen)}"><meta name="zovany-fingerabdruck" content="${wert(stand.fingerabdruck)}"><meta name="zovany-neue-version" content="${stand.neueVersion ? "1" : "0"}">`;
  return html.includes("<head>") ? html.replace("<head>", `<head>${meta}`) : `${meta}${html}`;
}

/**
 * Beim Import: je Zielseite mit genug Sitzungen einmal am Tag den Fingerabdruck bilden. Nacheinander, mit Obergrenze,
 * ein Fehler einer Seite hält die anderen nicht auf. Nimmt keinen Screenshot auf (Laufzeit): eine neue Version macht
 * die Aufnahme fällig, sie entsteht beim nächsten Öffnen des Steckbriefs oder über scripts/seiten-screenshots.ts.
 */
export async function pruefeSeitenVersionen(clientId: string, opt: { minSitzungen?: number; tage?: number; max?: number; fetch?: typeof fetch } = {}): Promise<{ geprueft: number; neu: number; fehler: number }> {
  const seit = new Date(Date.now() - (opt.tage ?? 7) * 86_400_000);
  const seiten = await prisma.seitenFunnelTag.groupBy({ by: ["zielseite"], where: { clientId, tag: { gte: seit }, zielseite: { not: "" } }, _sum: { sitzungen: true } });
  const zone = await zeitzoneDesKunden(clientId);
  const heute = heuteIn(zone);
  const vorhanden = await ladeVersionen(clientId);
  const liste = seiten
    .filter((s) => (s._sum.sitzungen ?? 0) >= (opt.minSitzungen ?? 10))
    .sort((a, b) => (b._sum.sitzungen ?? 0) - (a._sum.sitzungen ?? 0))
    .slice(0, opt.max ?? 15);
  let geprueft = 0;
  let neu = 0;
  let fehler = 0;
  for (const s of liste) {
    // einmal je Tag: gibt es heute schon eine Version, ist die Seite heute gelesen und geändert festgehalten
    if ((vorhanden.get(s.zielseite) ?? []).some((v) => v.tag === heute)) continue;
    try {
      const r = await holeLiveSeite(clientId, s.zielseite, "handy", { fetch: opt.fetch });
      geprueft++;
      if (r.stand.version) neu++;
    } catch {
      fehler++;
    }
  }
  return { geprueft, neu, fehler };
}
