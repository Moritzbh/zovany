/**
 * CLAUDE-CONNECTOR · Werkzeuge der Angle-Bilanz.
 *
 * Claude ordnet die Anzeigen einer Brand selbst Angles zu, im Chat und über das Abo des Nutzers, ohne
 * Anthropic-Schlüssel in Zovany: `angle_anzeigen_lesen` liefert Regeln, Katalog und je Anzeige Text, Ziel-URL,
 * Kampagne und Bild, Claude bildet den Katalog und schreibt mit `angles_zuordnen` zurück. Von Hand gesetzte
 * Zuordnungen bleiben immer stehen. Eingehängt in src/services/matrix-mcp.ts.
 */
import { prisma } from "@/lib/prisma";
import { AngleAnalyseFehler, angleAnalyse, istZeitraum } from "@/services/angle-analyse-service";
import { ladeKatalog, uebernehmen } from "@/services/angle-katalog-service";
import { SYSTEM_ANGLE_KATALOG } from "@/lib/prompts/angle-katalog";
import { getMetaCredentials } from "@/lib/meta-credentials";
import { leseZielseite, type ZielseiteText } from "@/lib/zielseite-lesen";
import { OHNE_ANGLE, type AngleAnalyse, type AngleTiefe } from "@/types/angle-analyse";

type Inhalt = { type: "text"; text: string } | { type: "image"; data: string; mimeType: string };
interface Ergebnis {
  content: Inhalt[];
  isError?: boolean;
}

const TAGE = { type: "integer", enum: [7, 14, 30, 90], description: "Zeitraum in Tagen, Standard 30" } as const;

export const ANGLE_ANLEITUNG = `Angle-Bilanz: welcher Angle trägt. Ein Angle ist die Geschichte, die ein tiefes Verlangen des Avatars auslöst: er trifft ein Bedürfnis, einen Schmerzpunkt oder eine emotionale Unsicherheit. Ein Sachargument („im Labor gemessen“, „günstiger“) ist nur der Beleg, nie der Angle. Nicht Hook, Format oder Angebot.
So ordnest du die Anzeigen einer Brand zu, immer über den ganzen Funnel:
1. kunden_auflisten, Brand wählen.
2. angle_anzeigen_lesen (liefert Regeln, Katalog und je Anzeige Bild, alle Textvarianten, Zahlen des Funnels und die Zielseiten als Text). Wiederholen mit ab = naechste_ab, bis offen 0 ist. Sieh dir JEDES Bild an: wer, welche Situation, welches Gefühl, welcher Text im Bild.
3. Wenn PostHog verbunden ist: seiten_analyse_lesen zeigt, was Besucher je Zielseite und Anzeige tun. Nutze es als Beleg, ob die Seite den Angle einlöst.
4. Bilde aus ALLEN gelesenen Anzeigen einen Katalog mit 4 bis 10 Angles. Je Angle: Avatar (konkreter Mensch), Verlangen („Ich will …“), Schmerz, Gefühl, Auslöser, Beleg. Angles unterscheiden sich in Avatar, Verlangen oder Gefühl. Haben alle denselben Avatar, sieh noch einmal hin.
5. Zeig dem Nutzer Katalog und Zuordnung, warte auf sein OK. Dann angles_zuordnen. Von Hand gesetzte Zuordnungen bleiben stehen.
6. angle_bilanz_lesen zeigt danach Urteil, Funnel-Stufe, Signale mit Beleg und nächste Schritte je Angle. Fasse das Ergebnis mit Zahlen zusammen.
Funnel-Stufen: Klickrate, Klickkosten, Warenkorb je Klick und Kauf je Klick vergleichst du nur innerhalb derselben Funnel-Stufe (TOF, MOF, BOF). Bottom-of-Funnel-Anzeigen holen wenige, teure, qualifizierte Klicks, die öfter kaufen: das ist die Bauart, kein Befund. Über Stufen hinweg zählt nur der Deckungsbeitrag am Ende. Ein überdurchschnittlicher Warenkorb-Abbruch (warenkorb_bricht_ab) gilt dagegen für jede Stufe und gehört nach vorn.`;

