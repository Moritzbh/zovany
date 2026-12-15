/**
 * EVENT-KALENDER · reine Logik ohne Datenbank: Markt bestimmen, Kalender zusammenbauen, Markdown.
 * Geprüft in scripts/test-event-kalender.ts. Der Dienst (src/services/event-kalender-service.ts) lädt und speichert.
 */
import { KATALOG, VORLAGEN, plusTage, tageZwischen, termineFuer, VORLAUF_NORMAL } from "../config/ecom-anlaesse";
import type {
  Anlass,
  AnlassKampagne,
  AnlassKampagneEingabe,
  AnlassPlan,
  AnlassVorjahr,
  BrandDaten,
  Entscheidung,
  EventKalender,
  KongruenzBegriffe,
  KongruenzFeld,
  KongruenzTreffer,
  Markt,
  MarktAnteil,
  RabattRegel,
} from "../types/event-kalender";
import { AnlassPlanSchema, ENTSCHEIDUNGEN, KONGRUENZ_FELDER, LEERER_ANLASS_PLAN } from "../types/event-kalender";
import { PlanKampagneSchema, type PlanKampagne } from "../types/kampagnen-board";

export const MARKT_FENSTER_TAGE = 30;
export const CREATIVE_FENSTER_TAGE = 90;

export const LEERE_BRAND_DATEN: BrandDaten = { fensterTage: 90, produkte: [], medianProTag: null, creatives: [], staticsAnteil: null, spendGesamt: 0, shopVerbunden: false, metaVerbunden: false };
/** Ab diesem Anteil am Spend zählt ein weiteres Land zum Markt */
export const MARKT_SCHWELLE = 0.2;
const MARKT_MAX = 3;

export interface GespeicherterAnlass {
  id: string;
  schluessel: string;
  jahr: number;
  terminVon: string;
  terminBis: string;
  eigen: boolean;
  name: string | null;
  kaufanlass: string | null;
  entscheidung: string;
  angebot: string | null;
  notiz: string | null;
  angebotVon: string | null;
  angebotBis: string | null;
  vorlaufTage: number | null;
  /** roh aus der Datenbank, wird beim Lesen geprüft */
  plan?: unknown;
}

// ── Markt ──

export function parseLaender(s: string | null | undefined): string[] {
  if (!s) return [];
  return [...new Set(s.split(",").map((x) => x.trim().toUpperCase()).filter((x) => /^[A-Z]{2}$/.test(x)))].slice(0, 5);
}

/** Markt aus Spend je Land, Land des Shops und Festlegung von Hand. Rein. */
export function bestimmeMarkt(eingabe: { vonHand: string[]; spendJeLand: Record<string, number>; shopLand: string | null }): Markt {
  const gesamt = Object.values(eingabe.spendJeLand).reduce((a, b) => a + (b > 0 ? b : 0), 0);
  const anteile: MarktAnteil[] = Object.entries(eingabe.spendJeLand)
    .filter(([, spend]) => spend > 0)
    .map(([land, spend]) => ({ land: land.toUpperCase(), spend, anteil: gesamt > 0 ? spend / gesamt : 0 }))
    .sort((a, b) => b.spend - a.spend);

  let automatisch: string[];
  let automatischQuelle: Markt["automatischQuelle"];
  if (anteile.length > 0) {
    automatisch = anteile.filter((a, i) => i === 0 || a.anteil >= MARKT_SCHWELLE).slice(0, MARKT_MAX).map((a) => a.land);
    automatischQuelle = "meta";
  } else if (eingabe.shopLand && /^[A-Za-z]{2}$/.test(eingabe.shopLand)) {
    automatisch = [eingabe.shopLand.toUpperCase()];
    automatischQuelle = "shop";
  } else {
    automatisch = ["DE"];
    automatischQuelle = "standard";
  }

  const hand = eingabe.vonHand.length > 0;
  return {
    laender: hand ? eingabe.vonHand : automatisch,
    quelle: hand ? "hand" : automatischQuelle,
    anteile: anteile.slice(0, 6),
    fensterTage: MARKT_FENSTER_TAGE,
    vonHand: eingabe.vonHand,
    automatisch,
    automatischQuelle,
  };
}

// ── Kalender ──

/** Gespeicherten Plan lesen. Ungültiges fällt auf den leeren Plan zurück, damit die Seite nie an alten Daten scheitert. */
export function leseAnlassPlan(roh: unknown): AnlassPlan {
  if (!roh || typeof roh !== "object") return { ...LEERER_ANLASS_PLAN };
  const p = AnlassPlanSchema.safeParse(roh);
  return p.success ? (p.data as AnlassPlan) : { ...LEERER_ANLASS_PLAN };
}

