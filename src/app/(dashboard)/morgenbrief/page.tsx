"use client";

/**
 * MORGENBRIEF: Was sollen wir heute entscheiden? Auswertung von gestern, Vorschläge, Learnings, für die aktive Brand.
 */

import { useCallback, useEffect, useState } from "react";
import { MorgenbriefView } from "@/components/features/morgenbrief-view";
import { KeineBrand } from "@/components/layout/keine-brand";
import { useAktiveBrand } from "@/components/layout/brand-provider";
import type { MorgenbriefAnsicht, MorgenbriefAnzeige, MorgenbriefVerlaufTag, VorschlagAnsicht } from "@/types/growth-loop";

interface Antwort {
  claude: boolean;
  markenprofil: { version: number; summary: string; stand: string } | null;
  briefe: MorgenbriefAnsicht[];
  vorschlaege: VorschlagAnsicht[];
  anzeigen?: Record<string, MorgenbriefAnzeige>;
  verlauf?: Record<string, MorgenbriefVerlaufTag[]>;
}

function MorgenbriefBereich({ clientId, brandName }: { clientId: string; brandName: string }) {
  const [data, setData] = useState<Antwort | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (cid: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${cid}/morgenbrief?status=alle`);
      const d = await res.json();
      if (!res.ok) {
        setError(d.error || "Morgenbrief konnte nicht geladen werden");
        return;
      }
      setData(d);
    } catch {
      setError("Morgenbrief konnte nicht geladen werden");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(clientId);
  }, [clientId, load]);

  return (
    <MorgenbriefView
      clientId={clientId}
      brandName={brandName}
      geladen={data !== null}
      briefe={data?.briefe ?? []}
      vorschlaege={data?.vorschlaege ?? []}
      anzeigen={data?.anzeigen}
      verlauf={data?.verlauf}
      claude={data?.claude ?? true}
      markenprofil={data?.markenprofil ?? null}
      loading={loading}
      error={error}
      onReload={() => load(clientId)}
    />
  );
}

export default function MorgenbriefPage() {
  const { brand } = useAktiveBrand();
  if (!brand) return <KeineBrand titel="Morgenbrief" />;
  return <MorgenbriefBereich key={brand.id} clientId={brand.id} brandName={brand.name} />;
}
