/**
 * SEITEN-IDENTITÄT · wer eine Zielseite ist: Name, Seitenart, Adresse (rein, getestet, ohne Datenbank und Netz).
 *
 * Eingabe ist der Zielseiten-Schlüssel wie `funnelSchluessel` ihn baut: Host ohne www, dekodierter Pfad, nur der
 * Parameter view, z. B. `alpenquell-shop.example/products/alpenquell-classic?view=vorsorge`.
 *
 * Seitenart nach festen Regeln, die erste passende gilt:
 *   1. Sprachpräfix (`/en/`, `/de-at/`) wird abgetrennt und als `sprache` geführt
 *   2. `/cart` = Warenkorb
 *   3. view enthält `presell`, `pre-sale`, `presale` oder `vsl` = Pre-Sale-Seite
 *      view enthält `advertorial` = Advertorial
 *      view enthält `listicle` oder `liste` = Listicle
 *      view enthält `lp-`, beginnt mit `lp` oder enthält `landing` = Landingpage
 *   4. `/products/…` = Produktseite (auch mit einer anderen Ansicht, etwa `?view=vorsorge`)
 *   5. `/collections/…` = Kollektion, `/blogs/…` = Blog
 *   6. `/pages/…` = Landingpage, außer der Name deutet auf Rechtstext oder Service (Impressum, Datenschutz, Widerruf,
 *      AGB, FAQ, Kontakt, Bedienungsanleitung und ihre englischen Entsprechungen): dann Sonstige
 *   7. `/` = Startseite, alles andere = Sonstige
 * Die genaueren Wörter (Pre-Sale, Advertorial, Listicle) stehen vor `lp-`, weil `lp-` bei Klangwerk nur das Präfix aller
 * Anzeigen-Seiten ist: `lp-listicle` ist ein Listicle, `lp-presell` eine Pre-Sale-Seite.
 *
 * Name: aus dem letzten Pfadteil in Wörtern, dazu die Ansicht („Alpenquell Classic · Ansicht Vorsorge“) und die Sprache in
 * Klammern („(EN)“). Nie nur der Wert von view.
 */

import { SEITEN_ART_LABEL, type SeitenArt, type SeitenIdentitaet } from "@/types/seiten-analyse";

const SPRACHE = /^\/([a-z]{2}(?:-[a-z]{2})?)(?=\/|$)/i;
const SERVICE =
  /(impressum|imprint|datenschutz|privacy|widerruf|widerrufsrecht|refund|rueckgabe|rückgabe|returns?|agb|terms|nutzungsbedingungen|faq|haeufige-fragen|häufige-fragen|kontakt|contact|customer-service|kundenservice|bedienungsanleitung|anleitung|manual|versand|shipping|zahlung|payment|legal|rechtliches|policy|policies|cookie)/i;
const KUERZEL = new Set(["lp", "vsl", "faq", "agb", "xl", "xxl", "otc", "usa", "uk", "eu", "pdp", "ugc", "bf", "led", "usb"]);

