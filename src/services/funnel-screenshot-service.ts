/**
 * FUNNEL-SCREENSHOT: Handy-Screenshot einer Zielseite für das Kampagnen-Board.
 *
 * Nur Seiten, die bei diesem Kunden als Zielseite einer Anzeige (Konto oder Plan), als Zielseite eines Plan-Ad-Sets,
 * als Plan-Funnel, als Funnel-Schritt oder als Zielseite der Seiten-Analyse (Einstiegsseite einer Sitzung in den
 * letzten 90 Tagen, ergänzt 29.09.2026) vorkommen, und nur https. Warenkorb- und Checkout-Links werden nicht
 * aufgerufen (ein Aufruf legt einen Warenkorb an und zählt im Shop als Checkout).
 *
 * Ablauf: Chromium (`launchBrowser`) mit 390 × 844 px, Pixeldichte 2, Handy-Kennung. Tracking von Drittanbietern und
 * Shopifys Besuchszählung werden nicht geladen, damit der Screenshot keinen Besuch in Pixel und Analytics zählt.
 * Cookie-Banner werden nie angeklickt, nur bekannte Banner per CSS ausgeblendet. Die Seite wird einmal durchgescrollt
 * (Lazy Loading), dann in Streifen aufgenommen und in einer Leinwand zu einem JPEG zusammengesetzt: 780 px breit, bei
 * mehr als 2 MB schrittweise schlechtere Qualität, dann 585 und 390 px. Höhe höchstens 32.000 CSS-Pixel, darunter
 * wird abgeschnitten.
 *
 * Gespeichert als `BoardBild` mit Name `screenshot:<schluessel>`; ältere Screenshots derselben Zielseite werden gelöscht.
 *
 * Seitenkarte (seit 29.09.2026): im selben Lauf liest `leseSeitenkarteImDokument` die Abschnitte der Seite (Lage,
 * Überschrift, erster Satz, Art, Bilder, Knöpfe) und die Lage von Kaufblock und Kaufknopf. Gespeichert ohne Migration
 * als `BoardBild` mit mime `application/json` und Name `seitenkarte:<schluessel>`, ältere derselben Seite werden
 * gelöscht. Texte sind Seiteninhalt des Kunden und werden gekürzt gespeichert, nie ganze Seiten.
 */
import type { Browser, Page } from "puppeteer-core";
import { prisma } from "@/lib/prisma";
import { launchBrowser } from "@/lib/puppeteer";
import {
  BILD_MAX_BYTES,
  BoardFehler,
  bildUrlFuer,
  funnelSchluessel,
  funnelUrl,
  ladePlan,
  screenshotName,
} from "@/services/kampagnen-board-service";
import type { ScreenshotAntwort } from "@/types/kampagnen-board";
import { leseSeitenkarte, seitenkarteAus } from "@/lib/seite-lesen";
import { seitenkarteSkript, type SeitenkarteRoh } from "@/lib/seitenkarte-dom";
import { ABSCHNITT_KNOEPFE_MAX, ABSCHNITT_KNOPF_MAX, ABSCHNITT_SATZ_MAX, ABSCHNITT_UEBERSCHRIFT_MAX, MAX_ABSCHNITTE, type Seitenkarte } from "@/types/seiten-analyse";

export const SCREENSHOT_BREITE = 390;
export const SCREENSHOT_HOEHE = 844;
export const PIXELDICHTE = 2;
/** Höchste Seitenhöhe in CSS-Pixeln; darunter wird abgeschnitten */
export const MAX_SEITEN_HOEHE = 32_000;
/** Höhe eines Aufnahmestreifens in CSS-Pixeln (6.000 Gerätepixel, unter der Grenze der Grafikkarte) */
export const STREIFEN = 3_000;
/** Größte Leinwandkante in Chromium ist 32.767 px */
const MAX_LEINWAND = 32_000;
const LADEN_MS = 45_000;
const SCROLLEN_MS = 25_000;
const BILDER_WARTEN_MS = 8_000;

export const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

