/**
 * HISTORIE-SERVICE: ein abgeschlossenes Quartal aus dem Meta-Werbekonto, live gelesen (nur GET).
 *
 * Aufrufe je Auswertung (rund 20): Konto, Insights auf Konto-, Monats-, Kampagnen- und Anzeigenebene,
 * Tageswerte je Anzeige (Laufzeit), Objekte von Kampagnen, Anzeigengruppen und Anzeigen, Vorschau der
 * besten Anzeigen. Die Quartalszahlen liegen 7 Tage im Zwischenspeicher (ein abgeschlossenes Quartal ändert sich nicht
 * mehr), die fertige Auswertung eine Stunde, weil die Vorschau-Links von Meta nach einigen Stunden ablaufen.
 */

import { unstable_cache } from "next/cache";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { prisma } from "@/lib/prisma";
import { bildUrlFuer, funnelSchluessel, screenshotName } from "@/services/kampagnen-board-service";
import {
  HISTORIE_TOP_N,
  parseQuartal,
  quartalsZeitraum,
  type HistorieAnzeige,
  type HistorieAuswertung,
  type HistorieFunnelStufe,
  type HistorieKampagne,
  type HistorieKennzahlen,
  type HistorieMonat,
  type HistorieSeitenBild,
} from "@/types/historie";
import { metaLesen, metaUrl, MetaLeseFehler, begrenztParallel } from "@/lib/meta-lesen";


export class HistorieFehler extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
    this.name = "HistorieFehler";
  }
}

type Json = Record<string, unknown>;

interface MetaAction {
  action_type: string;
  value?: string;
  "7d_click"?: string;
}

interface InsightZeile {
  campaign_id?: string;
  campaign_name?: string;
  adset_id?: string;
  adset_name?: string;
  ad_id?: string;
  ad_name?: string;
  date_start: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  inline_link_clicks?: string;
  actions?: MetaAction[];
  action_values?: MetaAction[];
}

// ── Helfer ───────────────────────────────────────────────────────────────────

const n = (x: unknown): number => {
  const v = typeof x === "string" ? parseFloat(x) : Number(x);
  return Number.isFinite(v) ? v : 0;
};
const str = (x: unknown): string | null => (typeof x === "string" && x.trim().length > 0 ? x : null);
const obj = (x: unknown): Json | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null);
const arr = (x: unknown): Json[] => (Array.isArray(x) ? (x.filter((e) => e && typeof e === "object") as Json[]) : []);
const quote = (a: number, b: number): number | null => (b > 0 ? a / b : null);

/** Erster vorhandener Aktionstyp gewinnt (Meta meldet dieselbe Aktion teils unter mehreren Namen). */
const AKTION = {
  kauf: ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase"],
  warenkorb: ["add_to_cart", "omni_add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"],
  checkout: ["initiate_checkout", "omni_initiated_checkout", "offsite_conversion.fb_pixel_initiate_checkout"],
  landingpage: ["landing_page_view", "omni_landing_page_view"],
};

function aktion(list: MetaAction[] | undefined, typen: string[], feld: "value" | "7d_click" = "value"): number {
  for (const t of typen) {
    const hit = list?.find((a) => a.action_type === t);
    if (hit) return n(hit[feld]);
  }
  return 0;
}

function kennzahlen(z: InsightZeile): HistorieKennzahlen {
  const ausgaben = n(z.spend);
  const impressionen = n(z.impressions);
  const linkKlicks = n(z.inline_link_clicks);
  const kaeufe = aktion(z.actions, AKTION.kauf);
  const umsatz = aktion(z.action_values, AKTION.kauf);
  return {
    ausgaben,
    impressionen,
    reichweite: n(z.reach),
    linkKlicks,
    landingpageAufrufe: aktion(z.actions, AKTION.landingpage),
    warenkorb: aktion(z.actions, AKTION.warenkorb),
    checkout: aktion(z.actions, AKTION.checkout),
    kaeufe,
    kaeufeKlick: aktion(z.actions, AKTION.kauf, "7d_click"),
    umsatz,
    roas: quote(umsatz, ausgaben),
    kostenJeKauf: quote(ausgaben, kaeufe),
    cpm: impressionen > 0 ? (ausgaben / impressionen) * 1000 : null,
    linkCtr: impressionen > 0 ? (linkKlicks / impressionen) * 100 : null,
    cpc: quote(ausgaben, linkKlicks),
  };
}

