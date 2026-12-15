"use client";

/**
 * RADAR: Was macht der Wettbewerb, was können wir übernehmen? Für die aktive Brand.
 */

import { useCallback, useEffect, useState } from "react";
import { RadarView } from "@/components/features/radar-view";
import { KeineBrand } from "@/components/layout/keine-brand";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import type { RadarUebersicht } from "@/types/radar";

function RadarBereich({ clientId, brandName }: { clientId: string; brandName: string }) {
  const [data, setData] = useState<RadarUebersicht | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (cid: string, opt?: { pruefen?: boolean }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${cid}/radar${opt?.pruefen ? "?pruefen=1" : ""}`);
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Radar konnte nicht geladen werden");
        return;
      }
      setData(d);
    } catch {
      setError("Radar konnte nicht geladen werden");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(clientId);
  }, [clientId, load]);

  const neuLaden = useCallback((opt?: { pruefen?: boolean }) => void load(clientId, opt), [clientId, load]);

  return (
    <RadarView
      clientId={clientId}
      brandName={brandName}
      data={data && data.client.id === clientId ? data : null}
      loading={loading}
      error={error}
      onReload={neuLaden}
    />
  );
}

export default function RadarPage() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Radar" />;
  return <RadarBereich key={brand.id} clientId={brand.id} brandName={brand.name} />;
}
