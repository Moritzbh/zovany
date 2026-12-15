/**
 * FUNNEL-DURCHLAUF: der ganze Weg einer Zielseite bis in den Checkout, so wie ein Besucher ihn sieht.
 *
 * Ein Chromium im Handy-Format (wie `nimmScreenshotAuf`, Tracking und Besuchszählung gesperrt) öffnet die Zielseite und
 * klickt sich durch. Die Seitenart erkennt er an der Seite selbst (Kaufformular = Produktseite), nicht an der Adresse. Auf
 * einer Presale-Seite oder einem Editorial folgt er dem Shop-Link, auf den die Seite am häufigsten zeigt (führt je nach Funnel zur Produktseite, in den Warenkorb
 * oder direkt in den Checkout), auf der Produktseite „In den Warenkorb“, im Warenkorb (Seite oder Seitenleiste) „Zur
 * Kasse“. Jede Seite wird aufgenommen, der Checkout als letzte. Bestellt wird nie: im Checkout wird nichts ausgefüllt.
 *
 * Folgen: Der Lauf legt im Shop einen Warenkorb an und öffnet einen Checkout (in Shopify-Analytics „Checkout erreicht“).
 * Pixel und Analytics von Drittanbietern laden nicht, deshalb zählt Meta keinen AddToCart und kein InitiateCheckout aus
 * dem Browser. Ein Durchlauf gilt 24 Stunden: danach prüft ihn das Board beim Öffnen neu, der Cron stündlich, dazu der Knopf.
 *
 * Nach dem Kauf (Post-Purchase-Upsell, Danke-Seite) kommt der Lauf nicht: dafür bleibt der Plan-Schritt mit eigenem Bild.
 *
 * Gespeichert ohne Migration in `BoardBild`: je Schritt ein JPEG `durchlauf:<schluessel>:<n>`, die Zielseite zusätzlich
 * als normaler Screenshot `screenshot:<schluessel>`, dazu das Ergebnis als JSON `durchlauf-json:<schluessel>`. Ältere
 * Bilder derselben Zielseite werden gelöscht.
 */
import type { Browser, Page } from "puppeteer-core";
import { prisma } from "@/lib/prisma";
import { launchBrowser } from "@/lib/puppeteer";
import { BoardFehler, durchlaufJsonName, funnelSchluessel } from "@/services/kampagnen-board-service";
import type { FunnelDurchlauf, FunnelSeitenArt } from "@/types/kampagnen-board";
import {
  COOKIE_BANNER,
  IPHONE_UA,
  MAX_SEITEN_HOEHE,
  PIXELDICHTE,
  SCREENSHOT_BREITE,
  SCREENSHOT_HOEHE,
  STREIFEN,
  anfrageGesperrt,
  erlaubteZielseiten,
  ladeSeite,
  pruefeScreenshotUrl,
  scrolleDurch,
  setzeZusammen,
  speichereScreenshot,
} from "@/services/funnel-screenshot-service";

export type SeitenArt = FunnelSeitenArt;

export const ART_LABEL: Record<SeitenArt, string> = {
  presale: "Presale / Editorial",
  pdp: "Produktseite",
  kollektion: "Kollektion",
  startseite: "Startseite",
  warenkorb: "Warenkorb",
  checkout: "Checkout",
  sonstige: "Seite",
};

export type Durchlauf = FunnelDurchlauf;
type DurchlaufSchritt = FunnelDurchlauf["schritte"][number];

const MAX_SCHRITTE = 6;
const KLICK_WARTEN_MS = 20_000;

const durchlaufBildName = (schluessel: string, n: number): string => `durchlauf:${schluessel}:${n}`;

// ─────────────────────────────── Seitenart (rein, getestet) ───────────────────────────────

export function seitenArt(url: string): SeitenArt {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "sonstige";
  }
  const pfad = u.pathname.toLowerCase().replace(/\/+$/, "") || "/";
  if (/^checkout\./i.test(u.hostname) || /\/checkouts?(\/|$)/.test(pfad)) return "checkout";
  if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?cart$/.test(pfad)) return "warenkorb";
  if (/\/products\/[^/]+$/.test(pfad)) return u.searchParams.get("view") ? "presale" : "pdp";
  if (/\/collections\/[^/]+$/.test(pfad) || pfad === "/collections") return "kollektion";
  if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?)?$/.test(pfad) || pfad === "/") return "startseite";
  return "presale";
}