function leer(): HistorieKennzahlen {
  return kennzahlen({ date_start: "" });
}

class Graph {
  constructor(private token: string) {}

  /** Über den gemeinsamen Lesezugriff: Token im Header, Backoff auf Metas Limits, Bremse bei hoher Auslastung. */
  private async hole(url: string): Promise<Json> {
    try {
      return (await metaLesen(url, this.token)) as Json;
    } catch (err) {
      if (err instanceof MetaLeseFehler) throw new HistorieFehler(err.message, err.gedrosselt ? 429 : err.code === 0 ? 504 : 502);
      throw err;
    }
  }

  private url(pfad: string, p: Record<string, string>): string {
    return metaUrl(pfad, p);
  }

  get(pfad: string, p: Record<string, string> = {}): Promise<Json> {
    return this.hole(this.url(pfad, p));
  }

  async alle<T = Json>(pfad: string, p: Record<string, string>): Promise<T[]> {
    const out: T[] = [];
    let url: string | null = this.url(pfad, { limit: "500", ...p });
    for (let seite = 0; url && seite < 40; seite++) {
      const body = await this.hole(url);
      out.push(...(arr(body.data) as T[]));
      url = str(obj(body.paging)?.next);
    }
    return out;
  }

  /** Mehrere Objekte in einem Aufruf (`?ids=`), in Blöcken zu 50. */
  async objekte(ids: string[], fields: string): Promise<Record<string, Json>> {
    const out: Record<string, Json> = {};
    for (let i = 0; i < ids.length; i += 50) {
      const body = await this.get("", { ids: ids.slice(i, i + 50).join(","), fields });
      for (const [k, v] of Object.entries(body)) {
        const o = obj(v);
        if (o) out[k] = o;
      }
    }
    return out;
  }
}

// ── Creative lesen ───────────────────────────────────────────────────────────