/** Kampagne aus dem Plan des Kampagnen-Boards als Struktur für den Event-Kalender */
export function alsAnlassKampagne(k: PlanKampagne): AnlassKampagne {
  return {
    id: k.id,
    name: k.name,
    bucket: k.bucket,
    status: k.status,
    budgetTag: k.budgetTag?.wert ?? null,
    zweck: k.zweck,
    phaseId: k.anlassPhase ?? null,
    inMeta: !!k.metaCampaignId,
    zielseiten: [...new Set(k.adsets.flatMap((s) => [s.zielseite?.url, ...s.anzeigen.map((a) => a.zielseite?.url)]).filter((u): u is string => !!u))],
    adsets: k.adsets.map((s) => ({
      id: s.id,
      name: s.name,
      stufe: s.stufe,
      anzeigen: s.anzeigen.map((a) => ({ id: a.id, kennung: a.kennung, name: a.name, winkel: a.winkel })),
    })),
  };
}

/**
 * Legt die Kampagnen eines Anlasses in die Kampagnenliste des Boards. Vorhandene Kampagnen, Ad Sets und Anzeigen behalten
 * alles, was nur das Board kennt (Texte, Bilder, Zielseiten, Meta-IDs). Was in der Eingabe fehlt, fällt weg, außer es
 * hängt schon an Meta: dann bleibt es stehen. IDs, die schon woanders im Plan vergeben sind, werden abgelehnt.
 */
export function mischeAnlassKampagnen(alle: PlanKampagne[], anlassId: string, eingabe: AnlassKampagneEingabe[], waehrung: string): PlanKampagne[] {
  const eigene = new Map(alle.filter((k) => k.anlass === anlassId).map((k) => [k.id, k]));
  const fremd = alle.filter((k) => k.anlass !== anlassId);
  const fremdeIds = new Set<string>();
  for (const k of fremd) {
    fremdeIds.add(k.id);
    for (const s of k.adsets) {
      fremdeIds.add(s.id);
      for (const a of s.anzeigen) fremdeIds.add(a.id);
    }
  }
  const gesehen = new Set<string>();
  const frei = (id: string) => {
    if (fremdeIds.has(id) || gesehen.has(id)) throw new Error(`Die Kennung ${id} ist im Kampagnen-Board schon vergeben`);
    gesehen.add(id);
  };

  const neu: PlanKampagne[] = eingabe.map((e) => {
    frei(e.id);
    const alt = eigene.get(e.id);
    const alteSets = new Map((alt?.adsets ?? []).map((s) => [s.id, s]));
    const adsets = e.adsets.map((es) => {
      frei(es.id);
      const altSet = alteSets.get(es.id);
      const alteAds = new Map((altSet?.anzeigen ?? []).map((a) => [a.id, a]));
      const anzeigen = es.anzeigen.map((ea) => {
        frei(ea.id);
        return { ...(alteAds.get(ea.id) ?? { status: "entwurf" as const }), id: ea.id, kennung: ea.kennung, name: ea.name, winkel: ea.winkel };
      });
      // Anzeigen, die schon an Meta hängen, fallen nicht still weg
      for (const a of altSet?.anzeigen ?? []) if (a.metaAdId && !anzeigen.some((x) => x.id === a.id)) anzeigen.push(a);
      return { ...(altSet ?? { status: "entwurf" as const }), id: es.id, name: es.name, stufe: es.stufe, anzeigen };
    });
    for (const s of alt?.adsets ?? []) if (s.metaAdsetId && !adsets.some((x) => x.id === s.id)) adsets.push(s);
    return PlanKampagneSchema.parse({
      ...(alt ?? { status: "entwurf" }),
      id: e.id,
      name: e.name,
      bucket: e.bucket,
      zweck: e.zweck,
      budgetTag: e.budgetTag === null ? null : { ...(alt?.budgetTag ?? {}), wert: e.budgetTag, waehrung: alt?.budgetTag?.waehrung ?? waehrung, zusatz: alt?.budgetTag?.zusatz ?? "am Tag" },
      anlass: anlassId,
      anlassPhase: e.phaseId,
      adsets,
    });
  });
  // Kampagnen mit Meta-Verknüpfung bleiben im Board, verlieren nur die Zuordnung zum Anlass
  const geloest = [...eigene.values()].filter((k) => k.metaCampaignId && !neu.some((n) => n.id === k.id)).map((k) => ({ ...k, anlass: null, anlassPhase: null }));
  return [...fremd, ...geloest, ...neu];
}

