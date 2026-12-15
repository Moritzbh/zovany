import { AgencyUsageDashboard } from "@/components/usage/agency-usage-dashboard";

export default function UsagePage() {
  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">KI-Kosten</h1>
        <p className="mt-1 text-sm text-slate-500">
          Detaillierte Aufschlüsselung der KI-Nutzung und Kosten pro Kunde und Anbieter.
        </p>
      </div>
      <AgencyUsageDashboard />
    </div>
  );
}
