"use client";

/**
 * BYOK API Keys Panel
 *
 * Reusable component used in two places:
 *   - Settings → API-Keys tab (manage anytime)
 *   - Onboarding (Demo plan: required step before reaching the dashboard)
 *
 * Plaintext keys are NEVER sent back from the server. The UI only knows:
 *   - whether a key is saved (boolean)
 *   - last test result + timestamp
 *   - provider-specific metadata (Vertex projectId / location)
 *
 * Saving runs a live probe against the provider — bad keys are rejected
 * before they hit the database.
 */

import { useEffect, useState } from "react";
import {
  AiProvider,
  PROVIDER_META,
  type ProviderId,
  type StoredCredential,
} from "./byok-providers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { CheckCircle2, AlertCircle, KeyRound, Loader2, Trash2, Pencil, HelpCircle, ChevronDown } from "lucide-react";

interface Props {
  /** Fires when all required providers (Gemini-or-Vertex AND NanoBanana) have an active credential. */
  onAllRequiredComplete?: () => void;
  /** Compact layout for onboarding (no header, smaller spacing). */
  variant?: "settings" | "onboarding";
}

interface DraftState {
  provider: ProviderId;
  payload: string;
  projectId: string;
  location: string;
  testing: boolean;
  saving: boolean;
  error: string | null;
  hadStored: boolean;
  /** Set when a manual "Verbindung testen" passed for this exact payload —
   *  lets the save call skip the redundant server-side probe. */
  testedOk: boolean;
}