const istEntscheidung = (s: string): s is Entscheidung => (ENTSCHEIDUNGEN as readonly string[]).includes(s);

function fertig(
  heute: string,
  basis: Pick<Anlass, "id" | "schluessel" | "jahr" | "name" | "kaufanlass" | "terminHinweis" | "laender" | "von" | "bis" | "eigen">,
  standardVorlauf: number,
  g: GespeicherterAnlass | undefined,
  zusatz: { kampagnen: Map<string, AnlassKampagne[]>; vorjahr: Map<string, AnlassVorjahr> },
): Anlass {
  const angebotVon = g?.angebotVon ?? basis.von;
  const angebotBisRoh = g?.angebotBis ?? basis.bis;
  const angebotBis = angebotBisRoh < angebotVon ? angebotVon : angebotBisRoh;
  const vorlaufTage = g?.vorlaufTage ?? standardVorlauf;
  const vorbereitungAb = plusTage(angebotVon, -vorlaufTage);
  const entscheidung: Entscheidung = g && istEntscheidung(g.entscheidung) ? g.entscheidung : "offen";
  const vorbei = angebotBis < heute;
  const laeuft = angebotVon <= heute && heute <= angebotBis;
  return {
    ...basis,
    angebotVon,
    angebotBis,
    vorbereitungAb,
    vorlaufTage,
    inTagen: tageZwischen(heute, angebotVon),
    laeuft,
    vorbei,
    faellig: entscheidung !== "auslassen" && !vorbei && !laeuft && vorbereitungAb <= heute,
    entscheidung,
    angebot: g?.angebot ?? null,
    notiz: g?.notiz ?? null,
    plan: leseAnlassPlan(g?.plan),
    kampagnen: zusatz.kampagnen.get(basis.id) ?? [],
    vorjahr: basis.schluessel ? (zusatz.vorjahr.get(`${basis.schluessel}|${basis.jahr - 1}`) ?? null) : null,
  };
}

const schluesselVon = (schluessel: string, jahr: number, von: string) => `${schluessel}|${jahr}|${von}`;