/** Adresse ohne Tracking und ohne Sitzungsschlüssel; bei Warenkorb und Checkout null */
export function schrittUrl(url: string, art: SeitenArt): string | null {
  if (art === "checkout" || art === "warenkorb") return null;
  try {
    const u = new URL(url);
    const view = u.searchParams.get("view");
    return `${u.origin}${u.pathname}${view ? `?view=${encodeURIComponent(view)}` : ""}`;
  } catch {
    return null;
  }
}

// ─────────────────────────────── Im Browser ───────────────────────────────

async function einrichten(browser: Browser): Promise<Page> {
  const page = await browser.newPage();
  page.setDefaultTimeout(60_000);
  await page.setUserAgent(IPHONE_UA);
  await page.setViewport({ width: SCREENSHOT_BREITE, height: SCREENSHOT_HOEHE, deviceScaleFactor: PIXELDICHTE, isMobile: true, hasTouch: true });
  await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await page.setRequestInterception(true);
  page.on("request", (req) => {
    if (req.isInterceptResolutionHandled()) return;
    if (anfrageGesperrt(req.url()) || req.resourceType() === "media" || req.resourceType() === "websocket") {
      void req.abort("blockedbyclient").catch(() => undefined);
      return;
    }
    void req.continue().catch(() => undefined);
  });
  page.on("dialog", (d) => void d.dismiss().catch(() => undefined));
  // Manche Bundler (esbuild im Testskript) hängen __name an Funktionen, die per evaluate in die Seite gehen
  await page.evaluateOnNewDocument("globalThis.__name = globalThis.__name || ((f) => f);");
  return page;
}

async function bannerAus(page: Page): Promise<void> {
  await page.addStyleTag({ content: `${COOKIE_BANNER.join(",")}{display:none !important;visibility:hidden !important}` }).catch(() => undefined);
}

/** Ganze Seite als JPEG (durchgescrollt, in Streifen, zusammengesetzt) */
async function ganzeSeite(page: Page, browser: Browser): Promise<Buffer> {
  await bannerAus(page);
  await scrolleDurch(page);
  const roh = await page.evaluate(() => Math.ceil(Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0)));
  const hoehe = Math.max(SCREENSHOT_HOEHE, Math.min(roh, MAX_SEITEN_HOEHE));
  const streifen: string[] = [];
  for (let y = 0; y < hoehe; y += STREIFEN) {
    const h = Math.min(STREIFEN, hoehe - y);
    streifen.push((await page.screenshot({ type: "jpeg", quality: 95, clip: { x: 0, y, width: SCREENSHOT_BREITE, height: h }, captureBeyondViewport: true, encoding: "base64" })) as string);
  }
  return setzeZusammen(browser, streifen, hoehe);
}

/** Nur der sichtbare Bildschirm (Warenkorb als Seitenleiste über der Seite) */
async function bildschirm(page: Page, browser: Browser): Promise<Buffer> {
  const b64 = (await page.screenshot({ type: "jpeg", quality: 95, encoding: "base64" })) as string;
  return setzeZusammen(browser, [b64], SCREENSHOT_HOEHE);
}

type Ziel = "kauf" | "warenkorb-kasse" | "cta";

/**
 * Markiert den Knopf, den ein Besucher als Nächstes drückt, mit `data-zv-ziel` und gibt seinen Text zurück.
 * kauf: „In den Warenkorb“ einer Produktseite. warenkorb-kasse: „Zur Kasse“ (Seite oder sichtbare Seitenleiste).
 * cta: Haupt-Knopf einer Presale-Seite (Kauf-Formular, Link in Warenkorb oder Checkout, Link auf eine Produktseite,
 * sonst der erste sichtbare Knopf mit Kauf-Wort).
 */
