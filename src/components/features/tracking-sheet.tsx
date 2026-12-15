"use client";

/**
 * TRACKING SHEET — IRON Funnel Performance Sheet (MER) im Excel-Stil, ein Blatt je Monat, eine Zeile je Tag.
 * Werte kommen automatisch aus dem gespeicherten Tagesreport, jede weiße Zelle lässt sich von Hand überschreiben.
 * Bedienung wie in Excel: Pfeiltasten, Tippen oder Enter bearbeitet, Tab springt weiter, Entf setzt auf automatisch zurück.
 * Kampagnen-Ansicht: die Auswahl im Kartenkopf zeigt nur eine Kampagne oder Anzeigengruppe, dann ist das Blatt nur zum Lesen.
 * Nur im Agentur-Dashboard, nicht im Kundenportal.
 * Farben kommen aus den Flächen-Variablen (Hell und Dunkel): Zahlen in Mono, die IRON-Gruppenfarben nur als dezente Kopf-Tönung.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  SHEET_COLUMNS,
  SHEET_EXAMPLE,
  buildSheetRows,
  currentMonthBerlin,
  emptyDay,
  formatSheetDate,
  formatSheetValue,
  isManual,
  monthLabel,
  parseSheetNumber,
  rawSheetNumber,
  sheetFormulas,
  type SheetColumn,
  type SheetData,
  type SheetDay,
  type SheetHeader,
  type SheetInputKey,
  type SheetNumbers,
  type SheetRow,
} from "@/lib/tracking-sheet";

type HeaderField = "product" | "offer" | "beRoas" | "profit";
type Sel = { kind: "cell"; date: string; col: number } | { kind: "header"; field: HeaderField };
type DayRow = Extract<SheetRow, { type: "day" }>;
type Richtung = "down" | "left" | "right" | null;

const ROW_H = 21;
const HEAD_H = 28;
const NUM_W = 40;
// Farben als Variablen der Fläche, damit das Blatt in Hell und Dunkel lesbar bleibt
const FLAECHE = "var(--z-page, var(--background))";
const TINTE = "var(--color-slate-900)";
const LEISE = "var(--color-slate-500)";
const GRID = "var(--color-slate-200)";
const KOPF = "var(--color-slate-100)";
const FORMEL = "var(--color-slate-100)";
const WOCHE = "var(--color-slate-200)";
const SELECT = "var(--color-emerald-600)";
const MARK = "var(--color-orange-500)";
const MONO = "var(--font-mono), ui-monospace, Menlo, monospace";
const UI = "var(--font-app), var(--font-sans), system-ui, sans-serif";
/** IRON-Gruppenfarbe als leichte Tönung über der Fläche */
const toenung = (farbe: string, anteil = 16) => `color-mix(in oklab, ${farbe} ${anteil}%, ${FLAECHE})`;
const GRUPPE = {
  shopify: "var(--color-emerald-600)",
  meta: "var(--color-blue-600)",
  notes: "var(--color-slate-500)",
} as const;
const ANSICHT_KEY = "zovany.tagesreport.ansicht";

// Kampagnen-Ansicht
type Auswahl = SheetData["auswahl"];
const KONTO_GESAMT: Auswahl = { kampagne: null, adset: null };
/** Eigene Werte für „Konto gesamt“ und „Alle Anzeigengruppen“ in der Auswahl */
const WAHL_KONTO = "__konto_gesamt__";
const WAHL_ALLE = "__alle_anzeigengruppen__";
/** Kampagnennamen sind oft länger als das Feld: Liste darf breiter werden, sehr lange Namen enden mit … */
const AUSWAHL_LISTE = "w-auto min-w-(--anchor-width) max-w-[min(28rem,calc(100vw-2rem))]";

/** Auswahl in Worten, für Hinweis und Screenreader */
function auswahlText(a: Auswahl): string {
  if (!a.kampagne) return "Konto gesamt";
  return `Kampagne „${a.kampagne}“${a.adset ? `, Anzeigengruppe „${a.adset}“` : ""}`;
}

const cellBase: CSSProperties = {
  height: ROW_H,
  padding: "0 6px",
  borderRight: `1px solid ${GRID}`,
  borderBottom: `1px solid ${GRID}`,
  textAlign: "center",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  position: "relative",
  background: FLAECHE,
  color: TINTE,
  fontWeight: 400,
  boxSizing: "border-box",
};