/** Kalender aus Katalog, Markt und gespeicherten Einträgen. Rein. */
export function baueKalender(
  heute: string,
  markt: Markt,
  gespeichert: GespeicherterAnlass[],
  opt: { kampagnen?: PlanKampagne[]; waehrung?: string | null; brand?: BrandDaten } = {},
): EventKalender {
  const kampagnen = new Map<string, AnlassKampagne[]>();
  for (const k of opt.kampagnen ?? []) {
    if (!k.anlass) continue;
    kampagnen.set(k.anlass, [...(kampagnen.get(k.anlass) ?? []), alsAnlassKampagne(k)]);
  }
  // Vorjahr: nur Einträge, in denen wirklich etwas festgehalten wurde
  const vorjahr = new Map<string, AnlassVorjahr>();
  for (const g of gespeichert) {
    if (g.eigen) continue;
    const p = leseAnlassPlan(g.plan);
    const entscheidung: Entscheidung = istEntscheidung(g.entscheidung) ? g.entscheidung : "offen";
    if (entscheidung === "offen" && !g.angebot && !p.ergebnis && !p.learning) continue;
    vorjahr.set(`${g.schluessel}|${g.jahr}`, { jahr: g.jahr, entscheidung, angebot: g.angebot, ergebnis: p.ergebnis, learning: p.learning });
  }
  const zusatz = { kampagnen, vorjahr };
  const jahr = Number(heute.slice(0, 4));
  const bisGrenze = plusTage(heute, 365);
  const abGrenze = plusTage(heute, -365);
  const jeSchluessel = new Map(gespeichert.filter((g) => !g.eigen).map((g) => [schluesselVon(g.schluessel, g.jahr, g.terminVon), g]));
  const benutzt = new Set<string>();
  const mehrereLaender = markt.laender.length > 1;

  const alle: Anlass[] = [];
  for (const j of [jahr - 1, jahr, jahr + 1]) {
    for (const t of termineFuer(j, markt.laender)) {
      const k = schluesselVon(t.anlass.schluessel, j, t.von);
      const g = jeSchluessel.get(k);
      if (g) benutzt.add(k);
      alle.push(
        fertig(
          heute,
          {
            id: `${t.anlass.schluessel}:${j}:${t.von}`,
            schluessel: t.anlass.schluessel,
            jahr: j,
            name: t.anlass.name,
            kaufanlass: t.anlass.kaufanlass,
            terminHinweis: t.anlass.terminHinweis ?? null,
            // Länder nur nennen, wenn der Markt mehrere hat und der Termin nicht für alle gilt
            laender: mehrereLaender && t.laender.length < markt.laender.length ? t.laender : [],
            von: t.von,
            bis: t.bis,
            eigen: false,
          },
          t.anlass.vorlaufTage,
          g,
          zusatz,
        ),
      );
    }
  }

  // Entscheidungen zu Terminen, die der aktuelle Markt nicht mehr enthält, bleiben sichtbar
  for (const [k, g] of jeSchluessel) {
    if (benutzt.has(k)) continue;
    const a = KATALOG.find((x) => x.schluessel === g.schluessel);
    if (!a) continue;
    alle.push(
      fertig(
        heute,
        {
          id: `${g.schluessel}:${g.jahr}:${g.terminVon}`,
          schluessel: g.schluessel,
          jahr: g.jahr,
          name: a.name,
          kaufanlass: a.kaufanlass,
          terminHinweis: "Dieser Termin gehört zu einem Land, das nicht mehr im Markt der Brand liegt.",
          laender: [],
          von: g.terminVon,
          bis: g.terminBis,
          eigen: false,
        },
        a.vorlaufTage,
        g,
        zusatz,
      ),
    );
  }

  for (const g of gespeichert.filter((x) => x.eigen)) {
    alle.push(
      fertig(
        heute,
        {
          id: `eigen:${g.id}`,
          schluessel: null,
          jahr: g.jahr,
          name: g.name || "Eigener Anlass",
          kaufanlass: g.kaufanlass,
          terminHinweis: null,
          laender: [],
          von: g.terminVon,
          bis: g.terminBis,
          eigen: true,
        },
        VORLAUF_NORMAL,
        g,
        zusatz,
      ),
    );
  }

  const kommend = alle
    .filter((a) => !a.vorbei && a.angebotVon <= bisGrenze)
    .sort((a, b) => a.angebotVon.localeCompare(b.angebotVon) || a.name.localeCompare(b.name, "de"));
  const vergangen = alle
    .filter((a) => a.vorbei && a.angebotBis >= abGrenze)
    .sort((a, b) => b.angebotVon.localeCompare(a.angebotVon) || a.name.localeCompare(b.name, "de"));

  const in90 = plusTage(heute, 90);
  return {
    heute,
    waehrung: (opt.waehrung || "EUR").toUpperCase(),
    brand: opt.brand ?? LEERE_BRAND_DATEN,
    markt,
    kommend,
    vergangen,
    vorlagen: [...VORLAGEN],
    zahlen: {
      naechster: kommend.find((a) => a.entscheidung !== "auslassen") ?? null,
      offen90: kommend.filter((a) => a.entscheidung === "offen" && a.angebotVon <= in90).length,
      faellig: kommend.filter((a) => a.faellig).length,
      dabei: kommend.filter((a) => a.entscheidung === "dabei").length,
    },
  };
}

/** Gibt es diesen Katalogtermin (in irgendeinem Land)? Schützt vor erfundenen Schlüsseln und Terminen. */
export function katalogTermin(schluessel: string, jahr: number, von: string): { von: string; bis: string } | null {
  const a = KATALOG.find((x) => x.schluessel === schluessel);
  if (!a) return null;
  const laender = a.laender === "*" ? ["DE", "AT", "CH", "US", "GB"] : a.laender;
  for (const land of laender) {
    const t = a.termin(jahr, land);
    if (t && t.von === von) return t;
  }
  return null;
}