/** Schlüssel in Host, Pfad und view teilen. Der Pfad ist dekodiert und beginnt mit „/“. */
export function zerlegeSchluessel(key: string): { host: string; pfad: string; view: string | null } {
  const roh = (key ?? "").trim().replace(/^https?:\/\//i, "");
  const frage = roh.indexOf("?");
  const vorn = frage >= 0 ? roh.slice(0, frage) : roh;
  const query = frage >= 0 ? roh.slice(frage + 1) : "";
  const i = vorn.indexOf("/");
  const host = (i >= 0 ? vorn.slice(0, i) : vorn).toLowerCase().replace(/^www\./, "");
  let pfad = i >= 0 ? vorn.slice(i) : "/";
  try {
    pfad = decodeURIComponent(pfad);
  } catch {
    // halb kodierte Pfade bleiben, wie sie sind
  }
  pfad = pfad.replace(/\/+$/, "") || "/";
  let view: string | null = null;
  for (const teil of query.split("&")) {
    const [name, ...rest] = teil.split("=");
    if (name !== "view") continue;
    const wert = rest.join("=");
    try {
      view = decodeURIComponent(wert);
    } catch {
      view = wert;
    }
  }
  return { host, pfad, view: view && view.trim() ? view.trim() : null };
}

/** Sprachpräfix des Pfads abtrennen: `/en/products/x` wird Sprache „en“ und Pfad `/products/x` */
export function sprachPraefix(pfad: string): { sprache: string | null; pfad: string } {
  const m = pfad.match(SPRACHE);
  if (!m) return { sprache: null, pfad };
  const rest = pfad.slice(m[0].length) || "/";
  return { sprache: m[1].toLowerCase(), pfad: rest };
}

/** Seitenart aus Pfad (mit oder ohne Sprachpräfix) und view, nach den Regeln im Kopf dieser Datei */
export function seitenArt(pfadRoh: string, view: string | null | undefined): SeitenArt {
  const pfad = sprachPraefix(pfadRoh || "/").pfad.toLowerCase();
  const v = (view ?? "").toLowerCase().trim();
  if (/^\/cart(\/|$)/.test(pfad)) return "warenkorb";
  if (v) {
    if (/presell|pre-?sale|(^|[-_])vsl([-_]|$)/.test(v)) return "presale";
    if (/advertorial/.test(v)) return "advertorial";
    if (/listicle|(^|[-_])liste([-_]|$)/.test(v)) return "listicle";
    if (/(^|[-_])lp([-_]|$)|landing/.test(v)) return "landingpage";
  }
  if (/(^|\/)products\//.test(pfad)) return "produktseite";
  if (/^\/collections(\/|$)/.test(pfad)) return "kollektion";
  if (/^\/blogs(\/|$)/.test(pfad)) return "blog";
  if (/^\/pages\//.test(pfad)) return SERVICE.test(pfad.slice("/pages/".length)) ? "sonstige" : "landingpage";
  if (pfad === "/") return "startseite";
  return "sonstige";
}

/** `alpenquell-classic` wird „Alpenquell Classic“, bekannte Kürzel bleiben groß („lp-presell“ wird „LP Presell“) */
export function inWorten(teil: string): string {
  return teil
    .replace(/[-_+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => (KUERZEL.has(w.toLowerCase()) ? w.toUpperCase() : w.charAt(0).toLocaleUpperCase("de") + w.slice(1)))
    .join(" ");
}

/** Sprechender Name einer Seite: letzter Pfadteil, Ansicht, Sprache. Nie nur der Wert von view. */
export function seitenName(pfadRoh: string, view: string | null | undefined): string {
  const { sprache, pfad } = sprachPraefix(pfadRoh || "/");
  const teile = pfad.split("/").filter(Boolean);
  let name: string;
  if (!teile.length) name = "Startseite";
  else if (teile.length === 1 && teile[0] === "cart") name = "Warenkorb";
  else if (teile.length === 1 && (teile[0] === "collections" || teile[0] === "blogs" || teile[0] === "pages" || teile[0] === "products")) name = inWorten(teile[0]);
  else name = inWorten(teile[teile.length - 1]) || teile[teile.length - 1];
  const v = (view ?? "").trim();
  if (v) name = `${name} · Ansicht ${inWorten(v) || v}`;
  if (sprache) name = `${name} (${sprache.toUpperCase()})`;
  return name;
}

/** Öffenbare Adresse aus dem Schlüssel, ohne Tracking. null, wenn der Host fehlt. */
export function seitenUrl(key: string): string | null {
  const { host, pfad, view } = zerlegeSchluessel(key);
  if (!host || !host.includes(".")) return null;
  return `https://${host}${encodeURI(pfad === "/" ? "/" : pfad)}${view ? `?view=${encodeURIComponent(view)}` : ""}`;
}

/** Darf diese Seite aufgenommen werden? Warenkorb und Checkout nie (der Aufruf legt einen Warenkorb an). */
export function darfScreenshot(s: Pick<SeitenIdentitaet, "art" | "pfad" | "host" | "url">): boolean {
  if (!s.url || s.art === "warenkorb") return false;
  return !/\/checkouts?(\/|$)/i.test(s.pfad) && !/^checkout\./i.test(s.host);
}

export interface IdentitaetZusatz {
  /** gespeicherte Adresse der Zielseite (mit „www.“, falls der Shop es nutzt), geht vor der gebauten */
  url?: string | null;
  /** Screenshot der Seite */
  bild?: string | null;
}

/** Identität einer Seite aus ihrem Schlüssel */
export function seitenIdentitaet(key: string, zusatz: IdentitaetZusatz = {}): SeitenIdentitaet {
  const { host, pfad, view } = zerlegeSchluessel(key);
  const art = seitenArt(pfad, view);
  return {
    key,
    name: seitenName(pfad, view),
    art,
    artLabel: SEITEN_ART_LABEL[art],
    host,
    pfad,
    view,
    url: zusatz.url ?? seitenUrl(key),
    bild: zusatz.bild ?? null,
    sprache: sprachPraefix(pfad).sprache,
  };
}

/** Adresse lesbar in einer Zeile: Host, Pfad, `?view=…` */
export function adresseText(s: Pick<SeitenIdentitaet, "host" | "pfad" | "view">): string {
  return `${s.host}${s.pfad === "/" ? "/" : s.pfad}${s.view ? `?view=${s.view}` : ""}`;
}

/** Bezeichnung für Texte, die ohne Bild auskommen müssen: „Alpenquell Classic · Ansicht Vorsorge (Produktseite, host/pfad?view=…)“ */
export function seiteImText(s: SeitenIdentitaet): string {
  return `${s.name} (${s.artLabel}, ${adresseText(s)})`;
}
