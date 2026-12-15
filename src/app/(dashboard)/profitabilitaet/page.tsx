"use client";

/**
 * PROFITABILITÄT: Welche Kampagne der aktiven Brand trägt über den Zeitraum, welche zieht runter?
 * Zeitraum von bis (Presets und eigener Zeitraum), Lücken nachziehen. Zahlen aus den gespeicherten Tagesreports.
 */

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ProfitabilitaetView } from "@/components/features/profitabilitaet-view";
import { KeineBrand } from "@/components/layout/keine-brand";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import type { Profitabilitaet } from "@/types/profitabilitaet";

function heuteBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
}

function verschieben(tag: string, delta: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function ProfitabilitaetBereich({ clientId, brandName }: { clientId: string; brandName: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const heute = heuteBerlin();
  const gestern = verschieben(heute, -1);

  const [von, setVon] = useState<string>(searchParams.get("von") || verschieben(gestern, -6));
  const [bis, setBis] = useState<string>(searchParams.get("bis") || gestern);
  const [data, setData] = useState<Profitabilitaet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lueckenBusy, setLueckenBusy] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams({ von, bis });
    router.replace(`/profitabilitaet?${q}`, { scroll: false });
  }, [von, bis, router]);

  const load = useCallback(async (cid: string, v: string, b: string, luecken: boolean) => {
    if (luecken) setLueckenBusy(true);
    else setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({ von: v, bis: b });
      if (luecken) q.set("luecken", "1");
      const res = await fetch(`/api/clients/${cid}/profitabilitaet?${q}`);
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Zeitraum konnte nicht geladen werden");
        return;
      }
      setData(d);
      if (luecken) toast.success(d.nachgezogen?.length ? `${d.nachgezogen.length} Tag(e) nachgezogen` : "Keine Lücken nachgezogen");
    } catch {
      setError("Zeitraum konnte nicht geladen werden");
    } finally {
      setLoading(false);
      setLueckenBusy(false);
    }
  }, []);

  useEffect(() => {
    load(clientId, von, bis, false);
  }, [clientId, von, bis, load]);

  return (
    <ProfitabilitaetView
      data={data}
      loading={loading}
      error={error}
      von={von}
      bis={bis}
      heute={heute}
      onRangeChange={(v, b) => {
        setVon(v);
        setBis(b);
      }}
      onLuecken={() => load(clientId, von, bis, true)}
      lueckenBusy={lueckenBusy}
      onNeuLaden={() => load(clientId, von, bis, false)}
      kopf={{ titel: "Profitabilität", text: <>Welche Kampagne von {brandName} trägt, welche zieht runter.</> }}
    />
  );
}

function ProfitabilitaetPageInner() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Profitabilität" />;
  return <ProfitabilitaetBereich key={brand.id} clientId={brand.id} brandName={brand.name} />;
}

export default function ProfitabilitaetPage() {
  return (
    <Suspense fallback={<div className="text-[14px] text-slate-500">Lade …</div>}>
      <ProfitabilitaetPageInner />
    </Suspense>
  );
}
