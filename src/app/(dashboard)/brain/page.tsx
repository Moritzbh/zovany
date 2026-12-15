"use client";

import { useEffect, useState } from "react";
import { BrainDashboard } from "@/components/brain/brain-dashboard";
import { ZovanyEmptyState } from "@/components/onboarding/empty-states";
import { useOnboardingProgress } from "@/hooks/use-onboarding-progress";

export default function BrainPage() {
  const [clients, setClients] = useState<{ id: string; name: string }[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const { plan } = useOnboardingProgress();

  const fetchClients = () => {
    setError(false);
    setLoading(true);
    fetch("/api/clients")
      .then((res) => {
        if (!res.ok) throw new Error("Fetch failed");
        return res.json();
      })
      .then((data) => {
        const clientList = (data.clients || []).map((c: { id: string; name: string }) => ({
          id: c.id,
          name: c.name,
        }));
        setClients(clientList);
        if (clientList.length > 0) {
          setSelectedClientId(clientList[0].id);
        }
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  };

  useEffect(() => {
    fetchClients(); // eslint-disable-line react-hooks/set-state-in-effect
  }, []);

  if (loading) {
    return (
      <div className="p-6">
        <div className="animate-pulse space-y-4">
          <div className="h-8 w-48 bg-slate-100 rounded" />
          <div className="h-64 bg-slate-50 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Brain</h1>
          <p className="text-sm text-slate-500">KI-gesteuerte Kampagnen-Optimierung & Approval Queue</p>
        </div>
        <div className="flex flex-col items-center justify-center rounded-[20px] border-2 border-dashed border-red-100 bg-red-50/30 py-16">
          <h3 className="text-[17px] font-semibold text-slate-900">Fehler beim Laden</h3>
          <p className="mt-2 max-w-[280px] text-center text-[13px] text-slate-500 leading-relaxed">
            Die Daten konnten nicht geladen werden. Bitte versuche es erneut.
          </p>
          <button
            onClick={fetchClients}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-[13px] font-bold text-white hover:bg-slate-800 transition-colors shadow-sm"
          >
            Erneut versuchen
          </button>
        </div>
      </div>
    );
  }

  if (clients.length === 0) {
    return (
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Brain</h1>
          <p className="text-sm text-slate-500">KI-gesteuerte Kampagnen-Optimierung & Approval Queue</p>
        </div>
        <ZovanyEmptyState surface="brain" plan={plan ?? undefined} />
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Brain</h1>
          <p className="text-sm text-slate-500">KI-gesteuerte Kampagnen-Optimierung & Approval Queue</p>
        </div>
        <select
          value={selectedClientId}
          onChange={(e) => setSelectedClientId(e.target.value)}
          data-tour="brain-client-selector"
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        >
          {clients.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>

      {selectedClientId && <BrainDashboard clientId={selectedClientId} />}
    </div>
  );
}
