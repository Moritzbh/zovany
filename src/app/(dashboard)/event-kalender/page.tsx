"use client";

/**
 * EVENT-KALENDER: Welche Anlässe kommen in unserem Markt, und was machen wir dazu? Für die aktive Brand.
 * Termine je Land aus dem Katalog, Markt aus dem Meta-Spend je Land, Entscheidung und Angebot von Hand.
 */

import { useCallback, useEffect, useState } from "react";
import { EventKalenderView } from "@/components/features/event-kalender-view";
import { KeineBrand } from "@/components/layout/keine-brand";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import type { EventKalender } from "@/types/event-kalender";

function EventKalenderBereich({ clientId, brandName }: { clientId: string; brandName: string }) {
  const [data, setData] = useState<EventKalender | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (cid: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${cid}/event-kalender`);
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Der Event-Kalender konnte nicht geladen werden");
        return;
      }
      setData(d);
    } catch {
      setError("Der Event-Kalender konnte nicht geladen werden");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(clientId);
  }, [clientId, load]);

  return <EventKalenderView clientId={clientId} brandName={brandName} data={data} loading={loading} error={error} onReload={() => load(clientId)} onData={setData} />;
}

export default function EventKalenderPage() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Event-Kalender" />;
  return <EventKalenderBereich key={brand.id} clientId={brand.id} brandName={brand.name} />;
}