function eindeutig(xs: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const x of xs) {
    const t = x?.trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

function texteAusCreative(c: Json) {
  const oss = obj(c.object_story_spec);
  const ld = obj(oss?.link_data);
  const vd = obj(oss?.video_data);
  const afs = obj(c.asset_feed_spec);
  const cta = obj(ld?.call_to_action) ?? obj(vd?.call_to_action);
  const afsText = (k: string) => arr(afs?.[k]).map((b) => str(b.text));
  const afsLink = arr(afs?.link_urls).map((l) => str(l.website_url));
  return {
    headlines: eindeutig([str(c.title), str(ld?.name), str(vd?.title), ...afsText("titles")]),
    texte: eindeutig([str(c.body), str(ld?.message), str(vd?.message), ...afsText("bodies")]),
    beschreibungen: eindeutig([str(ld?.description), str(vd?.link_description), ...afsText("descriptions")]),
    zielUrl:
      str(c.link_url) ?? str(ld?.link) ?? str(obj(cta?.value)?.link) ?? afsLink.find((l) => l) ?? null,
    cta: str(c.call_to_action_type) ?? str(cta?.type),
    pageId: str(oss?.page_id),
    // Mehrere Medien im asset_feed_spec sind meist Zuschnitte je Platzierung (4:5, 9:16), keine eigenen Motive
    format: ((): HistorieAnzeige["format"] => {
      if (arr(ld?.child_attachments).length > 0) return "karussell";
      if (str(c.video_id) || vd || arr(afs?.videos).length > 0) return "video";
      if (str(c.image_url) || str(ld?.image_hash) || arr(afs?.images).length > 0) return "bild";
      return "unbekannt";
    })(),
  };
}

/** Rabatte, Beträge und Codes aus dem Anzeigentext; bewusst nur, was wörtlich dasteht. */
export function angebotAusText(texte: string[]): string[] {
  const alles = texte.join("\n");
  const roh: string[] = [];
  for (const m of alles.matchAll(/(?:bis zu |fast )?\d{1,2}\s?%(?:\s?(?:Rabatt|sparen|günstiger))?/gi)) roh.push(m[0]);
  for (const m of alles.matchAll(/(?:bis zu )?\d{1,4}\s?€\s?(?:sparen|Rabatt)/gi)) roh.push(m[0]);
  for (const m of alles.matchAll(/\bCode\s+([A-Z0-9]{3,20})\b/gi)) roh.push(`Code ${m[1].toUpperCase()}`);
  if (/black\s?friday/i.test(alles)) roh.push("Black Friday");
  if (/christmas|weihnacht/i.test(alles)) roh.push("Weihnachten");
  // Schreibweise vereinheitlichen, Kürzeres fliegt raus, wenn es in Längerem steckt („bis zu 50%“ in „bis zu 50% sparen“)
  const norm = eindeutig(roh.map((x) => x.trim().replace(/\s+/g, " ").replace(/(\d)\s?%/, "$1 %").replace(/SPAREN/g, "sparen")));
  const klein = norm.map((x) => x.toLowerCase());
  return norm.filter((x, i) => !klein.some((y, j) => j !== i && y.length > klein[i].length && y.includes(klein[i]))).slice(0, 6);
}

const CTA_DE: Record<string, string> = {
  SHOP_NOW: "Jetzt einkaufen",
  LEARN_MORE: "Mehr dazu",
  ORDER_NOW: "Jetzt bestellen",
  BUY_NOW: "Jetzt kaufen",
  GET_OFFER: "Angebot sichern",
  SIGN_UP: "Registrieren",
  SEE_MORE: "Mehr ansehen",
};

function funnel(w: HistorieKennzahlen): HistorieFunnelStufe[] {
  const stufen: [string, number][] = [
    ["Impressionen", w.impressionen],
    ["Link-Klicks", w.linkKlicks],
    ["Landingpage", w.landingpageAufrufe],
    ["Warenkorb", w.warenkorb],
    ["Checkout", w.checkout],
    ["Käufe", w.kaeufe],
  ];
  return stufen.map(([label, wert], i) => {
    const vorher = i > 0 ? stufen[i - 1][1] : 0;
    // Über 100 % heißt: die vorige Stufe ist bei Meta lückenhaft erfasst (z. B. Checkout im Shop-Checkout), keine echte Quote
    return { label, wert, quote: i > 0 && vorher > 0 && wert <= vorher ? (wert / vorher) * 100 : null };
  });
}

function vorschau(body: string | null): { src: string | null; hoehe: number | null } {
  const m = body ? /src="([^"]+)"/.exec(body) : null;
  const h = body ? /height="(\d+)"/.exec(body) : null;
  return { src: m ? m[1].replace(/&amp;/g, "&") : null, hoehe: h ? Number(h[1]) : null };
}

// ── Auswertung ───────────────────────────────────────────────────────────────

async function baue(clientId: string, quartal: string): Promise<HistorieAuswertung> {
  const creds = await getMetaCredentials(clientId);
  if (!creds?.accessToken || !creds.adAccountId) {
    throw new HistorieFehler("Meta ist für diesen Kunden nicht verbunden.", 409);
  }
  const q = parseQuartal(quartal);
  const bis = q ? quartalsZeitraum(q.jahr, q.quartal).bis : "";
  // Nach Quartalsende ändert Meta noch Käufe im Klickfenster (7 Tage); danach steht das Quartal fest
  const fest = bis !== "" && bis < new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10);
  return baueMitZugang(creds, quartal, (lade) =>
    unstable_cache(lade, ["historie-zahlen-v1", clientId, creds.adAccountId, quartal], {
      revalidate: fest ? 7 * 86_400 : 3600,
      tags: [`historie-${clientId}`],
    })()
  );
}

