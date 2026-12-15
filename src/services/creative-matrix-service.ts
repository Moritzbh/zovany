/**
 * CREATIVE-MATRIX · Service.
 *
 * Spalten je Kunde (ein Dokument mit Versionsschutz), Zeilen je Creative (eigene Tabelle, damit Oberfläche und API
 * einzelne Zellen ändern können, ohne sich gegenseitig zu überschreiben). Verknüpfte Zeilen zeigen Bild, Status und
 * Spend der Meta-Anzeige. Gegen Meta wird nichts gelesen oder geschrieben, nur die importierten Tabellen.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { utmContentAus } from "@/services/kampagnen-board-service";
import { heuteIn, tagVerschieben } from "@/services/tagesreport-service";
import { lesbar, werteAus } from "@/lib/creative-matrix-logik";
import {
  SpaltenSchema,
  SpaltenSpeichernSchema,
  UebernehmenSchema,
  ZeileAendernSchema,
  ZeilenAnlegenBodySchema,
  type MatrixAnsicht,
  type MatrixKopf,
  type MatrixOption,
  type MatrixSpalte,
  type ZeileAnsicht,
} from "@/types/creative-matrix";

export class MatrixFehler extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
    this.name = "MatrixFehler";
  }
}

export class SpaltenKonflikt extends MatrixFehler {
  constructor(public aktuelleVersion: number) {
    super("Die Spalten wurden inzwischen geändert. Neu laden und nochmal versuchen.", 409);
    this.name = "SpaltenKonflikt";
  }
}

// ─────────────── Standardspalten ───────────────

/** ID aus einem Namen: klein, Umlaute ausgeschrieben, nur a bis z, Ziffern, Bindestrich. */
export function slug(text: string): string {
  const s = text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return s || "x";
}

/** Freie ID: slug, bei Kollision mit -2, -3 … */
export function freieId(text: string, belegt: Iterable<string>): string {
  const b = new Set(belegt);
  const basis = slug(text);
  if (!b.has(basis)) return basis;
  for (let i = 2; ; i++) if (!b.has(`${basis}-${i}`)) return `${basis}-${i}`;
}

function opts(werte: readonly (string | [string, Partial<Pick<MatrixOption, "farbe" | "bedeutung">>])[]): MatrixOption[] {
  const ids: string[] = [];
  return werte.map((w) => {
    const [wert, extra] = typeof w === "string" ? [w, {}] : w;
    const id = freieId(wert, ids);
    ids.push(id);
    return { id, wert, ...extra };
  });
}

