"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Loader2,
  AlertCircle,
  Maximize2,
  RefreshCw,
  Download,
  Wallet,
} from "lucide-react";
import { AiProcessingAnimation, DocumentViewer } from "@/components/ui/ai-processing-animation";

interface Styleguide {
  id: string;
  status: string;
}

interface StyleguideViewProps {
  clientId: string;
  styleguide: Styleguide | null;
  onUpdate: () => void;
}

const GENERATING_STEPS = [
  { key: "crawl", label: "Website wird analysiert" },
  { key: "brand", label: "Markenidentität wird extrahiert" },
  { key: "competitors", label: "Wettbewerber werden recherchiert" },
  { key: "guide", label: "Style Guide wird erstellt" },
];

export function StyleguideView({ clientId, styleguide, onUpdate }: StyleguideViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [balanceError, setBalanceError] = useState(false);
  const router = useRouter();

  // Polling is handled by the parent ClientDetailPage (every 5s when ANALYZING/GENERATING).
  // No duplicate polling here — parent is the single source of truth.

  async function generateStyleguide() {
    if (loading) return;
    setLoading(true);
    setError("");
    setBalanceError(false);
    try {
      const res = await fetch("/api/ai/styleguide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      if (res.ok) {
        toast.success("Analyse gestartet", {
          description: "Das kann bis zu 15 Minuten dauern.",
        });
        onUpdate();
      } else {
        const data = await res.json();
        if (data.code === "INSUFFICIENT_BALANCE" || res.status === 402) {
          setBalanceError(true);
          setError(data.error || "Nicht genügend Credits.");
        } else if (res.status === 409) {
          toast.info("Analyse läuft bereits");
        } else {
          setError(data.error || "Fehler bei der Erstellung");
        }
      }
    } catch {
      setError("Verbindungsfehler. Bitte versuche es erneut.");
    } finally {
      setLoading(false);
    }
  }

  const isGenerating = styleguide?.status === "GENERATING" || loading;
  const isCompleted = styleguide?.status === "COMPLETED";
  const isFailed = styleguide?.status === "FAILED";

  if (isCompleted) {
    const contentUrl = `/api/proxy/manus?clientId=${clientId}`;
    return (
      <DocumentViewer
        title="Brand Style Guide"
        contentUrl={contentUrl}
        actions={
          <>
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                const link = document.createElement("a");
                link.href = `/api/pdf/styleguide?clientId=${clientId}`;
                link.download = "Brand_Style_Guide.pdf";
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
              }}
              className="gap-1.5 rounded-xl bg-slate-900 text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              PDF herunterladen
            </Button>
            <Button size="sm" variant="outline" onClick={() => window.open(contentUrl, "_blank")} className="gap-1.5 rounded-xl">
              <Maximize2 className="h-3.5 w-3.5" />
              Vollbild
            </Button>
            <Button variant="ghost" size="sm" onClick={generateStyleguide} disabled={loading} className="gap-1.5 rounded-xl text-slate-400">
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Neu generieren
            </Button>
          </>
        }
      />
    );
  }

  if (isGenerating) {
    return (
      <AiProcessingAnimation
        steps={GENERATING_STEPS}
        activeStep="crawl"
        title="Brand Style Guide wird erstellt"
        subtitle="Website, Branche und Wettbewerber werden analysiert."
        estimatedTime="~15 Minuten"
      />
    );
  }

  return (
    <div className="animate-app-fade-in">
      {balanceError && (
        <div className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4">
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100">
              <Wallet className="h-4 w-4 text-amber-600" />
            </div>
            <div>
              <p className="text-[13px] font-medium text-amber-900">Nicht genügend Credits</p>
              <p className="text-[11px] text-amber-700">Lade Credits auf, um die KI-Analyse zu starten.</p>
            </div>
          </div>
          <Button size="sm" onClick={() => router.push("/settings?tab=billing")} className="shrink-0 rounded-xl bg-amber-600 text-white hover:bg-amber-700 text-[12px]">
            Aufladen
          </Button>
        </div>
      )}

      {error && !balanceError && (
        <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-[13px] text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {isFailed && !error && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50/50 px-4 py-3 text-[13px] text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          Konnte nicht erstellt werden. Bitte versuche es erneut.
        </div>
      )}

      {/* Premium CTA — no standard icons, brand gradient */}
      <div className="card-premium rounded-2xl p-8">
        <div className="flex items-start gap-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600">
            <div className="h-3 w-3 rounded-sm bg-white/80" />
          </div>
          <div className="flex-1">
            <h3 className="text-[15px] font-semibold tracking-tight text-slate-900">
              Brand Style Guide generieren
            </h3>
            <p className="mt-1 text-[12px] text-slate-500 leading-relaxed max-w-md">
              Automatische Analyse der Website, Branche und Wettbewerber. Erstellt einen professionellen Style Guide.
            </p>
            <div className="mt-5 flex items-center gap-4">
              <Button
                onClick={generateStyleguide}
                disabled={loading}
                className="gap-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-[13px]"
              >
                {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isFailed ? "Erneut generieren" : "Analyse starten"}
              </Button>
              <span className="text-[11px] text-slate-400">ca. 15 Minuten</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
