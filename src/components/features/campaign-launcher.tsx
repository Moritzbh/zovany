"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Rocket, CheckCircle, XCircle } from "lucide-react";

interface CampaignLauncherProps {
  clientId: string;
  imageUrl: string;
  headline: string;
  primaryText: string;
}

interface LaunchStep {
  step: string;
  status: string;
  id?: string;
}

export function CampaignLauncher({
  clientId,
  imageUrl,
  headline,
  primaryText,
}: CampaignLauncherProps) {
  const [campaignName, setCampaignName] = useState("");
  const [budget, setBudget] = useState("500");
  const [loading, setLoading] = useState(false);
  const [steps, setSteps] = useState<LaunchStep[]>([]);
  const [launched, setLaunched] = useState(false);

  async function handleLaunch() {
    if (!campaignName || !imageUrl) return;
    setLoading(true);
    setSteps([]);

    try {
      const res = await fetch("/api/meta/campaign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          campaignName,
          objective: "OUTCOME_TRAFFIC",
          budget: parseFloat(budget),
          startDate: new Date().toISOString(),
          targeting: {
            geo_locations: { countries: ["DE"] },
            age_min: 18,
            age_max: 65,
          },
          imageUrl,
          headline,
          primaryText,
          callToAction: "LEARN_MORE",
        }),
      });

      const data = await res.json();
      if (res.ok && data.result) {
        setSteps(data.result.steps);
        setLaunched(true);
      }
    } catch (error) {
      console.error("Launch error:", error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-100 bg-white p-6">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50">
            <Rocket className="h-[18px] w-[18px] text-orange-600" />
          </div>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">
              Kampagne launchen
            </h3>
            <p className="text-[13px] text-slate-500">
              Veröffentliche deine Creatives als Meta Ads Kampagne
            </p>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="space-y-5">
        {!launched ? (
          <>
            <div className="space-y-2">
              <Label>Kampagnenname</Label>
              <Input
                className="h-11 rounded-xl"
                placeholder="z.B. Frühjahrskampagne 2026"
                value={campaignName}
                onChange={(e) => setCampaignName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Monatsbudget (EUR)</Label>
              <Input
                className="h-11 rounded-xl"
                type="number"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </div>
            <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Vorschau
              </p>
              <p className="mt-1.5 text-[14px] font-semibold text-slate-900">
                {headline || "Keine Headline"}
              </p>
              <p className="mt-0.5 text-[13px] text-slate-500">
                {primaryText || "Kein Text"}
              </p>
            </div>
            <Button
              onClick={handleLaunch}
              disabled={loading || !campaignName || !imageUrl}
              className="w-full rounded-xl"
              size="lg"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Kampagne wird gelauncht...
                </>
              ) : (
                <>
                  <Rocket className="mr-2 h-4 w-4" />
                  Kampagne launchen
                </>
              )}
            </Button>
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 p-5 text-center">
              <CheckCircle className="mx-auto mb-2 h-8 w-8 text-emerald-600" />
              <p className="text-[14px] font-semibold text-emerald-800">
                Kampagne erfolgreich gelauncht!
              </p>
            </div>
            <div className="space-y-2">
              {steps.map((step, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-3"
                >
                  <span className="text-[13px] text-slate-700">{step.step}</span>
                  {step.status === "success" ? (
                    <span className="inline-flex items-center rounded-xl bg-emerald-50 px-2.5 py-1 text-[12px] font-medium text-emerald-700">
                      <CheckCircle className="mr-1 h-3 w-3" />
                      Erfolgreich
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-xl bg-red-50 px-2.5 py-1 text-[12px] font-medium text-red-700">
                      <XCircle className="mr-1 h-3 w-3" />
                      Fehler
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
