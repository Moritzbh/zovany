"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertCircle,
  Maximize2,
  RefreshCw,
  Download,
} from "lucide-react";
import { AiProcessingAnimation, DocumentViewer } from "@/components/ui/ai-processing-animation";

interface Strategy {
  id: string;
  status: string;
}

interface StrategyResultProps {
  clientId: string;
  strategy: Strategy | null;
  onUpdate: () => void;
}

const STRATEGY_STEPS = [
  { key: "analyze", label: "Marktdaten werden analysiert" },
  { key: "audience", label: "Zielgruppen werden definiert" },
  { key: "campaign", label: "Kampagnenstrategie wird berechnet" },
  { key: "document", label: "Strategiedokument wird erstellt" },
];

export function StrategyResult({ clientId, strategy, onUpdate }: StrategyResultProps) {
  const [error] = useState("");
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (strategy?.status === "GENERATING") {
      pollingRef.current = setInterval(() => { onUpdate(); }, 8000);
    }
    return () => {
      if (pollingRef.current) { clearInterval(pollingRef.current); pollingRef.current = null; }
    };
  }, [strategy?.status, onUpdate]);

  const isGenerating = strategy?.status === "GENERATING";
  const isCompleted = strategy?.status === "COMPLETED";
  const isFailed = strategy?.status === "FAILED";

  if (isCompleted) {
    const contentUrl = `/api/proxy/manus?type=strategy&clientId=${clientId}`;
    return (
      <DocumentViewer
        title="Meta Ads Strategie"
        contentUrl={contentUrl}
        actions={
          <>
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                const link = document.createElement("a");
                link.href = `/api/pdf/strategy?clientId=${clientId}`;
                link.download = "Meta_Ads_Strategie.pdf";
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
            <Button variant="ghost" size="sm" onClick={onUpdate} className="gap-1.5 rounded-xl text-slate-400">
              <RefreshCw className="h-3.5 w-3.5" />
              Neue Strategie
            </Button>
          </>
        }
      />
    );
  }

  if (isGenerating) {
    return (
      <AiProcessingAnimation
        steps={STRATEGY_STEPS}
        activeStep="analyze"
        title="Meta Ads Strategie wird erstellt"
        subtitle="Marktdaten, Zielgruppen und Kampagnenstruktur werden berechnet."
        estimatedTime="~20 Minuten"
      />
    );
  }

  return (
    <div className="animate-app-fade-in card-premium rounded-2xl p-6 space-y-4">
      {error && (
        <div className="flex items-start gap-2 rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-[13px] text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {isFailed && !error && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-100 bg-amber-50/50 px-4 py-3 text-[13px] text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          Konnte nicht erstellt werden. Bitte versuche es erneut.
        </div>
      )}
      {isFailed && (
        <Button onClick={onUpdate} size="sm" className="rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-[13px]">
          Erneut generieren
        </Button>
      )}
    </div>
  );
}