/** Kalender als Markdown für den Claude-Connector und den Morgenlauf */
export function eventKalenderMarkdown(k: EventKalender, brand: string, tage = 120): string {
  const bis = plusTage(k.heute, tage);
  const quelle =
    k.markt.quelle === "hand"
      ? "von Hand festgelegt"
      : k.markt.quelle === "meta"
        ? `aus dem Meta-Spend je Land der letzten ${k.markt.fensterTage} Tage`
        : k.markt.quelle === "shop"
          ? "aus dem Land des Shops"
          : "Standard, weil weder Meta-Zahlen je Land noch ein Shop-Land vorliegen";
  const zeilen = [
    `# Event-Kalender ${brand}`,
    `Stand ${k.heute}. Markt: ${k.markt.laender.join(", ")} (${quelle}).`,
    k.markt.anteile.length ? `Spend je Land: ${k.markt.anteile.map((a) => `${a.land} ${(a.anteil * 100).toFixed(0)} %`).join(", ")}.` : "",
    "",
    `## Anlässe bis ${bis}`,
    "| Anlass | Termin | Angebot läuft | Vorbereitung ab | Entscheidung | Angebot | Notiz |",
    "|---|---|---|---|---|---|---|",
    ...k.kommend
      .filter((a) => a.angebotVon <= bis)
      .map(
        (a) =>
          `| ${a.name}${a.laender.length ? ` (${a.laender.join(", ")})` : ""} | ${a.von}${a.bis !== a.von ? ` bis ${a.bis}` : ""} | ${a.angebotVon}${a.angebotBis !== a.angebotVon ? ` bis ${a.angebotBis}` : ""} | ${a.vorbereitungAb}${a.faellig ? " (fällig)" : ""} | ${a.entscheidung} | ${a.angebot ?? ""} | ${(a.notiz ?? "").replace(/\s+/g, " ").slice(0, 200)} |`,
      ),
    "",
    ...k.kommend
      .filter((a) => a.angebotVon <= bis && (a.plan.phasen.length || a.kampagnen.length || a.plan.aufgaben.length))
      .flatMap((a) => [
        `## Plan ${a.name} ${a.jahr}`,
        a.plan.budgetGesamt !== null ? `Budget gesamt: ${a.plan.budgetGesamt} ${k.waehrung}.` : "",
        a.plan.ziel ? `Ziel: ${a.plan.ziel}` : "",
        ...a.plan.phasen.map((p) => `Phase ${p.name}: ${p.von} bis ${p.bis}${p.budgetTag !== null ? `, ${p.budgetTag} ${k.waehrung} am Tag` : ""}${p.botschaft ? `, Botschaft: ${p.botschaft}` : ""}`),
        ...a.kampagnen.flatMap((c) => [
          `Kampagne ${c.name} (${c.bucket}, ${c.status}${c.budgetTag !== null ? `, ${c.budgetTag} ${k.waehrung} am Tag` : ""})${c.zweck ? `: ${c.zweck}` : ""}`,
          ...c.adsets.flatMap((s) => [`  Ad Set ${s.name}${s.stufe ? ` (${s.stufe})` : ""}`, ...s.anzeigen.map((x) => `    Anzeige ${x.kennung ? `${x.kennung} ` : ""}${x.name}${x.winkel ? `, Winkel: ${x.winkel}` : ""}`)]),
        ]),
        a.plan.aufgaben.length ? `Aufgaben: ${a.plan.aufgaben.filter((x) => x.erledigt).length} von ${a.plan.aufgaben.length} erledigt. Offen: ${a.plan.aufgaben.filter((x) => !x.erledigt).map((x) => `${x.text}${x.faellig ? ` (bis ${x.faellig})` : ""}`).join("; ") || "nichts"}` : "",
        "",
      ])
      .filter((z, i, l) => z !== "" || (i > 0 && l[i - 1] !== "")),
    "Entscheidung offen heißt: die Brand hat noch nicht festgelegt, ob sie mitmacht. Der Vorlauf ist ein Planungswert, kein Messwert.",
  ];
  return zeilen.filter((z, i) => z !== "" || i > 2).join("\n");
}

// ── Rabattmatrix, Creative-Lesung, Kongruenz (rein) ──

export type RabattFeld = "knappSchnell" | "knappLangsam" | "vielLangsam" | "vielSchnell";
export const RABATT_FELD_LABEL: Record<RabattFeld, string> = {
  knappSchnell: "wenig Bestand, schneller Abverkauf",
  knappLangsam: "wenig Bestand, langsamer Abverkauf",
  vielLangsam: "viel Bestand, langsamer Abverkauf",
  vielSchnell: "viel Bestand, schneller Abverkauf (Bestseller)",
};

/** Median des Abverkaufs am Tag über Produkte, die verkaufen */
export function medianProTag(produkte: { proTag: number }[]): number | null {
  const werte = produkte.map((p) => p.proTag).filter((x) => x > 0).sort((a, b) => a - b);
  if (!werte.length) return null;
  const m = Math.floor(werte.length / 2);
  return werte.length % 2 ? werte[m] : (werte[m - 1] + werte[m]) / 2;
}