const rowNumStyle: CSSProperties = {
  ...cellBase,
  padding: 0,
  background: KOPF,
  color: LEISE,
  fontSize: 10.5,
  position: "sticky",
  left: 0,
  zIndex: 2,
};

function sameSel(a: Sel | null, b: Sel): boolean {
  if (!a) return false;
  if (a.kind === "cell" && b.kind === "cell") return a.date === b.date && a.col === b.col;
  if (a.kind === "header" && b.kind === "header") return a.field === b.field;
  return false;
}

function headerValue(h: SheetHeader, field: HeaderField): string | number | null {
  if (field === "beRoas") return h.beRoas ?? h.auto.beRoas;
  if (field === "profit") return h.profit ?? h.auto.profit;
  return h[field];
}

// ── Reiter über dem Tagesreport ──────────────────────────────────────────────

// Gewählte Ansicht im Browser merken. Ohne Speicher (privates Fenster) gilt die Wahl bis zum Neuladen.
const ANSICHT_EVENT = "zovany:tagesreport-ansicht";
let ansichtOhneSpeicher: "report" | "sheet" = "report";

function leseAnsicht(): "report" | "sheet" {
  try {
    const v = window.localStorage.getItem(ANSICHT_KEY);
    return v === "sheet" || v === "report" ? v : ansichtOhneSpeicher;
  } catch {
    return ansichtOhneSpeicher;
  }
}

function abonniereAnsicht(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(ANSICHT_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(ANSICHT_EVENT, cb);
  };
}

function setzeAnsicht(a: "report" | "sheet") {
  ansichtOhneSpeicher = a;
  try {
    window.localStorage.setItem(ANSICHT_KEY, a);
  } catch {
    // Speicher gesperrt, dann gilt die Wahl bis zum Neuladen
  }
  window.dispatchEvent(new Event(ANSICHT_EVENT));
}

export function TagesreportTabs({ report, sheet }: { report: ReactNode; sheet: ReactNode }) {
  const ansicht = useSyncExternalStore(abonniereAnsicht, leseAnsicht, () => "report" as const);
  const wahl = setzeAnsicht;

  return (
    <div className="space-y-8">
      <div role="tablist" aria-label="Ansicht" className="flex gap-6 border-b border-slate-200">
        {(["report", "sheet"] as const).map((a) => (
          <button
            key={a}
            type="button"
            role="tab"
            aria-selected={ansicht === a}
            onClick={() => wahl(a)}
            className={cn(
              "-mb-px border-b-2 pb-2.5 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300",
              ansicht === a ? "border-slate-900 text-slate-900" : "border-transparent text-slate-500 hover:text-slate-900"
            )}
          >
            {a === "report" ? "Tagesreport" : "Funnel-Tabelle"}
          </button>
        ))}
      </div>
      {ansicht === "report" ? report : sheet}
    </div>
  );
}

// ── Eingabefeld in der Zelle ─────────────────────────────────────────────────

function EditInput({
  value,
  typed,
  align,
  onChange,
  onDone,
}: {
  value: string;
  typed: boolean;
  align: "left" | "center";
  onChange: (v: string) => void;
  onDone: (dir: Richtung, commit: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    if (typed) el.setSelectionRange(el.value.length, el.value.length);
    else el.select();
  }, [typed]);

  return (
    <input
      ref={ref}
      aria-label="Zelle bearbeiten"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          onDone("down", true);
        } else if (e.key === "Tab") {
          e.preventDefault();
          onDone(e.shiftKey ? "left" : "right", true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          onDone(null, false);
        }
      }}
      onBlur={() => onDone(null, true)}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        border: "none",
        outline: `2px solid ${SELECT}`,
        outlineOffset: -2,
        padding: "0 6px",
        font: "inherit",
        color: TINTE,
        textAlign: align,
        background: FLAECHE,
        zIndex: 6,
      }}
    />
  );
}

// ── Das Blatt ────────────────────────────────────────────────────────────────

