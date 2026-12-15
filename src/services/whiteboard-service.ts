/**
 * WHITEBOARD zum Kampagnen-Board: freie Fläche mit Bereichen, Karten, Kommentaren und Bewertungen.
 *
 * - `ladeWhiteboard`: Board-Ansicht (Plan und Konto) plus Vergangenheit mit voller Struktur, Creatives zur Freigabe,
 *   gespeicherte Positionen und Zettel, Kommentar-Zähler, Bewertungen und ob eine Freigabe zu Meta hochlädt.
 * - Karten (`BoardKarte`): Verschieben ändert nur die Position, nie einen Status. Inhalt nur bei Ideen und Notizen.
 * - Kommentare (`BoardKommentar`): Text ändern und löschen nur der eigene Autor, erledigt setzen darf jeder.
 * - Bewertungen (`BoardBewertung`): je Anzeige, Aspekt (creative, hook) und Teammitglied eine Stufe 1 bis 3.
 * - Idee planen: aus einem Ideen-Zettel wird eine Entwurfs-Anzeige im Plan (über `speicherePlan`, mit Versionsschutz).
 * - Sammelfreigabe: dieselbe Logik wie die Einzelfreigabe (`gibCreativeFrei`), die Execution Queue einmal am Ende.
 *
 * Gegen Meta wird hier nichts aufgerufen.
 */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";
import { isMetaWriteAllowed } from "@/lib/meta-safety";
import { SONSTIGES } from "@/lib/prompts/angle-einordnung";
import { ladeProfilAngles, normalisiereAngle } from "@/services/angle-einordnung";
import {
  BoardFehler,
  PlanKonflikt,
  baueBoardMitVergangenheit,
  ladePlan,
  normUtm,
  speicherePlan,
  type BoardZeitraum,
} from "@/services/kampagnen-board-service";
import { gibCreativeFrei, stosseUploadAn } from "@/services/freigabe-service";
import {
  PlanAdSetSchema,
  PlanAnzeigeSchema,
  PlanKampagneSchema,
  type KampagneAnsicht,
  type PlanAnzeige,
  type PlanDokument,
  type Vorbild,
} from "@/types/kampagnen-board";
import {
  BEREICHE,
  BEWERTUNG_ASPEKTE,
  BewertungSetzenSchema,
  IdeePlanenSchema,
  KARTEN_TYPEN,
  KartenSpeichernSchema,
  KommentarAendernSchema,
  KommentarNeuSchema,
  SammelFreigabeSchema,
  ZettelInhaltSchema,
  type BewertungAspekt,
  type BewertungSumme,
  type CreativeKarte,
  type KartePosition,
  type KartenTyp,
  type KommentarAnsicht,
  type WhiteboardAnsicht,
  type ZettelInhalt,
} from "@/types/whiteboard";

/** Höchstens so viele Creatives zur Freigabe, neueste zuerst */
export const MAX_FREIGABEN = 60;
/** Positionen werden auf ganze Pixel gerundet und auf diesen Betrag begrenzt */
const MAX_KOORDINATE = 1_000_000;

// ─────────────────────────────── Kleine Helfer ───────────────────────────────

type Json = Record<string, unknown>;
const obj = (x: unknown): Json | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Json) : null);
const str = (x: unknown): string | null => (typeof x === "string" && x.trim().length > 0 ? x.trim() : null);
const rund = (x: number, stellen = 2): number => Math.round(x * 10 ** stellen) / 10 ** stellen;

function zodText(err: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return err.issues
    .slice(0, 5)
    .map((i) => `${i.path.map(String).join(".") || "Eingabe"}: ${i.message}`)
    .join("; ");
}

/** Kürzt an einer Wortgrenze und hängt „…“ an. */
function kuerze(text: string | null | undefined, max: number): string | null {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return null;
  if (t.length <= max) return t;
  const schnitt = t.slice(0, max + 1);
  const leer = schnitt.lastIndexOf(" ");
  return `${(leer > max * 0.5 ? schnitt.slice(0, leer) : t.slice(0, max)).replace(/[,.;:!?]+$/, "")}…`;
}

const datumDe = (d: Date): string => `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`;

/**
 * Hook aus einem Anzeigentext: die erste Zeile mit Buchstaben oder Ziffern, davon der erste Satz. Ein Satz endet an
 * „.“, „!“, „?“ oder „…“ mit folgendem Leerzeichen; endet er vor dem zwölften Zeichen („Achtung! …“), läuft er bis zum
 * nächsten Satzende weiter. Höchstens 200 Zeichen.
 */
