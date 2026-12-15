"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronsUpDown, Loader2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import { markenFarbe } from "@/components/layout/marken-farbe";
import type { BrandKurz } from "@/lib/aktive-brand";

function Marke({ b, gross }: { b: BrandKurz; gross?: boolean }) {
  const k = gross ? "h-8 w-8 text-[12px]" : "h-7 w-7 text-[11px]";
  if (b.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={b.logoUrl} alt="" className={cn(k, "shrink-0 rounded-lg border border-slate-100 bg-white object-contain")} />;
  }
  return (
    <span
      aria-hidden
      style={{ backgroundColor: markenFarbe(b.id) }}
      className={cn(k, "flex shrink-0 items-center justify-center rounded-lg font-semibold text-white")}
    >
      {b.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

const domain = (w: string | null) => (w ? w.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "") : null);

const EINTRAG = '[role="menuitemradio"]:not([disabled]), [role="menuitem"]';

/** Oben links: welche Brand gerade gilt. Ein Wechsel gilt für die ganze App. */
export function BrandSwitcher() {
  const { brand, brands, wechselt, setBrand, gesperrt } = useAktiveBrand();
  const [offen, setOffen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const knopf = useRef<HTMLButtonElement>(null);
  const menue = useRef<HTMLDivElement>(null);

  const schliessen = useCallback((fokusZurueck = true) => {
    setOffen(false);
    if (fokusZurueck) knopf.current?.focus();
  }, []);

  const eintraege = () => Array.from(menue.current?.querySelectorAll<HTMLElement>(EINTRAG) ?? []);

  useEffect(() => {
    if (!offen) return;
    // Beim Öffnen: aktuelle Brand fokussieren, sonst den ersten Eintrag
    const aktuell = menue.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    (aktuell ?? eintraege()[0])?.focus();
    const zu = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOffen(false);
    document.addEventListener("mousedown", zu);
    return () => document.removeEventListener("mousedown", zu);
  }, [offen]);

  const tasteImMenue = (e: React.KeyboardEvent) => {
    const liste = eintraege();
    const i = liste.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      liste[(i + 1) % liste.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      liste[(i - 1 + liste.length) % liste.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      liste[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      liste[liste.length - 1]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      schliessen();
    } else if (e.key === "Tab") {
      schliessen(false);
    }
  };

  const tasteAmKnopf = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOffen(true);
    }
  };

  if (!brand) {
    return (
      <Link
        href="/brand/neu"
        className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
      >
        <Plus className="h-4 w-4" /> Erste Brand anlegen
      </Link>
    );
  }

  return (
    <div className="relative min-w-0" ref={box}>
      <button
        ref={knopf}
        onClick={() => setOffen((v) => !v)}
        onKeyDown={tasteAmKnopf}
        aria-haspopup="menu"
        aria-expanded={offen}
        aria-controls="brand-menue"
        aria-label={`Aktive Brand: ${brand.name}. Brand wechseln`}
        className="flex max-w-full items-center gap-2.5 rounded-xl py-1.5 pl-1.5 pr-2.5 transition-colors hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400"
      >
        <Marke b={brand} gross />
        <span className="min-w-0 text-left leading-tight">
          <span className="block max-w-[38vw] truncate text-[14px] font-semibold text-slate-900 sm:max-w-[240px]">{brand.name}</span>
          {domain(brand.website) && (
            <span className="hidden max-w-[240px] truncate text-[11px] text-slate-500 sm:block">{domain(brand.website)}</span>
          )}
        </span>
        {wechselt ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-400" />
        ) : (
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
        )}
      </button>

      {offen && (
        <div
          ref={menue}
          id="brand-menue"
          role="menu"
          aria-label="Brand wechseln"
          onKeyDown={tasteImMenue}
          className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-100 bg-white p-1.5 shadow-xl"
        >
          <p className="px-3 pb-1 pt-2 text-[11px] font-medium text-slate-500" aria-hidden>
            Brand wechseln
          </p>
          {gesperrt && <p className="mx-3 mb-1 rounded-md bg-amber-50 px-2 py-1.5 text-[12px] text-amber-800">{gesperrt}</p>}
          <div role="group" className="max-h-72 overflow-y-auto">
            {brands.map((b, i) => (
              <Fragment key={b.id}>
              {b.geteilt && !brands[i - 1]?.geteilt && (
                <p className="mt-1 border-t border-slate-100 px-3 pb-1 pt-2 text-[11px] font-medium text-slate-500" aria-hidden>
                  Für dich freigegeben
                </p>
              )}
              <button
                role="menuitemradio"
                aria-checked={b.id === brand.id}
                disabled={!!gesperrt && b.id !== brand.id}
                tabIndex={-1}
                onClick={() => {
                  schliessen();
                  void setBrand(b.id);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13px] transition-colors focus:outline-none focus-visible:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50",
                  b.id === brand.id ? "bg-slate-50 font-semibold text-slate-900" : "text-slate-700 hover:bg-slate-50"
                )}
              >
                <Marke b={b} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{b.name}</span>
                  <span className="block truncate text-[11px] font-normal text-slate-500">
                    {b.geteilt ? `von ${b.geteilt.agentur}${b.geteilt.rolle === "ansehen" ? ", nur ansehen" : ""}` : b.metaAktiv ? domain(b.website) ?? "Meta verbunden" : "Meta nicht verbunden"}
                  </span>
                </span>
                {b.id === brand.id && <Check className="h-4 w-4 shrink-0 text-orange-500" />}
              </button>
              </Fragment>
            ))}
          </div>
          <div className="mt-1 border-t border-slate-100 pt-1">
            <Link
              href="/brand/neu"
              role="menuitem"
              tabIndex={-1}
              onClick={() => setOffen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:bg-slate-100"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-dashed border-slate-300">
                <Plus className="h-3.5 w-3.5" />
              </span>
              Brand hinzufügen
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