async function markiere(page: Page, ziel: Ziel): Promise<string | null> {
  return page.evaluate((ziel: Ziel) => {
    document.querySelectorAll("[data-zv-ziel]").forEach((e) => e.removeAttribute("data-zv-ziel"));
    const sichtbar = (e: Element) => {
      const r = (e as HTMLElement).getBoundingClientRect();
      const st = getComputedStyle(e as HTMLElement);
      return r.width > 30 && r.height > 20 && st.visibility !== "hidden" && st.display !== "none" && Number(st.opacity) > 0.05 && !(e as HTMLButtonElement).disabled;
    };
    const text = (e: Element) => ((e as HTMLElement).innerText || (e as HTMLInputElement).value || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ");
    const KAUF = /(in den warenkorb|warenkorb|add to cart|add to bag|jetzt kaufen|kaufen|bestellen|order|buy|shop now|jetzt sichern|sichern|claim|get (my|your|it)|try|zum angebot|angebot|weiter|check ?availability|verfügbarkeit)/i;
    const KASSE = /(kasse|checkout|check out|bezahlen|zur zahlung|weiter zur)/i;
    const alle = (sel: string) => Array.from(document.querySelectorAll(sel)).filter(sichtbar);
    let treffer: Element | undefined;
    if (ziel === "kauf") {
      treffer =
        alle('form[action*="/cart/add"] button[type="submit"], form[action*="/cart/add"] [name="add"], form[action*="/cart/add"] input[type="submit"]')[0] ??
        alle('button[name="add"], [data-add-to-cart], .product-form__submit, button[id*="AddToCart" i]')[0] ??
        alle("button, a[href]").find((e) => /(in den warenkorb|add to cart|add to bag|jetzt kaufen|buy now)/i.test(text(e)));
    } else if (ziel === "warenkorb-kasse") {
      treffer =
        alle('button[name="checkout"], input[name="checkout"], a[href*="/checkout"], [name="checkout"]')[0] ??
        alle("button, a[href]").find((e) => KASSE.test(text(e)));
    } else {
      // Ziel der Seite: der Shop-Link, auf den die Seite am häufigsten zeigt (Editorials wiederholen ihren CTA), ohne
      // Kopf, Navigation und Fuß. Warenkorb- und Checkout-Links vor Produktseiten vor Kollektionen. Gleiche Adresse mit
      // anderem view zählt als andere Seite (Editorial und Produktseite liegen oft unter demselben Pfad).
      const form = alle('form[action*="/cart/add"] button[type="submit"], form[action*="/cart/add"] [name="add"]')[0];
      const norm = (href: string): string | null => {
        try {
          const u = new URL(href, location.href);
          if (u.host !== location.host) return null;
          const view = u.searchParams.get("view");
          return `${u.pathname.replace(/\/+$/, "")}${view ? `?view=${view}` : ""}`;
        } catch {
          return null;
        }
      };
      const hier = norm(location.href);
      const rang = (n: string) => (/\/(cart\/(\d|add)|checkouts?\b)/i.test(n) ? 3 : /\/products\//i.test(n) ? 2 : /\/collections\//i.test(n) ? 1 : 0);
      const zaehler = new Map<string, { n: number; erstes: HTMLAnchorElement }>();
      for (const a of Array.from(document.querySelectorAll("a[href]")) as HTMLAnchorElement[]) {
        if (a.closest("header, nav, footer, [role='navigation'], .header, #shopify-section-header, .drawer, cart-drawer")) continue;
        const n = norm(a.getAttribute("href") ?? "");
        if (!n || n === hier || !rang(n)) continue;
        const x = zaehler.get(n);
        if (x) x.n++;
        else zaehler.set(n, { n: 1, erstes: a });
      }
      const bestes = [...zaehler.entries()].sort((x, y) => rang(y[0]) - rang(x[0]) || y[1].n - x[1].n)[0];
      // Sichtbares Exemplar des Links nehmen, sonst das erste (der Klick scrollt es ins Bild)
      const sichtbarerLink = bestes ? (Array.from(document.querySelectorAll("a[href]")) as HTMLAnchorElement[]).find((a) => norm(a.getAttribute("href") ?? "") === bestes[0] && sichtbar(a)) ?? bestes[1].erstes : undefined;
      treffer =
        (bestes && rang(bestes[0]) === 3 ? sichtbarerLink : undefined) ??
        form ??
        sichtbarerLink ??
        alle("button, a[href]").find((e) => KAUF.test(text(e)) && !/(menü|menu|suche|search|login|konto|account)/i.test(text(e)));
    }
    if (!treffer) return null;
    treffer.setAttribute("data-zv-ziel", "1");
    (treffer as HTMLElement).scrollIntoView({ block: "center" });
    return text(treffer).slice(0, 80) || "Knopf";
  }, ziel);
}

/** Wartet bis zu 20 s, bis die Seite sichtbaren Inhalt hat (Eingabefelder oder genug Text), dann noch kurz für Bilder */
async function warteAufInhalt(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () => {
        const text = (document.body?.innerText ?? "").replace(/\s+/g, " ").trim().length;
        const felder = Array.from(document.querySelectorAll("input, button")).filter((e) => (e as HTMLElement).getBoundingClientRect().height > 10).length;
        return text > 200 && felder >= 3;
      },
      { timeout: 20_000, polling: 300 },
    )
    .catch(() => undefined);
  await new Promise((r) => setTimeout(r, 1_500));
}

/** Hat die Seite einen sichtbaren „In den Warenkorb“-Knopf (Shopify-Produktformular)? */
async function hatKaufformular(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('form[action*="/cart/add"] button[type="submit"], form[action*="/cart/add"] [name="add"], form[action*="/cart/add"] input[type="submit"]')).some((e) => {
      const r = (e as HTMLElement).getBoundingClientRect();
      const st = getComputedStyle(e as HTMLElement);
      return r.width > 30 && r.height > 20 && st.visibility !== "hidden" && st.display !== "none";
    }),
  );
}

