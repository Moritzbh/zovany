"use client";

/**
 * TESTRUNDEN: Welcher Test hat gewonnen, was haben wir gelernt? Für die aktive Brand.
 * Feste Fenster mit Kampagnen, Frage, Aufbau, Ergebnis, Learning und Urteil je Anzeige. Zahlen aus den Tagesreports.
 */

import { useCallback, useEffect, useState } from "react";
import { TestrundenView } from "@/components/features/testrunden-view";
import { KeineBrand } from "@/components/layout/keine-brand";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import type { Testrunden } from "@/types/testrunden";

function TestrundenBereich({ clientId, brandName }: { clientId: string; brandName: string }) {
  const [data, setData] = useState<Testrunden | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (cid: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${cid}/testrunden`);
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Testrunden konnten nicht geladen werden");
        return;
      }
      setData(d);
    } catch {
      setError("Testrunden konnten nicht geladen werden");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(clientId);
  }, [clientId, load]);

  return <TestrundenView clientId={clientId} brandName={brandName} data={data} loading={loading} error={error} onReload={() => load(clientId)} />;
}

export default function TestrundenPage() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Testrunden" />;
  return <TestrundenBereich key={brand.id} clientId={brand.id} brandName={brand.name} />;
}