export const ANGLE_TOOLS = [
  {
    name: "angle_anzeigen_lesen",
    title: "Anzeigen für die Angle-Zuordnung lesen",
    description:
      "Anzeigen mit Ausgaben im Zeitraum, die noch keinem geprüften Angle zugeordnet sind (ohne Zuordnung oder nur vorläufig nach Namen gruppiert): je Anzeige ad_id, Name, Kampagne, Anzeigengruppe, alle Headlines und Textvarianten, Ziel-URL, Funnel-Stufe (TOF, MOF, BOF), Zahlen des Funnels (Ausgaben, Klickrate, Warenkorb je Klick, Kauf je Warenkorb, Käufe, CPA) und das Bild in großer Auflösung (bei Video das Standbild). Dazu die Zielseiten als Text (Titel, Überschriften, Anfang des Inhalts), die Regeln für Angles und der bestehende Katalog. Seitenweise über ab.",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        tage: TAGE,
        anzahl: { type: "integer", minimum: 1, maximum: 10, description: "Standard 8" },
        ab: { type: "integer", minimum: 0, description: "Überspringt so viele Anzeigen (siehe naechste_ab)" },
        alle: { type: "boolean", description: "Auch Anzeigen, die schon von Claude zugeordnet wurden (neu beurteilen)" },
        mit_bildern: { type: "boolean", description: "Standard true" },
        mit_zielseiten: { type: "boolean", description: "Zielseiten als Text mitliefern, Standard true" },
      },
      required: ["kunde_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "angles_zuordnen",
    title: "Angle-Katalog und Zuordnung schreiben",
    description:
      "Legt Angles im Katalog an oder ergänzt sie (Name, Kernaussage, Avatar, Verlangen, Schmerz, Gefühl, Auslöser, Beleg) und ordnet Anzeigen zu. Bestehende Angles mit exakt demselben Namen verwenden. Zuordnungen, die ein Mensch von Hand gesetzt hat, werden nie überschrieben.",
    inputSchema: {
      type: "object",
      properties: {
        kunde_id: { type: "string" },
        angles: {
          type: "array",
          maxItems: 20,
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "Höchstens 4 Wörter, benennt das Verlangen oder den Schmerz, nicht das Feature" },
              kernaussage: { type: "string", description: "Der Angle in einem Satz, in der Stimme des Käufers, mit Gefühl" },
              avatar: { type: ["string", "null"], description: "Konkreter Mensch mit Situation, keine Zielgruppe" },
              desire: { type: ["string", "null"], description: "Das tiefe Verlangen als „Ich will …“-Satz" },
              schmerz: { type: ["string", "null"], description: "Was heute konkret wehtut" },
              emotion: { type: ["string", "null"], description: "Gefühl oder Unsicherheit darunter, ein bis drei Wörter" },
              moment: { type: ["string", "null"], description: "Auslöser: die Situation, in der es dem Avatar klar wird" },
              beleg: { type: ["string", "null"], description: "Woran man es in Bild, Text oder Zielseite sieht" },
              produkt: { type: ["string", "null"], description: "Nur, wenn der Angle nur für ein Produkt gilt" },
            },
            required: ["name", "kernaussage"],
            additionalProperties: false,
          },
        },
        anzeigen: {
          type: "array",
          minItems: 1,
          maxItems: 200,
          items: {
            type: "object",
            properties: {
              ad_id: { type: "string" },
              angle: { type: "string", description: "Exakt ein Name aus dem Katalog oder aus angles" },
              konfidenz: { type: "number", minimum: 0, maximum: 1 },
              begruendung: { type: "string", description: "Ein Satz mit Bezug auf Text oder Bild" },
            },
            required: ["ad_id", "angle"],
            additionalProperties: false,
          },
        },
      },
      required: ["kunde_id", "anzeigen"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: "angle_bilanz_lesen",
    title: "Angle-Bilanz lesen",
    description:
      "Die Angle-Bilanz einer Brand im Zeitraum: Phase des Kontos, je Angle Urteil (Gewinner, knapp, Verlierer, zu früh, ungetestet), Funnel-Stufe, Signale mit Beleg, Ausgaben, Käufe, CPA, CTR, Warenkorb je Klick, Kauf je Warenkorb, Vorperiode und die nächsten Schritte. Dazu die Vergleichswerte je Funnel-Stufe: Klickzahlen werden nie über Funnel-Stufen hinweg verglichen. Quelle Meta, Käufe 7 Tage nach Klick.",
    inputSchema: { type: "object", properties: { kunde_id: { type: "string" }, tage: TAGE }, required: ["kunde_id"], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
] as const;

export function istAngleTool(name: string): boolean {
  return ANGLE_TOOLS.some((t) => t.name === name);
}

const text = (d: unknown): Inhalt => ({ type: "text", text: typeof d === "string" ? d : JSON.stringify(d, null, 1) });
const fehler = (m: string): Ergebnis => ({ content: [text(m)], isError: true });
const rund = (x: number | null, stellen = 2) => (x === null ? null : Number(x.toFixed(stellen)));

async function kunde(agencyId: string, id: unknown): Promise<{ id: string; name: string }> {
  if (typeof id !== "string" || !id) throw new AngleAnalyseFehler("kunde_id fehlt (siehe kunden_auflisten)");
  const k = await prisma.client.findFirst({ where: { id, agencyId }, select: { id: true, name: true } });
  if (!k) throw new AngleAnalyseFehler("Brand nicht gefunden oder gehört nicht zu dieser Agentur", 404);
  return k;
}

function zeitraum(a: Record<string, unknown>): number {
  const t = typeof a.tage === "number" ? a.tage : 30;
  if (!istZeitraum(t)) throw new AngleAnalyseFehler("tage muss 7, 14, 30 oder 90 sein");
  return t;
}

/** Bild laden (höchstens 1,5 MB, 6 s), als base64 für den Tool-Inhalt. */
async function bildLaden(url: string): Promise<{ data: string; mimeType: string } | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) });
    const typ = (r.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)$/.test(typ)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.byteLength > 1_500_000) return null;
    return { data: buf.toString("base64"), mimeType: typ };
  } catch {
    return null;
  }
}