/** Markierten Knopf drücken und warten, bis die nächste Seite steht oder sich nichts mehr tut */
async function druecke(page: Page): Promise<boolean> {
  const vorher = page.url();
  const nav = page.waitForNavigation({ waitUntil: "networkidle2", timeout: KLICK_WARTEN_MS }).catch(() => null);
  await page.click('[data-zv-ziel="1"]').catch(async () => {
    await page.evaluate(() => (document.querySelector('[data-zv-ziel="1"]') as HTMLElement | null)?.click()).catch(() => undefined);
  });
  await Promise.race([nav, new Promise((r) => setTimeout(r, 6_000))]);
  if (page.url() !== vorher) await nav;
  await new Promise((r) => setTimeout(r, 1_200));
  return page.url() !== vorher;
}

/** Ist nach „In den Warenkorb“ eine Warenkorb-Seitenleiste offen (mit Knopf zur Kasse)? */
async function seitenleisteOffen(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const kandidaten = Array.from(
      document.querySelectorAll('cart-drawer, cart-notification, #CartDrawer, #cart-drawer, [id*="cart-drawer" i], [class*="cart-drawer" i], [class*="CartDrawer"], [class*="mini-cart" i], [id*="mini-cart" i], [class*="side-cart" i], [aria-label*="cart" i][role="dialog"], [aria-label*="warenkorb" i]'),
    );
    return kandidaten.some((e) => {
      const r = (e as HTMLElement).getBoundingClientRect();
      const st = getComputedStyle(e as HTMLElement);
      const drin = r.width > 150 && r.height > 150 && r.right > 50 && r.left < window.innerWidth - 50 && st.visibility !== "hidden" && st.display !== "none";
      return drin && !!e.querySelector('[name="checkout"], a[href*="/checkout"], button');
    });
  });
}

// ─────────────────────────────── Lauf ───────────────────────────────

export interface LaufBild {
  art: SeitenArt;
  label: string;
  url: string | null;
  jpeg: Buffer;
}