export function hookAusText(text: string | null | undefined): string | null {
  const zeile = (text ?? "")
    .split(/\r?\n/)
    .map((z) => z.trim())
    .find((z) => /[\p{L}\p{N}]/u.test(z));
  if (!zeile) return null;
  const ende = /[.!?…]+["“”»«')\]]*(?=\s)/g;
  let satz = zeile;
  let m: RegExpExecArray | null;
  while ((m = ende.exec(zeile))) {
    const bis = m.index + m[0].length;
    if (bis >= 12) {
      satz = zeile.slice(0, bis);
      break;
    }
  }
  return kuerze(satz, 200);
}

// ─────────────────────────────── Schlüssel ───────────────────────────────

const KARTEN_PRAEFIXE = new Map<string, KartenTyp>([
  ["bereich:", "bereich"],
  ["idee:", "idee"],
  ["notiz:", "notiz"],
  ["plan-k:", "kampagne"],
  ["meta-k:", "kampagne"],
  ["vorbild:", "vorbild"],
  ["creative:", "creative"],
]);
/**
 * Schlüssel, die bewertet werden können (Anzeigen im weiteren Sinn). `ck:<creativeKey>` ist ein Creative über alle seine
 * Anzeigen (ABO-Sammelkarte); `creative:` bleibt den Creatives zur Freigabe.
 */
export const ANZEIGEN_PRAEFIXE = ["plan-a:", "meta-a:", "creative:", "vorbild:", "ck:"] as const;
/** Zusätzlich kommentierbar: Anzeigen, Ad Sets und Creatives über alle Anzeigen */
const KOMMENTAR_ZUSATZ_PRAEFIXE = ["plan-a:", "meta-a:", "plan-s:", "meta-s:", "ck:"] as const;
const ID_MUSTER = /^[\w.~:-]{1,190}$/;

function teile(schluessel: string): { praefix: string; id: string } | null {
  const i = schluessel.indexOf(":");
  if (i <= 0) return null;
  const id = schluessel.slice(i + 1);
  if (!ID_MUSTER.test(id)) return null;
  return { praefix: schluessel.slice(0, i + 1), id };
}

/** Kartentyp zu einem Schlüssel, null wenn der Schlüssel keiner Karte gehört oder ungültig ist. */
export function kartenTypAus(schluessel: string): KartenTyp | null {
  const t = teile(schluessel);
  if (!t) return null;
  const typ = KARTEN_PRAEFIXE.get(t.praefix) ?? null;
  if (typ === "bereich" && !(BEREICHE as readonly string[]).includes(t.id)) return null;
  return typ;
}

export function istAnzeigenSchluessel(schluessel: string): boolean {
  const t = teile(schluessel);
  return !!t && (ANZEIGEN_PRAEFIXE as readonly string[]).includes(t.praefix);
}

export function istKommentarSchluessel(schluessel: string): boolean {
  if (kartenTypAus(schluessel)) return true;
  const t = teile(schluessel);
  return !!t && (KOMMENTAR_ZUSATZ_PRAEFIXE as readonly string[]).includes(t.praefix);
}

const istZettel = (typ: KartenTyp): boolean => typ === "idee" || typ === "notiz";

// ─────────────────────────────── Zettel-Inhalt ───────────────────────────────

type GeplantAls = NonNullable<ZettelInhalt["geplantAls"]>;

function zettelAus(roh: unknown): ZettelInhalt {
  const p = ZettelInhaltSchema.safeParse(obj(roh) ?? {});
  return p.success ? p.data : ZettelInhaltSchema.parse({});
}

function geplantAlsAus(roh: unknown): GeplantAls | undefined {
  return zettelAus(roh).geplantAls;
}

// ─────────────────────────────── Laden ───────────────────────────────

const CREATIVE_SELECT = {
  id: true, mediaType: true, imageUrl: true, videoUrl: true, thumbnailUrl: true, headline: true, primaryText: true,
  description: true, callToAction: true, websiteUrl: true, lifecycleStatus: true, approvalStatus: true, uploadStatus: true, createdAt: true,
} satisfies Prisma.GeneratedCreativeSelect;

/**
 * Creatives des Kunden (direkt oder über den Batch) mit Bild oder Video, nicht freigegeben, nicht hochgeladen, nicht
 * archiviert; neueste zuerst, höchstens 60. Herkunft über `Vorschlag.uebernommenAls.creativeId` wie `herkunftFuerCreative`
 * (Angle auf den Namen im Markenprofil gebracht, „sonstiges“ zählt als kein Angle), nur gebündelt in zwei Abfragen.
 */
export async function ladeFreigaben(clientId: string): Promise<CreativeKarte[]> {
  const rows = await prisma.generatedCreative.findMany({
    where: {
      AND: [
        { OR: [{ clientId }, { batch: { clientId } }] },
        {
          OR: [
            { AND: [{ imageUrl: { not: null } }, { NOT: { imageUrl: "" } }] },
            { AND: [{ videoUrl: { not: null } }, { NOT: { videoUrl: "" } }] },
          ],
        },
        // Auch freigegebene, noch nicht hochgeladene Creatives bleiben sichtbar (Upload läuft nur über den
        // ausdrücklichen Knopf „Pausiert zu Meta hochladen“, die automatische Warteschlange ist gesperrt)
        { uploadStatus: { not: "published" } },
        { metaAdId: null },
        { lifecycleStatus: { not: "archived" } },
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_FREIGABEN,
    select: CREATIVE_SELECT,
  });
  if (rows.length === 0) return [];

  const vorschlaege = await prisma.vorschlag.findMany({
    where: { clientId, OR: rows.map((r) => ({ uebernommenAls: { path: ["creativeId"], equals: r.id } })) },
    select: { id: true, typ: true, titel: true, beleg: true, uebernommenAls: true },
    orderBy: { createdAt: "desc" },
  });
  const jeCreative = new Map<string, (typeof vorschlaege)[number]>();
  for (const v of vorschlaege) {
    const cid = str(obj(v.uebernommenAls)?.creativeId);
    if (cid && !jeCreative.has(cid)) jeCreative.set(cid, v);
  }
  const profil = jeCreative.size ? ((await ladeProfilAngles(clientId)) ?? []) : [];

  return rows.map((r): CreativeKarte => {
    const v = jeCreative.get(r.id) ?? null;
    let angle: string | null = null;
    let vorschlagHook: string | null = null;
    if (v) {
      const beleg = obj(v.beleg);
      const brief = obj(beleg?.brief);
      const roh = str(beleg?.angle) || (v.typ === "angle" ? str(v.titel) : null) || str(brief?.angle);
      const a = normalisiereAngle(roh, profil);
      angle = a === SONSTIGES ? null : a;
      vorschlagHook = str(brief?.hook) || (v.typ === "hook" ? str(v.titel) : null);
    }
    const textHook = vorschlagHook ? null : hookAusText(r.primaryText);
    const istVideo = !!r.videoUrl && (r.mediaType === "video" || !r.imageUrl);
    return {
      id: r.id,
      name: kuerze(r.headline, 80) || (v ? str(v.titel) : null) || kuerze(r.primaryText, 80) || `${istVideo ? "Video" : "Bild"} vom ${datumDe(r.createdAt)}`,
      mediaType: istVideo ? "video" : "image",
      bildUrl: istVideo ? r.thumbnailUrl || r.imageUrl || null : r.imageUrl || null,
      videoUrl: r.videoUrl || null,
      headline: r.headline,
      primaryText: r.primaryText,
      beschreibung: r.description.trim() || null,
      cta: r.callToAction,
      zielUrl: r.websiteUrl.trim() || null,
      lifecycleStatus: r.lifecycleStatus,
      approvalStatus: r.approvalStatus,
      uploadStatus: r.uploadStatus,
      vorschlag: v ? { id: v.id, titel: v.titel } : null,
      angle,
      hook: vorschlagHook ?? textHook,
      hookAusText: !vorschlagHook && !!textHook,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

async function ladeKarten(clientId: string): Promise<KartePosition[]> {
  const rows = await prisma.boardKarte.findMany({ where: { clientId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  const out: KartePosition[] = [];
  for (const r of rows) {
    if (!(KARTEN_TYPEN as readonly string[]).includes(r.typ)) continue;
    const typ = r.typ as KartenTyp;
    out.push({
      schluessel: r.schluessel,
      typ,
      x: r.x,
      y: r.y,
      breite: r.breite,
      hoehe: r.hoehe,
      farbe: r.farbe,
      inhalt: istZettel(typ) ? zettelAus(r.inhalt) : null,
    });
  }
  return out;
}

async function kommentarZaehler(clientId: string): Promise<Record<string, { offen: number; gesamt: number }>> {
  const gruppen = await prisma.boardKommentar.groupBy({ by: ["schluessel", "erledigt"], where: { clientId }, _count: { _all: true } });
  const out: Record<string, { offen: number; gesamt: number }> = {};
  for (const g of gruppen) {
    const z = (out[g.schluessel] ??= { offen: 0, gesamt: 0 });
    z.gesamt += g._count._all;
    if (!g.erledigt) z.offen += g._count._all;
  }
  return out;
}

// ─────────────────────────────── Bewertungen ───────────────────────────────

interface BewertungRow {
  schluessel: string;
  aspekt: string;
  wert: number;
  notiz: string | null;
  autorId: string;
  autorName: string | null;
}
const BEWERTUNG_SELECT = { schluessel: true, aspekt: true, wert: true, notiz: true, autorId: true, autorName: true } as const;
const istStufe = (w: number): w is 1 | 2 | 3 => w === 1 || w === 2 || w === 3;

/** Summe über die Bewertungen eines Schlüssels und Aspekts; `rows` neueste zuerst. */
export function bewertungSumme(rows: BewertungRow[], userId: string | null): BewertungSumme {
  const gueltig = rows.filter((r) => istStufe(r.wert));
  const verteilung = { stark: 0, okay: 0, schwach: 0 };
  let summe = 0;
  for (const r of gueltig) {
    summe += r.wert;
    if (r.wert === 3) verteilung.stark++;
    else if (r.wert === 2) verteilung.okay++;
    else verteilung.schwach++;
  }
  const eigene = userId ? gueltig.find((r) => r.autorId === userId) ?? null : null;
  return {
    schnitt: gueltig.length ? rund(summe / gueltig.length) : null,
    anzahl: gueltig.length,
    verteilung,
    eigene: eigene ? (eigene.wert as 1 | 2 | 3) : null,
    eigeneNotiz: eigene?.notiz ?? null,
    notizen: gueltig
      .filter((r) => r.notiz && r.notiz.trim())
      .map((r) => ({ autorName: r.autorName, wert: r.wert as 1 | 2 | 3, notiz: r.notiz as string })),
  };
}

async function ladeBewertungen(clientId: string, userId: string | null): Promise<WhiteboardAnsicht["bewertungen"]> {
  const rows = await prisma.boardBewertung.findMany({ where: { clientId }, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], select: BEWERTUNG_SELECT });
  const gruppen = new Map<string, Map<BewertungAspekt, BewertungRow[]>>();
  for (const r of rows) {
    if (!(BEWERTUNG_ASPEKTE as readonly string[]).includes(r.aspekt)) continue;
    const jeAspekt = gruppen.get(r.schluessel) ?? new Map<BewertungAspekt, BewertungRow[]>();
    const aspekt = r.aspekt as BewertungAspekt;
    jeAspekt.set(aspekt, [...(jeAspekt.get(aspekt) ?? []), r]);
    gruppen.set(r.schluessel, jeAspekt);
  }
  const out: WhiteboardAnsicht["bewertungen"] = {};
  for (const [schluessel, jeAspekt] of gruppen) {
    const eintrag: Partial<Record<BewertungAspekt, BewertungSumme>> = {};
    for (const [aspekt, liste] of jeAspekt) eintrag[aspekt] = bewertungSumme(liste, userId);
    out[schluessel] = eintrag;
  }
  return out;
}

/**
 * Eigene Bewertung setzen (Upsert je Kunde, Schlüssel, Aspekt und Nutzer), `wert: null` löscht sie. `notiz` weggelassen
 * lässt die gespeicherte Notiz stehen, leer löscht sie. Antwort: die neue Summe für Schlüssel und Aspekt.
 */
export async function setzeBewertung(clientId: string, userId: string | null, autorName: string | null, eingabe: unknown): Promise<BewertungSumme> {
  if (!userId) throw new BoardFehler("Bewerten geht nur mit einem Nutzerkonto.", 401);
  const p = BewertungSetzenSchema.safeParse(eingabe);
  if (!p.success) throw new BoardFehler(`Bewertung ungültig: ${zodText(p.error)}`, 400);
  const { schluessel, aspekt, wert } = p.data;
  if (!istAnzeigenSchluessel(schluessel)) {
    throw new BoardFehler(`Bewertet werden Anzeigen (${ANZEIGEN_PRAEFIXE.join(", ")}), nicht „${schluessel}“.`, 400);
  }
  if (wert === null) {
    await prisma.boardBewertung.deleteMany({ where: { clientId, schluessel, aspekt, autorId: userId } });
  } else {
    const notiz = p.data.notiz === undefined ? undefined : p.data.notiz.trim() || null;
    await prisma.boardBewertung.upsert({
      where: { clientId_schluessel_aspekt_autorId: { clientId, schluessel, aspekt, autorId: userId } },
      create: { clientId, schluessel, aspekt, wert, notiz: notiz ?? null, autorId: userId, autorName },
      update: { wert, autorName, ...(notiz !== undefined ? { notiz } : {}) },
    });
  }
  const rows = await prisma.boardBewertung.findMany({
    where: { clientId, schluessel, aspekt },
    orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
    select: BEWERTUNG_SELECT,
  });
  return bewertungSumme(rows, userId);
}

// ─────────────────────────────── Ansicht ───────────────────────────────

/** Anzeigen ohne Hook (weder im Plan noch in der Angle-Zuordnung) bekommen den ersten Satz ihres Primary Text. */
function fuelleHooks(kampagnen: KampagneAnsicht[]): void {
  for (const k of kampagnen) {
    for (const s of k.adsets) {
      for (const a of s.anzeigen) {
        if (a.hook && a.hook.trim()) continue;
        const h = hookAusText(a.primaryText);
        if (h) {
          a.hook = h;
          a.hookAusText = true;
        }
      }
    }
  }
}

function vorbildMitHook(v: Vorbild): Vorbild {
  if (v.hook && v.hook.trim()) return v;
  const h = hookAusText(v.text);
  return h ? { ...v, hook: h } : v;
}

/**
 * Lädt die Freigabe zu Meta hoch? Die Freigabe stößt `processExecutionQueue` an. Die Queue lädt nur hoch, wenn das
 * Kundenportal aus ist (sonst wartet das Creative auf den Kunden), eine Verbindung besteht und `isMetaWriteAllowed` für
 * `AD_CREATE` mit Quelle `BRAIN_AUTONOMOUS` zustimmt. Genau diese Prüfung läuft hier; sie verlangt Kill-Switch
 * `META_ALLOW_WRITES`, den Scope `ads_management` und `ALLOW_AUTONOMOUS_DEPLOY`, das fest aus ist. Heute also immer false.
 * (Die Deployment-Policies der Queue, etwa Budgetgrenzen, prüft das hier nicht.)
 */
export async function freigabeLaedtHoch(clientId: string, verbunden: boolean): Promise<boolean> {
  if (CLIENT_PORTAL_ENABLED || !verbunden) return false;
  const r = await isMetaWriteAllowed({ clientId, action: "AD_CREATE", source: "BRAIN_AUTONOMOUS", targetId: "execution-queue" });
  return r.allowed;
}

export async function ladeWhiteboard(clientId: string, userId: string | null, opt: { zeitraum?: BoardZeitraum } = {}): Promise<WhiteboardAnsicht> {
  const { board, vergangenheit } = await baueBoardMitVergangenheit(clientId, { zeitraum: opt.zeitraum });
  fuelleHooks(board.kampagnen);
  fuelleHooks(vergangenheit);
  board.vorbilder = board.vorbilder.map(vorbildMitHook);
  // Nacheinander statt Promise.all: schont den Verbindungspool
  const freigaben = await ladeFreigaben(clientId);
  const karten = await ladeKarten(clientId);
  const kommentare = await kommentarZaehler(clientId);
  const bewertungen = await ladeBewertungen(clientId, userId);
  const laedtHoch = await freigabeLaedtHoch(clientId, board.meta.verbunden);
  return { board, vergangenheit, bewertungen, freigaben, karten, kommentare, freigabeLaedtHoch: laedtHoch };
}

// ─────────────────────────────── Karten ───────────────────────────────

const koordinate = (v: number): number => Math.max(-MAX_KOORDINATE, Math.min(MAX_KOORDINATE, Math.round(v)));
const groesse = (v: number | null | undefined): number | null | undefined =>
  v === undefined ? undefined : v === null ? null : Math.max(1, Math.min(MAX_KOORDINATE, Math.round(v)));

/**
 * Positionen und Zettel speichern, Upsert je (Kunde, Schlüssel); bei doppelten Schlüsseln gilt die letzte Angabe.
 * Der Schlüssel muss zum Typ passen (`idee:` zu idee, `plan-k:`/`meta-k:` zu kampagne …), sonst 400 und nichts wird
 * gespeichert. `breite`, `hoehe`, `farbe` und `inhalt` weggelassen lassen den gespeicherten Wert stehen, null leert ihn.
 * `inhalt` wird nur bei idee und notiz gespeichert; `geplantAls` setzt nur der Server und bleibt immer erhalten.
 */
export async function speichereKarten(clientId: string, userId: string | null, eingabe: unknown): Promise<{ ok: true; gespeichert: number }> {
  const p = KartenSpeichernSchema.safeParse(eingabe);
  if (!p.success) throw new BoardFehler(`Karten ungültig: ${zodText(p.error)}`, 400);
  const jeSchluessel = new Map<string, KartePosition>();
  const falsch: string[] = [];
  for (const k of p.data.karten) {
    const typ = kartenTypAus(k.schluessel);
    if (!typ) falsch.push(`„${k.schluessel}“ ist kein gültiger Schlüssel`);
    else if (typ !== k.typ) falsch.push(`„${k.schluessel}“ passt nicht zum Typ ${k.typ}`);
    jeSchluessel.set(k.schluessel, k);
  }
  if (falsch.length) throw new BoardFehler(`Karten ungültig: ${falsch.slice(0, 5).join("; ")}`, 400);
  if (jeSchluessel.size === 0) return { ok: true, gespeichert: 0 };

  const zettelSchluessel = [...jeSchluessel.values()].filter((k) => istZettel(k.typ)).map((k) => k.schluessel);
  const vorhanden = zettelSchluessel.length
    ? await prisma.boardKarte.findMany({ where: { clientId, schluessel: { in: zettelSchluessel } }, select: { schluessel: true, inhalt: true } })
    : [];
  const geplant = new Map(vorhanden.map((v) => [v.schluessel, geplantAlsAus(v.inhalt)]));

  const ops = [...jeSchluessel.values()].map((k) => {
    const zettel = istZettel(k.typ);
    let inhaltNeu: Prisma.InputJsonValue | undefined;
    if (zettel && k.inhalt !== undefined) {
      const { geplantAls: _ignoriert, ...rest } = k.inhalt ?? ZettelInhaltSchema.parse({});
      const g = geplant.get(k.schluessel);
      inhaltNeu = { ...rest, ...(g ? { geplantAls: g } : {}) } as Prisma.InputJsonValue;
    }
    const x = koordinate(k.x);
    const y = koordinate(k.y);
    return prisma.boardKarte.upsert({
      where: { clientId_schluessel: { clientId, schluessel: k.schluessel } },
      create: {
        clientId,
        schluessel: k.schluessel,
        typ: k.typ,
        x,
        y,
        breite: groesse(k.breite) ?? null,
        hoehe: groesse(k.hoehe) ?? null,
        farbe: k.farbe ?? null,
        inhalt: zettel ? inhaltNeu ?? (ZettelInhaltSchema.parse({}) as Prisma.InputJsonValue) : Prisma.DbNull,
        erstelltVon: userId,
      },
      update: {
        typ: k.typ,
        x,
        y,
        breite: groesse(k.breite),
        hoehe: groesse(k.hoehe),
        farbe: k.farbe,
        inhalt: zettel ? inhaltNeu : Prisma.DbNull,
      },
    });
  });
  await prisma.$transaction(ops);
  return { ok: true, gespeichert: ops.length };
}

/**
 * Karte entfernen. Ideen- und Notiz-Zettel werden samt Kommentaren gelöscht (404, wenn es den Zettel nicht gibt).
 * Bei allen anderen Karten wird nur die gespeicherte Position entfernt; die Karte selbst (Kampagne, Creative, Vorbild,
 * Bereich) bleibt und wird von der Oberfläche wieder automatisch platziert. Kommentare bleiben dort erhalten.
 */
export async function loescheKarte(clientId: string, schluessel: string): Promise<{ ok: true; art: "zettel" | "position"; entfernt: number }> {
  const typ = kartenTypAus(schluessel);
  if (!typ) throw new BoardFehler(`„${schluessel}“ ist kein gültiger Schlüssel.`, 400);
  if (istZettel(typ)) {
    const [karten, kommentare, bewertungen] = await prisma.$transaction([
      prisma.boardKarte.deleteMany({ where: { clientId, schluessel } }),
      prisma.boardKommentar.deleteMany({ where: { clientId, schluessel } }),
      prisma.boardBewertung.deleteMany({ where: { clientId, schluessel } }),
    ]);
    if (karten.count === 0) throw new BoardFehler("Den Zettel gibt es nicht.", 404);
    return { ok: true, art: "zettel", entfernt: karten.count + kommentare.count + bewertungen.count };
  }
  const r = await prisma.boardKarte.deleteMany({ where: { clientId, schluessel } });
  return { ok: true, art: "position", entfernt: r.count };
}

// ─────────────────────────────── Kommentare ───────────────────────────────

type KommentarRow = { id: string; schluessel: string; text: string; autorId: string | null; autorName: string | null; erledigt: boolean; createdAt: Date };

const kommentarAnsicht = (k: KommentarRow, userId: string | null): KommentarAnsicht => ({
  id: k.id,
  schluessel: k.schluessel,
  text: k.text,
  autorName: k.autorName,
  eigener: !!userId && k.autorId === userId,
  erledigt: k.erledigt,
  createdAt: k.createdAt.toISOString(),
});

function pruefeKommentarSchluessel(schluessel: string): void {
  if (!istKommentarSchluessel(schluessel)) throw new BoardFehler(`„${schluessel}“ ist kein gültiger Schlüssel.`, 400);
}

/** Kommentar-Faden einer Karte (oder Anzeige, Ad Set), älteste zuerst. */
export async function ladeKommentare(clientId: string, schluessel: string, userId: string | null): Promise<KommentarAnsicht[]> {
  pruefeKommentarSchluessel(schluessel);
  const rows = await prisma.boardKommentar.findMany({ where: { clientId, schluessel }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
  return rows.map((r) => kommentarAnsicht(r, userId));
}

export async function kommentiere(clientId: string, userId: string | null, autorName: string | null, eingabe: unknown): Promise<KommentarAnsicht> {
  const p = KommentarNeuSchema.safeParse(eingabe);
  if (!p.success) throw new BoardFehler(`Kommentar ungültig: ${zodText(p.error)}`, 400);
  pruefeKommentarSchluessel(p.data.schluessel);
  const k = await prisma.boardKommentar.create({
    data: { clientId, schluessel: p.data.schluessel, text: p.data.text, autorId: userId, autorName: autorName?.trim().slice(0, 200) || null },
  });
  return kommentarAnsicht(k, userId);
}

/** `erledigt` darf jeder setzen, den Text ändern nur der eigene Autor (sonst 403). */
export async function aendereKommentar(clientId: string, kommentarId: string, userId: string | null, eingabe: unknown): Promise<KommentarAnsicht> {
  const p = KommentarAendernSchema.safeParse(eingabe);
  if (!p.success) throw new BoardFehler(`Änderung ungültig: ${zodText(p.error)}`, 400);
  if (p.data.erledigt === undefined && p.data.text === undefined) throw new BoardFehler("Nichts zu ändern: erledigt oder text fehlt.", 400);
  const k = await prisma.boardKommentar.findFirst({ where: { id: kommentarId, clientId } });
  if (!k) throw new BoardFehler("Den Kommentar gibt es nicht.", 404);
  if (p.data.text !== undefined && (!userId || k.autorId !== userId)) throw new BoardFehler("Den Text ändern kann nur, wer den Kommentar geschrieben hat.", 403);
  const neu = await prisma.boardKommentar.update({
    where: { id: k.id },
    data: { ...(p.data.erledigt !== undefined ? { erledigt: p.data.erledigt } : {}), ...(p.data.text !== undefined ? { text: p.data.text } : {}) },
  });
  return kommentarAnsicht(neu, userId);
}

/** Löschen nur durch den eigenen Autor (sonst 403). */
export async function loescheKommentar(clientId: string, kommentarId: string, userId: string | null): Promise<{ ok: true }> {
  const k = await prisma.boardKommentar.findFirst({ where: { id: kommentarId, clientId }, select: { id: true, autorId: true } });
  if (!k) throw new BoardFehler("Den Kommentar gibt es nicht.", 404);
  if (!userId || k.autorId !== userId) throw new BoardFehler("Löschen kann nur, wer den Kommentar geschrieben hat.", 403);
  await prisma.boardKommentar.delete({ where: { id: k.id } });
  return { ok: true };
}

// ─────────────────────────────── Idee planen ───────────────────────────────

function alleAnzeigen(d: PlanDokument): PlanAnzeige[] {
  return d.kampagnen.flatMap((k) => k.adsets.flatMap((s) => s.anzeigen));
}

/**
 * Aus einem Ideen-Zettel eine Plan-Anzeige mit Status `entwurf`: Name aus dem Titel (sonst Textanfang, sonst Kennung),
 * Winkel aus angle, Hook, Headline leer, Notiz aus dem Text. Mit `adsetId` in dieses Ad Set (Zielseite des Ad Sets),
 * sonst in eine neue Entwurfs-Kampagne (Bucket testing) mit einem Ad Set, beide nach dem Titel benannt.
 * Gespeichert über `speicherePlan`: falsche Version 409, doppelte Kennung (auch als utm_content, ohne Groß/Klein) 400.
 * Danach trägt der Zettel `inhalt.geplantAls`. Eine schon geplante Idee lässt sich erst wieder planen, wenn ihre
 * Anzeige aus dem Plan verschwunden ist.
 */
export async function ideePlanen(
  clientId: string,
  userId: string | null,
  schluessel: string,
  eingabe: unknown,
): Promise<{ version: number; anzeigeId: string; adsetId: string; kampagneId: string }> {
  if (kartenTypAus(schluessel) !== "idee") throw new BoardFehler("Planen lassen sich nur Ideen-Zettel (idee:…).", 400);
  const p = IdeePlanenSchema.safeParse(eingabe);
  if (!p.success) throw new BoardFehler(`Eingabe ungültig: ${zodText(p.error)}`, 400);
  const karte = await prisma.boardKarte.findUnique({ where: { clientId_schluessel: { clientId, schluessel } } });
  if (!karte) throw new BoardFehler("Die Idee gibt es nicht.", 404);
  const inhalt = zettelAus(karte.inhalt);

  const plan = await ladePlan(clientId);
  if (plan.version !== p.data.version) throw new PlanKonflikt(plan.version);
  const dok = plan.dokument;
  const anzeigen = alleAnzeigen(dok);
  if (inhalt.geplantAls && anzeigen.some((a) => a.id === inhalt.geplantAls?.anzeigeId)) {
    throw new BoardFehler(`Diese Idee ist schon geplant (${inhalt.geplantAls.kennung}).`, 400);
  }
  const kennung = p.data.kennung.trim();
  const kennungNorm = normUtm(kennung);
  if (anzeigen.some((a) => normUtm(a.kennung) === kennungNorm || (a.utmContent && normUtm(a.utmContent) === kennungNorm))) {
    throw new BoardFehler(`Die Kennung „${kennung}“ gibt es im Plan schon.`, 400);
  }

  const name = (inhalt.titel.trim() || kuerze(inhalt.text, 80) || kennung).slice(0, 200);
  const hook = inhalt.hook?.trim();
  const notiz = inhalt.text.trim();
  const neueAnzeige = (zielseite: PlanAnzeige["zielseite"]): PlanAnzeige =>
    PlanAnzeigeSchema.parse({
      id: randomUUID(),
      kennung,
      name,
      status: "entwurf",
      bildId: null,
      bildUrl: null,
      winkel: inhalt.angle?.trim() ?? "",
      ...(hook ? { hook } : {}),
      headline: "",
      zielseite,
      vorbildId: null,
      ...(notiz ? { notiz } : {}),
      metaAdId: null,
    });

  let anzeige: PlanAnzeige;
  let adsetId: string;
  let kampagneId: string;
  let neuesDok: PlanDokument;
  if (p.data.adsetId) {
    const ziel = dok.kampagnen.flatMap((k) => k.adsets.map((s) => ({ k, s }))).find((x) => x.s.id === p.data.adsetId);
    if (!ziel) throw new BoardFehler("Das Ad Set gibt es im Plan nicht.", 400);
    anzeige = neueAnzeige(ziel.s.zielseite ?? null);
    adsetId = ziel.s.id;
    kampagneId = ziel.k.id;
    neuesDok = {
      ...dok,
      kampagnen: dok.kampagnen.map((k) =>
        k.id !== kampagneId ? k : { ...k, adsets: k.adsets.map((s) => (s.id !== adsetId ? s : { ...s, anzeigen: [...s.anzeigen, anzeige] })) },
      ),
    };
  } else {
    anzeige = neueAnzeige(null);
    const adset = PlanAdSetSchema.parse({
      id: randomUUID(), name, status: "entwurf", budget: "", budgetTag: null, stufe: "", zielseite: null, leerText: "", metaAdsetId: null, anzeigen: [anzeige],
    });
    const kampagne = PlanKampagneSchema.parse({
      id: randomUUID(), name, bucket: "testing", status: "entwurf", budget: "", budgetTag: null, zweck: "", metaCampaignId: null, adsets: [adset],
    });
    adsetId = adset.id;
    kampagneId = kampagne.id;
    neuesDok = { ...dok, kampagnen: [...dok.kampagnen, kampagne] };
  }

  const { version } = await speicherePlan(clientId, p.data.version, neuesDok, userId);
  const geplantAls: GeplantAls = { anzeigeId: anzeige.id, adsetId, kampagneId, kennung, am: new Date().toISOString() };
  await prisma.boardKarte.update({
    where: { id: karte.id },
    data: { inhalt: { ...(obj(karte.inhalt) ?? {}), ...inhalt, geplantAls } as Prisma.InputJsonValue },
  });
  return { version, anzeigeId: anzeige.id, adsetId, kampagneId };
}

// ─────────────────────────────── Sammelfreigabe ───────────────────────────────

/**
 * Mehrere Creatives freigeben, jedes mit derselben Logik wie `POST /api/creatives/[id]/approve` (Agentur). Jedes muss
 * zum Kunden gehören (direkt oder über den Batch), sonst `ok: false`. Schon freigegebene gelten als erledigt und werden
 * nicht noch einmal freigegeben. Die Execution Queue wird höchstens einmal am Ende angestoßen.
 */
export async function sammelFreigabe(
  clientId: string,
  autorName: string,
  eingabe: unknown,
): Promise<{ ergebnisse: { id: string; ok: boolean; fehler?: string }[] }> {
  const p = SammelFreigabeSchema.safeParse(eingabe);
  if (!p.success) throw new BoardFehler(`Eingabe ungültig: ${zodText(p.error)}`, 400);
  const ids = [...new Set(p.data.creativeIds.map((s) => s.trim()).filter(Boolean))];
  const creatives = await prisma.generatedCreative.findMany({
    where: { id: { in: ids }, OR: [{ clientId }, { batch: { clientId } }] },
    select: { id: true, clientId: true, batchId: true, scheduledDate: true, approvalStatus: true },
  });
  const jeId = new Map(creatives.map((c) => [c.id, c]));
  const ergebnisse: { id: string; ok: boolean; fehler?: string }[] = [];
  let anstossen = false;
  for (const id of ids) {
    const c = jeId.get(id);
    if (!c) {
      ergebnisse.push({ id, ok: false, fehler: "Das Creative gibt es nicht oder es gehört nicht zu diesem Kunden." });
      continue;
    }
    if (c.approvalStatus === "approved") {
      ergebnisse.push({ id, ok: true });
      continue;
    }
    try {
      const schritt = await gibCreativeFrei(c, { isAgency: true, authorName: autorName, portalToken: null }, { uploadAnstossen: false });
      if (schritt.hochladen) anstossen = true;
      ergebnisse.push({ id, ok: true });
    } catch (e) {
      ergebnisse.push({ id, ok: false, fehler: e instanceof Error ? e.message : "Unbekannter Fehler" });
    }
  }
  if (anstossen) stosseUploadAn(clientId);
  return { ergebnisse };
}