/** Startspalten nach Nehal Kazims Creative Matrix, ergänzt um Bewusstseinsstufe, Creator, Angle und Hook. */
export function standardSpalten(): MatrixSpalte[] {
  return [
    { id: "plattform", name: "Plattform", gruppe: "Produkt", typ: "auswahl", rolle: "plattform", optionen: opts(["Meta", "TikTok", "Google", "AppLovin", "Pinterest"]) },
    { id: "angebot", name: "Angebot", gruppe: "Produkt", typ: "auswahl", rolle: "angebot", optionen: [], hinweis: "Das konkrete Produkt bzw. Angebot hinter der Ziel-URL. Füllt „Automatisch ausfüllen“." },
    { id: "funnel", name: "Funnel-Stufe", gruppe: "Produkt", typ: "auswahl", rolle: "funnel", optionen: opts(["TOF", "MOF", "BOF"]) },
    { id: "avatar", name: "Avatar", gruppe: "Avatar", typ: "auswahl", rolle: "avatar", optionen: [], hinweis: "Konkreter Name der Person, an die sich die Anzeige richtet. Füllt „Automatisch ausfüllen“ per KI." },
    {
      id: "bewusstsein",
      name: "Bewusstseinsstufe",
      gruppe: "Avatar",
      typ: "auswahl",
      optionen: opts(["Unaware", "Problem Aware", "Solution Aware", "Product Aware", "Most Aware"]),
      hinweis: "Laut Nehal liegt das meiste Geld in Unaware und Problem Aware.",
    },
    { id: "motiv", name: "Kaufmotiv", gruppe: "Avatar", typ: "auswahl", optionen: opts(["Schmerz loswerden", "Gesund sein", "Attraktiv sein", "Zeit sparen", "Geld sparen", "Sicherheit", "Anerkennung", "Bequemlichkeit"]) },
    { id: "emotion", name: "Emotion", gruppe: "Avatar", typ: "auswahl", optionen: opts(["Freude", "Vertrauen", "Angst", "Überraschung", "Trauer", "Ekel", "Ärger", "Erwartung"]), hinweis: "Primäre Emotion (Gefühlsrad nach Plutchik)." },
    {
      id: "saeule",
      name: "Content-Säule",
      gruppe: "Avatar",
      typ: "auswahl",
      optionen: opts(["Aufklärung und Autorität", "Interaktion", "Unterhaltung", "Inspiration", "Angebot und Conversion", "Problem und Lösung", "Produkt im Fokus", "Aktion und Rabatt", "Storytelling", "Social Proof"]),
    },
    { id: "mensch-ki", name: "Mensch oder KI", gruppe: "Avatar", typ: "auswahl", optionen: opts(["Mensch", "KI"]) },
    { id: "creator-alter", name: "Creator-Alter", gruppe: "Creator", typ: "auswahl", optionen: opts(["unter 18", "18 bis 24", "25 bis 34", "35 bis 44", "45 bis 54", "55 bis 64", "65+"]) },
    { id: "creator-geschlecht", name: "Creator-Geschlecht", gruppe: "Creator", typ: "auswahl", optionen: opts(["Weiblich", "Männlich"]) },
    { id: "sprache", name: "Sprache", gruppe: "Creator", typ: "auswahl", optionen: opts(["Deutsch", "Englisch", "Spanisch"]) },
    { id: "angle", name: "Angle", gruppe: "Anzeige", typ: "text", rolle: "angle" },
    { id: "hook", name: "Hook", gruppe: "Anzeige", typ: "text", rolle: "hook" },
    {
      id: "ad-typ",
      name: "Ad-Typ",
      gruppe: "Anzeige",
      typ: "auswahl",
      optionen: opts([
        "Erklärvideo",
        "Umfrage",
        "Humor und Parodie",
        "Kundenverwandlung",
        "Zeitlich begrenztes Angebot",
        "Vorher und Nachher",
        "Produktdemo",
        "Kundenreise",
        "Kundenstimme",
        "Listicle",
        "Advertorial",
        "Unboxing",
        "Reaktion",
      ]),
    },
    { id: "format", name: "Format", gruppe: "Anzeige", typ: "auswahl", rolle: "format", optionen: opts(["Bild", "Video", "UGC", "Karussell", "VSL"]) },
    {
      id: "performance",
      name: "Performance",
      gruppe: "Ergebnis",
      typ: "auswahl",
      rolle: "performance",
      optionen: opts([
        ["Offen", { farbe: "grau", bedeutung: "offen" }],
        ["Loser", { farbe: "rot", bedeutung: "loser" }],
        ["Winner", { farbe: "gruen", bedeutung: "winner" }],
        ["Breakthrough 5 %", { farbe: "dunkelgruen", bedeutung: "breakthrough" }],
        ["Breakthrough 10 %", { farbe: "dunkelgruen", bedeutung: "breakthrough" }],
      ]),
      hinweis: "Breakthrough: Konzept zieht 5 bzw. 10 % des Spends, trifft das Ziel und ist jünger als 90 Tage.",
    },
  ];
}

// ─────────────── Spalten ───────────────

function kopfAus(row: { version: number; spalten: unknown; updatedAt: Date; geaendertVon: string | null } | null): MatrixKopf {
  if (!row) return { version: 0, spalten: standardSpalten(), geaendertAm: null, geaendertVon: null };
  const p = SpaltenSchema.safeParse(row.spalten);
  // Kaputtes Dokument (sollte nie vorkommen): Standard zeigen, beim Speichern gewinnt die Version
  return { version: row.version, spalten: p.success ? p.data : standardSpalten(), geaendertAm: row.updatedAt.toISOString(), geaendertVon: row.geaendertVon };
}