/** Alle Textvarianten einer Anzeige: Haupttext plus Varianten aus dem asset_feed_spec, höchstens vier je Art. */
function texte(m: { headline: string | null; primaryText: string | null; assetFeedSpec: unknown } | undefined) {
  const afs = m?.assetFeedSpec && typeof m.assetFeedSpec === "object" ? (m.assetFeedSpec as Record<string, unknown>) : {};
  const aus = (k: string) => (Array.isArray(afs[k]) ? (afs[k] as { text?: unknown }[]).map((b) => (typeof b?.text === "string" ? b.text.trim() : "")).filter(Boolean) : []);
  const eindeutig = (xs: (string | null | undefined)[]) => [...new Set(xs.map((x) => x?.trim()).filter((x): x is string => !!x))];
  return {
    headlines: eindeutig([m?.headline, ...aus("titles")]).slice(0, 4),
    texte: eindeutig([m?.primaryText, ...aus("bodies")]).slice(0, 4).map((t) => t.slice(0, 1200)),
  };
}

/** Bilder frisch und groß von Meta (600 px): gespeicherte Vorschau-Adressen laufen ab und sind oft nur 64 px. */
async function frischeBilder(clientId: string, adIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!adIds.length) return out;
  try {
    const creds = await getMetaCredentials(clientId);
    if (!creds?.accessToken) return out;
    const q = new URLSearchParams({ ids: adIds.join(","), fields: "creative.thumbnail_width(600).thumbnail_height(600){thumbnail_url,image_url}" });
    const res = await fetch(`https://graph.facebook.com/v25.0/?${q.toString()}`, { headers: { Authorization: `Bearer ${creds.accessToken}` }, signal: AbortSignal.timeout(15000), cache: "no-store" });
    if (!res.ok) return out;
    const body = (await res.json()) as Record<string, { creative?: { thumbnail_url?: string; image_url?: string } }>;
    for (const [id, o] of Object.entries(body)) {
      const url = o?.creative?.image_url || o?.creative?.thumbnail_url;
      if (url) out.set(id, url);
    }
  } catch {
    // Ohne frische Bilder bleiben die gespeicherten
  }
  return out;
}

