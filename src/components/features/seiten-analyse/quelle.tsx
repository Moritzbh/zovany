"use client";

/**
 * SEITEN-ANALYSE · Quelle eines Blocks, aufklappbar.
 *
 * Steht unten rechts an jedem Block. Zeigt, woher die Zahlen kommen: Ereignisse, Zählregel, Basis, Stand des Imports,
 * Links nach PostHog und das HogQL im Wortlaut zum Nachrechnen. Kopieren bestätigt sich mit „Kopiert“.
 */

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Copy, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Quelle } from "@/types/seiten-analyse";
import { anzahl } from "../kampagnen-board/seiten-funnel/daten";
import { zeitpunkt } from "../kampagnen-board/format";

const SYSTEM_LABEL: Record<Quelle["system"], string> = {
  posthog: "PostHog",
  meta: "Meta",
  zovany: "Zovany",
};

const FOKUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400";

export function QuelleAufklapper({ quelle, was, className }: { quelle: Quelle; /** Name des Blocks, für Vorleser */ was: string; className?: string }) {
  const [offen, setOffen] = useState(false);
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex justify-end">
        <button
          type="button"
          aria-expanded={offen}
          aria-controls={id}
          aria-label={`Quelle ${was} ${offen ? "zuklappen" : "aufklappen"}`}
          onClick={() => setOffen((x) => !x)}
          className={cn("inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-medium text-slate-600 hover:text-slate-900 sm:min-h-8", FOKUS)}
        >
          Quelle
          <ChevronDown className={cn("size-3.5 transition-transform motion-reduce:transition-none", offen && "rotate-180")} aria-hidden />
        </button>
      </div>
      <div id={id} hidden={!offen} className="rounded-lg bg-slate-50 px-4 py-3 text-sm">
        {offen && <QuelleInhalt quelle={quelle} />}
      </div>
    </div>
  );
}

function QuelleInhalt({ quelle }: { quelle: Quelle }) {
  const basis = [`${anzahl(quelle.basis.sitzungen)} Sitzungen`, quelle.basis.ereignisse !== null ? `${anzahl(quelle.basis.ereignisse)} Ereignisse` : null].filter(Boolean).join(", ");
  return (
    <div className="space-y-3">
      <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-[8rem_minmax(0,1fr)]">
        <dt className="text-xs text-slate-600 sm:pt-0.5">System</dt>
        <dd className="text-slate-900">{SYSTEM_LABEL[quelle.system]}</dd>

        <dt className="text-xs text-slate-600 sm:pt-0.5">Ereignisse</dt>
        <dd className="flex min-w-0 flex-wrap gap-1.5">
          {quelle.ereignisse.length ? (
            quelle.ereignisse.map((e) => (
              <code key={e} className="rounded bg-white px-1.5 py-0.5 font-mono text-xs text-slate-800 ring-1 ring-slate-200 [overflow-wrap:anywhere]">
                {e}
              </code>
            ))
          ) : (
            <span className="text-slate-600">keine angegeben</span>
          )}
        </dd>

        <dt className="text-xs text-slate-600 sm:pt-0.5">Zählregel</dt>
        <dd className="max-w-[75ch] text-slate-900">{quelle.regel}</dd>

        <dt className="text-xs text-slate-600 sm:pt-0.5">Basis</dt>
        <dd className="tabular-nums text-slate-900">{basis}</dd>

        <dt className="text-xs text-slate-600 sm:pt-0.5">Stand</dt>
        <dd className="tabular-nums text-slate-900">{quelle.stand ? `Import vom ${zeitpunkt(quelle.stand)}` : quelle.system === "posthog" && quelle.hogql ? "live abgefragt oder noch nicht importiert" : "ohne Import"}</dd>

        {quelle.links.length > 0 && (
          <>
            <dt className="text-xs text-slate-600 sm:pt-0.5">Öffnen</dt>
            <dd className="flex min-w-0 flex-wrap gap-x-4 gap-y-1">
              {quelle.links.map((l) => (
                <a key={`${l.label}|${l.url}`} href={l.url} target="_blank" rel="noopener noreferrer" className={cn("inline-flex min-h-11 items-center gap-1 rounded font-medium text-indigo-700 underline-offset-2 hover:underline sm:min-h-0", FOKUS)}>
                  {l.label} <ExternalLink className="size-3 shrink-0" aria-hidden />
                </a>
              ))}
            </dd>
          </>
        )}
      </dl>
      {quelle.hogql ? <Hogql text={quelle.hogql} /> : <p className="text-xs text-slate-600">Kein HogQL: dieser Block ist in Zovany aus den importierten Tagen gerechnet.</p>}
    </div>
  );
}

function Hogql({ text }: { text: string }) {
  const [stand, setStand] = useState<"ruhe" | "kopiert" | "fehler">("ruhe");
  const uhr = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (uhr.current) clearTimeout(uhr.current);
    },
    []
  );

  async function kopieren() {
    try {
      await navigator.clipboard.writeText(text);
      setStand("kopiert");
    } catch {
      setStand("fehler");
    }
    if (uhr.current) clearTimeout(uhr.current);
    uhr.current = setTimeout(() => setStand("ruhe"), 2400);
  }

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-600">HogQL im Wortlaut, ein Beispieltag</p>
        <button type="button" onClick={() => void kopieren()} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-slate-700 hover:text-slate-900 sm:min-h-8", FOKUS)}>
          {stand === "kopiert" ? <Check className="size-3.5 text-emerald-700" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
          <span aria-live="polite">{stand === "kopiert" ? "Kopiert" : stand === "fehler" ? "Kopieren nicht möglich, bitte markieren" : "Kopieren"}</span>
        </button>
      </div>
      <pre tabIndex={0} aria-label="HogQL" className={cn("max-h-72 overflow-auto rounded-md bg-slate-900 px-3 py-2.5 font-mono text-xs leading-5 text-slate-100", FOKUS)}>
        <code>{text}</code>
      </pre>
    </div>
  );
}