export function TrackingSheet({ clientId, highlightDate, toolbarLeft }: { clientId: string; highlightDate?: string; toolbarLeft?: ReactNode }) {
  // Reiterwahl gilt, bis sich das Datum im Tagesreport ändert; dann folgt das Blatt dem Monat des Datums
  const [picked, setPicked] = useState<{ forDate: string | undefined; month: string } | null>(null);
  const month = picked && picked.forDate === highlightDate ? picked.month : highlightDate?.slice(0, 7) || currentMonthBerlin();

  const [data, setData] = useState<SheetData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [edit, setEdit] = useState<{ sel: Sel; text: string; typed: boolean } | null>(null);
  const [saving, setSaving] = useState(0);
  const [auswahl, setAuswahl] = useState<Auswahl>(KONTO_GESAMT);
  const { kampagne, adset } = auswahl;
  const gridRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);
  const requestRef = useRef(0);
  // Kampagnen-Ansicht nur zum Lesen, auch solange sie lädt oder auf Konto gesamt zurückwechselt
  const nurLesen = kampagne !== null || data?.nurLesen === true;

  const load = useCallback(
    async (m: string, k: string | null, g: string | null) => {
      // Nur die letzte Anfrage zählt, schnelles Umschalten darf kein älteres Blatt zurückbringen
      const id = ++requestRef.current;
      setLoading(true);
      setError(null);
      let neuLaden = false;
      try {
        const q = new URLSearchParams({ month: m });
        if (k) q.set("kampagne", k);
        if (k && g) q.set("adset", g);
        const res = await fetch(`/api/clients/${clientId}/tracking-sheet?${q}`);
        const json = await res.json().catch(() => ({}));
        if (id !== requestRef.current) return;
        if (!res.ok) throw new Error(json.error || "Funnel-Tabelle konnte nicht geladen werden");
        const next = json as SheetData;
        // Kampagne oder Anzeigengruppe gibt es in diesem Monat nicht: zurück auf Konto gesamt oder alle Anzeigengruppen
        const gefunden = k ? (next.kampagnen ?? []).find((x) => x.name === k) : undefined;
        if (k && (!gefunden || (g && !gefunden.adsets.includes(g)))) {
          neuLaden = true;
          setAuswahl(gefunden ? { kampagne: k, adset: null } : KONTO_GESAMT);
          return;
        }
        setData(next);
      } catch (e) {
        if (id !== requestRef.current) return;
        setError(e instanceof Error ? e.message : "Funnel-Tabelle konnte nicht geladen werden");
      } finally {
        if (id === requestRef.current && !neuLaden) setLoading(false);
      }
    },
    [clientId]
  );

  useEffect(() => {
    void load(month, kampagne, adset);
  }, [load, month, kampagne, adset]);

  const rows = useMemo(() => (data ? buildSheetRows(data.month, data.days) : []), [data]);
  const dayRows = useMemo(() => rows.filter((r): r is DayRow => r.type === "day"), [rows]);
  const dayMap = useMemo(() => new Map((data?.days ?? []).map((d) => [d.date, d])), [data]);

  useEffect(() => {
    if (!sel || sel.kind !== "cell") return;
    gridRef.current?.querySelector<HTMLElement>(`[data-cell="${sel.date}|${sel.col}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [sel]);

  // ── Speichern ──

  // Änderungen nacheinander senden: zwei schnelle Eingaben am selben Tag dürfen sich in der Datenbank nicht überholen
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const patch = useCallback(
    (body: Record<string, unknown>) => {
      setSaving((n) => n + 1);
      const run = async () => {
        try {
          const res = await fetch(`/api/clients/${clientId}/tracking-sheet`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(json.error || "Speichern fehlgeschlagen");
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "Speichern fehlgeschlagen");
          void load(month, kampagne, adset);
        } finally {
          setSaving((n) => n - 1);
        }
      };
      const next = queueRef.current.then(run, run);
      queueRef.current = next;
      return next;
    },
    [clientId, load, month, kampagne, adset]
  );

  function updateDay(date: string, fn: (d: SheetDay) => SheetDay) {
    setData((prev) => {
      if (!prev) return prev;
      const found = prev.days.some((d) => d.date === date);
      const days = found ? prev.days.map((d) => (d.date === date ? fn(d) : d)) : [...prev.days, fn(emptyDay(date))];
      return { ...prev, days };
    });
  }

  // Sperrt Tippen, Enter, F2, Doppelklick und Entf für Tage und Kopf zugleich
  function editable(s: Sel): boolean {
    if (nurLesen) return false;
    if (s.kind === "header") return true;
    const kind = SHEET_COLUMNS[s.col]?.kind;
    return kind === "input" || kind === "note";
  }

  function rawText(s: Sel): string {
    if (!data) return "";
    if (s.kind === "header") {
      const v = headerValue(data.header, s.field);
      return typeof v === "number" ? rawSheetNumber(v) : v ?? "";
    }
    const c = SHEET_COLUMNS[s.col];
    const d = dayMap.get(s.date) ?? emptyDay(s.date);
    if (c.kind === "note") return d.note ?? "";
    if (c.kind !== "input") return "";
    const k = c.key as SheetInputKey;
    return rawSheetNumber(isManual(d, k) ? d.manual[k] : d.auto?.[k]);
  }

  async function commitHeader(field: HeaderField, text: string) {
    if (!data) return;
    const h = data.header;
    let next: SheetHeader;
    if (field === "product" || field === "offer") {
      const v = text.trim() || null;
      if ((h[field] ?? null) === v) return;
      next = { ...h, [field]: v };
    } else {
      const parsed = parseSheetNumber(text);
      if (parsed === undefined) {
        toast.error(`„${text}“ ist keine Zahl`);
        return;
      }
      const autoV = h.auto[field];
      const v = parsed !== null && autoV !== null && parsed === autoV ? null : parsed;
      if ((h[field] ?? null) === v) return;
      next = { ...h, [field]: v };
    }
    next = { ...next, inherited: false };
    setData((p) => (p ? { ...p, header: next } : p));
    await patch({ kind: "header", month: data.month, product: next.product, offer: next.offer, beRoas: next.beRoas, profit: next.profit });
  }

  async function commit(s: Sel, text: string) {
    if (!data || !editable(s)) return;
    if (s.kind === "header") return commitHeader(s.field, text);
    const c = SHEET_COLUMNS[s.col];
    const d = dayMap.get(s.date) ?? emptyDay(s.date);
    if (c.kind === "note") {
      const note = text.trim() || null;
      if ((d.note ?? null) === note) return;
      updateDay(s.date, (x) => ({ ...x, note }));
      await patch({ kind: "note", date: s.date, note });
      return;
    }
    const key = c.key as SheetInputKey;
    const parsed = parseSheetNumber(text);
    if (parsed === undefined) {
      toast.error(`„${text}“ ist keine Zahl`);
      return;
    }
    const auto = d.auto?.[key] ?? null;
    const reset = parsed === null || (auto !== null && parsed === auto);
    if (reset && !isManual(d, key)) return;
    if (!reset && isManual(d, key) && d.manual[key] === parsed) return;
    updateDay(s.date, (x) => {
      const manual = { ...x.manual };
      if (reset) delete manual[key];
      else manual[key] = parsed;
      return { ...x, manual };
    });
    await patch(reset ? { kind: "cell", date: s.date, field: key, reset: true } : { kind: "cell", date: s.date, field: key, value: parsed });
  }

  // ── Bedienung ──

  const move = useCallback(
    (dr: number, dc: number) => {
      setSel((s) => {
        if (!s || s.kind !== "cell" || dayRows.length === 0) return s;
        const idx = Math.max(0, dayRows.findIndex((r) => r.date === s.date));
        const ni = Math.min(Math.max(idx + dr, 0), dayRows.length - 1);
        const nc = Math.min(Math.max(s.col + dc, 0), SHEET_COLUMNS.length - 1);
        return { kind: "cell", date: dayRows[ni].date, col: nc };
      });
    },
    [dayRows]
  );

  function startEdit(s: Sel, initial?: string) {
    if (!editable(s)) return;
    setSel(s);
    setEdit({ sel: s, text: initial ?? rawText(s), typed: initial !== undefined });
  }

  function finishEdit(dir: Richtung, commitIt: boolean) {
    const e = edit;
    if (!e || closingRef.current) return;
    closingRef.current = true;
    setEdit(null);
    if (commitIt) void commit(e.sel, e.text);
    if (dir && e.sel.kind === "cell") move(dir === "down" ? 1 : 0, dir === "right" ? 1 : dir === "left" ? -1 : 0);
    gridRef.current?.focus({ preventScroll: true });
    window.setTimeout(() => {
      closingRef.current = false;
    }, 0);
  }

  function onGridKey(e: KeyboardEvent<HTMLDivElement>) {
    if (edit || !sel) return;
    const zeichen = e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey;
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      startEdit(sel);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      void commit(sel, "");
    } else if (zeichen) {
      e.preventDefault();
      startEdit(sel, e.key);
    } else if (sel.kind === "cell") {
      const wege: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (wege[e.key]) {
        e.preventDefault();
        move(...wege[e.key]);
      } else if (e.key === "Tab") {
        e.preventDefault();
        move(0, e.shiftKey ? -1 : 1);
      }
    }
  }

  function pick(s: Sel) {
    setSel(s);
    gridRef.current?.focus({ preventScroll: true });
  }

  // ── Zellen ──

  function selectedStyle(s: Sel): CSSProperties {
    return sameSel(sel, s) && !edit ? { boxShadow: `inset 0 0 0 2px ${SELECT}`, zIndex: 3 } : {};
  }

  function editor(s: Sel, align: "left" | "center") {
    if (!edit || !sameSel(edit.sel, s)) return null;
    return (
      <EditInput
        value={edit.text}
        typed={edit.typed}
        align={align}
        onChange={(text) => setEdit((cur) => (cur ? { ...cur, text } : cur))}
        onDone={finishEdit}
      />
    );
  }

  function headerCell(field: HeaderField, style: CSSProperties, format: "text" | "decimal" | "eur") {
    const s: Sel = { kind: "header", field };
    const v = data ? headerValue(data.header, field) : null;
    const stored = data ? data.header[field] !== null : false;
    const text = typeof v === "number" ? formatSheetValue(format === "eur" ? "eur" : "decimal", v) : v ?? "";
    const leer = field === "product" ? "[Produkt]" : field === "offer" ? "1 Stück" : "";
    return (
      <th
        style={{ ...cellBase, ...style, cursor: "cell", ...selectedStyle(s) }}
        onMouseDown={() => pick(s)}
        onDoubleClick={() => startEdit(s)}
        title={field === "beRoas" || field === "profit" ? (stored ? "Von Hand eingetragen" : "Aus den Tagesreport-Einstellungen") : undefined}
      >
        {text || <span style={{ opacity: 0.55 }}>{leer}</span>}
        {stored && !nurLesen && (field === "beRoas" || field === "profit") && <Marke />}
        {editor(s, "center")}
      </th>
    );
  }

  function dayCell(row: DayRow, c: SheetColumn, ci: number, formulas: ReturnType<typeof sheetFormulas>) {
    const s: Sel = { kind: "cell", date: row.date, col: ci };
    const style: CSSProperties = { ...cellBase, cursor: "cell" };
    let content: ReactNode = null;
    let title: string | undefined;
    if (c.kind === "date") {
      Object.assign(style, { position: "sticky", left: NUM_W, zIndex: 2 });
      if (row.date === highlightDate) Object.assign(style, { background: toenung(SELECT, 14), fontWeight: 700 });
      content = `${formatSheetDate(row.date)}${row.day.intraday ? "*" : ""}`;
      if (row.day.intraday) title = "Zwischenstand, der Tag läuft noch";
    } else if (c.kind === "formula") {
      const v = formulas[c.key as keyof typeof formulas];
      style.background = FORMEL;
      style.color = "var(--color-slate-700)";
      content = v === null ? "-" : formatSheetValue(c.format, v);
    } else if (c.kind === "input") {
      const k = c.key as SheetInputKey;
      content = formatSheetValue(c.format, row.numbers[k]);
      if (!nurLesen && isManual(row.day, k)) {
        const auto = row.day.auto?.[k];
        title = `Von Hand eingetragen. Automatisch: ${auto === null || auto === undefined ? "leer" : formatSheetValue(c.format, auto)}. Entf setzt zurück.`;
        content = (
          <>
            {content}
            <Marke />
          </>
        );
      }
    } else {
      style.textAlign = "left";
      style.fontFamily = UI;
      content = row.day.note ?? "";
      title = row.day.note ?? undefined;
    }
    return (
      <td
        key={c.letter}
        data-cell={`${row.date}|${ci}`}
        style={{ ...style, ...selectedStyle(s) }}
        title={title}
        onMouseDown={() => pick(s)}
        onDoubleClick={() => startEdit(s)}
      >
        {content}
        {editor(s, c.kind === "note" ? "left" : "center")}
      </td>
    );
  }

  function sumRow(row: Exclude<SheetRow, DayRow>) {
    const f = sheetFormulas(row.numbers);
    const woche = row.type === "week";
    const base: CSSProperties = woche
      ? { ...cellBase, background: WOCHE, fontWeight: 700 }
      : { ...cellBase, fontWeight: 700, borderTop: "1px solid var(--color-slate-400)", borderBottom: "1px solid var(--color-slate-400)" };
    return (
      <tr key={`${row.type}-${row.excelRow}`}>
        <th style={rowNumStyle}>{row.excelRow}</th>
        {SHEET_COLUMNS.map((c) => {
          const style: CSSProperties = { ...base };
          let content: ReactNode = "";
          if (c.kind === "date") {
            Object.assign(style, { position: "sticky", left: NUM_W, zIndex: 2 });
            content = row.label;
          } else if (c.kind === "formula") {
            if (!woche) style.background = FORMEL;
            const v = f[c.key as keyof typeof f];
            content = v === null ? "-" : formatSheetValue(c.format, v);
          } else if (c.kind === "input") {
            content = formatSheetValue(c.format, row.numbers[c.key as SheetInputKey]);
          }
          return (
            <td key={c.letter} style={style}>
              {content}
            </td>
          );
        })}
      </tr>
    );
  }

  const exampleFormulas = sheetFormulas(SHEET_EXAMPLE);
  const headTop = (r: number) => (r === 0 ? 0 : ROW_H * r);
  const headCell = (r: number, extra?: CSSProperties): CSSProperties => ({ ...cellBase, position: "sticky", top: headTop(r), zIndex: 3, ...extra });
  const kopfDunkel: CSSProperties = { background: KOPF, color: TINTE, fontWeight: 700, fontFamily: UI, fontSize: 12 };
  const gruppenFarbe = (c: SheetColumn) => (c.group === "shopify" ? GRUPPE.shopify : c.group === "meta" ? GRUPPE.meta : GRUPPE.notes);
  const tabelleBreite = NUM_W + SHEET_COLUMNS.reduce((s, c) => s + c.width, 0);
  const kampagnen = data?.kampagnen ?? [];
  const gewaehlt = kampagne ? kampagnen.find((x) => x.name === kampagne) : undefined;
  const ebene = adset ? "Anzeigengruppe" : "Kampagne";

  return (
    <section aria-label="Funnel-Tabelle" className="space-y-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 space-y-1">
            {kampagne && (
              <p className="max-w-3xl text-[13px] text-slate-700">
                <span className="font-medium">{auswahlText(auswahl)}</span>: Umsatz und Bestellungen sind die über diese {ebene} gezählten Käufe (Zählregel
                wie im Tagesreport), die Meta-Spalten nur diese {ebene}. Nur zum Lesen, Handwerte gelten für Konto gesamt.
              </p>
            )}
            <p className="max-w-3xl text-[13px] text-slate-500">
              Dieselben Tageszahlen als IRON Funnel Performance Sheet (MER), ein Blatt je Monat. Zellen ohne graue Hinterlegung lassen sich überschreiben.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {toolbarLeft}
            <Select
              value={kampagne ?? WAHL_KONTO}
              onValueChange={(v) => setAuswahl(!v || v === WAHL_KONTO ? KONTO_GESAMT : { kampagne: v, adset: null })}
              disabled={kampagnen.length === 0 && !kampagne}
            >
              <SelectTrigger className="w-[200px]" aria-label="Kampagne" title={kampagne ?? undefined}>
                <SelectValue>{kampagne ?? "Konto gesamt"}</SelectValue>
              </SelectTrigger>
              <SelectContent className={AUSWAHL_LISTE}>
                <SelectItem value={WAHL_KONTO}>Konto gesamt</SelectItem>
                {kampagnen.map((k) => (
                  <SelectItem key={k.name} value={k.name}>
                    <span className="block max-w-[24rem] truncate" title={k.name}>
                      {k.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {kampagne && (
              <Select
                value={adset ?? WAHL_ALLE}
                onValueChange={(v) => setAuswahl({ kampagne, adset: !v || v === WAHL_ALLE ? null : v })}
                disabled={!gewaehlt || gewaehlt.adsets.length === 0}
              >
                <SelectTrigger className="w-[200px]" aria-label="Anzeigengruppe" title={adset ?? undefined}>
                  <SelectValue>{adset ?? "Alle Anzeigengruppen"}</SelectValue>
                </SelectTrigger>
                <SelectContent className={AUSWAHL_LISTE}>
                  <SelectItem value={WAHL_ALLE}>Alle Anzeigengruppen</SelectItem>
                  {(gewaehlt?.adsets ?? []).map((g) => (
                    <SelectItem key={g} value={g}>
                      <span className="block max-w-[24rem] truncate" title={g}>
                        {g}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <span className="flex min-w-[88px] items-center gap-1.5 text-[12px] text-slate-500" aria-live="polite">
              {saving > 0 || loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {saving > 0 ? "speichert …" : loading ? "lädt …" : nurLesen ? "nur lesen" : "gespeichert"}
            </span>
          </div>
        </div>
        <details className="group max-w-3xl text-[12px] text-slate-500">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded font-medium text-slate-700 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-300 [&::-webkit-details-marker]:hidden">
            So funktioniert das Blatt
          </summary>
          <p className="mt-2 leading-relaxed">
            Aufbau 1:1 wie die IRON-Vorlage: grün getönte Spalten Shopify, blau getönte Spalten Meta, grau hinterlegt sind Formeln. Den Spaltennamen aus der Vorlage zeigt der
            Tooltip am Spaltenkopf. Die Werte kommen jeden Morgen aus dem Tagesreport (Shopify über Venon: Bestellungen ab der Kleinstbestellungs-Grenze, Umsatz
            brutto vor Erstattung; Meta: alle Anzeigen, 7-Tage-Klick). Anklicken und tippen, Enter speichert. Eine orange Ecke markiert Handwerte, Entf setzt auf
            den automatischen Wert zurück. Notizen bitte ohne personenbezogene Daten.
          </p>
        </details>
      </div>
      <div>
        {error && <p role="alert" className="mb-3 text-[13px] text-red-700">{error}</p>}
        {!data && loading && (
          <div className="flex items-center gap-2 py-16 text-[13px] text-slate-500" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Blatt wird geladen …
          </div>
        )}
        {data && (
          <div className="overflow-hidden rounded-md border border-slate-200">
            <div
              ref={gridRef}
              tabIndex={0}
              role="grid"
              aria-label={`Funnel-Tabelle ${monthLabel(data.month)}, ${auswahlText(data.auswahl)}${data.nurLesen ? ", nur zum Lesen" : ""}`}
              aria-readonly={nurLesen || undefined}
              onKeyDown={onGridKey}
              className={cn("max-h-[72vh] overflow-auto outline-none", loading && "opacity-60")}
              style={{ fontFamily: MONO, fontSize: 12, letterSpacing: "-0.02em", fontVariantNumeric: "tabular-nums", background: FLAECHE }}
            >
              <table style={{ borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed", width: tabelleBreite }}>
                <colgroup>
                  <col style={{ width: NUM_W }} />
                  {SHEET_COLUMNS.map((c) => (
                    <col key={c.letter} style={{ width: c.width }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    <th style={{ ...rowNumStyle, position: "sticky", top: 0, zIndex: 5 }} />
                    {SHEET_COLUMNS.map((c, i) => (
                      <th key={c.letter} style={headCell(0, { background: KOPF, color: LEISE, fontSize: 10.5, fontWeight: 400, ...(i === 0 ? { left: NUM_W, zIndex: 4 } : {}) })}>
                        {c.letter}
                      </th>
                    ))}
                  </tr>
                  {[1, 2, 3, 4].map((r) => (
                    <tr key={r}>
                      <th style={{ ...rowNumStyle, position: "sticky", top: headTop(r), zIndex: 5 }}>{r}</th>
                      {SHEET_COLUMNS.map((c, i) => {
                        const pos = headCell(r, i === 0 ? { left: NUM_W, zIndex: 4 } : undefined);
                        if (c.letter === "B" && r === 1) return <HeaderSlot key={c.letter}>{headerCell("product", { ...pos, ...kopfDunkel }, "text")}</HeaderSlot>;
                        if (c.letter === "C" && r === 1) return <HeaderSlot key={c.letter}>{headerCell("offer", { ...pos, ...kopfDunkel }, "text")}</HeaderSlot>;
                        if (c.letter === "B" && r === 2)
                          return (
                            <th key={c.letter} style={{ ...pos, ...kopfDunkel }} title="Break-even-ROAS (Vorlage: BE ROAS)">
                              BE-ROAS
                            </th>
                          );
                        if (c.letter === "C" && r === 2) return <HeaderSlot key={c.letter}>{headerCell("beRoas", { ...pos, border: "1px solid var(--color-slate-300)" }, "decimal")}</HeaderSlot>;
                        if (c.letter === "B" && r === 3)
                          return (
                            <th key={c.letter} style={{ ...pos, ...kopfDunkel }} title="Gewinn je Bestellung vor Werbekosten, entspricht dem Break-even-CPA (Vorlage: Profit)">
                              Gewinn
                            </th>
                          );
                        if (c.letter === "C" && r === 3) return <HeaderSlot key={c.letter}>{headerCell("profit", { ...pos, border: "1px solid var(--color-slate-300)" }, "eur")}</HeaderSlot>;
                        return <th key={c.letter} style={pos} />;
                      })}
                    </tr>
                  ))}
                  <tr>
                    <th style={{ ...rowNumStyle, position: "sticky", top: headTop(5), zIndex: 5, height: HEAD_H }}>5</th>
                    {SHEET_COLUMNS.map((c, i) => (
                      <th
                        key={c.letter}
                        title={`Vorlage: ${c.original}`}
                        style={headCell(5, {
                          height: HEAD_H,
                          background: toenung(gruppenFarbe(c), c.kind === "formula" ? 10 : 18),
                          boxShadow: `inset 0 -2px 0 ${toenung(gruppenFarbe(c), 70)}`,
                          color: TINTE,
                          fontFamily: UI,
                          fontWeight: 600,
                          // Zeilenumbruch wie in Excel, damit die deutschen Spaltenköpfe in die Originalbreiten passen (höchstens zwei Zeilen)
                          whiteSpace: "normal",
                          lineHeight: "13px",
                          fontSize: 11.5,
                          letterSpacing: 0,
                          padding: "0 3px",
                          ...(i === 0 ? { left: NUM_W, zIndex: 4 } : {}),
                        })}
                      >
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th style={rowNumStyle}>6</th>
                    {SHEET_COLUMNS.map((c) => {
                      const style: CSSProperties = { ...cellBase, color: "var(--color-slate-400)", fontStyle: "italic" };
                      let content: ReactNode = "";
                      if (c.kind === "date") {
                        Object.assign(style, { position: "sticky", left: NUM_W, zIndex: 2 });
                        content = "Beispiel";
                      } else if (c.kind === "formula") {
                        style.background = FORMEL;
                        const v = exampleFormulas[c.key as keyof typeof exampleFormulas];
                        content = v === null ? "-" : formatSheetValue(c.format, v);
                      } else if (c.kind === "input") {
                        content = formatSheetValue(c.format, SHEET_EXAMPLE[c.key as SheetInputKey]);
                      }
                      return (
                        <td key={c.letter} style={style}>
                          {content}
                        </td>
                      );
                    })}
                  </tr>
                  {rows.map((row) => {
                    if (row.type !== "day") return sumRow(row);
                    const formulas = sheetFormulas(row.numbers as SheetNumbers);
                    return (
                      <tr key={row.date}>
                        <th style={{ ...rowNumStyle, ...(row.date === highlightDate ? { background: toenung(SELECT, 24), color: "var(--color-emerald-700)", fontWeight: 700 } : {}) }}>{row.excelRow}</th>
                        {SHEET_COLUMNS.map((c, ci) => dayCell(row, c, ci, formulas))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-end gap-0.5 overflow-x-auto border-t border-slate-200 bg-slate-50 px-2" role="tablist" aria-label="Monatsblätter">
              {data.months.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={m === data.month}
                  onClick={() => setPicked({ forDate: highlightDate, month: m })}
                  className={cn(
                    "shrink-0 border-x border-b px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400",
                    m === data.month
                      ? "border-slate-200 bg-white font-semibold text-emerald-700 shadow-[inset_0_-2px_0_var(--color-emerald-600)]"
                      : "border-transparent text-slate-600 hover:bg-white/70"
                  )}
                >
                  {monthLabel(m)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/** Kopfzellen werden als th gerendert; der Wrapper hält nur die Reihenfolge lesbar */
function HeaderSlot({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** Orange Ecke wie ein Excel-Kommentar: Wert von Hand */
function Marke() {
  return (
    <span
      aria-hidden
      style={{ position: "absolute", top: 0, right: 0, width: 0, height: 0, borderTop: `7px solid ${MARK}`, borderLeft: "7px solid transparent" }}
    />
  );
}