async function anzeigenLesen(agencyId: string, a: Record<string, unknown>): Promise<Ergebnis> {
  const k = await kunde(agencyId, a.kunde_id);
  const tage = zeitraum(a);
  const anzahl = Math.min(10, Math.max(1, typeof a.anzahl === "number" ? Math.floor(a.anzahl) : 8));
  const ab = Math.max(0, typeof a.ab === "number" ? Math.floor(a.ab) : 0);
  const mitBildern = a.mit_bildern !== false;

  const [analyse, katalog] = await Promise.all([angleAnalyse(k.id, tage), ladeKatalog(k.id)]);
  const alle = analyse.zeilen
    .flatMap((z) => z.anzeigen.map((ad) => ({ ad, angle: z.angle === OHNE_ANGLE ? null : z.angle })))
    .filter((x) => x.ad.werte.ausgaben > 0)
    // Hand bleibt immer stehen; Claude-Zuordnungen nur mit alle=true erneut
    .filter((x) => x.ad.zuordnung?.quelle !== "manuell" && (a.alle === true || !x.ad.zuordnung || x.ad.zuordnung.quelle === "namen"))
    .sort((x, y) => y.ad.werte.ausgaben - x.ad.werte.ausgaben);
  const seite = alle.slice(ab, ab + anzahl);

  const ads = await prisma.metaAd.findMany({
    where: { clientId: k.id, adId: { in: seite.map((x) => x.ad.adId) } },
    select: { adId: true, headline: true, primaryText: true, description: true, linkUrl: true, mediaType: true, imageUrl: true, thumbnailUrl: true, assetFeedSpec: true, callToAction: true },
  });
  const adVon = new Map(ads.map((x) => [x.adId, x]));
  const frisch = mitBildern ? await frischeBilder(k.id, seite.map((x) => x.ad.adId)) : new Map<string, string>();

  // Zielseiten: jede Adresse einmal, höchstens fünf je Aufruf
  const seitenVon = new Map<string, ZielseiteText | null>();
  if (a.mit_zielseiten !== false) {
    const urls = [...new Set(seite.map((x) => adVon.get(x.ad.adId)?.linkUrl?.split("#")[0]).filter((u): u is string => !!u))].slice(0, 5);
    const gelesen = await Promise.all(urls.map((u) => leseZielseite(u)));
    urls.forEach((u, i) => seitenVon.set(u, gelesen[i]));
  }

  const bilder: Inhalt[] = [];
  const liste = [];
  for (const x of seite) {
    const m = adVon.get(x.ad.adId);
    let bild: string | null = null;
    if (mitBildern) {
      const url = frisch.get(x.ad.adId) || m?.imageUrl || x.ad.vorschauBild || m?.thumbnailUrl;
      const b = url ? await bildLaden(url) : null;
      if (b) {
        bild = `Bild ${bilder.length / 2 + 1}`;
        bilder.push(text(`${bild}: ${x.ad.name} (ad_id ${x.ad.adId})`), { type: "image", ...b });
      }
    }
    liste.push({
      ad_id: x.ad.adId,
      anzeige: x.ad.name,
      kampagne: x.ad.kampagne,
      anzeigengruppe: x.ad.anzeigengruppe,
      ...texte(m),
      beschreibung: m?.description?.slice(0, 200) ?? null,
      button: m?.callToAction ?? null,
      ziel_url: m?.linkUrl?.split("#")[0] ?? null,
      format: m?.mediaType ?? null,
      funnel_stufe: x.ad.stufe,
      funnel_stufe_quelle: x.ad.stufeQuelle,
      zahlen: {
        ausgaben: Math.round(x.ad.werte.ausgaben),
        impressionen: x.ad.werte.impressionen,
        klickrate_prozent: rund(x.ad.werte.ctr),
        warenkorb_je_klick_prozent: rund(x.ad.werte.warenkorbJeKlick),
        kaeufe: x.ad.werte.kaeufe,
        kauf_je_klick_prozent: rund(x.ad.werte.kaufrateJeKlick),
        kauf_je_warenkorb_prozent: rund(x.ad.werte.kaufJeWarenkorb),
        cpa: rund(x.ad.werte.cpa),
      },
      vorlaeufige_gruppe: x.ad.zuordnung?.quelle === "namen" ? x.angle : null,
      bild,
    });
  }

  const rest = Math.max(0, alle.length - ab - seite.length);
  const kopf = {
    brand: k.name,
    zeitraum: analyse.zeitraum,
    regeln: SYSTEM_ANGLE_KATALOG.map((b) => b.text).join("\n\n"),
    katalog: katalog.map((e) => ({ name: e.name, kernaussage: e.kernaussage, avatar: e.avatar, produkt: e.produkt, ...e.tiefe, anzeigen: e.anzeigen, vorlaeufig: e.quelle === "namen" })),
    zielseiten: [...seitenVon.entries()].map(([url, z]) =>
      z ? { url: z.url, gehoert_zu_ziel_url: url, titel: z.titel, beschreibung: z.beschreibung, ueberschriften: z.ueberschriften, text: z.text } : { url, lesbar: false },
    ),
    hinweis:
      "Zahlen nur innerhalb derselben funnel_stufe vergleichen: BOF holt wenige, teure, qualifizierte Klicks, das ist die Bauart. Bei Video liegt nur das Standbild vor, der gesprochene Text fehlt: Konfidenz entsprechend niedriger ansetzen und es dazusagen. Einträge mit vorlaeufig=true sind Gruppen nach Kampagne und Namenskürzel, keine Angles: nicht weiterverwenden, sondern durch echte Angles ersetzen. Lies erst alle Seiten, bilde dann den Katalog über alle Anzeigen und schreibe einmal mit angles_zuordnen.",
    offen_gesamt: alle.length,
    offen: rest,
    naechste_ab: rest > 0 ? ab + seite.length : null,
    anzeigen: liste,
  };
  return { content: [text(kopf), ...bilder] };
}