export async function ladeKopf(clientId: string): Promise<MatrixKopf> {
  const row = await prisma.creativeMatrix.findUnique({ where: { clientId }, select: { version: true, spalten: true, updatedAt: true, geaendertVon: true } });
  return kopfAus(row);
}

function zodMeldung(err: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return err.issues
    .slice(0, 5)
    .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
    .join("; ");
}

/** Spalten speichern mit Versionsschutz. version 0 = es gab noch kein Dokument. */
export async function speichereSpalten(clientId: string, von: string | null, eingabe: unknown): Promise<MatrixKopf> {
  const p = SpaltenSpeichernSchema.safeParse(eingabe);
  if (!p.success) throw new MatrixFehler(zodMeldung(p.error));
  return schreibeSpalten(clientId, von, p.data.version, p.data.spalten);
}

export async function schreibeSpalten(clientId: string, von: string | null, version: number, spalten: MatrixSpalte[], tx: Prisma.TransactionClient = prisma): Promise<MatrixKopf> {
  const data = spalten as unknown as Prisma.InputJsonValue;
  if (version === 0) {
    try {
      await tx.creativeMatrix.create({ data: { clientId, spalten: data, version: 1, geaendertVon: von } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const akt = await tx.creativeMatrix.findUnique({ where: { clientId }, select: { version: true } });
        throw new SpaltenKonflikt(akt?.version ?? 1);
      }
      throw err;
    }
  } else {
    const r = await tx.creativeMatrix.updateMany({ where: { clientId, version }, data: { spalten: data, version: { increment: 1 }, geaendertVon: von } });
    if (r.count === 0) {
      const akt = await tx.creativeMatrix.findUnique({ where: { clientId }, select: { version: true } });
      throw new SpaltenKonflikt(akt?.version ?? 0);
    }
  }
  const row = await tx.creativeMatrix.findUnique({ where: { clientId }, select: { version: true, spalten: true, updatedAt: true, geaendertVon: true } });
  return kopfAus(row);
}

// ─────────────── Werte ───────────────

type Gespeichert = Record<string, string | number>;

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Spalte per ID oder Name (ohne Groß/Klein). */
export function findeSpalte(spalten: MatrixSpalte[], schluessel: string): MatrixSpalte | undefined {
  const n = norm(schluessel);
  return spalten.find((s) => s.id === schluessel) ?? spalten.find((s) => norm(s.name) === n || s.id === n);
}

/** Option per ID oder Name (ohne Groß/Klein). */
export function findeOption(spalte: MatrixSpalte, wert: string): MatrixOption | undefined {
  const n = norm(wert);
  return spalte.optionen?.find((o) => o.id === wert) ?? spalte.optionen?.find((o) => norm(o.wert) === n);
}

export interface WerteErgebnis {
  werte: Gespeichert; // neue Werte (nach Zusammenführen mit alt)
  spalten: MatrixSpalte[]; // ggf. mit neuen Optionen
  optionenNeu: number;
}

/**
 * Eingabe (Spalten-ID oder -Name → Wert) gegen die Spalten prüfen und mit den alten Werten zusammenführen.
 * Auswahl: Options-ID oder -Name; unbekannt wird mit `optionenErgaenzen` als Option angelegt, sonst Fehler mit den
 * erlaubten Werten. Text: getrimmt, leer heißt löschen. Zahl: Zahl oder Text mit Komma. null löscht.
 */
export function loeseWerte(spaltenAlt: MatrixSpalte[], alt: Gespeichert, eingabe: Record<string, string | number | null> | undefined, optionenErgaenzen = false): WerteErgebnis {
  const spalten: MatrixSpalte[] = spaltenAlt.map((s) => ({ ...s, optionen: s.optionen ? [...s.optionen] : s.optionen }));
  const werte: Gespeichert = { ...alt };
  let optionenNeu = 0;
  for (const [schluessel, roh] of Object.entries(eingabe ?? {})) {
    const s = findeSpalte(spalten, schluessel);
    if (!s) throw new MatrixFehler(`Unbekannte Spalte „${schluessel}“. Vorhanden: ${spalten.map((x) => x.name).join(", ")}`);
    if (roh === null || (typeof roh === "string" && roh.trim() === "")) {
      delete werte[s.id];
      continue;
    }
    if (s.typ === "zahl") {
      const z = typeof roh === "number" ? roh : Number(String(roh).trim().replace(/\./g, "").replace(",", "."));
      if (!Number.isFinite(z)) throw new MatrixFehler(`„${s.name}“ erwartet eine Zahl, bekam „${roh}“`);
      werte[s.id] = z;
    } else if (s.typ === "text") {
      werte[s.id] = String(roh).trim().slice(0, 2000);
    } else {
      const text = String(roh).trim();
      let o = findeOption(s, text);
      if (!o) {
        if (!optionenErgaenzen) {
          throw new MatrixFehler(`„${text}“ ist keine Option von „${s.name}“. Erlaubt: ${(s.optionen ?? []).map((x) => x.wert).join(", ") || "(keine)"}. Mit optionenErgaenzen: true wird sie angelegt.`);
        }
        if ((s.optionen?.length ?? 0) >= 200) throw new MatrixFehler(`„${s.name}“ hat schon 200 Optionen`);
        o = { id: freieId(text, (s.optionen ?? []).map((x) => x.id)), wert: text.slice(0, 80) };
        s.optionen = [...(s.optionen ?? []), o];
        optionenNeu++;
      }
      werte[s.id] = o.id;
    }
  }
  return { werte, spalten, optionenNeu };
}

export function alsWerte(j: unknown): Gespeichert {
  if (!j || typeof j !== "object" || Array.isArray(j)) return {};
  const aus: Gespeichert = {};
  for (const [k, v] of Object.entries(j as Record<string, unknown>)) if (typeof v === "string" || typeof v === "number") aus[k] = v;
  return aus;
}

// ─────────────── Ansicht ───────────────

const ZEILE_SELECT = { id: true, nummer: true, titel: true, monat: true, adId: true, kennung: true, notiz: true, werte: true, werteQuelle: true, automatischAm: true, geaendertVon: true, updatedAt: true } as const;

export function alsQuelle(j: unknown): Record<string, "auto" | "ki"> {
  if (!j || typeof j !== "object" || Array.isArray(j)) return {};
  const aus: Record<string, "auto" | "ki"> = {};
  for (const [k, v] of Object.entries(j as Record<string, unknown>)) if (v === "auto" || v === "ki") aus[k] = v;
  return aus;
}
type ZeileRow = Prisma.CreativeMatrixZeileGetPayload<{ select: typeof ZEILE_SELECT }>;

async function spend28(clientId: string): Promise<{ jeAnzeige: Map<string, number>; gesamt: number | null }> {
  const conn = await prisma.metaConnection.findUnique({ where: { clientId }, select: { timezone: true } });
  const bis = heuteIn(conn?.timezone ?? undefined);
  const von = tagVerschieben(bis, -28);
  const rows = await prisma.metaAdInsightDay.groupBy({
    by: ["adId"],
    where: { clientId, date: { gte: new Date(`${von}T00:00:00Z`), lt: new Date(`${bis}T00:00:00Z`) } },
    _sum: { spend: true },
  });
  const jeAnzeige = new Map<string, number>();
  let gesamt = 0;
  for (const r of rows) {
    const s = r._sum.spend ?? 0;
    jeAnzeige.set(r.adId, s);
    gesamt += s;
  }
  return { jeAnzeige, gesamt: rows.length ? gesamt : null };
}

async function zeilenAnsicht(clientId: string, rows: ZeileRow[], spalten: MatrixSpalte[], spend: { jeAnzeige: Map<string, number>; gesamt: number | null }): Promise<ZeileAnsicht[]> {
  const adIds = rows.map((r) => r.adId).filter((x): x is string => !!x);
  const ads = adIds.length
    ? await prisma.metaAd.findMany({
        where: { clientId, adId: { in: adIds } },
        select: { adId: true, name: true, effectiveStatus: true, status: true, imageUrl: true, thumbnailUrl: true, imageSourceUrl: true, mediaType: true },
      })
    : [];
  const adMap = new Map(ads.map((a) => [a.adId, a]));
  return rows.map((r) => {
    const werte = alsWerte(r.werte);
    const a = r.adId ? adMap.get(r.adId) : undefined;
    const s = r.adId ? (spend.jeAnzeige.get(r.adId) ?? (spend.gesamt !== null ? 0 : null)) : null;
    return {
      id: r.id,
      nummer: r.nummer,
      titel: r.titel,
      monat: r.monat,
      adId: r.adId,
      kennung: r.kennung,
      notiz: r.notiz,
      werte,
      // Herkunft nur, solange der Wert noch steht
      quelle: Object.fromEntries(Object.entries(alsQuelle(r.werteQuelle)).filter(([k]) => werte[k] !== undefined)),
      automatischAm: r.automatischAm?.toISOString() ?? null,
      lesbar: lesbar(spalten, werte),
      anzeige: a ? { name: a.name, status: a.effectiveStatus ?? a.status, bildUrl: a.imageUrl ?? a.thumbnailUrl ?? a.imageSourceUrl ?? null, mediaType: a.mediaType } : null,
      spend28: s,
      anteil28: s !== null && spend.gesamt ? s / spend.gesamt : null,
      geaendertVon: r.geaendertVon,
      geaendertAm: r.updatedAt.toISOString(),
    };
  });
}

export async function baueMatrix(clientId: string): Promise<MatrixAnsicht> {
  const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true, name: true } });
  if (!client) throw new MatrixFehler("Kunde nicht gefunden", 404);
  const conn = await prisma.metaConnection.findUnique({ where: { clientId }, select: { currency: true } });
  const kopf = await ladeKopf(clientId);
  const rows = await prisma.creativeMatrixZeile.findMany({ where: { clientId }, select: ZEILE_SELECT, orderBy: { nummer: "desc" } });
  const spend = await spend28(clientId);
  const zeilen = await zeilenAnsicht(clientId, rows, kopf.spalten, spend);
  return {
    client: { id: client.id, name: client.name, waehrung: conn?.currency ?? null },
    matrix: kopf,
    zeilen,
    spendGesamt28: spend.gesamt,
    auswertung: werteAus(kopf.spalten, zeilen),
  };
}

