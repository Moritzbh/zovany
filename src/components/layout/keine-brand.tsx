import Link from "next/link";
import { SeitenKopf } from "@/components/layout/seiten-kopf";

/** Leerer Zustand für Brand-Seiten, solange die Agentur noch keine Brand hat. `titel` hält die Orientierung. */
export function KeineBrand({ titel }: { titel?: string }) {
  return (
    <div>
      {titel && <SeitenKopf titel={titel} />}
      <div className="py-16 text-center">
        <h2 className="text-[18px] font-semibold text-slate-900">Noch keine Brand angelegt</h2>
        <p className="mx-auto mt-2 max-w-sm text-[14px] text-slate-500">
          Lege deine Brand an und verbinde Meta und Shopify. Danach gilt jede Seite für diese Brand.
        </p>
        <Link href="/brand/neu" className="mt-6 inline-flex rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-slate-800">
          Brand anlegen
        </Link>
      </div>
    </div>
  );
}