/** In welchem Feld der Matrix ein Produkt liegt. Ohne Bestand gilt „viel“, ohne Verkäufe „langsam“. */
export function rabattFeld(p: { proTag: number; reichweiteTage: number | null; bestand: number | null }, regel: RabattRegel, median: number | null): RabattFeld {
  const grenze = regel.schnellAbProTag ?? median ?? 0;
  const schnell = p.proTag > 0 && p.proTag >= grenze;
  const knapp = p.bestand !== null && p.reichweiteTage !== null && p.reichweiteTage < regel.reichweiteGrenzeTage;
  if (knapp) return schnell ? "knappSchnell" : "knappLangsam";
  return schnell ? "vielSchnell" : "vielLangsam";
}

export function rabattVorschlag(p: { proTag: number; reichweiteTage: number | null; bestand: number | null }, regel: RabattRegel, median: number | null): number {
  return regel[rabattFeld(p, regel, median)];
}

/** Hook-, Hold-Rate und größter Abfall aus den Videozahlen, Prozent; null ohne Video oder ohne Basis */
export function videoKennzahlen(z: { impressions: number; video3s: number; thruPlays: number; videoP25: number; videoP50: number; videoP75: number; videoP95: number }, istVideo: boolean) {
  if (!istVideo || z.impressions <= 0 || z.video3s <= 0) return { hookRate: null, holdRate: null, dropoffMax: null };
  const stufen = [z.videoP25, z.videoP50, z.videoP75, z.videoP95];
  let dropoffMax: number | null = null;
  for (let i = 1; i < stufen.length; i++) {
    if (stufen[i - 1] <= 0) continue;
    const abfall = ((stufen[i - 1] - stufen[i]) / stufen[i - 1]) * 100;
    dropoffMax = dropoffMax === null ? abfall : Math.max(dropoffMax, abfall);
  }
  return {
    hookRate: (z.video3s / z.impressions) * 100,
    holdRate: (z.thruPlays / z.video3s) * 100,
    dropoffMax,
  };
}

/** Bilder und Karussells zählen als Static */
export const istStatic = (mediaType: string | null | undefined) => mediaType === "image" || mediaType === "carousel";

/** Standardbegriffe der Kongruenz-Prüfung für einen Anlass, frei änderbar */
export function kongruenzBegriffeVorschlag(anlassName: string, angebot: string | null, angebotBis: string): KongruenzBegriffe {
  const [j, m, d] = angebotBis.split("-");
  const datumKurz = `${Number(d)}.${Number(m)}.`;
  const monat = new Date(`${angebotBis}T12:00:00Z`).toLocaleDateString("de-DE", { month: "long", timeZone: "UTC" });
  return {
    saleGrund: [anlassName],
    angebot: angebot ? [angebot] : [],
    frist: [datumKurz, `${Number(d)}. ${monat}`, `${d}.${m}.${j}`, "nur bis", "endet", "nur noch", "letzte Chance", "nur heute"],
    knappheit: ["solange der Vorrat reicht", "nur noch", "begrenzt", "limitiert", "fast ausverkauft", "Stück"],
    garantie: ["Garantie", "Geld zurück", "Geld-zurück", "Rückgabe", "risikofrei"],
  };
}

const normal = (s: string) => s.toLowerCase().replace(/[­]/g, "").replace(/\s+/g, " ");

/** Prüft, welche Begriffe im Seitentext vorkommen. Treffer mit Ausschnitt, damit man nachlesen kann. */
export function pruefeKongruenz(text: string, begriffe: KongruenzBegriffe): Record<KongruenzFeld, KongruenzTreffer> {
  const t = normal(text);
  const out = {} as Record<KongruenzFeld, KongruenzTreffer>;
  for (const feld of KONGRUENZ_FELDER) {
    let treffer: KongruenzTreffer = { gefunden: false, begriff: null, ausschnitt: null };
    for (const b of begriffe[feld]) {
      const nb = normal(b);
      if (!nb) continue;
      const pos = t.indexOf(nb);
      if (pos < 0) continue;
      const von = Math.max(0, pos - 60);
      const bis = Math.min(t.length, pos + nb.length + 60);
      treffer = { gefunden: true, begriff: b, ausschnitt: `${von > 0 ? "…" : ""}${text.slice(von, bis).replace(/\s+/g, " ").trim()}${bis < t.length ? "…" : ""}` };
      break;
    }
    out[feld] = treffer;
  }
  return out;
}
