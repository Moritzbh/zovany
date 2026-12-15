"use client";

import { useAktiveBrandOptional } from "@/components/layout/brand-provider";

/**
 * Einheitlicher Kopf jeder Brand-Seite: Titel, eine Zeile Erklärung, optional Aktionen rechts. Ist die Brand nur zum
 * Ansehen freigegeben, steht darüber eine Zeile dazu (die Server lehnen Änderungen ohnehin mit 403 ab).
 */
export function SeitenKopf({ titel, text, aktionen }: { titel: string; text?: React.ReactNode; aktionen?: React.ReactNode }) {
  const geteilt = useAktiveBrandOptional()?.brand?.geteilt ?? null;
  return (
    <>
    {geteilt && (
      <p className="mb-4 rounded-md bg-slate-100 px-3 py-2 text-[13px] text-slate-700">
        Freigegeben von {geteilt.agentur}{geteilt.rolle === "ansehen" ? ": nur ansehen, Änderungen sind gesperrt." : ": du arbeitest mit, Verbindungen und Einstellungen verwaltet die Agentur."}
      </p>
    )}
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">{titel}</h1>
        {text && <p className="mt-1 text-[14px] text-slate-500">{text}</p>}
      </div>
      {aktionen && <div className="flex flex-wrap items-center gap-2">{aktionen}</div>}
    </div>
    </>
  );
}
