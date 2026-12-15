/**
 * SEITENKARTE aus dem Dokument lesen: welche Abschnitte hat die Seite, wo liegen sie, was steht darin.
 *
 * EINE Funktion für zwei Orte: im Browser liest sie das Dokument der Live-Ansicht (iframe gleicher Herkunft, ohne
 * Skripte), im Screenshot-Lauf läuft sie über `page.evaluate` in Chromium. Sie darf deshalb nichts von außerhalb
 * benutzen: keine Importe, keine Konstanten des Moduls, alles steht in ihr selbst. Sie liefert nur Merkmale; die Art
 * eines Abschnitts bestimmt danach `abschnittArt` (src/lib/seite-lesen.ts), an beiden Orten dieselbe Regel.
 *
 * Abschnitte: Elemente mit `id^="shopify-section"`, sonst die Kinder von `main`, sonst `section`. Ein Abschnitt, der
 * höher als gut zwei Bildschirme ist, wird in seine Teile zerlegt (innere `section`, sonst gestapelte Kinder), damit
 * eine Landingpage aus einer einzigen Shopify-Section nicht als ein Block dasteht. Fixierte und unsichtbare Elemente
 * zählen nicht. Texte werden gekürzt gelesen, nie ganze Seiten.
 */

export interface AbschnittMerkmale {
  tag: string;
  id: string | null;
  /** Klassen des Elements und seiner nächsten Kinder, klein geschrieben, gekürzt */
  klassen: string;
  oben: number;
  unten: number;
  ueberschrift: string | null;
  ersterSatz: string | null;
  textLaenge: number;
  bilder: number;
  bildDateien: string[];
  videos: number;
  knoepfe: string[];
  links: number;
  /** Formular `/cart/add` im Abschnitt */
  kaufFormular: boolean;
  /** Link direkt in den Warenkorb oder Checkout (`/cart/123:1`) */
  kaufLink: boolean;
  preis: boolean;
  details: number;
  sterne: number;
  bewertungsWidget: boolean;
  galerie: boolean;
  tabellen: number;
  formularFelder: number;
  produktKarten: number;
  imKopf: boolean;
  imFuss: boolean;
}

export interface SeitenkarteRoh {
  seitenHoehe: number;
  fensterHoehe: number;
  fensterBreite: number;
  kaufblock: { oben: number; unten: number } | null;
  kaufknopfOben: number | null;
  /** mehr Abschnitte gefunden als geliefert */
  gekuerzt: boolean;
  abschnitte: AbschnittMerkmale[];
}

export interface SeitenkarteOptionen {
  /** Höhe und Breite eines Bildschirms in CSS-Pixeln (in der Live-Ansicht ist das iframe so hoch wie die Seite, deshalb von außen) */
  fensterHoehe: number;
  fensterBreite: number;
  maxAbschnitte: number;
  ueberschriftMax: number;
  satzMax: number;
  knopfMax: number;
  knoepfeMax: number;
}