/** Tracking, Besuchszählung und Chat-Fenster von Drittanbietern (Host oder Unterdomain) */
const GESPERRTE_HOSTS = [
  "facebook.net", "facebook.com", "connect.facebook.net",
  "google-analytics.com", "googletagmanager.com", "doubleclick.net", "googleadservices.com", "googlesyndication.com",
  "analytics.google.com", "tiktok.com", "tiktokw.us", "byteoversea.com",
  "klaviyo.com", "hotjar.com", "hotjar.io", "clarity.ms", "bing.com",
  "pinimg.com", "pinterest.com", "sc-static.net", "snapchat.com", "redditstatic.com", "reddit.com",
  "attn.tv", "attentivemobile.com", "postscript.io", "triplewhale.com", "config-security.com",
  "venon.io", "venon.app", "elevar.io", "getelevar.com", "littledata.io",
  "shopifysvc.com", "nr-data.net", "newrelic.com",
  "gorgias.chat", "gorgias.io", "tidio.co", "tidiochat.com", "intercom.io", "intercomcdn.com", "zdassets.com", "zendesk.com",
];
/** Besuchszählung auf der Shop-Domain selbst (Shopify Analytics, Web Pixels) */
const GESPERRTE_PFADE = [/\/\.well-known\/shopify\/monorail/i, /\/api\/collect\b/i, /\/cdn\/wpm\//i, /\/wpm@/i, /\/web-pixels/i];

/** Cookie-Banner bekannter Anbieter, nur ausgeblendet, nie angeklickt */
export const COOKIE_BANNER = [
  "#onetrust-banner-sdk", "#onetrust-consent-sdk", "#CybotCookiebotDialog", "#CybotCookiebotDialogBodyUnderlay",
  "#usercentrics-root", "#usercentrics-cmp-ui", ".cc-window", ".cc-banner", "#cookie-law-info-bar", ".cky-consent-container",
  ".cky-overlay", "#shopify-pc__banner", "#shopify-pc__prefs", ".shopify-pc__banner__dialog", "#axeptio_overlay", "#didomi-host",
  ".klaro", "#cmpbox", "#cmpbox2", ".iubenda-cs-container", "#iubenda-cs-banner", "#truste-consent-track", ".osano-cm-window",
  "#termly-code-snippet-support", "#gdpr-cookie-message", "#cookie-banner", "#cookie-notice", "#cookie-consent",
];

// ─────────────────────────────── Prüfen (rein, getestet) ───────────────────────────────

function ipv4(host: string): number[] | null {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const teile = m.slice(1).map(Number);
  return teile.every((t) => t <= 255) ? teile : null;
}

/** Host einer Adresse im eigenen Netz (localhost, private IP-Bereiche, .local, .internal)? */
export function istPrivaterHost(hostRoh: string): boolean {
  const host = hostRoh.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan")) return true;
  const v4 = ipv4(host);
  if (v4) {
    const [a, b] = v4;
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (host.includes(":")) return host === "::1" || host === "::" || /^f[cd]/.test(host) || /^fe[89ab]/.test(host) || host.startsWith("::ffff:");
  return false;
}

const istIpAdresse = (host: string): boolean => !!ipv4(host) || host.includes(":") || host.startsWith("[");

/** Wird diese Anfrage beim Screenshot nicht geladen (Tracking, eigenes Netz)? */
export function anfrageGesperrt(url: string): boolean {
  if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("about:")) return false;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return true;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return true;
  const host = u.hostname.toLowerCase();
  if (istPrivaterHost(host)) return true;
  if (GESPERRTE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true;
  return GESPERRTE_PFADE.some((p) => p.test(u.pathname));
}

/**
 * Prüft eine URL für den Screenshot: nur https, Standard-Port, kein Nutzer im Link, kein eigenes Netz, keine IP-Adresse,
 * kein Warenkorb oder Checkout. Liefert die Zielseite ohne Tracking (`ladeUrl`) und ihren Schlüssel. Wirft BoardFehler 400.
 */
export function pruefeScreenshotUrl(url: unknown): { ladeUrl: string; schluessel: string } {
  if (typeof url !== "string" || !url.trim()) throw new BoardFehler("url fehlt.", 400);
  if (url.length > 2000) throw new BoardFehler("Der Link ist zu lang.", 400);
  const roh = url.trim();
  let u: URL;
  try {
    // Ohne Protokoll (etwa der Schlüssel einer Zielseite) gilt https
    u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(roh) ? roh : `https://${roh}`);
  } catch {
    throw new BoardFehler("Das ist kein gültiger Link.", 400);
  }
  if (u.protocol !== "https:") throw new BoardFehler("Nur https-Seiten werden aufgenommen.", 400);
  if (u.username || u.password) throw new BoardFehler("Links mit Zugangsdaten werden nicht aufgenommen.", 400);
  if (u.port && u.port !== "443") throw new BoardFehler("Nur Seiten auf dem Standard-Port werden aufgenommen.", 400);
  const host = u.hostname.toLowerCase();
  if (istIpAdresse(host) || istPrivaterHost(host) || !host.includes(".")) throw new BoardFehler("Nur öffentliche Seiten mit Domain werden aufgenommen.", 400);
  if (/^\/cart(\/|$)/i.test(u.pathname) || /\/checkouts?(\/|$)/i.test(u.pathname) || /^checkout\./i.test(host)) {
    throw new BoardFehler(
      "Warenkorb- und Checkout-Seiten werden nicht aufgenommen: der Aufruf legt einen Warenkorb an und zählt im Shop als Checkout. Eigenes Bild hochladen und am Schritt eintragen.",
      400,
    );
  }
  const schluessel = funnelSchluessel(u.toString());
  const ladeUrl = funnelUrl(u.toString());
  if (!schluessel || !ladeUrl) throw new BoardFehler("Das ist kein gültiger Link.", 400);
  return { ladeUrl, schluessel };
}

/** So weit zurück gelten Einstiegsseiten der Seiten-Analyse als Zielseite des Kunden */
export const ZIELSEITEN_RUECKBLICK_TAGE = 90;

/** Zielseiten des Kunden, die aufgenommen werden dürfen (Schlüssel wie `funnelSchluessel`). */
export async function erlaubteZielseiten(clientId: string): Promise<Set<string>> {
  const out = new Set<string>();
  const nimm = (url: string | null | undefined) => {
    const k = funnelSchluessel(url);
    if (k) out.add(k);
  };
  const links = await prisma.metaAd.findMany({ where: { clientId, linkUrl: { not: null } }, select: { linkUrl: true }, distinct: ["linkUrl"] });
  for (const l of links) nimm(l.linkUrl);
  const { dokument } = await ladePlan(clientId);
  for (const k of dokument.kampagnen) {
    for (const s of k.adsets) {
      nimm(s.zielseite?.url);
      for (const a of s.anzeigen) nimm(a.zielseite?.url);
    }
  }
  for (const f of dokument.funnels) {
    nimm(f.schluessel);
    for (const st of f.schritte) nimm(st.url);
  }
  // Zielseiten der Seiten-Analyse: Einstiegsseiten echter Sitzungen (der Schlüssel ist schon ein funnelSchluessel)
  const seit = new Date(Date.now() - ZIELSEITEN_RUECKBLICK_TAGE * 86_400_000);
  const seiten = await prisma.seitenFunnelTag.findMany({ where: { clientId, tag: { gte: seit }, zielseite: { not: "" } }, select: { zielseite: true }, distinct: ["zielseite"] });
  for (const s of seiten) out.add(s.zielseite);
  return out;
}

/** Breite und Höhe eines JPEG oder PNG aus dem Dateikopf; null, wenn nicht lesbar. */
export function bildMasse(b: Buffer): { breite: number; hoehe: number; typ: "jpeg" | "png" } | null {
  if (b.length > 24 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { breite: b.readUInt32BE(16), hoehe: b.readUInt32BE(20), typ: "png" };
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = b[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xff) {
        i += marker === 0xff ? 1 : 2;
        continue;
      }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { breite: b.readUInt16BE(i + 7), hoehe: b.readUInt16BE(i + 5), typ: "jpeg" };
      }
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

/**
 * Stufen für Breite und Qualität, schärfste zuerst. `faktor` 1 heißt 780 px (Pixeldichte 2), 0,5 heißt 390 px.
 * Stufen, deren Höhe über die Leinwand ginge, fallen weg.
 */
export function kodierStufen(seitenHoehe: number): { faktor: number; qualitaet: number }[] {
  const stufen = [
    { faktor: 1, qualitaet: 0.8 }, { faktor: 1, qualitaet: 0.7 }, { faktor: 1, qualitaet: 0.6 },
    { faktor: 0.75, qualitaet: 0.7 }, { faktor: 0.75, qualitaet: 0.6 },
    { faktor: 0.5, qualitaet: 0.7 }, { faktor: 0.5, qualitaet: 0.6 }, { faktor: 0.5, qualitaet: 0.5 }, { faktor: 0.5, qualitaet: 0.4 },
  ];
  return stufen.filter((s) => seitenHoehe * PIXELDICHTE * s.faktor <= MAX_LEINWAND);
}

// ─────────────────────────────── Aufnehmen ───────────────────────────────

export interface ScreenshotErgebnis extends ScreenshotAntwort {
  schluessel: string;
  bytes: number;
  breite: number;
  hoehe: number;
  /** Höhe der Seite in CSS-Pixeln */
  seitenHoehe: number;
  /** true, wenn die Seite höher als 32.000 CSS-Pixel ist und unten abgeschnitten wurde */
  abgeschnitten: boolean;
  /** Anfragen, die nicht geladen wurden (Tracking, eigenes Netz, Videos) */
  gesperrt: number;
  dauerMs: number;
  /** Seitenkarte dieses Laufs, null wenn die Abschnitte nicht lesbar waren (der Screenshot gilt trotzdem) */
  seitenkarte: Seitenkarte | null;
  /** Seitenkarte davor, zum Vergleich (Lage des Kaufknopfs), null ohne */
  seitenkarteVorher: Seitenkarte | null;
}

/** Name der Seitenkarte einer Zielseite in `BoardBild.name` */
export const seitenkarteName = (schluessel: string): string => `seitenkarte:${schluessel}`;
export const SEITENKARTE_MIME = "application/json";
/** Eine Seitenkarte mit 60 Abschnitten bleibt weit darunter */
const SEITENKARTE_MAX_BYTES = 200_000;

/** Speichert die Seitenkarte und löscht ältere derselben Zielseite. */
export async function speichereSeitenkarte(clientId: string, karte: Seitenkarte): Promise<{ bildId: string; stand: string }> {
  const daten = Buffer.from(JSON.stringify(karte), "utf8");
  if (daten.length > SEITENKARTE_MAX_BYTES) throw new BoardFehler("Die Seitenkarte ist zu groß.", 413);
  const name = seitenkarteName(karte.schluessel);
  const b = await prisma.boardBild.create({ data: { clientId, name, mime: SEITENKARTE_MIME, bytes: daten.length, daten: new Uint8Array(daten) }, select: { id: true, createdAt: true } });
  await prisma.boardBild.deleteMany({ where: { clientId, name, id: { not: b.id } } });
  return { bildId: b.id, stand: b.createdAt.toISOString() };
}

/** Gespeicherte Seitenkarte einer Zielseite, null ohne */
export async function ladeSeitenkarte(clientId: string, schluessel: string): Promise<Seitenkarte | null> {
  const b = await prisma.boardBild.findFirst({ where: { clientId, name: seitenkarteName(schluessel), mime: SEITENKARTE_MIME }, select: { daten: true }, orderBy: { createdAt: "desc" } });
  if (!b) return null;
  try {
    return leseSeitenkarte(JSON.parse(Buffer.from(b.daten).toString("utf8")));
  } catch {
    return null;
  }
}

export async function ladeSeite(page: Page, url: string): Promise<void> {
  try {
    await page.goto(url, { waitUntil: "networkidle2", timeout: LADEN_MS });
  } catch (e) {
    // Seiten mit Dauerverbindungen werden nie ganz ruhig; was geladen ist, reicht, solange das Dokument da ist
    const bereit = await page.evaluate(() => document.readyState).catch(() => null);
    if (bereit !== "interactive" && bereit !== "complete") throw e;
  }
}

export async function scrolleDurch(page: Page): Promise<void> {
  await page.evaluate(
    async (maxHoehe: number, maxMs: number) => {
      document.querySelectorAll('img[loading="lazy"]').forEach((i) => i.setAttribute("loading", "eager"));
      const start = Date.now();
      const schritt = Math.max(300, Math.floor(window.innerHeight * 0.75));
      let y = 0;
      while (Date.now() - start < maxMs) {
        y += schritt;
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 120));
        const hoehe = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0);
        if (y + window.innerHeight >= hoehe || y >= maxHoehe) break;
      }
      await new Promise((r) => setTimeout(r, 400));
      window.scrollTo(0, 0);
    },
    MAX_SEITEN_HOEHE,
    SCROLLEN_MS,
  );
  await page.evaluate(async (ms: number) => {
    const offen = Array.from(document.images).filter((i) => !i.complete);
    const fertig = Promise.all(
      offen.map((i) => new Promise((r) => {
        i.addEventListener("load", r, { once: true });
        i.addEventListener("error", r, { once: true });
      })),
    );
    await Promise.race([Promise.all([fertig, document.fonts?.ready]), new Promise((r) => setTimeout(r, ms))]);
  }, BILDER_WARTEN_MS);
  await new Promise((r) => setTimeout(r, 500));
}