export function BYOKApiKeysPanel({ onAllRequiredComplete, variant = "settings" }: Props) {
  const [credentials, setCredentials] = useState<StoredCredential[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<DraftState | null>(null);

  const fetchCredentials = async () => {
    try {
      const res = await fetch("/api/settings/api-keys");
      if (!res.ok) throw new Error("Konnte Schlüssel nicht laden");
      const data = (await res.json()) as { credentials: StoredCredential[] };
      setCredentials(data.credentials);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler beim Laden");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchCredentials();
  }, []);

  // Trigger onAllRequiredComplete when required set becomes complete.
  // "Required" = (Gemini OR Vertex) AND NanoBanana. Fires ONLY on transition
  // false→true, but also re-fires after reload when initial fetch shows
  // already-complete state.
  useEffect(() => {
    if (!onAllRequiredComplete) return;
    const haveText =
      credentials.some((c) => c.provider === "GEMINI_API" && c.isActive) ||
      credentials.some((c) => c.provider === "VERTEX_AI" && c.isActive);
    const haveImage = credentials.some((c) => c.provider === "NANOBANANA" && c.isActive);
    if (haveText && haveImage) onAllRequiredComplete();
  }, [credentials, onAllRequiredComplete]);

  const credByProvider = new Map(credentials.map((c) => [c.provider, c]));

  // Special case: Gemini direct OR Vertex covers the "text-AI" requirement.
  // We render them as "either-or" — having one satisfies the requirement.
  const haveGeminiAny =
    credByProvider.get("GEMINI_API")?.isActive || credByProvider.get("VERTEX_AI")?.isActive;
  const haveNanoBanana = credByProvider.get("NANOBANANA")?.isActive;

  const openDraft = (provider: ProviderId) => {
    const existing = credByProvider.get(provider);
    setDraft({
      provider,
      payload: "",
      projectId: existing?.projectId ?? "",
      location: existing?.location ?? "europe-west3",
      testing: false,
      saving: false,
      error: null,
      hadStored: !!existing,
      testedOk: false,
    });
  };

  const closeDraft = () => setDraft(null);

  const runTest = async () => {
    if (!draft) return;
    setDraft({ ...draft, testing: true, error: null });
    try {
      const res = await fetch(`/api/settings/api-keys/${draft.provider.toLowerCase()}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload: draft.payload,
          projectId: draft.projectId || undefined,
          location: draft.location || undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (data.ok) {
        toast.success("Verbindung erfolgreich");
        setDraft({ ...draft, testing: false, error: null, testedOk: true });
      } else {
        setDraft({ ...draft, testing: false, error: data.error ?? "Test fehlgeschlagen", testedOk: false });
      }
    } catch (err) {
      setDraft({ ...draft, testing: false, error: err instanceof Error ? err.message : "Netzwerkfehler" });
    }
  };

  const saveDraft = async () => {
    if (!draft) return;
    setDraft({ ...draft, saving: true, error: null });
    try {
      const res = await fetch(`/api/settings/api-keys/${draft.provider.toLowerCase()}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payload: draft.payload,
          projectId: draft.projectId || undefined,
          location: draft.location || undefined,
          // Skip the redundant server-side probe when the user just clicked
          // "Verbindung testen" successfully — same key, same metadata.
          skipProbe: draft.testedOk,
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setDraft({
          ...draft,
          saving: false,
          error: data.error ?? `Speichern fehlgeschlagen (${res.status})`,
        });
        return;
      }
      toast.success("Schlüssel gespeichert");
      closeDraft();
      await fetchCredentials();
    } catch (err) {
      setDraft({ ...draft, saving: false, error: err instanceof Error ? err.message : "Netzwerkfehler" });
    }
  };

  const removeCredential = async (provider: ProviderId) => {
    if (!confirm(`Schlüssel für ${PROVIDER_META[provider].label} wirklich entfernen?`)) return;
    try {
      const res = await fetch(`/api/settings/api-keys/${provider.toLowerCase()}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Löschen fehlgeschlagen");
      toast.success("Schlüssel entfernt");
      await fetchCredentials();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Fehler");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
      </div>
    );
  }

  return (
    <div className={variant === "onboarding" ? "space-y-4" : "space-y-6"}>
      {variant === "settings" && (
        <div>
          <h2 className="text-lg font-semibold text-slate-900">API-Schlüssel</h2>
          <p className="mt-1 text-sm text-slate-600">
            Im Demo-Plan nutzt du deine eigenen API-Keys. Sie werden verschlüsselt gespeichert und nur
            für deine eigenen Aufrufe verwendet — nie geteilt, nie an Dritte gesendet.
          </p>
        </div>
      )}

      {/* Required: Gemini direct OR Vertex AI */}
      <ProviderGroup
        title="Text-KI (Pflicht)"
        subtitle="Einer von beiden reicht. Gemini-API ist am einfachsten — Vertex AI ist für Nutzer mit Google-Cloud-Konto."
        complete={!!haveGeminiAny}
      >
        <ProviderRow
          provider="GEMINI_API"
          credential={credByProvider.get("GEMINI_API")}
          onAdd={() => openDraft("GEMINI_API")}
          onEdit={() => openDraft("GEMINI_API")}
          onRemove={() => removeCredential("GEMINI_API")}
        />
        <ProviderRow
          provider="VERTEX_AI"
          credential={credByProvider.get("VERTEX_AI")}
          onAdd={() => openDraft("VERTEX_AI")}
          onEdit={() => openDraft("VERTEX_AI")}
          onRemove={() => removeCredential("VERTEX_AI")}
        />
      </ProviderGroup>

      {/* Required: NanoBanana */}
      <ProviderGroup
        title="Bild-KI (Pflicht)"
        subtitle="NanoBanana erzeugt die Ad-Visuals."
        complete={!!haveNanoBanana}
      >
        <ProviderRow
          provider="NANOBANANA"
          credential={credByProvider.get("NANOBANANA")}
          onAdd={() => openDraft("NANOBANANA")}
          onEdit={() => openDraft("NANOBANANA")}
          onRemove={() => removeCredential("NANOBANANA")}
        />
      </ProviderGroup>

      {/* Claude: Morgenbrief, Markenprofil, Vorschläge */}
      <ProviderGroup
        title="Claude (Anthropic)"
        subtitle="Rechnet Morgenbrief, Markenprofil und Vorschläge. Ohne eigenen Schlüssel läuft der Plattformschlüssel, wenn der Plan das erlaubt."
        complete={!!credByProvider.get("ANTHROPIC")}
      >
        <ProviderRow
          provider="ANTHROPIC"
          credential={credByProvider.get("ANTHROPIC")}
          onAdd={() => openDraft("ANTHROPIC")}
          onEdit={() => openDraft("ANTHROPIC")}
          onRemove={() => removeCredential("ANTHROPIC")}
        />
      </ProviderGroup>

      {/* KnightVision: Videos aus Vorschlägen, Analyse von Wettbewerber-Anzeigen */}
      <ProviderGroup
        title="KnightVision"
        subtitle="Macht aus Vorschlägen Videos und analysiert Anzeigen von Wettbewerbern. Kostet Credits auf deinem KnightVision-Konto."
        complete={!!credByProvider.get("KNIGHTVISION")}
      >
        <ProviderRow
          provider="KNIGHTVISION"
          credential={credByProvider.get("KNIGHTVISION")}
          onAdd={() => openDraft("KNIGHTVISION")}
          onEdit={() => openDraft("KNIGHTVISION")}
          onRemove={() => removeCredential("KNIGHTVISION")}
        />
      </ProviderGroup>

      {/* Optional */}
      <ProviderGroup title="Optional" subtitle="Zusätzliche Provider — nicht nötig fürs Demo." complete={null}>
        <ProviderRow
          provider="OPENAI"
          credential={credByProvider.get("OPENAI")}
          onAdd={() => openDraft("OPENAI")}
          onEdit={() => openDraft("OPENAI")}
          onRemove={() => removeCredential("OPENAI")}
        />
      </ProviderGroup>

      {/* Modal */}
      <Dialog open={!!draft} onOpenChange={(open) => !open && closeDraft()}>
        <DialogContent className="max-w-lg">
          {draft && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {draft.hadStored ? "Schlüssel ersetzen" : "Schlüssel eintragen"} —{" "}
                  {PROVIDER_META[draft.provider].label}
                </DialogTitle>
                <DialogDescription>{PROVIDER_META[draft.provider].helpDescription}</DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label htmlFor="payload">{PROVIDER_META[draft.provider].inputLabel}</Label>
                  {draft.provider === "VERTEX_AI" ? (
                    <Textarea
                      id="payload"
                      value={draft.payload}
                      onChange={(e) => setDraft({ ...draft, payload: e.target.value, error: null, testedOk: false })}
                      placeholder='{"type":"service_account","project_id":"…",…}'
                      rows={8}
                      className="font-mono text-xs"
                    />
                  ) : (
                    <Input
                      id="payload"
                      type="password"
                      autoComplete="off"
                      value={draft.payload}
                      onChange={(e) => setDraft({ ...draft, payload: e.target.value, error: null, testedOk: false })}
                      placeholder={PROVIDER_META[draft.provider].placeholder}
                    />
                  )}
                </div>

                {draft.provider === "VERTEX_AI" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="projectId">Projekt-ID</Label>
                      <Input
                        id="projectId"
                        value={draft.projectId}
                        onChange={(e) => setDraft({ ...draft, projectId: e.target.value, testedOk: false })}
                        placeholder="mein-projekt-123"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="location">Region</Label>
                      <Input
                        id="location"
                        value={draft.location}
                        onChange={(e) => setDraft({ ...draft, location: e.target.value, testedOk: false })}
                        placeholder="europe-west3"
                      />
                    </div>
                  </div>
                )}

                {/* Step-by-step guide — collapsed by default; expand for first-time setup */}
                <details className="group rounded-lg border border-slate-200 bg-slate-50 text-sm">
                  <summary className="flex cursor-pointer items-center justify-between px-3 py-2 font-medium text-slate-700 hover:text-slate-900">
                    <span className="flex items-center gap-2">
                      <HelpCircle className="h-4 w-4 text-indigo-500" />
                      Anleitung: So holst du dir den Schlüssel
                      {PROVIDER_META[draft.provider].requiresBilling && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          kostenpflichtig
                        </span>
                      )}
                    </span>
                    <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
                  </summary>
                  <ol className="space-y-2 border-t border-slate-200 px-4 py-3 text-[13px] text-slate-700">
                    {PROVIDER_META[draft.provider].setupSteps.map((step, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">
                          {i + 1}
                        </span>
                        <span className="flex-1 leading-snug">
                          {step.text}
                          {step.link && (
                            <>
                              {" "}
                              <a
                                href={step.link.href}
                                target="_blank"
                                rel="noreferrer"
                                className="font-medium text-indigo-600 hover:underline"
                              >
                                {step.link.label} ↗
                              </a>
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                  </ol>
                </details>

                {draft.error && (
                  <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{draft.error}</span>
                  </div>
                )}
              </div>

              <DialogFooter className="flex flex-col gap-2 sm:flex-row sm:justify-between">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={runTest}
                  disabled={!draft.payload || draft.testing || draft.saving}
                >
                  {draft.testing ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Teste …
                    </>
                  ) : (
                    "Verbindung testen"
                  )}
                </Button>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={closeDraft} disabled={draft.saving}>
                    Abbrechen
                  </Button>
                  <Button onClick={saveDraft} disabled={!draft.payload || draft.saving}>
                    {draft.saving ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Speichere …
                      </>
                    ) : (
                      "Speichern"
                    )}
                  </Button>
                </div>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ProviderGroup({
  title,
  subtitle,
  complete,
  children,
}: {
  title: string;
  subtitle: string;
  complete: boolean | null;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        {complete === true && (
          <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 border-emerald-200">
            <CheckCircle2 className="mr-1 h-3 w-3" />
            Erledigt
          </Badge>
        )}
        {complete === false && (
          <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">
            Offen
          </Badge>
        )}
      </div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function ProviderRow({
  provider,
  credential,
  onAdd,
  onEdit,
  onRemove,
}: {
  provider: ProviderId;
  credential: StoredCredential | undefined;
  onAdd: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const meta = PROVIDER_META[provider];
  const isActive = credential?.isActive;
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between p-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100">
            <KeyRound className="h-4 w-4 text-slate-600" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <div className="text-sm font-medium text-slate-900">{meta.label}</div>
              {meta.requiresBilling && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                  kostenpflichtig
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500">
              {isActive ? (
                credential?.lastTestResult === "error" ? (
                  <span className="text-red-600">
                    Letzter Test fehlgeschlagen
                    {credential.lastTestError ? `: ${credential.lastTestError}` : ""}
                  </span>
                ) : (
                  <span className="text-emerald-600">Eingetragen</span>
                )
              ) : (
                "Noch nicht eingetragen"
              )}
              {credential?.projectId && (
                <span className="ml-2 text-slate-400">· Projekt: {credential.projectId}</span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {!isActive && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setGuideOpen((v) => !v)}
              className="text-slate-500 hover:text-slate-700 gap-1"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span className="text-xs">Anleitung</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${guideOpen ? "rotate-180" : ""}`}
              />
            </Button>
          )}
          {isActive ? (
            <>
              <Button variant="ghost" size="sm" onClick={onEdit}>
                <Pencil className="mr-1 h-3 w-3" />
                Ersetzen
              </Button>
              <Button variant="ghost" size="sm" onClick={onRemove} className="text-red-600 hover:text-red-700">
                <Trash2 className="h-3 w-3" />
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={onAdd}>
              Eintragen
            </Button>
          )}
        </div>
      </div>
      {guideOpen && !isActive && (
        <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
          <ol className="space-y-2 text-[13px] text-slate-700">
            {meta.setupSteps.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">
                  {i + 1}
                </span>
                <span className="flex-1 leading-snug">
                  {step.text}
                  {step.link && (
                    <>
                      {" "}
                      <a
                        href={step.link.href}
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-indigo-600 hover:underline"
                      >
                        {step.link.label} ↗
                      </a>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

// re-export for parent usage
export { AiProvider };