/** Kern ohne Datenbank, auch für Prüfskripte (`scripts/test-historie.ts`). */
export async function baueMitZugang(
  creds: { accessToken: string; adAccountId: string; pageId?: string | null },
  quartal: string,
  /** Speicher für die Quartalszahlen (ohne Vorschauen, deren Links nach Stunden ablaufen) */
  zahlenSpeicher?: <T>(lade: () => Promise<T>) => Promise<T>
): Promise<HistorieAuswertung> {
  const q = parseQuartal(quartal);
  if (!q) throw new HistorieFehler("Quartal muss die Form 2025-Q4 haben.");
  const { von, bis } = quartalsZeitraum(q.jahr, q.quartal);
  if (bis >= new Date().toISOString().slice(0, 10)) throw new HistorieFehler("Das Quartal ist noch nicht abgeschlossen.");
  const act = creds.adAccountId.startsWith("act_") ? creds.adAccountId : `act_${creds.adAccountId}`;
  const g = new Graph(creds.accessToken);
  const zeitraum = JSON.stringify({ since: von, until: bis });
  const fenster = JSON.stringify(["7d_click", "1d_view"]);
  const felder = "spend,impressions,reach,inline_link_clicks,actions,action_values";

  // Die sechs schweren Abfragen: nacheinander (Meta rät von parallelen Insights ab, zählt CPU-Zeit mit) und über
  // `zahlenSpeicher` lange zwischengespeichert, weil sich ein abgeschlossenes Quartal nicht mehr ändert
  const ladeZahlen = async () => {
    const konto = await g.get(act, { fields: "name,currency" });
    const gesamtZeilen = await g.alle<InsightZeile>(`${act}/insights`, { level: "account", time_range: zeitraum, fields: felder, action_attribution_windows: fenster });
    const monatsZeilen = await g.alle<InsightZeile>(`${act}/insights`, { level: "account", time_range: zeitraum, time_increment: "monthly", fields: felder, action_attribution_windows: fenster });
    const kampagnenZeilen = await g.alle<InsightZeile>(`${act}/insights`, { level: "campaign", time_range: zeitraum, fields: `campaign_id,campaign_name,${felder}`, action_attribution_windows: fenster });
    const anzeigenZeilen = await g.alle<InsightZeile>(`${act}/insights`, { level: "ad", time_range: zeitraum, fields: `campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,${felder}`, action_attribution_windows: fenster });
    const tagesZeilen = await g.alle<InsightZeile>(`${act}/insights`, { level: "ad", time_range: zeitraum, time_increment: "1", fields: "ad_id,campaign_id,spend" });
    return { konto, gesamtZeilen, monatsZeilen, kampagnenZeilen, anzeigenZeilen, tagesZeilen };
  };
  const { konto, gesamtZeilen, monatsZeilen, kampagnenZeilen, anzeigenZeilen, tagesZeilen } = zahlenSpeicher
    ? await zahlenSpeicher(ladeZahlen)
    : await ladeZahlen();

  // Laufzeit je Anzeige und Kampagne aus den Tageswerten
  const tageAnzeige = new Map<string, string[]>();
  const tageKampagne = new Map<string, Set<string>>();
  for (const z of tagesZeilen) {
    if (n(z.spend) <= 0) continue;
    if (z.ad_id) tageAnzeige.set(z.ad_id, [...(tageAnzeige.get(z.ad_id) ?? []), z.date_start]);
    if (z.campaign_id) {
      const s = tageKampagne.get(z.campaign_id) ?? new Set<string>();
      s.add(z.date_start);
      tageKampagne.set(z.campaign_id, s);
    }
  }
  const spanne = (tage: Iterable<string> | undefined) => {
    const t = [...(tage ?? [])].sort();
    return { erster: t[0] ?? null, letzter: t[t.length - 1] ?? null, anzahl: t.length };
  };

  // Objekte: Kampagnen, Anzeigengruppen, Anzeigen
  const kampagnenIds = kampagnenZeilen.map((z) => z.campaign_id!).filter(Boolean);
  const adsetIds = [...new Set(anzeigenZeilen.map((z) => z.adset_id!).filter(Boolean))];
  const [kampagnenObj, adsetObj] = await Promise.all([
    g.objekte(kampagnenIds, "daily_budget"),
    g.objekte(adsetIds, "campaign_id,daily_budget,attribution_spec"),
  ]);

  const attributionText = (spec: unknown): string | null => {
    const teile = arr(spec).map((s) => {
      const tage = n(s.window_days);
      const art = str(s.event_type);
      if (art === "CLICK_THROUGH") return `${tage} T. Klick`;
      if (art === "VIEW_THROUGH") return `${tage} T. Ansicht`;
      if (art === "ENGAGED_VIDEO_VIEW") return `${tage} T. Video-Interaktion`;
      return null;
    });
    const t = eindeutig(teile);
    return t.length ? t.join(", ") : null;
  };

  const kampagnen: HistorieKampagne[] = kampagnenZeilen
    .map((z) => {
      const id = z.campaign_id!;
      const sp = spanne(tageKampagne.get(id));
      const cbo = n(kampagnenObj[id]?.daily_budget);
      const sets = Object.values(adsetObj).filter((a) => str(a.campaign_id) === id);
      const abo = sets.reduce((s, a) => s + n(a.daily_budget), 0);
      return {
        id,
        name: z.campaign_name ?? id,
        ersterTag: sp.erster,
        letzterTag: sp.letzter,
        tageMitAusgaben: sp.anzahl,
        budgetJeTag: cbo > 0 ? cbo / 100 : abo > 0 ? abo / 100 : null,
        budgetArt: cbo > 0 ? ("CBO" as const) : abo > 0 ? ("ABO" as const) : null,
        attribution: attributionText(sets[0]?.attribution_spec),
        anzahlAnzeigen: anzeigenZeilen.filter((a) => a.campaign_id === id).length,
        werte: kennzahlen(z),
      };
    })
    .sort((a, b) => b.werte.ausgaben - a.werte.ausgaben);

  // Beste Anzeigen
  const bewertet = anzeigenZeilen.map((z) => ({ z, w: kennzahlen(z) }));
  const mitKauf = bewertet.filter((x) => x.w.kaeufe > 0);
  const top = mitKauf
    .sort((a, b) => b.w.kaeufe - a.w.kaeufe || (a.w.kostenJeKauf ?? Infinity) - (b.w.kostenJeKauf ?? Infinity))
    .slice(0, HISTORIE_TOP_N);

  const anzeigenObj = await g.objekte(
    top.map((x) => x.z.ad_id!),
    // Vorschaubild in 1080 px statt 64 px (Galerie zeigt es groß), wie im Meta-Import
    "created_time,creative.thumbnail_width(1080).thumbnail_height(1080){title,body,image_url,video_id,link_url,call_to_action_type,object_story_spec,asset_feed_spec,effective_object_story_id,thumbnail_url}"
  );
  // Höchstens 3 Vorschauen gleichzeitig, statt 15 parallel auf das Konto zu feuern
  const vorschauen = await begrenztParallel(top, 3, (x) =>
      g
        .get(`${x.z.ad_id}/previews`, { ad_format: "MOBILE_FEED_STANDARD" })
        .then((b) => vorschau(str(arr(b.data)[0]?.body)))
        .catch(() => vorschau(null))
  );

  const actNummer = act.replace(/^act_/, "");
  const topAnzeigen: HistorieAnzeige[] = top.map(({ z, w }, i) => {
    const o = anzeigenObj[z.ad_id!] ?? {};
    const c = obj(o.creative) ?? {};
    const t = texteAusCreative(c);
    const sp = spanne(tageAnzeige.get(z.ad_id!));
    const pageId = t.pageId ?? creds.pageId ?? null;
    const story = str(c.effective_object_story_id);
    return {
      id: z.ad_id!,
      name: z.ad_name ?? z.ad_id!,
      rang: i + 1,
      kampagneId: z.campaign_id ?? "",
      kampagne: z.campaign_name ?? "",
      anzeigengruppe: z.adset_name ?? "",
      erstellt: str(o.created_time)?.slice(0, 10) ?? null,
      ersterTag: sp.erster,
      letzterTag: sp.letzter,
      format: t.format,
      headlines: t.headlines,
      texte: t.texte,
      beschreibungen: t.beschreibungen,
      cta: t.cta ? (CTA_DE[t.cta] ?? t.cta) : null,
      zielUrl: t.zielUrl,
      angebot: angebotAusText([...t.headlines, ...t.texte, ...t.beschreibungen]),
      vorschauBild: str(c.image_url) ?? str(c.thumbnail_url),
      vorschauIframe: vorschauen[i].src,
      vorschauHoehe: vorschauen[i].hoehe,
      links: {
        adsLibrary: pageId
          ? `https://www.facebook.com/ads/library/?active_status=all&ad_type=all&country=ALL&is_targeted_country=false&media_type=all&search_type=page&view_all_page_id=${pageId}`
          : null,
        beitrag: story ? `https://www.facebook.com/${story}` : null,
        adsManager: `https://adsmanager.facebook.com/adsmanager/manage/ads?act=${actNummer}&selected_ad_ids=${z.ad_id}`,
      },
      funnel: funnel(w),
      werte: w,
    };
  });

  const monate: HistorieMonat[] = monatsZeilen
    .map((z) => ({ monat: z.date_start.slice(0, 7), werte: kennzahlen(z) }))
    .sort((a, b) => a.monat.localeCompare(b.monat));

  return {
    quartal,
    von,
    bis,
    waehrung: str(konto.currency) ?? "EUR",
    konto: { id: act, name: str(konto.name) },
    gesamt: gesamtZeilen[0] ? kennzahlen(gesamtZeilen[0]) : leer(),
    monate,
    kampagnen,
    topAnzeigen,
    anzeigenGesamt: anzeigenZeilen.length,
    anzeigenMitKauf: mitKauf.length,
    gelesenAm: new Date().toISOString(),
  };
}