/** Der Lauf im Browser, ohne Datenbank (auch für scripts/test-funnel-durchlauf.ts). `ladeUrl` ist schon geprüft. */
export async function laufeImBrowser(ladeUrl: string): Promise<{ bilder: LaufBild[]; abbruch: string | null }> {
  let browser: Browser | null = null;
  const bilder: LaufBild[] = [];
  let abbruch: string | null = null;
  try {
    browser = (await launchBrowser()) as unknown as Browser;
    const page = await einrichten(browser);
    await ladeSeite(page, ladeUrl);

    for (let i = 0; i < MAX_SCHRITTE; i++) {
      const jetzt = page.url();
      const nachUrl = seitenArt(jetzt);
      // Source of truth ist die Seite selbst: mit Kaufformular ist es eine Produktseite, egal unter welcher Adresse
      // Produktseiten mit Direkt-Kauf (Knopf führt per Warenkorb-Link in den Checkout) tragen pdp oder produkt im view
      const pdpView = /[?&]view=[^&]*(pdp|produkt|product)/i.test(jetzt);
      const art: SeitenArt =
        nachUrl === "checkout" || nachUrl === "warenkorb" ? nachUrl : (await hatKaufformular(page)) || pdpView ? "pdp" : nachUrl === "pdp" ? "presale" : nachUrl;
      if (art === "checkout") {
        // Checkout baut sich per JavaScript auf: warten, bis Felder und Text stehen (sonst ist das Bild leer), nichts ausfüllen
        await warteAufInhalt(page);
        bilder.push({ art, label: ART_LABEL.checkout, url: null, jpeg: await ganzeSeite(page, browser) });
        break;
      }
      bilder.push({ art, label: ART_LABEL[art], url: schrittUrl(jetzt, art), jpeg: await ganzeSeite(page, browser) });
      await page.evaluate(() => window.scrollTo(0, 0));

      if (art === "warenkorb") {
        if (!(await markiere(page, "warenkorb-kasse"))) {
          abbruch = "Im Warenkorb kein Knopf zur Kasse gefunden.";
          break;
        }
        if (!(await druecke(page))) {
          abbruch = "Der Knopf zur Kasse führt nicht weiter.";
          break;
        }
        continue;
      }

      const ziel: Ziel = art === "pdp" ? "kauf" : "cta";
      // Produktseiten mit Direkt-Kauf haben kein Warenkorb-Formular, dann gilt ihr Haupt-Link (Warenkorb- oder Checkout-Link)
      const knopf = (await markiere(page, ziel)) ?? (ziel === "kauf" ? await markiere(page, "cta") : null);
      if (!knopf) {
        abbruch = art === "pdp" ? "Auf der Produktseite keinen Kaufknopf gefunden." : `Auf der ${ART_LABEL[art]} keinen Knopf zum Weitergehen gefunden.`;
        break;
      }
      if (await druecke(page)) continue;

      // Gleiche Seite: Warenkorb als Seitenleiste, sonst über /cart weiter
      await bannerAus(page);
      if (await seitenleisteOffen(page)) {
        bilder.push({ art: "warenkorb", label: "Warenkorb (Seitenleiste)", url: null, jpeg: await bildschirm(page, browser) });
        if ((await markiere(page, "warenkorb-kasse")) && (await druecke(page))) continue;
        abbruch = "In der Warenkorb-Seitenleiste führt kein Knopf zur Kasse.";
        break;
      }
      await ladeSeite(page, new URL("/cart", page.url()).toString());
      const leer = await page.evaluate(() => !document.querySelector('[name="checkout"], a[href*="/checkout"], form[action*="/cart"] [name="updates[]"]'));
      if (leer) {
        abbruch = `„${knopf}“ hat nichts in den Warenkorb gelegt.`;
        break;
      }
      // Der Warenkorb wird im nächsten Durchgang als Seite aufgenommen
    }
    if (!abbruch && bilder.at(-1)?.art !== "checkout") abbruch = "Nach sechs Seiten noch nicht im Checkout.";
    // Ein fast leeres Bild heißt: die Seite stand noch nicht. Dann gilt der Lauf als abgebrochen und wird bald wiederholt
    const leer = bilder.find((b) => b.jpeg.length < 20_000);
    if (!abbruch && leer) abbruch = `${leer.label} wurde leer aufgenommen, neuer Versuch folgt.`;
  } catch (e) {
    if (e instanceof BoardFehler) throw e;
    abbruch = `Lauf abgebrochen: ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}`;
    if (!bilder.length) throw new BoardFehler(`Die Zielseite lädt nicht: ${abbruch}`, 502);
  } finally {
    if (browser) await browser.close().catch(() => undefined);
  }

  return { bilder, abbruch };
}

