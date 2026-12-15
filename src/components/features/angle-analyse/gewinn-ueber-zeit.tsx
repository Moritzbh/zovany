"use client";

/**
 * Ansicht „Gewinn über Zeit“: Gewinn je Neukunde über 30, 60 und 90 Tage je Angle, Folgekäufe eingerechnet.
 * Lädt Bilanz und Kosten-Check und zeigt sie in der bestehenden Darstellung. Logik unverändert.
 */

import { useCallback, useEffect, useState } from "react";
import { AngleBilanzView } from "@/components/features/angle-bilanz-view";
import type { AngleBilanz } from "@/types/angle-bilanz";
import type { KostenCheck } from "@/types/kosten-check";

export const ERSTKAUF_ZEITRAEUME = [90, 180, 365] as const;
export type ErstkaufZeitraum = (typeof ERSTKAUF_ZEITRAEUME)[number];

export function GewinnUeberZeit({ clientId, metaAktiv, tage }: { clientId: string; metaAktiv: boolean; tage: ErstkaufZeitraum }) {
  const [bilanz, setBilanz] = useState<AngleBilanz | null>(null);
  const [bilanzFehler, setBilanzFehler] = useState<string | null>(null);
  const [bilanzLaedt, setBilanzLaedt] = useState(false);
  const [check, setCheck] = useState<KostenCheck | null>(null);
  const [checkFehler, setCheckFehler] = useState<string | null>(null);
  const [checkLaedt, setCheckLaedt] = useState(false);

  const ladeBilanz = useCallback(async (cid: string, t: number) => {
    setBilanzLaedt(true);
    setBilanzFehler(null);
    try {
      const res = await fetch(`/api/clients/${cid}/angle-bilanz?tage=${t}`);
      const d = await res.json();
      if (!res.ok) {
        setBilanzFehler(d.error || "Angle-Bilanz konnte nicht geladen werden");
        setBilanz(null);
        return;
      }
      setBilanz(d);
    } catch {
      setBilanzFehler("Angle-Bilanz konnte nicht geladen werden");
    } finally {
      setBilanzLaedt(false);
    }
  }, []);

  const ladeCheck = useCallback(async (cid: string) => {
    setCheckLaedt(true);
    setCheckFehler(null);
    try {
      const res = await fetch(`/api/clients/${cid}/kosten-check`);
      const d = await res.json();
      if (!res.ok) {
        setCheckFehler(d.error || "Kosten-Check konnte nicht geladen werden");
        setCheck(null);
        return;
      }
      setCheck(d);
    } catch {
      setCheckFehler("Kosten-Check konnte nicht geladen werden");
    } finally {
      setCheckLaedt(false);
    }
  }, []);

  useEffect(() => {
    ladeBilanz(clientId, tage);
  }, [clientId, tage, ladeBilanz]);

  useEffect(() => {
    ladeCheck(clientId);
  }, [clientId, ladeCheck]);

  return (
    <AngleBilanzView
      clientId={clientId}
      metaAktiv={metaAktiv}
      bilanz={bilanz}
      bilanzLaedt={bilanzLaedt}
      bilanzFehler={bilanzFehler}
      onBilanzNeu={() => ladeBilanz(clientId, tage)}
      check={check}
      checkLaedt={checkLaedt}
      checkFehler={checkFehler}
      onCheckNeu={() => ladeCheck(clientId)}
    />
  );
}