async function zeilenPerId(clientId: string, ids: string[]): Promise<ZeileAnsicht[]> {
  const kopf = await ladeKopf(clientId);
  const rows = await prisma.creativeMatrixZeile.findMany({ where: { clientId, id: { in: ids } }, select: ZEILE_SELECT, orderBy: { nummer: "asc" } });
  return zeilenAnsicht(clientId, rows, kopf.spalten, await spend28(clientId));
}

// ─────────────── Zeilen schreiben ───────────────

function eindeutigFehler(err: unknown): MatrixFehler | null {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== "P2002") return null;
  const ziel = JSON.stringify(err.meta ?? {});
  if (ziel.includes("adId")) return new MatrixFehler("Diese Anzeige hat schon eine Zeile in der Matrix", 409);
  return null;
}

async function pruefeAnzeige(clientId: string, adId: string | null | undefined) {
  if (!adId) return;
  const a = await prisma.metaAd.findFirst({ where: { clientId, adId }, select: { id: true } });
  if (!a) throw new MatrixFehler(`Anzeige ${adId} ist im Werbekonto dieses Kunden nicht bekannt (erst „Konto neu lesen“)`, 404);
}

/**
 * Spalten ggf. um neue Optionen erweitern (Versionsschutz, ein zweiter Versuch bei gleichzeitiger Änderung) und
 * danach `schreibe` mit den geprüften Werten ausführen.
 */
