"use client";

import { useEffect, useState } from "react";
import { X, ShieldCheck, ShieldAlert, Zap, Shield } from "lucide-react";
import { toast } from "sonner";

interface AutonomySettingsData {
  id: string;
  mode: string;
  autoApprovePauseAd: boolean;
  autoApproveActivateAd: boolean;
  autoApproveScaleBudget: boolean;
  autoApproveDuplicate: boolean;
  autoApproveDeploy: boolean;
  autoApproveCreative: boolean;
  maxDailyActions: number;
  maxDailyPauses: number;
  maxDailyScales: number;
  maxDailyDeploys: number;
  maxBudgetIncreasePct: number;
  maxDailyBudgetEur: number;
  brainEnabled: boolean;
  metaWritesEnabled: boolean;
}

interface AutonomySettingsPanelProps {
  clientId: string;
  onClose: () => void;
  onSaved: () => void;
}

const MODES = [
  {
    value: "MANUAL",
    label: "Manuell",
    description: "Brain analysiert und empfiehlt. Alle Aktionen brauchen manuelle Freigabe.",
    icon: Shield,
    color: "border-slate-300 bg-slate-50",
    activeColor: "border-slate-500 bg-slate-100 ring-2 ring-slate-200",
  },
  {
    value: "SEMI_AUTO",
    label: "Semi-Auto",
    description: "Brain führt risikoarme Aktionen automatisch aus. Alles andere wartet auf Freigabe.",
    icon: ShieldCheck,
    color: "border-indigo-200 bg-indigo-50/50",
    activeColor: "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200",
  },
  {
    value: "CONTROLLED_AUTO",
    label: "Controlled Auto",
    description: "Brain handelt eigenständig innerhalb definierter Limits. Audit Trail für alles.",
    icon: Zap,
    color: "border-violet-200 bg-violet-50/50",
    activeColor: "border-violet-500 bg-violet-50 ring-2 ring-violet-200",
  },
];

