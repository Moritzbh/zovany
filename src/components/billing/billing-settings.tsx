"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Wallet, CreditCard, ArrowDownCircle, ArrowUpCircle, RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Transaction {
  id: string;
  type: string;
  amountCents: number;
  balanceAfter: number;
  description: string;
  createdAt: string;
}

interface CreditPackage {
  id: string;
  amountCents: number;
  label: string;
  description: string;
}

interface BillingData {
  balanceCents: number;
  stripeConfigured: boolean;
  creditPackages: CreditPackage[];
  transactions: Transaction[];
}

export function BillingSettings() {
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState<string | null>(null);
  // Agenturen aus der Shopify-App kaufen Guthaben über Shopify (App-Store-Regel 1.2.1)
  const [viaShopify, setViaShopify] = useState(false);

  async function fetchData() {
    try {
      const res = await fetch("/api/billing/balance");
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      // silently fail
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchData();
    fetch("/api/stripe/status")
      .then((r) => r.json())
      .then((d: { abrechnung?: string }) => setViaShopify(d.abrechnung === "shopify"))
      .catch(() => {});
  }, []);

  async function handlePurchase(packageId: string) {
    setPurchasing(packageId);
    try {
      const res = await fetch(viaShopify ? "/api/shopify/abrechnung/guthaben" : "/api/stripe/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId }),
      });
      const result = await res.json();
      if (!res.ok) {
        toast.error(result.error || "Fehler beim Erstellen der Zahlungssitzung");
        return;
      }
      if (viaShopify) {
        toast.success("Credits über Shopify gebucht");
        void fetchData();
      } else if (result.url) {
        window.location.href = result.url;
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setPurchasing(null);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-100 bg-white p-6">
            <div className="h-5 w-24 rounded-md bg-slate-100 animate-skeleton-pulse" />
            <div className="mt-4 h-10 rounded-lg bg-slate-50 animate-skeleton-pulse" />
          </div>
        ))}
      </div>
    );
  }

  const balanceCents = data?.balanceCents ?? 0;
  const credits = balanceCents.toLocaleString("de-DE");
  const balanceColor =
    balanceCents > 500
      ? "text-emerald-600"
      : balanceCents >= 100
        ? "text-amber-600"
        : "text-red-600";

  return (
    <div className="space-y-6">
      {/* Balance Card */}
      <div className="rounded-xl border border-slate-100 bg-white">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
            <Wallet className="h-4 w-4 text-indigo-600" />
          </div>
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">Credits</h2>
            <p className="text-[12px] text-slate-500">Dein aktuelles Credit-Guthaben</p>
          </div>
        </div>
        <div className="p-6">
          <div className="flex items-baseline gap-1">
            <span className={cn("text-[36px] font-bold tracking-tight", balanceColor)}>
              {credits}
            </span>
            <span className="text-[14px] text-slate-400 ml-1">Credits</span>
          </div>
          <p className="mt-1 text-[12px] text-slate-500">
            Wird automatisch bei jeder KI-Nutzung abgebucht
          </p>
        </div>
      </div>

      {/* Credit Packages */}
      <div className="rounded-xl border border-slate-100 bg-white">
        <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50">
            <CreditCard className="h-4 w-4 text-violet-600" />
          </div>
          <div>
            <h2 className="text-[14px] font-semibold text-slate-900">Credits aufladen</h2>
            <p className="text-[12px] text-slate-500">Wähle ein Paket zum Aufladen</p>
          </div>
        </div>
        <div className="p-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(data?.creditPackages || []).map((pkg) => (
              <div
                key={pkg.id}
                className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 text-center hover:border-indigo-200 hover:bg-indigo-50/30 transition-all"
              >
                <p className="text-[22px] font-bold text-slate-900">{viaShopify ? pkg.label.replace("€", "$") : pkg.label}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">{pkg.description}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full rounded-xl text-[12px] font-medium hover:bg-indigo-600 hover:text-white hover:border-indigo-600 transition-colors"
                  disabled={purchasing === pkg.id}
                  onClick={() => handlePurchase(pkg.id)}
                >
                  {purchasing === pkg.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    "Aufladen"
                  )}
                </Button>
              </div>
            ))}
          </div>
          {!data?.stripeConfigured && (
            <p className="mt-3 text-[11px] text-slate-400 text-center">
              Zahlungssystem wird eingerichtet. Kontaktiere den Support für manuelle Aufladung.
            </p>
          )}
        </div>
      </div>

      {/* Transaction History */}
      <div className="rounded-xl border border-slate-100 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50">
              <RefreshCw className="h-4 w-4 text-emerald-600" />
            </div>
            <div>
              <h2 className="text-[14px] font-semibold text-slate-900">Transaktionsverlauf</h2>
              <p className="text-[12px] text-slate-500">Letzte 50 Buchungen</p>
            </div>
          </div>
        </div>
        {(data?.transactions || []).length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/50">
                  <th className="px-6 py-3 text-left text-[12px] font-medium text-slate-500">Datum</th>
                  <th className="px-6 py-3 text-left text-[12px] font-medium text-slate-500">Beschreibung</th>
                  <th className="px-6 py-3 text-right text-[12px] font-medium text-slate-500">Betrag</th>
                  <th className="px-6 py-3 text-right text-[12px] font-medium text-slate-500">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {(data?.transactions || []).map((tx) => (
                  <tr key={tx.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                    <td className="px-6 py-3 text-[12px] text-slate-500 whitespace-nowrap">
                      {new Date(tx.createdAt).toLocaleDateString("de-DE", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-6 py-3 text-[13px] text-slate-700">
                      <div className="flex items-center gap-2">
                        {tx.type === "TOPUP" ? (
                          <ArrowUpCircle className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                        ) : tx.type === "REFUND" ? (
                          <ArrowUpCircle className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                        ) : (
                          <ArrowDownCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />
                        )}
                        {tx.description}
                      </div>
                    </td>
                    <td className={cn(
                      "px-6 py-3 text-right text-[13px] font-medium whitespace-nowrap",
                      tx.amountCents >= 0 ? "text-emerald-600" : "text-red-500"
                    )}>
                      {tx.amountCents >= 0 ? "+" : ""}{tx.amountCents.toLocaleString("de-DE")}
                    </td>
                    <td className="px-6 py-3 text-right text-[12px] text-slate-500 whitespace-nowrap">
                      {tx.balanceAfter.toLocaleString("de-DE")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="flex items-center justify-center py-12 text-[13px] text-slate-400">
            Noch keine Transaktionen vorhanden
          </div>
        )}
      </div>
    </div>
  );
}