async function mitWerten<T>(
  clientId: string,
  von: string | null,
  eingaben: { alt: Gespeichert; eingabe: Record<string, string | number | null> | undefined }[],
  optionenErgaenzen: boolean,
  schreibe: (werte: Gespeichert[]) => Promise<T>,
): Promise<T> {
  for (let versuch = 0; ; versuch++) {
    const kopf = await ladeKopf(clientId);
    let spalten = kopf.spalten;
    let neu = 0;
    const werte: Gespeichert[] = [];
    for (const e of eingaben) {
      const r = loeseWerte(spalten, e.alt, e.eingabe, optionenErgaenzen);
      spalten = r.spalten;
      neu += r.optionenNeu;
      werte.push(r.werte);
    }
    if (neu > 0) {
      try {
        await schreibeSpalten(clientId, von, kopf.version, spalten);
      } catch (err) {
        if (err instanceof SpaltenKonflikt && versuch < 2) continue;
        throw err;
      }
    }
    return schreibe(werte);
  }
}

export async function legeZeilenAn(clientId: string, von: string | null, eingabe: unknown): Promise<ZeileAnsicht[]> {
  const p = ZeilenAnlegenBodySchema.safeParse(eingabe);
  if (!p.success) throw new MatrixFehler(zodMeldung(p.error));
  const { zeilen, optionenErgaenzen } = p.data;
  const adIds = zeilen.map((z) => z.adId).filter((x): x is string => !!x);
  if (new Set(adIds).size !== adIds.length) throw new MatrixFehler("Dieselbe Anzeige steht mehrfach in der Anfrage");
  for (const a of adIds) await pruefeAnzeige(clientId, a);

  const ids = await mitWerten(
    clientId,
    von,
    zeilen.map((z) => ({ alt: {}, eingabe: z.werte })),
    !!optionenErgaenzen,
    async (werte) => {
      for (let versuch = 0; ; versuch++) {
        try {
          return await prisma.$transaction(async (tx) => {
            const max = await tx.creativeMatrixZeile.aggregate({ where: { clientId }, _max: { nummer: true } });
            const start = (max._max.nummer ?? 0) + 1;
            // Ein Einfügen für alle Zeilen (schnell auch bei entfernter Datenbank), danach die IDs über die Nummern
            await tx.creativeMatrixZeile.createMany({
              data: zeilen.map((z, i) => ({
                clientId,
                nummer: start + i,
                titel: z.titel?.trim() || null,
                monat: z.monat ?? null,
                adId: z.adId || null,
                kennung: z.kennung?.trim() || null,
                notiz: z.notiz?.trim() || null,
                werte: werte[i] as Prisma.InputJsonValue,
                geaendertVon: von,
              })),
            });
            const neu = await tx.creativeMatrixZeile.findMany({ where: { clientId, nummer: { gte: start, lt: start + zeilen.length } }, select: { id: true }, orderBy: { nummer: "asc" } });
            return neu.map((r) => r.id);
          });
        } catch (err) {
          const e = eindeutigFehler(err);
          if (e) throw e;
          // Nummer gleichzeitig vergeben: nochmal mit neuer Höchstnummer
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002" && versuch < 3) continue;
          throw err;
        }
      }
    },
  );
  return zeilenPerId(clientId, ids);
}