export function AutonomySettingsPanel({ clientId, onClose, onSaved }: AutonomySettingsPanelProps) {
  const [settings, setSettings] = useState<AutonomySettingsData | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/brain/settings?clientId=${clientId}`)
      .then((res) => res.json())
      .then(setSettings)
      .catch(() => toast.error("Fehler beim Laden der Einstellungen"));
  }, [clientId]);

  const save = async (updates: Partial<AutonomySettingsData>) => {
    setSaving(true);
    try {
      const res = await fetch("/api/brain/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, ...updates }),
      });
      const updated = await res.json();
      if (!res.ok) throw new Error(updated.error);
      setSettings(updated);
      onSaved();
      toast.success("Einstellungen gespeichert");
    } catch {
      toast.error("Fehler beim Speichern");
    }
    setSaving(false);
  };

  if (!settings) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 animate-pulse">
        <div className="h-32 bg-slate-50 rounded" />
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-indigo-500" />
          <h3 className="text-sm font-semibold text-slate-900">Autonomie-Einstellungen</h3>
        </div>
        <button onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100 transition-colors">
          <X className="h-4 w-4 text-slate-400" />
        </button>
      </div>

      <div className="p-5 space-y-6">
        {/* Kill Switches */}
        <div className="flex items-center gap-4">
          <ToggleSwitch
            label="Brain aktiv"
            description="Brain analysiert und erstellt Empfehlungen"
            checked={settings.brainEnabled}
            onChange={(v) => save({ brainEnabled: v })}
            disabled={saving}
          />
          <ToggleSwitch
            label="Meta Writes"
            description="Genehmigte Aktionen werden auf Meta ausgeführt"
            checked={settings.metaWritesEnabled}
            onChange={(v) => save({ metaWritesEnabled: v })}
            disabled={saving}
            warning={true}
          />
        </div>

        {/* Mode Selection */}
        <div>
          <p className="text-xs font-medium text-slate-700 mb-3">Autonomie-Modus</p>
          <div className="grid grid-cols-3 gap-3">
            {MODES.map((mode) => {
              const isActive = settings.mode === mode.value;
              return (
                <button
                  key={mode.value}
                  onClick={() => save({ mode: mode.value })}
                  disabled={saving}
                  className={`rounded-xl border p-3 text-left transition-all ${
                    isActive ? mode.activeColor : mode.color + " hover:border-slate-300"
                  }`}
                >
                  <mode.icon className={`h-4 w-4 mb-2 ${isActive ? "text-slate-900" : "text-slate-400"}`} />
                  <p className="text-xs font-semibold text-slate-900">{mode.label}</p>
                  <p className="text-[10px] text-slate-500 mt-1 leading-relaxed">{mode.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-Approve Rules */}
        {settings.mode !== "MANUAL" && (
          <div>
            <p className="text-xs font-medium text-slate-700 mb-3">Auto-Approve Regeln</p>
            <div className="grid grid-cols-2 gap-2">
              <SmallToggle label="Ad pausieren" checked={settings.autoApprovePauseAd} onChange={(v) => save({ autoApprovePauseAd: v })} risk="LOW" disabled={saving} />
              <SmallToggle label="Ad aktivieren" checked={settings.autoApproveActivateAd} onChange={(v) => save({ autoApproveActivateAd: v })} risk="MEDIUM" disabled={saving} />
              <SmallToggle label="Budget skalieren" checked={settings.autoApproveScaleBudget} onChange={(v) => save({ autoApproveScaleBudget: v })} risk="MEDIUM" disabled={saving} />
              <SmallToggle label="AdSet duplizieren" checked={settings.autoApproveDuplicate} onChange={(v) => save({ autoApproveDuplicate: v })} risk="MEDIUM" disabled={saving} />
              <SmallToggle label="Creative deployen" checked={settings.autoApproveCreative} onChange={(v) => save({ autoApproveCreative: v })} risk="MEDIUM" disabled={saving} />
              <SmallToggle label="Kampagne deployen" checked={settings.autoApproveDeploy} onChange={(v) => save({ autoApproveDeploy: v })} risk="HIGH" disabled={saving} />
            </div>
          </div>
        )}

        {/* Caps */}
        <div>
          <p className="text-xs font-medium text-slate-700 mb-3">Tages-Limits</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <CapInput label="Max. Aktionen/Tag" value={settings.maxDailyActions} onChange={(v) => save({ maxDailyActions: v })} disabled={saving} />
            <CapInput label="Max. Pausen/Tag" value={settings.maxDailyPauses} onChange={(v) => save({ maxDailyPauses: v })} disabled={saving} />
            <CapInput label="Max. Skalierungen/Tag" value={settings.maxDailyScales} onChange={(v) => save({ maxDailyScales: v })} disabled={saving} />
            <CapInput label="Max. Deploys/Tag" value={settings.maxDailyDeploys} onChange={(v) => save({ maxDailyDeploys: v })} disabled={saving} />
            <CapInput label="Max. Budget +%" value={settings.maxBudgetIncreasePct} onChange={(v) => save({ maxBudgetIncreasePct: v })} disabled={saving} suffix="%" />
            <CapInput label="Max. Tagesbudget" value={settings.maxDailyBudgetEur} onChange={(v) => save({ maxDailyBudgetEur: v })} disabled={saving} suffix="€" />
          </div>
        </div>

        {/* Kill Switch Warning */}
        {settings.metaWritesEnabled && settings.mode === "CONTROLLED_AUTO" && (
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 p-3">
            <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-medium text-amber-800">Controlled Auto + Meta Writes aktiv</p>
              <p className="text-[11px] text-amber-600 mt-0.5">
                Das Brain kann innerhalb der konfigurierten Limits eigenständig Meta-Aktionen ausführen.
                Alle Aktionen werden im Audit Trail dokumentiert.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ToggleSwitch({ label, description, checked, onChange, disabled, warning }: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  warning?: boolean;
}) {
  return (
    <div className="flex-1 rounded-lg border border-slate-200 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium text-slate-700">{label}</p>
        <button
          onClick={() => onChange(!checked)}
          disabled={disabled}
          className={`relative h-5 w-9 rounded-full transition-colors ${
            checked
              ? warning ? "bg-amber-500" : "bg-emerald-500"
              : "bg-slate-200"
          }`}
        >
          <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-4" : ""
          }`} />
        </button>
      </div>
      <p className="text-[10px] text-slate-400 mt-1">{description}</p>
    </div>
  );
}

function SmallToggle({ label, checked, onChange, risk, disabled }: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  risk: string;
  disabled?: boolean;
}) {
  const riskDots: Record<string, string> = {
    LOW: "bg-emerald-400",
    MEDIUM: "bg-amber-400",
    HIGH: "bg-red-400",
  };

  return (
    <div className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2">
      <div className="flex items-center gap-2">
        <div className={`h-1.5 w-1.5 rounded-full ${riskDots[risk] || "bg-slate-300"}`} />
        <span className="text-xs text-slate-600">{label}</span>
      </div>
      <button
        onClick={() => onChange(!checked)}
        disabled={disabled}
        className={`relative h-4 w-7 rounded-full transition-colors ${
          checked ? "bg-indigo-500" : "bg-slate-200"
        }`}
      >
        <span className={`absolute top-0.5 left-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-3" : ""
        }`} />
      </button>
    </div>
  );
}

function CapInput({ label, value, onChange, disabled, suffix }: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  suffix?: string;
}) {
  return (
    <div>
      <label className="text-[10px] text-slate-500 mb-1 block">{label}</label>
      <div className="flex items-center gap-1">
        <input
          type="number"
          value={value}
          onChange={(e) => {
            const v = parseInt(e.target.value);
            if (!isNaN(v) && v >= 0) onChange(v);
          }}
          disabled={disabled}
          className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-700 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        {suffix && <span className="text-xs text-slate-400">{suffix}</span>}
      </div>
    </div>
  );
}
