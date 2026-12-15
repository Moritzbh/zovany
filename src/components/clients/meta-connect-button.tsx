"use client";

import React, { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, Unplug, RefreshCw, AlertTriangle, CheckCircle2, ShieldCheck, ShieldX, Info, Eye, PenLine, Lock } from "lucide-react";
import { toast } from "sonner";
import { MetaAccountSelector } from "./meta-account-selector";

interface MetaConnectionStatus {
  connected: boolean;
  source: "oauth" | "legacy" | null;
  status: string | null;
  message: string | null;
  adAccountId: string | null;
  pageId: string | null;
  tokenExpiresAt: string | null;
  connectedAt: string | null;
  scopes: string | null;
  daysUntilExpiry: number | null;
  tokenHealth: string;
  tokenHealthMessage: string;
  permissions?: {
    canReadAds: boolean;
    canManageAds: boolean;
    grantedScopes: string[];
  };
}

interface DataImpact {
  performanceRecords: number;
  campaigns: number;
  brainCycleLogs: number;
  brainLearningsPreserved: boolean;
}

interface MetaConnectButtonProps {
  clientId: string;
  onConnectionChange?: () => void;
}

export function MetaConnectButton({ clientId, onConnectionChange }: MetaConnectButtonProps) {
  const [status, setStatus] = useState<MetaConnectionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [showAccountSelector, setShowAccountSelector] = useState(false);
  const [showConnectInfo, setShowConnectInfo] = useState(false);
  const [showDisconnectDialog, setShowDisconnectDialog] = useState(false);
  const [dataImpact, setDataImpact] = useState<DataImpact | null>(null);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [loadingImpact, setLoadingImpact] = useState(false);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/clients/${clientId}/meta`);
      if (res.ok) {
        const data = await res.json();
        setStatus(data);

        const params = new URLSearchParams(window.location.search);
        const metaParam = params.get("meta");
        if (metaParam === "select_accounts") {
          setShowAccountSelector(true);
          const url = new URL(window.location.href);
          url.searchParams.delete("meta");
          window.history.replaceState({}, "", url.toString());
        } else if (metaParam === "error") {
          const reason = params.get("reason") || "unknown";
          toast.error(getOAuthErrorMessage(reason));
          const url = new URL(window.location.href);
          url.searchParams.delete("meta");
          url.searchParams.delete("reason");
          window.history.replaceState({}, "", url.toString());
        }
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("meta") === "reconnected") {
      toast.info("Willkommen zurück! Deine vorherigen Meta-Daten wurden gelöscht. Die KI wird neue Daten sammeln und daraus lernen.", { duration: 8000 });
      const url = new URL(window.location.href);
      url.searchParams.delete("meta");
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  async function handleConnect() {
    setConnecting(true);
    try {
      const res = await fetch(`/api/meta/oauth/authorize?clientId=${clientId}`);
      if (!res.ok) { const data = await res.json(); throw new Error(data.error || "Fehler beim Verbinden"); }
      const { url } = await res.json();
      window.location.href = url;
    } catch (err) {
      toast.error((err as Error).message);
      setConnecting(false);
    }
  }

  async function handleDisconnectRequest() {
    setLoadingImpact(true);
    setShowDisconnectDialog(true);
    try {
      const res = await fetch(`/api/meta/oauth/disconnect?clientId=${clientId}`);
      if (res.ok) { const data = await res.json(); setDataImpact(data.impact); }
    } catch { /* show dialog anyway */ } finally { setLoadingImpact(false); }
  }

  async function handleDisconnectConfirm() {
    setDisconnecting(true);
    try {
      const res = await fetch("/api/meta/oauth/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, confirmDataDeletion: true }),
      });
      if (!res.ok) throw new Error();
      toast.success("Meta-Verbindung getrennt. Gecachte Meta-Daten wurden gelöscht.");
      setShowDisconnectDialog(false);
      setConfirmChecked(false);
      setDataImpact(null);
      await fetchStatus();
      onConnectionChange?.();
    } catch {
      toast.error("Fehler beim Trennen der Meta-Verbindung");
    } finally { setDisconnecting(false); }
  }

  function handleAccountSelected() {
    setShowAccountSelector(false);
    fetchStatus();
    onConnectionChange?.();
    toast.success("Meta Ad Account verbunden");
  }

  if (loading) {
    return (<div className="flex items-center gap-2 py-4 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" />Laden…</div>);
  }

  if (!status) {
    return (
      <>
        <Button onClick={() => setShowConnectInfo(true)} disabled={connecting} className="gap-2 rounded-xl h-11 bg-blue-600 hover:bg-blue-700">{connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <MetaIcon />}Mit Meta verbinden</Button>
        {showConnectInfo && <MetaConnectInfoDialog onConfirm={() => { setShowConnectInfo(false); handleConnect(); }} onClose={() => setShowConnectInfo(false)} connecting={connecting} />}
      </>
    );
  }

  const currentStatus = status.status || "disconnected";
  const isConnected = currentStatus === "connected" || currentStatus === "legacy";
  const isPending = currentStatus === "pending";
  const isExpiring = currentStatus === "expiring_soon";
  const isExpired = currentStatus === "expired";
  const isReconnectRequired = currentStatus === "reconnect_required" || currentStatus === "error";
  const isLegacy = currentStatus === "legacy";
  const isDisconnected = !isConnected && !isPending && !isExpiring && !isExpired && !isReconnectRequired;

  const canRead = status.permissions?.canReadAds ?? false;
  const canManage = status.permissions?.canManageAds ?? false;

  return (
    <>
      <div className="mt-6 space-y-4">
        {isConnected && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              <span className="text-sm font-medium text-slate-700">Verbunden</span>
              {status.adAccountId && (<Badge variant="secondary" className="text-[10px] bg-slate-100 text-slate-600">{status.adAccountId}</Badge>)}
              {isLegacy && (<Badge variant="secondary" className="text-[10px] bg-amber-50 text-amber-700">Legacy</Badge>)}
            </div>

            {/* Permission Badges */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                {canRead ? <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> : <ShieldX className="h-3.5 w-3.5 text-slate-300" />}
                <span className={`text-xs ${canRead ? "text-emerald-600" : "text-slate-400"}`}>Leserechte</span>
              </div>
              <span className="text-slate-200">|</span>
              <div className="flex items-center gap-1">
                {canManage ? <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> : <ShieldX className="h-3.5 w-3.5 text-slate-300" />}
                <span className={`text-xs ${canManage ? "text-emerald-600" : "text-slate-400"}`}>Schreibrechte</span>
              </div>
            </div>

            {canRead && !canManage && (
              <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
                <Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
                <span>Schreibrechte (ads_management) werden nach Meta App Review freigeschaltet. Kampagnen können als Entwurf geplant werden.</span>
              </div>
            )}

            {status.tokenExpiresAt && (
              <p className="text-xs text-slate-400">
                Token gültig bis {new Date(status.tokenExpiresAt).toLocaleDateString("de-DE")}
                {status.daysUntilExpiry != null && ` (${status.daysUntilExpiry} Tage)`}
              </p>
            )}

            {isLegacy && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                Manuelle Token-Verbindung. Empfehlung: Über OAuth neu verbinden.
              </div>
            )}

            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={handleConnect} disabled={connecting} className="gap-1.5 text-xs">
                {connecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                {isLegacy ? "Über OAuth verbinden" : "Erneut verbinden"}
              </Button>
              <Button variant="outline" size="sm" onClick={handleDisconnectRequest} disabled={disconnecting} className="gap-1.5 text-xs text-red-600 hover:text-red-700 hover:bg-red-50">
                {disconnecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Unplug className="h-3 w-3" />}
                Trennen
              </Button>
            </div>
          </div>
        )}

        {isExpiring && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <span className="text-sm font-medium text-amber-700">Token läuft in {status.daysUntilExpiry} Tag{status.daysUntilExpiry === 1 ? "" : "en"} ab</span>
              {status.adAccountId && (<Badge variant="secondary" className="text-[10px] bg-slate-100 text-slate-600">{status.adAccountId}</Badge>)}
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-700"><AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />{status.message}</div>
            <Button onClick={handleConnect} disabled={connecting} className="gap-2 rounded-xl h-11 bg-amber-600 hover:bg-amber-700">
              {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Jetzt erneuern
            </Button>
          </div>
        )}

        {isPending && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-lg bg-blue-50 p-3 text-xs text-blue-700"><AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />Meta verbunden — bitte wähle einen Ad Account aus.</div>
            <Button onClick={() => setShowAccountSelector(true)} className="gap-2 rounded-xl h-11 bg-blue-600 hover:bg-blue-700">Ad Account auswählen</Button>
          </div>
        )}

        {(isExpired || isReconnectRequired) && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-lg bg-red-50 p-3 text-xs text-red-700"><AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />{status.message}</div>
            <Button onClick={() => setShowConnectInfo(true)} disabled={connecting} className="gap-2 rounded-xl h-11 bg-blue-600 hover:bg-blue-700">
              {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <MetaIcon />}Erneut mit Meta verbinden
            </Button>
          </div>
        )}

        {isDisconnected && (
          <Button onClick={() => setShowConnectInfo(true)} disabled={connecting} className="gap-2 rounded-xl h-11 bg-blue-600 hover:bg-blue-700">
            {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <MetaIcon />}Mit Meta verbinden
          </Button>
        )}
      </div>

      {/* Disconnect Confirmation Dialog */}
      {showDisconnectDialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          onClick={() => { setShowDisconnectDialog(false); setConfirmChecked(false); setDataImpact(null); }}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => { setShowDisconnectDialog(false); setConfirmChecked(false); setDataImpact(null); }}
              aria-label="Schließen"
              className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <span className="text-xl leading-none">×</span>
            </button>
            <h3 className="text-lg font-semibold text-slate-900 pr-8">Meta-Verbindung trennen</h3>
            <p className="mt-2 text-sm text-slate-600">Beim Trennen werden alle gecachten Meta-Daten gelöscht:</p>

            {loadingImpact ? (
              <div className="mt-3 flex items-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" />Lade Daten-Übersicht…</div>
            ) : dataImpact ? (
              <div className="mt-3 space-y-1.5 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                <p>{dataImpact.performanceRecords} Performance-Datenpunkte werden gelöscht</p>
                <p>{dataImpact.campaigns} Kampagnen verlieren die Meta-Verknüpfung</p>
                <p>{dataImpact.brainCycleLogs} Brain-Zyklen werden gelöscht</p>
              </div>
            ) : null}

            <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
              <p>KI-Learnings des Client Brains bleiben erhalten.</p>
              <p className="mt-1 text-xs text-emerald-600">Neue Empfehlungen basieren jedoch auf weniger Daten, bis neue Performance-Daten gesammelt werden.</p>
            </div>

            <label className="mt-4 flex items-start gap-2 cursor-pointer">
              <input type="checkbox" checked={confirmChecked} onChange={(e) => setConfirmChecked(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-red-600" />
              <span className="text-xs text-slate-600">Ich verstehe, dass die Meta-Daten gelöscht werden und dies die KI-Qualität vorübergehend beeinträchtigt.</span>
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => { setShowDisconnectDialog(false); setConfirmChecked(false); setDataImpact(null); }}>Abbrechen</Button>
              <Button variant="destructive" size="sm" onClick={handleDisconnectConfirm} disabled={!confirmChecked || disconnecting} className="gap-1.5">
                {disconnecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Unplug className="h-3 w-3" />}Verbindung trennen
              </Button>
            </div>
          </div>
        </div>
      )}

      {showConnectInfo && <MetaConnectInfoDialog onConfirm={() => { setShowConnectInfo(false); handleConnect(); }} onClose={() => setShowConnectInfo(false)} connecting={connecting} />}

      {showAccountSelector && (<MetaAccountSelector clientId={clientId} onSelect={handleAccountSelected} onClose={() => setShowAccountSelector(false)} />)}
    </>
  );
}

function MetaConnectInfoDialog({ onConfirm, onClose, connecting }: { onConfirm: () => void; onClose: () => void; connecting: boolean }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  // Render at document.body via portal so the dialog escapes any
  // ancestor stacking context / overflow:hidden / transformed parents.
  // Lock body scroll while open so the page underneath doesn't pull
  // through z-index gaps.
  const node = (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Schließen"
          className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
        >
          <span className="text-xl leading-none">×</span>
        </button>

        <div className="flex-shrink-0 px-6 pb-3 pt-6 pr-12">
          <h3 className="text-lg font-semibold text-slate-900">Mit Meta verbinden</h3>
          <p className="mt-2 text-sm text-slate-600">
            Um Werbekampagnen für diesen Kunden zu verwalten, verbinden wir deinen Meta-Account über den offiziellen Facebook Login.
          </p>
        </div>

        {/* min-h-0 fixes the flexbox-overflow gotcha — without it, the
            flex item refuses to shrink below intrinsic content size and
            overflow-y-auto never engages, pushing footer below viewport. */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6">
          <div className="space-y-3 py-1">
            <h4 className="text-xs font-medium uppercase tracking-wider text-slate-400">Angeforderte Berechtigungen</h4>

            <div className="flex items-start gap-3 rounded-lg bg-slate-50 p-3">
              <Eye className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-700">Leserechte (ads_read)</p>
                <p className="text-xs text-slate-500">Kampagnen, Anzeigen und Performance-Daten auslesen</p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg bg-slate-50 p-3">
              <PenLine className="h-4 w-4 text-blue-500 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-slate-700">Schreibrechte (ads_management)</p>
                <p className="text-xs text-slate-500">Kampagnen erstellen, Creatives hochladen, Anzeigen verwalten</p>
              </div>
            </div>

            <div className="flex items-start gap-3 rounded-lg bg-emerald-50 p-3">
              <Lock className="h-4 w-4 text-emerald-500 mt-0.5 flex-shrink-0" />
              <div>
                <p className="text-sm font-medium text-emerald-700">Datensicherheit</p>
                <p className="text-xs text-emerald-600">Tokens werden AES-256-verschlüsselt gespeichert und niemals im Browser abgelegt. Du kannst die Verbindung jederzeit trennen.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex-shrink-0 flex justify-end gap-2 border-t border-slate-100 bg-white px-6 py-4 rounded-b-2xl">
          <Button variant="outline" size="sm" onClick={onClose}>Abbrechen</Button>
          <Button size="sm" onClick={onConfirm} disabled={connecting} className="gap-1.5 bg-blue-600 hover:bg-blue-700">
            {connecting ? <Loader2 className="h-3 w-3 animate-spin" /> : <MetaIcon />}
            Weiter mit Facebook
          </Button>
        </div>
      </div>
    </div>
  );
  return createPortal(node, document.body);
}

function getOAuthErrorMessage(reason: string): string {
  const errorMap: Record<string, string> = {
    "user_denied": "Du hast die Meta-Berechtigung abgelehnt. Bitte versuche es erneut und erteile die Berechtigungen.",
    "access_denied": "Zugriff verweigert. Bitte prüfe, ob du Admin-Rechte für den Meta-Account hast.",
    "missing_params": "Fehlende Parameter bei der Rückleitung von Meta. Bitte versuche es erneut.",
    "invalid_state": "Die Sicherheitsvalidierung ist fehlgeschlagen. Bitte starte die Verbindung erneut.",
    "expired_state": "Der Verbindungslink ist abgelaufen (max. 10 Minuten). Bitte starte die Verbindung erneut.",
    "code_exchange_failed": "Der Autorisierungscode konnte nicht eingelöst werden. Bitte versuche es erneut.",
    "token_exchange_failed": "Der Token-Austausch mit Meta ist fehlgeschlagen. Bitte versuche es in einigen Minuten erneut.",
    "token_validation_failed": "Der erhaltene Token ist ungültig. Bitte prüfe deine Meta-Berechtigungen und versuche es erneut.",
    "account_fetch_failed": "Ad Accounts konnten nicht geladen werden. Bitte prüfe deine Meta-Berechtigungen.",
    "storage_failed": "Die Verbindung konnte nicht gespeichert werden. Bitte versuche es erneut.",
    "timeout": "Die Verbindung zu Meta hat zu lange gedauert. Bitte versuche es erneut.",
    "unknown": "Ein unbekannter Fehler ist aufgetreten. Bitte versuche es erneut.",
  };
  return errorMap[reason] || `Meta-Verbindung fehlgeschlagen (${reason}). Bitte versuche es erneut.`;
}

function MetaIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02z" />
    </svg>
  );
}
