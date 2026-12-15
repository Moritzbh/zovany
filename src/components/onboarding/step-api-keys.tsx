"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { BYOKApiKeysPanel } from "@/components/settings/byok-api-keys-panel";
import { ArrowLeft, ArrowRight, KeyRound, AlertTriangle } from "lucide-react";

interface Props {
  onNext: () => void;
  onBack: () => void;
}

interface ApiKeyStatus {
  hasText: boolean;
  hasImage: boolean;
}

export function StepApiKeys({ onNext, onBack }: Props) {
  const [status, setStatus] = useState<ApiKeyStatus>({ hasText: false, hasImage: false });
  const [allRequiredDone, setAllRequiredDone] = useState(false);

  // Live status check — drives the inline "fehlt noch ..."-hint
  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch("/api/settings/api-keys");
        if (!res.ok) return;
        const data = (await res.json()) as { credentials: Array<{ provider: string; isActive: boolean }> };
        const haveText = data.credentials.some(
          (c) => (c.provider === "GEMINI_API" || c.provider === "VERTEX_AI") && c.isActive,
        );
        const haveImage = data.credentials.some((c) => c.provider === "NANOBANANA" && c.isActive);
        setStatus({ hasText: haveText, hasImage: haveImage });
        if (haveText && haveImage) setAllRequiredDone(true);
      } catch {
        // Silent — UI renders default state
      }
    };
    void fetchStatus();
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, []);

  const missing: string[] = [];
  if (!status.hasText) missing.push("Text-KI (Gemini oder Vertex)");
  if (!status.hasImage) missing.push("Bild-KI (NanoBanana)");

  // Demo-User without billing-card can skip NanoBanana — they'll be able to
  // generate strategies & ad-copy via Gemini, just no images. Hard requirement
  // is only the text-KI key.
  const minimalReady = status.hasText;
  const canSkipImage = status.hasText && !status.hasImage;

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 shadow-sm shadow-indigo-200">
          <KeyRound className="h-6 w-6 text-white" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Eigene API-Keys einrichten
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Im Demo-Plan nutzt du deine eigenen Schlüssel. Sie werden verschlüsselt gespeichert und
          sind nur für deine Aufrufe sichtbar.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <BYOKApiKeysPanel
          variant="onboarding"
          onAllRequiredComplete={() => setAllRequiredDone(true)}
        />
      </div>

      {missing.length > 0 && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          <span className="font-medium">Noch offen:</span> {missing.join(" · ")}
        </div>
      )}

      {canSkipImage && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-[13px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <span className="font-medium">NanoBanana ist kostenpflichtig.</span> Falls du noch
            keinen Account hast: du kannst auch ohne weitermachen — Strategien und Texte werden
            mit deinem Gemini-Key generiert. Bilder kannst du jederzeit später unter
            Settings → API-Keys nachtragen.
          </div>
        </div>
      )}

      <div className="mt-6 flex items-center justify-between">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Zurück
        </Button>
        <div className="flex gap-2">
          {canSkipImage && (
            <Button variant="outline" onClick={onNext}>
              Vorerst ohne NanoBanana
            </Button>
          )}
          <Button onClick={onNext} disabled={!minimalReady}>
            {allRequiredDone
              ? "Weiter"
              : minimalReady
                ? "Weiter"
                : "Bitte mindestens Text-KI eintragen"}
            {minimalReady && <ArrowRight className="ml-2 h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