/** Streifen (JPEG, Base64) in einer Leinwand zusammensetzen und so kodieren, dass das Bild höchstens 2 MB hat. */
export async function setzeZusammen(browser: Browser, streifen: string[], seitenHoehe: number): Promise<Buffer> {
  const leinwand = await browser.newPage();
  try {
    for (const stufe of kodierStufen(seitenHoehe)) {
      const dataUrl = await leinwand.evaluate(
        async (teile: string[], faktor: number, qualitaet: number) => {
          const bilder = await Promise.all(
            teile.map(
              (t) =>
                new Promise<HTMLImageElement>((ok, fehler) => {
                  const img = new Image();
                  img.onload = () => ok(img);
                  img.onerror = () => fehler(new Error("Streifen nicht lesbar"));
                  img.src = `data:image/jpeg;base64,${t}`;
                }),
            ),
          );
          const breite = Math.round(bilder[0].naturalWidth * faktor);
          const hoehen = bilder.map((b) => Math.round(b.naturalHeight * faktor));
          const c = document.createElement("canvas");
          c.width = breite;
          c.height = hoehen.reduce((x, h) => x + h, 0);
          const ctx = c.getContext("2d");
          if (!ctx) throw new Error("Leinwand nicht verfügbar");
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, c.width, c.height);
          let y = 0;
          bilder.forEach((b, i) => {
            ctx.drawImage(b, 0, y, breite, hoehen[i]);
            y += hoehen[i];
          });
          return c.toDataURL("image/jpeg", qualitaet);
        },
        streifen,
        stufe.faktor,
        stufe.qualitaet,
      );
      const daten = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
      if (daten.length <= BILD_MAX_BYTES) return daten;
    }
    throw new BoardFehler("Der Screenshot wird auch in der kleinsten Stufe größer als 2 MB.", 422);
  } finally {
    await leinwand.close().catch(() => undefined);
  }
}