async function zuordnen(agencyId: string, a: Record<string, unknown>): Promise<Ergebnis> {
  const k = await kunde(agencyId, a.kunde_id);
  const str = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
  const rohAngles = Array.isArray(a.angles) ? (a.angles as Record<string, unknown>[]) : [];
  const rohAnzeigen = Array.isArray(a.anzeigen) ? (a.anzeigen as Record<string, unknown>[]) : [];
  const angles = rohAngles.flatMap((x) => {
    const name = str(x.name);
    if (!name) return [];
    const tiefe: Partial<AngleTiefe> = {};
    for (const f of ["desire", "schmerz", "emotion", "moment", "beleg"] as const) {
      const v = str(x[f]);
      if (v) tiefe[f] = v.slice(0, 400);
    }
    return [{ name: name.slice(0, 60), kernaussage: str(x.kernaussage), avatar: str(x.avatar), produkt: str(x.produkt), tiefe }];
  });
  const anzeigen = rohAnzeigen.flatMap((x) => {
    const adId = str(x.ad_id);
    const angle = str(x.angle);
    if (!adId || !angle) return [];
    return [{ adId, angle: angle.slice(0, 60), konfidenz: typeof x.konfidenz === "number" ? x.konfidenz : null, begruendung: str(x.begruendung) }];
  });
  if (!anzeigen.length) return fehler("anzeigen fehlt: mindestens eine Anzeige mit ad_id und angle");

  // Nur Anzeigen dieser Brand, und nur Angles, die es gibt oder die mitgeliefert werden
  const [bekannt, katalog, hand] = await Promise.all([
    prisma.metaAd.findMany({ where: { clientId: k.id, adId: { in: anzeigen.map((x) => x.adId) } }, select: { adId: true } }),
    ladeKatalog(k.id),
    prisma.anzeigenAngle.findMany({ where: { clientId: k.id, quelle: "manuell", adId: { in: anzeigen.map((x) => x.adId) } }, select: { adId: true } }),
  ]);
  const gibt = new Set(bekannt.map((x) => x.adId));
  // Anzeigen, die Meta kennt, der Import aber noch nicht: aus der Bilanz (zwischengespeichert) nachtragen
  if (gibt.size < anzeigen.length) {
    const an = await angleAnalyse(k.id, 90).catch(() => null);
    for (const z of an?.zeilen ?? []) for (const x of z.anzeigen) gibt.add(x.adId);
  }
  const vonHand = new Set(hand.map((x) => x.adId));
  const namen = new Set([...katalog.map((e) => e.name.toLowerCase()), ...angles.map((x) => x.name.toLowerCase())]);
  const unbekannt = anzeigen.filter((x) => !gibt.has(x.adId)).map((x) => x.adId);
  const ohneAngle = [...new Set(anzeigen.filter((x) => !namen.has(x.angle.toLowerCase())).map((x) => x.angle))];
  if (ohneAngle.length) return fehler(`Diese Angles stehen weder im Katalog noch in angles: ${ohneAngle.join(", ")}. Liefere sie in angles mit Kernaussage mit.`);

  const schreiben = anzeigen.filter((x) => gibt.has(x.adId) && !vonHand.has(x.adId));
  const r = await uebernehmen(k.id, {
    angles,
    anzeigen: schreiben.map((x) => ({ adId: x.adId, angle: x.angle, quelle: "claude" as const, konfidenz: x.konfidenz })),
  });
  // Begründung je Anzeige nachtragen (uebernehmen kennt sie nicht)
  for (const x of schreiben) {
    if (!x.begruendung) continue;
    await prisma.anzeigenAngle.updateMany({ where: { clientId: k.id, adId: x.adId, quelle: "claude" }, data: { begruendung: x.begruendung.slice(0, 500) } });
  }
  // Vorläufige Gruppen ohne Anzeigen räumen: sie waren nur Ablage
  const leer = (await ladeKatalog(k.id)).filter((e) => e.quelle === "namen" && e.anzeigen === 0);
  if (leer.length) await prisma.angleKatalogEintrag.deleteMany({ where: { clientId: k.id, id: { in: leer.map((e) => e.id) } } });

  return {
    content: [
      text({
        zugeordnet: r.anzeigen,
        angles_im_katalog_angelegt_oder_ergaenzt: r.angles,
        von_hand_gesetzt_und_nicht_geaendert: [...vonHand],
        unbekannte_ad_ids: unbekannt,
        vorlaeufige_gruppen_entfernt: leer.map((e) => e.name),
        weiter: "angle_bilanz_lesen zeigt jetzt das Urteil je Angle.",
      }),
    ],
  };
}

