import { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";
import { prisma } from "@/lib/prisma";
import { tryConsume } from "@/lib/rate-limiter";
import {
  autoValuesFromAds,
  autoValuesFromReport,
  campaignsFromReports,
  currentMonthBerlin,
  isInSheetWindow,
  isInputKey,
  isValidDay,
  isValidMonth,
  monthBounds,
  monthRange,
  sanitizeValues,
  SHEET_FIRST_MONTH,
  SHEET_SELECTION_MAX,
  type SheetData,
  type SheetDay,
  type SheetHeader,
  type SheetSelection,
} from "@/lib/tracking-sheet";
import type { Tagesreport } from "@/types/tagesreport";

/**
 * Tracking Sheet (IRON Funnel Performance Sheet, MER) je Kunde und Monat. Agentur und Brand-Freigaben (lib/brand-zugriff),
 * Ändern nicht für die Rolle „ansehen“.
 *
 * GET   /api/clients/[id]/tracking-sheet?month=JJJJ-MM[&kampagne=NAME[&adset=NAME]]
 *       Tage des Monats mit automatischen Werten aus dem Tagesreport und den Handwerten, dazu der Monatskopf
 *       und die Kampagnen des Monats für die Auswahl. Mit Kampagne (optional Anzeigengruppe) kommen die Werte
 *       nur aus deren Anzeigen, ohne Handwerte, Notizen bleiben lesbar, dazu nurLesen: true.
 *       Kampagne und Anzeigengruppe getrimmt, höchstens 200 Zeichen, Anzeigengruppe nur zusammen mit Kampagne.
 * PATCH /api/clients/[id]/tracking-sheet
 *       { kind: "cell", date, field, value }   Handwert setzen (value null = bewusst leer)
 *       { kind: "cell", date, field, reset: true }   Handwert löschen, zurück auf automatisch
 *       { kind: "note", date, note }
 *       { kind: "header", month, product, offer, beRoas, profit }
 * Tage und Monate nur im Zeitfenster ab 2020-01 bis zum Folgemonat.
 */

const MAX_ABS = 1e10;
const MAX_NOTE = 2000;
const MAX_TEXT = 200;

async function authorize(clientId: string, methode: string) {
  const z = await brandZugriff(clientId, { methode });
  if (z.error) return { error: z.error };
  // Grenze je Nutzer und eigener Agentur, damit Gäste nicht das Kontingent der Brand-Agentur teilen
  return { clientId: z.client.id, limitKey: `${z.user.agencyId}:${z.user.id}` };
}

function rateLimited(key: string, type: "sheet_read" | "sheet_edit") {
  const r = tryConsume(key, type);
  if (r.allowed) return null;
  return NextResponse.json(
    { error: "Zu viele Änderungen auf einmal, bitte kurz warten" },
    { status: 429, headers: { "Retry-After": String(Math.max(1, Math.ceil(r.retryAfterMs / 1000))) } }
  );
}

const outsideWindow = () =>
  NextResponse.json({ error: `Außerhalb des Blatts, erlaubt sind Monate ab ${SHEET_FIRST_MONTH} bis zum Folgemonat` }, { status: 400 });

const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

function numOrNull(x: unknown): number | null | undefined {
  if (x === null) return null;
  if (typeof x === "number" && Number.isFinite(x) && Math.abs(x) < MAX_ABS) return x;
  return undefined;
}

function textOrNull(x: unknown, max: number): string | null | undefined {
  if (x === null) return null;
  if (typeof x !== "string") return undefined;
  const t = x.trim();
  if (t.length > max) return undefined;
  return t === "" ? null : t;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await authorize(id, "GET");
  if ("error" in a) return a.error;
  const limited = rateLimited(a.limitKey, "sheet_read");
  if (limited) return limited;
  const { clientId } = a;

  const aktuell = currentMonthBerlin();
  const query = new URL(req.url).searchParams;
  const month = query.get("month") || aktuell;
  if (!isValidMonth(month)) return NextResponse.json({ error: "Monat ungültig, erwartet JJJJ-MM" }, { status: 400 });
  if (!isInSheetWindow(month)) return outsideWindow();
  // Kampagnen-Ansicht, leer heißt Konto gesamt
  const kampagne = textOrNull(query.get("kampagne"), SHEET_SELECTION_MAX);
  const adset = textOrNull(query.get("adset"), SHEET_SELECTION_MAX);
  if (kampagne === undefined || adset === undefined) {
    return NextResponse.json({ error: `Kampagne oder Anzeigengruppe ungültig, höchstens ${SHEET_SELECTION_MAX} Zeichen` }, { status: 400 });
  }
  if (adset && !kampagne) return NextResponse.json({ error: "Anzeigengruppe nur zusammen mit einer Kampagne" }, { status: 400 });
  const auswahl: SheetSelection | null = kampagne ? { kampagne, adset } : null;
  const { start, end } = monthBounds(month);

  const [reports, rows, header, vorher, ersterReport, ersterTag] = await Promise.all([
    prisma.dailyReport.findMany({
      where: { clientId, reportType: "META_SHOPIFY", date: { gte: start, lt: end } },
      select: { date: true, keyMetrics: true },
      orderBy: { date: "asc" },
    }),
    prisma.trackingSheetDay.findMany({ where: { clientId, date: { gte: start, lt: end } } }),
    prisma.trackingSheetMonth.findUnique({ where: { clientId_month: { clientId, month } } }),
    prisma.trackingSheetMonth.findFirst({ where: { clientId, month: { lt: month } }, orderBy: { month: "desc" } }),
    prisma.dailyReport.findFirst({ where: { clientId, reportType: "META_SHOPIFY" }, orderBy: { date: "asc" }, select: { date: true } }),
    prisma.trackingSheetDay.findFirst({ where: { clientId }, orderBy: { date: "asc" }, select: { date: true } }),
  ]);

  const days = new Map<string, SheetDay>();
  const metrics: Array<Partial<Tagesreport> | null> = [];
  let settings: Tagesreport["settings"] | undefined;
  for (const r of reports) {
    const km = (r.keyMetrics ?? null) as Partial<Tagesreport> | null;
    const date = dayKey(r.date);
    const auto = auswahl ? autoValuesFromAds(km?.ads, auswahl) : autoValuesFromReport(km);
    days.set(date, { date, auto, intraday: km?.intraday === true, manual: {}, note: null });
    metrics.push(km);
    if (km?.settings) settings = km.settings;
  }
  for (const row of rows) {
    const date = dayKey(row.date);
    const d = days.get(date) ?? { date, auto: null, intraday: false, manual: {}, note: null };
    // Kampagnen-Ansicht: Handwerte gelten nur für Konto gesamt, die Notiz bleibt lesbar
    days.set(date, { ...d, manual: auswahl ? {} : sanitizeValues(row.values), note: row.note });
  }

  const kopf = header ?? vorher;
  const sheetHeader: SheetHeader = {
    product: kopf?.product ?? null,
    offer: kopf?.offer ?? null,
    beRoas: kopf?.beRoas ?? null,
    profit: kopf?.profit ?? null,
    inherited: !header && !!vorher,
    auto: {
      beRoas: typeof settings?.breakEvenRoas === "number" ? settings.breakEvenRoas : null,
      profit: typeof settings?.cpaBreakEven === "number" ? settings.cpaBreakEven : null,
    },
  };

  const erste = [ersterReport?.date, ersterTag?.date]
    .filter((d): d is Date => !!d)
    .map((d) => dayKey(d).slice(0, 7))
    .filter(isInSheetWindow)
    .sort()[0];
  const bis = month > aktuell ? month : aktuell;
  const von = [erste ?? aktuell, month].sort()[0];

  const data: SheetData = {
    month,
    months: monthRange(von, bis),
    header: sheetHeader,
    days: [...days.values()].sort((x, y) => x.date.localeCompare(y.date)),
    kampagnen: campaignsFromReports(metrics),
    auswahl: { kampagne: auswahl?.kampagne ?? null, adset: auswahl?.adset ?? null },
    nurLesen: auswahl !== null,
  };
  return NextResponse.json(data);
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const a = await authorize(id, "PATCH");
  if ("error" in a) return a.error;
  const limited = rateLimited(a.limitKey, "sheet_edit");
  if (limited) return limited;
  const { clientId } = a;

  let body: Record<string, unknown>;
  try {
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error();
    body = raw as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Ungültiger Inhalt" }, { status: 400 });
  }

  if (body.kind === "cell" || body.kind === "note") {
    const date = typeof body.date === "string" ? body.date : null;
    if (!isValidDay(date)) return NextResponse.json({ error: "Datum ungültig, erwartet JJJJ-MM-TT" }, { status: 400 });
    if (!isInSheetWindow(date.slice(0, 7))) return outsideWindow();
    const where = { clientId_date: { clientId, date: new Date(`${date}T00:00:00Z`) } };

    if (body.kind === "note") {
      const note = textOrNull(body.note, MAX_NOTE);
      if (note === undefined) return NextResponse.json({ error: `Notiz ungültig oder länger als ${MAX_NOTE} Zeichen` }, { status: 400 });
      const saved = await prisma.trackingSheetDay.upsert({
        where,
        create: { clientId, date: where.clientId_date.date, values: {}, note },
        update: { note },
      });
      return NextResponse.json({ ok: true, day: { date, manual: sanitizeValues(saved.values), note: saved.note } });
    }

    if (!isInputKey(body.field)) return NextResponse.json({ error: "Spalte ungültig" }, { status: 400 });
    const existing = await prisma.trackingSheetDay.findUnique({ where });
    const values = sanitizeValues(existing?.values);
    if (body.reset === true) {
      delete values[body.field];
    } else {
      const value = numOrNull(body.value);
      if (value === undefined) return NextResponse.json({ error: "Wert ungültig" }, { status: 400 });
      values[body.field] = value;
    }
    const saved = await prisma.trackingSheetDay.upsert({
      where,
      create: { clientId, date: where.clientId_date.date, values },
      update: { values },
    });
    return NextResponse.json({ ok: true, day: { date, manual: sanitizeValues(saved.values), note: saved.note } });
  }

  if (body.kind === "header") {
    const month = typeof body.month === "string" ? body.month : null;
    if (!isValidMonth(month)) return NextResponse.json({ error: "Monat ungültig, erwartet JJJJ-MM" }, { status: 400 });
    if (!isInSheetWindow(month)) return outsideWindow();
    const product = textOrNull(body.product ?? null, MAX_TEXT);
    const offer = textOrNull(body.offer ?? null, MAX_TEXT);
    const beRoas = numOrNull(body.beRoas ?? null);
    const profit = numOrNull(body.profit ?? null);
    if (product === undefined || offer === undefined || beRoas === undefined || profit === undefined) {
      return NextResponse.json({ error: "Kopfwerte ungültig" }, { status: 400 });
    }
    const saved = await prisma.trackingSheetMonth.upsert({
      where: { clientId_month: { clientId, month } },
      create: { clientId, month, product, offer, beRoas, profit },
      update: { product, offer, beRoas, profit },
    });
    return NextResponse.json({
      ok: true,
      header: { product: saved.product, offer: saved.offer, beRoas: saved.beRoas, profit: saved.profit },
    });
  }

  return NextResponse.json({ error: "Unbekannte Änderung" }, { status: 400 });
}