/** Speichert den Screenshot und löscht ältere derselben Zielseite. */
export async function speichereScreenshot(clientId: string, schluessel: string, jpeg: Buffer): Promise<{ bildId: string; stand: string }> {
  if (!(jpeg.length > 3 && jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg[2] === 0xff)) throw new BoardFehler("Der Screenshot ist kein JPEG.", 500);
  if (jpeg.length > BILD_MAX_BYTES) throw new BoardFehler("Der Screenshot ist größer als 2 MB.", 413);
  const name = screenshotName(schluessel);
  const bild = await prisma.boardBild.create({
    data: { clientId, name, mime: "image/jpeg", bytes: jpeg.length, daten: new Uint8Array(jpeg) },
    select: { id: true, createdAt: true },
  });
  await prisma.boardBild.deleteMany({ where: { clientId, name, id: { not: bild.id } } });
  return { bildId: bild.id, stand: bild.createdAt.toISOString() };
}

/**
 * Nimmt die Zielseite auf und speichert den Screenshot. `url` muss als Zielseite oder Funnel-Schritt des Kunden
 * vorkommen (Vergleich über `funnelSchluessel`), sonst 400. Geladen wird die Seite ohne Tracking-Parameter.
 */
export async function nimmScreenshotAuf(
  clientId: string,
  url: unknown,
  opt: { anfrage?: (url: string, gesperrt: boolean) => void } = {},
): Promise<ScreenshotErgebnis> {
  const start = Date.now();
  const { ladeUrl, schluessel } = pruefeScreenshotUrl(url);
  const erlaubt = await erlaubteZielseiten(clientId);
  if (!erlaubt.has(schluessel)) {
    throw new BoardFehler("Diese Seite kommt bei diesem Kunden weder als Zielseite einer Anzeige noch als Funnel-Schritt noch als Einstiegsseite einer Sitzung vor.", 400);
  }

  let browser: Browser | null = null;
  let gesperrt = 0;
  try {
    browser = (await launchBrowser()) as unknown as Browser;
    const page = await browser.newPage();
    page.setDefaultTimeout(60_000);
    await page.setUserAgent(IPHONE_UA);
    await page.setViewport({ width: SCREENSHOT_BREITE, height: SCREENSHOT_HOEHE, deviceScaleFactor: PIXELDICHTE, isMobile: true, hasTouch: true });
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (req.isInterceptResolutionHandled()) return;
      const sperren = anfrageGesperrt(req.url()) || req.resourceType() === "media" || req.resourceType() === "websocket";
      opt.anfrage?.(req.url(), sperren);
      if (sperren) {
        gesperrt++;
        void req.abort("blockedbyclient").catch(() => undefined);
        return;
      }
      void req.continue().catch(() => undefined);
    });
    page.on("dialog", (d) => void d.dismiss().catch(() => undefined));

    await ladeSeite(page, ladeUrl);
    await page.addStyleTag({ content: `${COOKIE_BANNER.join(",")}{display:none !important;visibility:hidden !important}` }).catch(() => undefined);
    await scrolleDurch(page);

    const seitenHoeheRoh = await page.evaluate(() => Math.ceil(Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)));
    const seitenHoehe = Math.max(SCREENSHOT_HOEHE, Math.min(seitenHoeheRoh, MAX_SEITEN_HOEHE));
    const streifen: string[] = [];
    for (let y = 0; y < seitenHoehe; y += STREIFEN) {
      const h = Math.min(STREIFEN, seitenHoehe - y);
      streifen.push(
        (await page.screenshot({ type: "jpeg", quality: 95, clip: { x: 0, y, width: SCREENSHOT_BREITE, height: h }, captureBeyondViewport: true, encoding: "base64" })) as string,
      );
    }
    // Seitenkarte im selben Lauf: die Seite steht nach dem Durchscrollen wieder oben, alle Bilder sind geladen
    let seitenkarte: Seitenkarte | null = null;
    try {
      const roh = (await page.evaluate(
        seitenkarteSkript({ fensterHoehe: SCREENSHOT_HOEHE, fensterBreite: SCREENSHOT_BREITE, maxAbschnitte: MAX_ABSCHNITTE, ueberschriftMax: ABSCHNITT_UEBERSCHRIFT_MAX, satzMax: ABSCHNITT_SATZ_MAX, knopfMax: ABSCHNITT_KNOPF_MAX, knoepfeMax: ABSCHNITT_KNOEPFE_MAX }),
      )) as SeitenkarteRoh;
      seitenkarte = seitenkarteAus(roh, { schluessel, quelle: "aufnahme", geraet: "handy", stand: new Date().toISOString() });
      if (!seitenkarte.abschnitte.length) seitenkarte = null;
    } catch (e) {
      console.error("[Funnel-Screenshot] Seitenkarte nicht lesbar", e instanceof Error ? e.message.slice(0, 200) : e);
    }
    const jpeg = await setzeZusammen(browser, streifen, seitenHoehe);
    const masse = bildMasse(jpeg);
    const seitenkarteVorher = await ladeSeitenkarte(clientId, schluessel).catch(() => null);
    const { bildId, stand } = await speichereScreenshot(clientId, schluessel, jpeg);
    if (seitenkarte) await speichereSeitenkarte(clientId, seitenkarte).catch((e) => console.error("[Funnel-Screenshot] Seitenkarte nicht gespeichert", e instanceof Error ? e.message.slice(0, 200) : e));
    return {
      bildId,
      url: bildUrlFuer(clientId, bildId),
      stand,
      schluessel,
      bytes: jpeg.length,
      breite: masse?.breite ?? 0,
      hoehe: masse?.hoehe ?? 0,
      seitenHoehe: seitenHoeheRoh,
      abgeschnitten: seitenHoeheRoh > MAX_SEITEN_HOEHE,
      gesperrt,
      dauerMs: Date.now() - start,
      seitenkarte,
      seitenkarteVorher,
    };
  } catch (e) {
    if (e instanceof BoardFehler) throw e;
    const text = e instanceof Error ? e.message : String(e);
    throw new BoardFehler(`Screenshot fehlgeschlagen: ${text}`, 502);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
  }
}