function kurz(an: AngleAnalyse) {
  return {
    zeitraum: an.zeitraum,
    waehrung: an.waehrung,
    quelle: "Meta, Käufe 7 Tage nach Klick. Grenzen aus dem Kostenmodell der Brand.",
    grenzen: an.grenzen,
    phase: an.phase,
    phase_begruendung: an.phaseBegruendung,
    konto: {
      ausgaben: Math.round(an.konto.ausgaben),
      kaeufe: an.konto.kaeufe,
      cpa: rund(an.konto.cpa),
      ctr: rund(an.konto.ctr),
      warenkorb_je_klick: rund(an.konto.warenkorbJeKlick),
      kauf_je_warenkorb: rund(an.konto.kaufJeWarenkorb),
    },
    vergleich: {
      hinweis: "Median je Funnel-Stufe über die Angles dieser Stufe mit erreichter Urteilsschwelle. null = zu wenige Vergleichspartner, dann gibt es kein Signal. Nie über Funnel-Stufen hinweg vergleichen.",
      je_stufe: Object.fromEntries(
        Object.entries(an.vergleich.jeStufe).map(([stufe, v]) => [
          stufe,
          { angles: v.angles, ctr: rund(v.ctr), warenkorb_je_klick: rund(v.warenkorbJeKlick), kauf_je_klick: rund(v.kaufrateJeKlick) },
        ]),
      ),
      kauf_je_warenkorb: rund(an.vergleich.kaufJeWarenkorb),
    },
    gewinner: an.gewinner,
    ungetestet: an.ungetestet,
    anteil_auf_gewinnern: rund(an.anteilAufGewinnern),
    anteil_ohne_angle: rund(an.anteilOhneAngle),
    angles: an.zeilen.map((z) => ({
      angle: z.angle,
      kernaussage: z.kernaussage,
      urteil: z.statusHand ?? z.urteil,
      stufe: z.stufe,
      signale: z.signale,
      signalBelege: z.signalBelege,
      begruendung: z.begruendung,
      ausgaben: Math.round(z.werte.ausgaben),
      anteil: rund(z.anteilAusgaben),
      kaeufe: z.werte.kaeufe,
      cpa: rund(z.werte.cpa),
      db2: rund(z.werte.db2),
      ctr: rund(z.werte.ctr),
      warenkorb_je_klick: rund(z.werte.warenkorbJeKlick),
      kauf_je_klick: rund(z.werte.kaufrateJeKlick),
      warenkoerbe: z.werte.warenkorb,
      kauf_je_warenkorb: rund(z.werte.kaufJeWarenkorb),
      vorperiode: z.vorperiode ? { ausgaben: Math.round(z.vorperiode.ausgaben), kaeufe: z.vorperiode.kaeufe, cpa: rund(z.vorperiode.cpa) } : null,
      anzeigen: z.anzeigen.map((x) => ({ ad_id: x.adId, name: x.name, ausgaben: Math.round(x.werte.ausgaben), kaeufe: x.werte.kaeufe, cpa: rund(x.werte.cpa), urteil: x.urteil, stufe: x.stufe, stufe_quelle: x.stufeQuelle, zielseite: x.zielseite })),
    })),
    naechste_schritte: an.empfehlungen.map((e) => ({ rang: e.rang, art: e.art, angle: e.angle, text: e.text, beleg: e.beleg })),
  };
}

export async function rufeAngleTool(agencyId: string, name: string, a: Record<string, unknown>): Promise<Ergebnis> {
  try {
    switch (name) {
      case "angle_anzeigen_lesen":
        return await anzeigenLesen(agencyId, a);
      case "angles_zuordnen":
        return await zuordnen(agencyId, a);
      case "angle_bilanz_lesen": {
        const k = await kunde(agencyId, a.kunde_id);
        return { content: [text(kurz(await angleAnalyse(k.id, zeitraum(a), true)))] };
      }
      default:
        return fehler(`Unbekanntes Werkzeug ${name}`);
    }
  } catch (err) {
    if (err instanceof AngleAnalyseFehler) return fehler(err.message);
    console.error("[MCP Angle]", name, err instanceof Error ? err.message : err);
    return fehler("Interner Fehler in Zovany. Bitte später erneut versuchen.");
  }
}