export function leseSeitenkarteImDokument(doc: Document, win: Window, opt: SeitenkarteOptionen): SeitenkarteRoh {
  const scrollY = win.scrollY || doc.documentElement.scrollTop || 0;
  const seitenHoehe = Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body ? doc.body.scrollHeight : 0));
  const STICKY = ".mt-sticky, mt-sticky-atc, .klangwerk-sticky-atc";
  const KAUFBLOCK = "[data-kaufblock], .product__info-container, .ha-buy, product-info";
  // `product-info` umschließt bei Dawn auch die Galerie und wird deshalb zerlegt, der Behälter mit Preis und Knopf nicht
  const KAUFBLOCK_GANZ = "[data-kaufblock], .product__info-container, .ha-buy";
  const VERSTECKT = "script, style, noscript, template, [hidden], .visually-hidden, .sr-only, .hidden";
  const GALERIE = "media-gallery, [data-ha-gal], [data-galerie], .product__media-list, [class*='product-gallery'], [class*='product__media']";
  const BEWERTUNG = "[class*='review'], [id*='review'], [class*='jdgm'], [class*='judge'], [class*='loox'], [class*='trustpilot'], [class*='bewertung'], [class*='testimonial'], [data-reviews]";

  const sauber = function (t: string | null | undefined): string {
    return String(t || "").replace(/\s+/g, " ").trim();
  };
  const kuerze = function (t: string, max: number): string {
    return t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t;
  };
  const stil = function (el: Element): CSSStyleDeclaration | null {
    try {
      return win.getComputedStyle(el);
    } catch {
      return null;
    }
  };
  const sichtbar = function (el: Element, minHoehe: number): boolean {
    const r = el.getBoundingClientRect();
    if (r.height < minHoehe || r.width < 40) return false;
    const s = stil(el);
    if (!s) return true;
    if (s.display === "none" || s.visibility === "hidden" || s.position === "fixed") return false;
    return true;
  };
  const lage = function (el: Element): { oben: number; unten: number } {
    const r = el.getBoundingClientRect();
    return { oben: Math.max(0, Math.round(r.top + scrollY)), unten: Math.max(0, Math.round(r.bottom + scrollY)) };
  };
  const aussen = function (liste: Element[]): Element[] {
    return liste.filter(function (el) {
      return !liste.some(function (o) {
        return o !== el && o.contains(el);
      });
    });
  };
  const sichtbareKinder = function (el: Element): Element[] {
    return Array.prototype.slice.call(el.children).filter(function (k: Element) {
      const tag = k.tagName.toLowerCase();
      return tag !== "script" && tag !== "style" && tag !== "link" && tag !== "template" && tag !== "noscript" && sichtbar(k, 24);
    });
  };

  // ── Abschnitte finden
  let wurzeln: Element[] = aussen(Array.prototype.slice.call(doc.querySelectorAll("[id^='shopify-section']")).filter(function (el: Element) {
    return sichtbar(el, 8);
  }));
  if (wurzeln.length < 3) {
    const main = doc.querySelector("main");
    const ausMain: Element[] = main ? sichtbareKinder(main) : [];
    if (ausMain.length >= 2 || (ausMain.length === 1 && wurzeln.length === 0)) {
      const kopfFuss: Element[] = Array.prototype.slice.call(doc.querySelectorAll("body > header, body > footer, body > [id*='header'], body > [id*='footer']")).filter(function (el: Element) {
        return sichtbar(el, 8) && !(main && (main.contains(el) || el.contains(main)));
      });
      wurzeln = aussen(kopfFuss.concat(ausMain));
    }
  }
  if (wurzeln.length < 2) {
    const sektionen: Element[] = aussen(Array.prototype.slice.call(doc.querySelectorAll("section")).filter(function (el: Element) {
      return sichtbar(el, 24);
    }));
    if (sektionen.length >= 2) wurzeln = sektionen;
  }
  if (!wurzeln.length && doc.body) wurzeln = sichtbareKinder(doc.body);

  const grenze = opt.fensterHoehe * 2.2;
  // Kaufblock, Bewertungen und FAQ bleiben ein Abschnitt, auch wenn sie lang sind
  const bleibtGanz = function (el: Element): boolean {
    const merkmal = ((typeof el.className === "string" ? el.className : "") + " " + (el.id || "") + " " + el.tagName).toLowerCase();
    if (/review|bewertung|testimonial|jdgm|loox|faq|accordion|akkordeon/.test(merkmal)) return true;
    try {
      return el.matches(KAUFBLOCK_GANZ);
    } catch {
      return false;
    }
  };
  const zerlege = function (el: Element, tiefe: number): Element[] {
    const r = el.getBoundingClientRect();
    if (r.height <= grenze || tiefe >= 4) return [el];
    if (bleibtGanz(el)) return [el];
    const innen: Element[] = aussen(Array.prototype.slice.call(el.querySelectorAll("section, [id^='shopify-section']")).filter(function (k: Element) {
      return k !== el && sichtbar(k, 60);
    }));
    const summe = innen.reduce(function (n, k) {
      return n + k.getBoundingClientRect().height;
    }, 0);
    let teile: Element[] = [];
    if (innen.length >= 2 && summe >= r.height * 0.6) teile = innen;
    else {
      let huelle: Element = el;
      let kinder = sichtbareKinder(huelle);
      let runden = 0;
      while (kinder.length === 1 && kinder[0].getBoundingClientRect().height >= r.height * 0.9 && runden < 6) {
        huelle = kinder[0];
        if (bleibtGanz(huelle)) return [el];
        kinder = sichtbareKinder(huelle);
        runden++;
      }
      const hoch = kinder.filter(function (k) {
        return k.getBoundingClientRect().height >= 60;
      });
      let gestapelt = hoch.length >= 2;
      for (let i = 1; i < hoch.length && gestapelt; i++) {
        if (hoch[i].getBoundingClientRect().top < hoch[i - 1].getBoundingClientRect().bottom - 12) gestapelt = false;
      }
      if (gestapelt) teile = hoch;
    }
    if (teile.length < 2) return [el];
    let aus: Element[] = [];
    for (let i = 0; i < teile.length; i++) aus = aus.concat(zerlege(teile[i], tiefe + 1));
    return aus;
  };
  let elemente: Element[] = [];
  for (let i = 0; i < wurzeln.length; i++) elemente = elemente.concat(zerlege(wurzeln[i], 0));
  elemente.sort(function (a, b) {
    return a.getBoundingClientRect().top - b.getBoundingClientRect().top;
  });
  const gekuerzt = elemente.length > opt.maxAbschnitte;
  if (gekuerzt) elemente = elemente.slice(0, opt.maxAbschnitte);

  // ── Merkmale je Abschnitt
  const dateiVon = function (el: Element): string | null {
    const roh = el.getAttribute("src") || el.getAttribute("data-src") || (el.getAttribute("srcset") || "").split(",")[0].trim().split(" ")[0] || el.getAttribute("poster") || "";
    if (!roh || roh.indexOf("data:") === 0) return null;
    const ohne = roh.split("#")[0].split("?")[0];
    const name = ohne.slice(ohne.lastIndexOf("/") + 1);
    // Shopify hängt die Größe an den Namen (`bild_800x.jpg`), für den Vergleich zählt die Datei
    return name ? name.replace(/_(\d+x\d*|\d*x\d+|pico|icon|thumb|small|compact|medium|large|grande|master)(@\dx)?(?=\.[a-z0-9]+$)/i, "").slice(0, 120) : null;
  };
  const textVon = function (el: Element): string {
    const h = el as HTMLElement;
    return sauber(typeof h.innerText === "string" && h.innerText ? h.innerText : el.textContent);
  };
  // Text ohne das, was nur Vorleser hören (z. B. „Medien 1 in Modal öffnen“)
  const sichtbarerText = function (el: Element, max: number): string {
    const lauf = doc.createTreeWalker(el, 4);
    let aus = "";
    let knoten = lauf.nextNode();
    while (knoten && aus.length < max) {
      const eltern = knoten.parentElement;
      if (eltern && !eltern.closest(VERSTECKT)) aus += " " + (knoten.nodeValue || "");
      knoten = lauf.nextNode();
    }
    return sauber(aus);
  };
  const ersterSatz = function (el: Element, ueberschrift: string | null): string | null {
    const kandidaten: Element[] = Array.prototype.slice.call(el.querySelectorAll("p, li, blockquote, summary, h4, h5, span, div"));
    for (let i = 0; i < kandidaten.length && i < 400; i++) {
      const k = kandidaten[i];
      if (k.closest(VERSTECKT) || k.closest("nav, [aria-hidden='true']") || !sichtbar(k, 8)) continue;
      const tag = k.tagName.toLowerCase();
      // Behälter zählen nur, wenn sie selbst Text tragen
      if ((tag === "div" || tag === "span") && k.children.length > 0) continue;
      const t = sichtbarerText(k, 600);
      if (t.length < 20 || t === ueberschrift) continue;
      const m = t.match(/^.{15,}?[.!?](?=\s|$)/);
      return kuerze(m ? m[0] : t, opt.satzMax);
    }
    return null;
  };

  const abschnitte: AbschnittMerkmale[] = elemente.map(function (el) {
    const l = lage(el);
    const kinderKlassen = Array.prototype.slice
      .call(el.querySelectorAll(":scope > *, :scope > * > *"))
      .slice(0, 12)
      .map(function (k: Element) {
        return (typeof k.className === "string" ? k.className : "") + " " + (k.id || "") + " " + k.tagName.toLowerCase();
      })
      .join(" ");
    const klassen = sauber((typeof el.className === "string" ? el.className : "") + " " + (el.id || "") + " " + kinderKlassen).toLowerCase().slice(0, 600);
    const kopfEl: Element | null = (function () {
      const hs = el.querySelectorAll("h1, h2, h3");
      for (let i = 0; i < hs.length; i++) if (sichtbar(hs[i], 8) && !hs[i].closest(VERSTECKT) && sichtbarerText(hs[i], 300)) return hs[i];
      return null;
    })();
    const ueberschrift = kopfEl ? kuerze(sichtbarerText(kopfEl, 300), opt.ueberschriftMax) : null;
    const text = textVon(el);
    const medien: Element[] = Array.prototype.slice.call(el.querySelectorAll("img, video, picture > source")).filter(function (m: Element) {
      return m.tagName.toLowerCase() === "source" ? false : sichtbar(m, 40);
    });
    const dateien: string[] = [];
    for (let i = 0; i < medien.length && dateien.length < 12; i++) {
      const d = dateiVon(medien[i]);
      if (d && dateien.indexOf(d) < 0) dateien.push(d);
    }
    const knoepfe: string[] = [];
    const knopfEl = el.querySelectorAll("button, input[type='submit'], a[class*='button'], a[class*='btn'], a[role='button'], [class*='cta'] a, a[class*='cta']");
    for (let i = 0; i < knopfEl.length && knoepfe.length < opt.knoepfeMax; i++) {
      const k = knopfEl[i];
      if (!sichtbar(k, 8)) continue;
      const t = kuerze(sauber(k.textContent || k.getAttribute("value") || k.getAttribute("aria-label")), opt.knopfMax);
      if (t && knoepfe.indexOf(t) < 0) knoepfe.push(t);
    }
    let kaufLink = false;
    const as = el.querySelectorAll("a[href]");
    for (let i = 0; i < as.length && !kaufLink; i++) {
      const h = as[i].getAttribute("href") || "";
      if (/\/cart\/\d+:\d+/.test(h) || /\/checkouts?\//.test(h)) kaufLink = true;
    }
    const felder = Array.prototype.slice.call(el.querySelectorAll("form input[type='email'], form input[type='text'], form input[type='tel'], form textarea")).filter(function (f: Element) {
      return !f.closest("form[action*='/cart']") && !f.closest("form[action*='/search']") && sichtbar(f, 8);
    }).length;
    const kopfTag = el.tagName.toLowerCase();
    return {
      tag: kopfTag,
      id: el.id ? el.id.slice(0, 120) : null,
      klassen: klassen,
      oben: l.oben,
      unten: l.unten,
      ueberschrift: ueberschrift,
      ersterSatz: ersterSatz(el, ueberschrift),
      textLaenge: text.length,
      bilder: medien.length,
      bildDateien: dateien,
      videos: el.querySelectorAll("video, iframe[src*='youtube'], iframe[src*='vimeo'], [class*='video']").length,
      knoepfe: knoepfe,
      links: as.length,
      kaufFormular: !!el.querySelector("form[action*='/cart/add']"),
      kaufLink: kaufLink,
      preis: /(\d[\d.,]*\s?(€|EUR|\$|USD|CHF))|((€|\$|CHF)\s?\d)/.test(text.slice(0, 4000)),
      details: el.querySelectorAll("details").length,
      sterne: el.querySelectorAll("[class*='star'], [class*='rating'], [class*='stern']").length + (text.slice(0, 4000).match(/★/g) || []).length,
      bewertungsWidget: !!el.querySelector(BEWERTUNG) || /review|jdgm|judge|loox|trustpilot|bewertung|testimonial/.test(klassen),
      galerie: !!el.querySelector(GALERIE),
      tabellen: el.querySelectorAll("table").length,
      formularFelder: felder,
      produktKarten: el.querySelectorAll("[class*='product-card'], [class*='card-product'], .card--product, [class*='product-item'], [class*='grid__item'] [class*='card']").length,
      imKopf: kopfTag === "header" || !!el.closest("header") || !!el.querySelector(":scope > header, :scope > * > header") || /header|announcement/.test((el.id || "").toLowerCase()),
      imFuss: kopfTag === "footer" || !!el.closest("footer") || !!el.querySelector(":scope > footer, :scope > * > footer") || /footer/.test((el.id || "").toLowerCase()),
    };
  });

  // ── Kaufknopf und Kaufblock wie im Theme-Skript
  const knopfListe: Element[] = Array.prototype.slice
    .call(doc.querySelectorAll("form[action*='/cart/add'] [type='submit'], form[action*='/cart/add'] [name='add'], a[href*='/cart/']"))
    .filter(function (el: Element) {
      if (el.closest(STICKY)) return false;
      if (el.tagName === "A" && !/\/cart\/\d+:\d+/.test(el.getAttribute("href") || "")) return false;
      return sichtbar(el, 8);
    });
  const knopf = knopfListe.length ? knopfListe[0] : null;
  const block = knopf ? knopf.closest(KAUFBLOCK) || knopf.closest("form[action*='/cart/add']") || knopf.closest("section") || knopf : null;

  return {
    seitenHoehe: seitenHoehe,
    fensterHoehe: opt.fensterHoehe,
    fensterBreite: opt.fensterBreite,
    kaufblock: block ? lage(block) : null,
    kaufknopfOben: knopf ? lage(knopf).oben : null,
    gekuerzt: gekuerzt,
    abschnitte: abschnitte,
  };
}

/**
 * Dieselbe Funktion als Text für `page.evaluate` im Screenshot-Lauf. `__name` ist ein Helfer, den manche Übersetzer
 * (esbuild mit keepNames) in Funktionen einfügen; im Browser gibt es ihn nicht, deshalb hier ein Ersatz.
 */
export function seitenkarteSkript(opt: SeitenkarteOptionen): string {
  return `(() => { const __name = (f) => f; return (${leseSeitenkarteImDokument.toString()})(document, window, ${JSON.stringify(opt)}); })()`;
}
