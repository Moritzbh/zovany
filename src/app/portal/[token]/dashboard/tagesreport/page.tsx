"use client";

/**
 * TAGESREPORT (Kundenportal) — dieselbe Darstellung wie in der Agentur, ohne Refresh und ohne Settings.
 */

import { useCallback, useEffect, useState } from "react";
import { usePortal } from "@/components/portal/portal-provider";
import { TagesreportView } from "@/components/features/tagesreport-view";
import type { Tagesreport, TagesreportVerlaufZeile } from "@/types/tagesreport";

function heuteBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
}

function gestern(): string {
  const d = new Date(`${heuteBerlin()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export default function PortalTagesreportPage() {
  const { token, loading: portalLoading } = usePortal();
  const heute = heuteBerlin();
  const [date, setDate] = useState<string>(gestern());
  const [report, setReport] = useState<Tagesreport | null>(null);
  const [verlauf, setVerlauf] = useState<TagesreportVerlaufZeile[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [notSetUp, setNotSetUp] = useState(false);

  const load = useCallback(
    async (tag: string) => {
      if (!token) return;
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/portal/${token}/tagesreport?date=${tag}&verlauf=30`);
        const data = await res.json();
        if (!res.ok) {
          if (data.code === "VENON_MISSING") setNotSetUp(true);
          else setError(data.error || "Report konnte nicht geladen werden");
          return;
        }
        setNotSetUp(false);
        setReport(data.report);
        setVerlauf(data.verlauf || []);
        setWarnings(data.warnings || []);
      } catch {
        setError("Report konnte nicht geladen werden");
      } finally {
        setLoading(false);
      }
    },
    [token]
  );

  useEffect(() => {
    if (!portalLoading) load(date);
  }, [date, load, portalLoading]);

  return (
    <div className="space-y-6 p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Tagesreport</h1>
        <p className="text-sm text-muted-foreground">
          Was über Meta gekauft wurde, was es gekostet hat und was bleibt. Jeden Morgen für den Vortag, heute live.
        </p>
      </div>

      {notSetUp ? (
        <div className="rounded-lg border p-6 text-sm text-muted-foreground">
          Für diesen Bereich ist noch keine Datenquelle eingerichtet. Deine Agentur schaltet den Tagesreport frei.
        </div>
      ) : (
        <TagesreportView
          report={report}
          verlauf={verlauf}
          warnings={warnings}
          loading={loading}
          error={error}
          date={date}
          heute={heute}
          onDateChange={setDate}
        />
      )}
    </div>
  );
}
