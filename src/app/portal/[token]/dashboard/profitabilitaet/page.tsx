"use client";

/**
 * PROFITABILITÄT (Kundenportal) — dieselbe Darstellung wie in der Agentur, ohne Lücken nachziehen.
 */

import { useCallback, useEffect, useState } from "react";
import { usePortal } from "@/components/portal/portal-provider";
import { ProfitabilitaetView } from "@/components/features/profitabilitaet-view";
import type { Profitabilitaet } from "@/types/profitabilitaet";

function heuteBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
}

function verschieben(tag: string, delta: number): string {
  const d = new Date(`${tag}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export default function PortalProfitabilitaetPage() {
  const { token, loading: portalLoading } = usePortal();
  const heute = heuteBerlin();
  const gestern = verschieben(heute, -1);
  const [von, setVon] = useState<string>(verschieben(gestern, -6));
  const [bis, setBis] = useState<string>(gestern);
  const [data, setData] = useState<Profitabilitaet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (v: string, b: string) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/portal/${token}/profitabilitaet?von=${v}&bis=${b}`);
        const d = await res.json();
        if (!res.ok) {
          setError(d.error || "Zeitraum konnte nicht geladen werden");
          return;
        }
        setData(d);
      } catch {
        setError("Zeitraum konnte nicht geladen werden");
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (!portalLoading) load(von, bis);
  }, [von, bis, load, portalLoading]);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Profitabilität</h1>
        <p className="text-sm text-muted-foreground">
          Was die Ads gekostet haben, was die Käufe darüber gebracht haben, was nach allen Kosten bleibt. Je Tag, je Woche, je Zeitraum.
        </p>
      </div>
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
      />
    </div>
  );
}