/** Auswertung eines Quartals; eine Stunde je Kunde und Quartal zwischengespeichert. */
export function historieQuartal(clientId: string, quartal: string, neu = false): Promise<HistorieAuswertung> {
  if (neu) return baue(clientId, quartal);
  return unstable_cache(() => baue(clientId, quartal), ["historie-quartal", clientId, quartal], {
    revalidate: 3600,
    tags: [`historie-${clientId}`],
  })();
}

/**
 * Gespeicherte Screenshots der Zielseiten der besten Anzeigen (nur lesend, eine Abfrage). Aufgenommen werden sie im
 * Kampagnen-Board bzw. über dessen Screenshot-Route; hier nur nachgeschlagen, damit der Funnel die echte Seite zeigt.
 */
export async function seitenBilder(clientId: string, anzeigen: HistorieAnzeige[]): Promise<Record<string, HistorieSeitenBild>> {
  const schluessel = new Map<string, string>();
  for (const a of anzeigen) {
    const k = funnelSchluessel(a.zielUrl);
    if (k) schluessel.set(a.id, screenshotName(k));
  }
  if (schluessel.size === 0) return {};
  const bilder = await prisma.boardBild.findMany({
    where: { clientId, name: { in: [...new Set(schluessel.values())] } },
    select: { id: true, name: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  const jeName = new Map<string, HistorieSeitenBild>();
  for (const b of bilder) {
    if (b.name && !jeName.has(b.name)) jeName.set(b.name, { url: bildUrlFuer(clientId, b.id), stand: b.createdAt.toISOString() });
  }
  const out: Record<string, HistorieSeitenBild> = {};
  for (const [id, name] of schluessel) {
    const b = jeName.get(name);
    if (b) out[id] = b;
  }
  return out;
}