export async function aendereZeile(clientId: string, zeileId: string, von: string | null, eingabe: unknown): Promise<ZeileAnsicht> {
  const p = ZeileAendernSchema.safeParse(eingabe);
  if (!p.success) throw new MatrixFehler(zodMeldung(p.error));
  const d = p.data;
  const alt = await prisma.creativeMatrixZeile.findFirst({ where: { id: zeileId, clientId }, select: { werte: true, werteQuelle: true } });
  if (!alt) throw new MatrixFehler("Zeile nicht gefunden", 404);
  if (d.adId) await pruefeAnzeige(clientId, d.adId);

  await mitWerten(clientId, von, [{ alt: alsWerte(alt.werte), eingabe: d.werte }], !!d.optionenErgaenzen, async ([werte]) => {
    // Was ein Mensch (oder die API) setzt, gilt ab jetzt als von Hand: Herkunft auto/ki fällt für diese Zellen weg
    const { spalten } = await ladeKopf(clientId);
    const quelle = alsQuelle(alt.werteQuelle);
    for (const k of Object.keys(d.werte ?? {})) {
      const sp = findeSpalte(spalten, k);
      if (sp) delete quelle[sp.id];
    }
    const data: Prisma.CreativeMatrixZeileUpdateInput = { werte: werte as Prisma.InputJsonValue, werteQuelle: quelle as Prisma.InputJsonValue, geaendertVon: von };
    if (d.titel !== undefined) data.titel = d.titel?.trim() || null;
    if (d.monat !== undefined) data.monat = d.monat ?? null;
    if (d.adId !== undefined) data.adId = d.adId || null;
    if (d.kennung !== undefined) data.kennung = d.kennung?.trim() || null;
    if (d.notiz !== undefined) data.notiz = d.notiz?.trim() || null;
    try {
      await prisma.creativeMatrixZeile.update({ where: { id: zeileId }, data });
    } catch (err) {
      throw eindeutigFehler(err) ?? err;
    }
  });
  const [z] = await zeilenPerId(clientId, [zeileId]);
  return z;
}

