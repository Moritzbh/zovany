"use client";

import React, { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, X, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";

interface AdAccount {
  id: string;
  name: string;
  account_id: string;
  account_status: number;
  business_name?: string;
}

interface Page {
  id: string;
  name: string;
}

interface MetaAccountSelectorProps {
  clientId: string;
  onSelect: () => void;
  onClose: () => void;
}

const ACCOUNT_STATUS_LABELS: Record<number, { label: string; color: string }> = {
  1: { label: "Aktiv", color: "bg-emerald-50 text-emerald-700" },
  2: { label: "Deaktiviert", color: "bg-red-50 text-red-700" },
  3: { label: "Nicht beglichen", color: "bg-amber-50 text-amber-700" },
  7: { label: "Ausstehend", color: "bg-slate-100 text-slate-600" },
};

export function MetaAccountSelector({ clientId, onSelect, onClose }: MetaAccountSelectorProps) {
  const [accounts, setAccounts] = useState<AdAccount[]>([]);
  const [pages, setPages] = useState<Page[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function fetchAccounts() {
      try {
        const res = await fetch(`/api/meta/oauth/accounts?clientId=${clientId}`);
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || "Fehler beim Laden der Accounts");
        }
        const data = await res.json();
        setAccounts(data.accounts || []);
        setPages(data.pages || []);

        // Auto-select if only one account
        if (data.accounts?.length === 1) {
          setSelectedAccountId(data.accounts[0].id);
        }
      } catch (err) {
        toast.error((err as Error).message);
      } finally {
        setLoading(false);
      }
    }
    fetchAccounts();
  }, [clientId]);

  async function handleSave() {
    if (!selectedAccountId) {
      toast.error("Bitte wähle einen Ad Account aus");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/meta/oauth/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          adAccountId: selectedAccountId,
          pageId: selectedPageId || undefined,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Fehler beim Speichern");
      }

      onSelect();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const modalContent = (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50" style={{ pointerEvents: "auto" }} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="relative mx-4 w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">Ad Account auswählen</h3>
          <button onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100">
            <X className="h-5 w-5 text-slate-400" />
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-500">
          Wähle den Ad Account, der für diesen Kunden verwendet werden soll.
        </p>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin" />
            Lade verfügbare Accounts…
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Ad Accounts */}
            {accounts.length === 0 ? (
              <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-700">
                Keine Ad Accounts gefunden. Stelle sicher, dass dein Meta-Konto Zugriff auf mindestens einen Ad Account hat.
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                  Ad Account
                </label>
                <div className="max-h-60 space-y-1.5 overflow-y-auto">
                  {accounts.map((account) => {
                    const statusInfo = ACCOUNT_STATUS_LABELS[account.account_status] || {
                      label: `Status ${account.account_status}`,
                      color: "bg-slate-100 text-slate-600",
                    };
                    const isSelected = selectedAccountId === account.id;
                    const isActive = account.account_status === 1;

                    return (
                      <button
                        key={account.id}
                        onClick={() => isActive && setSelectedAccountId(account.id)}
                        disabled={!isActive}
                        className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                          isSelected
                            ? "border-blue-300 bg-blue-50"
                            : isActive
                              ? "border-slate-200 hover:border-blue-200 hover:bg-slate-50"
                              : "border-slate-100 bg-slate-50 opacity-50 cursor-not-allowed"
                        }`}
                      >
                        {isSelected && <CheckCircle2 className="h-4 w-4 text-blue-600 flex-shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-slate-900 truncate">
                              {account.name}
                            </span>
                            <Badge variant="secondary" className={`text-[9px] ${statusInfo.color}`}>
                              {statusInfo.label}
                            </Badge>
                          </div>
                          <span className="text-xs text-slate-400">
                            {account.id}
                            {account.business_name && ` · ${account.business_name}`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Pages */}
            {pages.length === 0 && accounts.length > 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <div className="font-medium mb-1">Keine Facebook Page gefunden</div>
                Häufigste Ursache: Im Meta-Login-Dialog wurde keine Page explizit angehakt. Trenne und verbinde Meta erneut, und wähle beim Schritt &quot;Auswählen, auf welche Seiten Zovany zugreifen soll&quot; die gewünschte Page aus. Falls deine Page nur im Business Manager existiert, verknüpfe sie zusätzlich mit dem Ad Account.
              </div>
            ) : pages.length > 0 && (
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-500 uppercase tracking-wider">
                  Facebook Page (optional)
                </label>
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  <button
                    onClick={() => setSelectedPageId(null)}
                    className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                      selectedPageId === null
                        ? "border-blue-300 bg-blue-50"
                        : "border-slate-200 hover:border-blue-200 hover:bg-slate-50"
                    }`}
                  >
                    <span className="text-sm text-slate-500">Keine Page auswählen</span>
                  </button>
                  {pages.map((page) => {
                    const isSelected = selectedPageId === page.id;
                    return (
                      <button
                        key={page.id}
                        onClick={() => setSelectedPageId(page.id)}
                        className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                          isSelected
                            ? "border-blue-300 bg-blue-50"
                            : "border-slate-200 hover:border-blue-200 hover:bg-slate-50"
                        }`}
                      >
                        {isSelected && <CheckCircle2 className="h-4 w-4 text-blue-600 flex-shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <span className="text-sm font-medium text-slate-900 truncate">{page.name}</span>
                          <span className="ml-2 text-xs text-slate-400">{page.id}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={onClose} className="rounded-xl">
                Abbrechen
              </Button>
              <Button
                onClick={handleSave}
                disabled={!selectedAccountId || saving}
                className="gap-2 rounded-xl bg-blue-600 hover:bg-blue-700"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Verbinden
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // Render via Portal to escape any parent overflow/z-index stacking contexts
  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