export async function durchlaufe(clientId: string, url: unknown): Promise<Durchlauf> {
  const { ladeUrl, schluessel } = pruefeScreenshotUrl(url);
  const erlaubt = await erlaubteZielseiten(clientId);
  if (!erlaubt.has(schluessel)) throw new BoardFehler("Diese Seite kommt bei diesem Kunden nicht als Zielseite vor.", 400);

  const { bilder, abbruch } = await laufeImBrowser(ladeUrl);

  // Speichern: Zielseite als normaler Screenshot (Vorschaubild überall), Folgeschritte als eigene Bilder
  const schritte: DurchlaufSchritt[] = [];
  const neueIds: string[] = [];
  for (const [n, b] of bilder.entries()) {
    if (n === 0) {
      const { bildId } = await speichereScreenshot(clientId, schluessel, b.jpeg);
      schritte.push({ art: b.art, label: b.label, url: b.url, bildId });
      continue;
    }
    const x = await prisma.boardBild.create({
      data: { clientId, name: durchlaufBildName(schluessel, n), mime: "image/jpeg", bytes: b.jpeg.length, daten: new Uint8Array(b.jpeg) },
      select: { id: true },
    });
    neueIds.push(x.id);
    schritte.push({ art: b.art, label: b.label, url: b.url, bildId: x.id });
  }
  await prisma.boardBild.deleteMany({ where: { clientId, name: { startsWith: `durchlauf:${schluessel}:` }, id: { notIn: neueIds } } });
  const ergebnis: Durchlauf = { schluessel, stand: new Date().toISOString(), schritte, abbruch };
  const json = Buffer.from(JSON.stringify(ergebnis), "utf8");
  const j = await prisma.boardBild.create({ data: { clientId, name: durchlaufJsonName(schluessel), mime: "application/json", bytes: json.length, daten: new Uint8Array(json) }, select: { id: true } });
  await prisma.boardBild.deleteMany({ where: { clientId, name: durchlaufJsonName(schluessel), id: { not: j.id } } });
  return ergebnis;
}

/**
 * Zielseiten, die heute einen Durchlauf brauchen: Ziel-URLs aktiver Anzeigen, ohne Durchlauf oder älter als `frischStunden`,
 * älteste zuerst.
 */
export async function faelligeDurchlaeufe(frischStunden = 20): Promise<{ clientId: string; url: string; schluessel: string; alt: number }[]> {
  const ads = await prisma.metaAd.findMany({ where: { effectiveStatus: "ACTIVE", linkUrl: { not: null } }, select: { clientId: true, linkUrl: true }, distinct: ["clientId", "linkUrl"] });
  const je = new Map<string, { clientId: string; url: string; schluessel: string }>();
  for (const a of ads) {
    const k = funnelSchluessel(a.linkUrl);
    if (k && a.linkUrl && !je.has(`${a.clientId}|${k}`)) je.set(`${a.clientId}|${k}`, { clientId: a.clientId, url: a.linkUrl, schluessel: k });
  }
  if (!je.size) return [];
  const staende = await prisma.boardBild.findMany({ where: { name: { startsWith: durchlaufJsonName("") } }, select: { clientId: true, name: true, createdAt: true, daten: true } });
  // Abgebrochene Läufe (nicht bis in den Checkout) schon nach einer Stunde wieder
  const stand = new Map(
    staende.map((s) => {
      let abbruch = false;
      try {
        abbruch = !!(JSON.parse(Buffer.from(s.daten).toString("utf8")) as { abbruch?: string | null }).abbruch;
      } catch {
        abbruch = true;
      }
      return [`${s.clientId}|${(s.name ?? "").slice(durchlaufJsonName("").length)}` as string, { t: s.createdAt.getTime(), abbruch }] as const;
    }),
  );
  const jetzt = Date.now();
  return [...je.entries()]
    .map(([k, v]) => ({ ...v, alt: stand.get(k)?.t ?? 0, abbruch: stand.get(k)?.abbruch ?? false }))
    .filter((x) => x.alt < jetzt - (x.abbruch ? 3_600_000 : frischStunden * 3_600_000))
    .map(({ abbruch: _abbruch, ...x }) => x)
    .sort((a, b) => a.alt - b.alt);
}