export async function loescheZeile(clientId: string, zeileId: string): Promise<void> {
  const r = await prisma.creativeMatrixZeile.deleteMany({ where: { id: zeileId, clientId } });
  if (r.count === 0) throw new MatrixFehler("Zeile nicht gefunden", 404);
}

// ─────────────── Aus dem Konto übernehmen ───────────────

/**
 * Legt für jede Meta-Anzeige des Kunden, die noch keine Zeile hat, eine an: Titel = Anzeigenname, Monat aus dem
 * Anlagedatum, Kennung aus utm_content. Die Merkmale füllt danach `fuelleMitRegeln` bzw. `fuelleAus`
 * (creative-matrix-auto). Älteste zuerst, damit die Nummern der Reihenfolge folgen. Höchstens 300 je Aufruf.
 */
export async function uebernehmeAusKonto(clientId: string, von: string | null, eingabe: unknown): Promise<{ angelegt: number; uebersprungen: number; zeilen: ZeileAnsicht[] }> {
  const p = UebernehmenSchema.safeParse(eingabe ?? {});
  if (!p.success) throw new MatrixFehler(zodMeldung(p.error));
  const seit = p.data.seit ?? tagVerschieben(heuteIn(undefined), -90);
  const nurMitSpend = p.data.nurMitSpend ?? true;
  const seitDatum = new Date(`${seit}T00:00:00Z`);

  const vorhanden = new Set((await prisma.creativeMatrixZeile.findMany({ where: { clientId, adId: { not: null } }, select: { adId: true } })).map((z) => z.adId as string));
  const ads = await prisma.metaAd.findMany({
    where: {
      clientId,
      status: { not: "DELETED" },
      OR: [{ createdTime: { gte: seitDatum } }, { lastDay: { gte: seitDatum } }],
      ...(nurMitSpend ? { spendTotal: { gt: 0 } } : {}),
    },
    select: { adId: true, name: true, createdTime: true, mediaType: true, urlTags: true, linkUrl: true },
    orderBy: [{ createdTime: "asc" }, { adId: "asc" }],
    take: 600,
  });
  const neu = ads.filter((a) => !vorhanden.has(a.adId)).slice(0, 300);
  if (neu.length === 0) return { angelegt: 0, uebersprungen: ads.length, zeilen: [] };

  // Plattform, Format, Angle, Hook, Angebot und Funnel-Stufe setzt danach fuelleMitRegeln (Herkunft „auto“)
  const zeilen = neu.map((a) => ({
    titel: a.name.slice(0, 200),
    monat: a.createdTime ? a.createdTime.toISOString().slice(0, 7) : null,
    adId: a.adId,
    kennung: utmContentAus(a.urlTags, a.linkUrl)?.slice(0, 60) ?? null,
  }));
  const angelegt: ZeileAnsicht[] = [];
  for (let i = 0; i < zeilen.length; i += 100) {
    angelegt.push(...(await legeZeilenAn(clientId, von, { zeilen: zeilen.slice(i, i + 100), optionenErgaenzen: true })));
  }
  return { angelegt: angelegt.length, uebersprungen: ads.length - neu.length, zeilen: angelegt };
}
