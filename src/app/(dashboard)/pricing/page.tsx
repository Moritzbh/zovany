"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Loader2,
  Check,
  Crown,
  Zap,
  Rocket,
  Building2,
  CreditCard,
  ArrowRight,
  Sparkles,
  Plus,
  BadgePercent,
  Star,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

interface SubscriptionStatus {
  plan: string;
  planName: string;
  priceEur: number;
  balanceCents: number;
  monthlyCredits: number;
  creditsUsed: number;
  creditsResetAt: string | null;
  nextResetAt: string | null;
  hasStripeCustomer: boolean;
  hasSubscription: boolean;
  features: string[];
  /** shopify: Agentur kam über die Shopify-App und zahlt über Shopify Billing (App-Store-Regel 1.2.1), Preise in USD */
  abrechnung?: "stripe" | "shopify";
  shopifyShop?: string | null;
  shopifyAboAktiv?: boolean;
}

const PLANS = [
  {
    id: "STARTER",
    name: "Starter",
    description: "Freelancer & Solo-Agenturen",
    credits: 1000,
    price: 12,
    regularPrice: 29,
    icon: Zap,
    color: "indigo",
    popular: false,
    features: [
      "1.000 KI-Credits / Monat",
      "Bis zu 3 Kunden",
      "Markenanalyse & Styleguide",
      "Strategieerstellung",
      "Creative-Generierung",
    ],
  },
  {
    id: "GROWTH",
    name: "Growth",
    description: "Agenturen mit 2-10 Mitarbeitern",
    credits: 5000,
    price: 54,
    regularPrice: 99,
    icon: Rocket,
    color: "violet",
    popular: true,
    features: [
      "5.000 KI-Credits / Monat",
      "Bis zu 10 Kunden",
      "Alles aus Starter",
      "Brain-Automatisierung",
      "Wöchentliche Insights",
      ...(CLIENT_PORTAL_ENABLED ? ["Whitelabel-Portal"] : []),
    ],
  },
  {
    id: "PROFESSIONAL",
    name: "Professional",
    description: "Wachsende Agenturen",
    credits: 15000,
    price: 159,
    regularPrice: 249,
    icon: Crown,
    color: "amber",
    popular: false,
    features: [
      "15.000 KI-Credits / Monat",
      "Bis zu 25 Kunden",
      "Alles aus Growth",
      "A/B-Testing",
      "Erweiterte Auswertungen",
      "Prioritäts-Support",
    ],
  },
  {
    id: "AGENCY",
    name: "Agency",
    description: "Große Agenturen & Networks",
    credits: 50000,
    price: 499,
    regularPrice: 899,
    icon: Building2,
    color: "slate",
    popular: false,
    features: [
      "50.000 KI-Credits / Monat",
      "Unbegrenzte Kunden",
      "Alles aus Professional",
      "Dedizierter Account Manager",
      "Custom Onboarding",
      "API-Zugang",
    ],
  },
];

const TOPUP_PACKAGES = [
  { id: "small", credits: 500, price: 7, label: "Small", discount: 0, bestValue: false },
  { id: "medium", credits: 1000, price: 14, label: "Medium", discount: 0, bestValue: false },
  { id: "large", credits: 2500, price: 32, label: "Large", discount: 0, bestValue: true },
  { id: "xl", credits: 5000, price: 59, label: "XL", discount: 0, bestValue: false },
];

const colorMap: Record<string, { bg: string; border: string; icon: string; badge: string; button: string }> = {
  indigo: {
    bg: "bg-indigo-50/50",
    border: "border-indigo-200",
    icon: "text-indigo-600",
    badge: "bg-indigo-100 text-indigo-700",
    button: "bg-indigo-600 hover:bg-indigo-700 text-white",
  },
  violet: {
    bg: "bg-violet-50/50",
    border: "border-violet-200",
    icon: "text-violet-600",
    badge: "bg-violet-100 text-violet-700",
    button: "bg-violet-600 hover:bg-violet-700 text-white",
  },
  amber: {
    bg: "bg-amber-50/50",
    border: "border-amber-200",
    icon: "text-amber-600",
    badge: "bg-amber-100 text-amber-700",
    button: "bg-amber-600 hover:bg-amber-700 text-white",
  },
  slate: {
    bg: "bg-slate-50/50",
    border: "border-slate-200",
    icon: "text-slate-600",
    badge: "bg-slate-100 text-slate-700",
    button: "bg-slate-800 hover:bg-slate-900 text-white",
  },
};

export default function PricingPage() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const viaShopify = status?.abrechnung === "shopify";
  const [loading, setLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState<string | null>(null);
  const [topupLoading, setTopupLoading] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [customAmount, setCustomAmount] = useState<string>("");
  const [customTopupLoading, setCustomTopupLoading] = useState(false);

  useEffect(() => {
    if (searchParams.get("success") === "true") {
      toast.success("Abo erfolgreich aktiviert!");
    } else if (searchParams.get("topup_success") === "true") {
      toast.success("Credits erfolgreich aufgestockt!");
    } else if (searchParams.get("canceled") === "true") {
      toast.info("Checkout abgebrochen");
    } else if (searchParams.get("shopify") === "ok") {
      toast.success("Paket über Shopify aktiviert");
    } else if (searchParams.get("shopify") === "abgebrochen") {
      toast.info("Paket in Shopify nicht bestätigt");
    } else if (searchParams.get("shopify") === "fehler") {
      toast.error("Der Stand bei Shopify ließ sich nicht abrufen. Bitte die Seite neu laden.");
    }
  }, [searchParams]);

  useEffect(() => {
    fetch("/api/stripe/status")
      .then((res) => res.json())
      .then((data) => {
        if (!data.error) setStatus(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleSubscribe(planId: string) {
    setCheckoutLoading(planId);
    try {
      const res = await fetch(viaShopify ? "/api/shopify/abrechnung/abo" : "/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.error || "Fehler beim Starten des Checkouts");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setCheckoutLoading(null);
    }
  }

  async function handleTopUp(packageId: string) {
    setTopupLoading(packageId);
    try {
      const res = await fetch(viaShopify ? "/api/shopify/abrechnung/guthaben" : "/api/stripe/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId }),
      });
      const data = await res.json();
      if (viaShopify && res.ok) {
        toast.success(`${Number(data.credits).toLocaleString("de-DE")} Credits über Shopify gebucht`);
        setStatus((s) => (s ? { ...s, balanceCents: data.balanceCents } : s));
      } else if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.error || "Fehler beim Starten des Checkouts");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setTopupLoading(null);
    }
  }

  async function handleCustomTopUp() {
    const amount = Number(customAmount);
    if (!Number.isFinite(amount) || amount < 5 || amount > 1000) {
      toast.error(`Bitte gib einen Betrag zwischen 5 ${waehrung} und 1.000 ${waehrung} ein.`);
      return;
    }
    setCustomTopupLoading(true);
    try {
      const res = await fetch(viaShopify ? "/api/shopify/abrechnung/guthaben" : "/api/stripe/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customAmount: Math.floor(amount) }),
      });
      const data = await res.json();
      if (viaShopify && res.ok) {
        toast.success(`${Number(data.credits).toLocaleString("de-DE")} Credits über Shopify gebucht`);
        setStatus((s) => (s ? { ...s, balanceCents: data.balanceCents } : s));
        setCustomAmount("");
      } else if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.error || "Fehler beim Starten des Checkouts");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setCustomTopupLoading(false);
    }
  }

  async function handleManageSubscription() {
    if (viaShopify) {
      // Abos von Apps verwaltet der Händler im Shopify-Admin (Einstellungen › Abrechnung)
      const handle = (status?.shopifyShop ?? "").replace(/\.myshopify\.com$/, "");
      window.open(handle ? `https://admin.shopify.com/store/${handle}/settings/billing/subscriptions` : "https://admin.shopify.com", "_blank", "noopener");
      return;
    }
    setPortalLoading(true);
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST" });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        toast.error(data.error || "Fehler beim Öffnen des Portals");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setPortalLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-8 animate-app-fade-in">
        <div>
          <div className="h-7 w-40 rounded-md bg-slate-100 animate-skeleton-pulse" />
          <div className="mt-2 h-4 w-64 rounded-md bg-slate-50 animate-skeleton-pulse" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-slate-100 bg-white p-6 h-80 animate-skeleton-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const currentPlan = status?.plan || "FREE";
  const waehrung = viaShopify ? "$" : "€";
  const hasActiveSub = currentPlan !== "FREE";

  return (
    <div className="space-y-8 animate-app-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-slate-900">
          Preise & Abonnement
        </h1>
        <p className="mt-1.5 text-[14px] text-slate-500">
          Wähle den passenden Plan für deine Agentur
        </p>
      </div>

      {/* Current Plan Status */}
      {status && currentPlan !== "FREE" && (
        <div className="rounded-xl border border-slate-100 bg-white">
          <div className="flex items-center justify-between px-6 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
                <CreditCard className="h-4 w-4 text-indigo-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">
                  Aktueller Plan: {status.planName}
                </h2>
                <p className="text-[12px] text-slate-500">
                  {status.balanceCents.toLocaleString("de-DE")} von {status.monthlyCredits.toLocaleString("de-DE")} Credits übrig
                  {status.nextResetAt && (
                    <> — Nächstes Reset: {new Date(status.nextResetAt).toLocaleDateString("de-DE")}</>
                  )}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {/* Credit usage bar */}
              <div className="hidden sm:block w-32">
                <div className="h-2 rounded-full bg-slate-100">
                  <div
                    className="h-2 rounded-full bg-indigo-500 transition-all"
                    style={{
                      width: `${Math.min(100, status.monthlyCredits > 0 ? ((status.monthlyCredits - status.balanceCents) / status.monthlyCredits) * 100 : 0)}%`,
                    }}
                  />
                </div>
              </div>
              {(status.hasSubscription || (viaShopify && status.shopifyAboAktiv)) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-xl text-[12px]"
                  onClick={handleManageSubscription}
                  disabled={portalLoading}
                >
                  {portalLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    "Abo verwalten"
                  )}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Plan Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PLANS.map((plan) => {
          const colors = colorMap[plan.color];
          const isCurrent = currentPlan === plan.id;
          const isDowngrade =
            PLANS.findIndex((p) => p.id === currentPlan) >
            PLANS.findIndex((p) => p.id === plan.id);

          return (
            <div
              key={plan.id}
              className={cn(
                "relative rounded-xl border bg-white transition-all",
                plan.popular
                  ? `${colors.border} ring-1 ring-violet-200/50`
                  : "border-slate-100",
                isCurrent && "ring-2 ring-indigo-500/20 border-indigo-200",
              )}
            >
              {/* Popular badge */}
              {plan.popular && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-600 px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
                    <Sparkles className="h-3 w-3" />
                    Beliebteste Wahl
                  </span>
                </div>
              )}

              <div className="p-6">
                {/* Plan header */}
                <div className="flex items-center gap-3 mb-4">
                  <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", colors.bg)}>
                    <plan.icon className={cn("h-5 w-5", colors.icon)} />
                  </div>
                  <div>
                    <h3 className="text-[16px] font-bold text-slate-900">{plan.name}</h3>
                    <p className="text-[12px] text-slate-500">
                      {plan.description}
                    </p>
                  </div>
                  {isCurrent && (
                    <span className={cn("ml-auto text-[11px] font-semibold rounded-full px-2.5 py-0.5", colors.badge)}>
                      Aktuell
                    </span>
                  )}
                </div>

                {/* Price */}
                <div className="mb-5">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="inline-flex items-center rounded-md bg-orange-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-700">
                      Demo
                    </span>
                    <span className="text-[13px] text-slate-400 line-through">
                      {waehrung}{plan.regularPrice}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-[32px] font-bold tracking-tight text-slate-900">
                      {waehrung}{plan.price}
                    </span>
                    <span className="text-[14px] text-slate-400">/ Monat</span>
                  </div>
                  <p className="text-[12px] text-slate-400 mt-0.5">
                    {plan.credits.toLocaleString("de-DE")} Credits / Monat — nur KI-Kosten + Puffer
                  </p>
                </div>

                {/* Features */}
                <ul className="space-y-2.5 mb-6">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check className={cn("h-4 w-4 mt-0.5 shrink-0", colors.icon)} />
                      <span className="text-[13px] text-slate-600">{feature}</span>
                    </li>
                  ))}
                </ul>

                {/* CTA */}
                {isCurrent ? (
                  <Button
                    className="w-full rounded-xl h-10 text-[13px] font-medium"
                    variant="outline"
                    disabled
                  >
                    Aktueller Plan
                  </Button>
                ) : isDowngrade ? (
                  <Button
                    className="w-full rounded-xl h-10 text-[13px] font-medium"
                    variant="outline"
                    onClick={handleManageSubscription}
                    disabled={portalLoading}
                  >
                    {portalLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      "Downgrade über Portal"
                    )}
                  </Button>
                ) : (
                  <Button
                    className={cn(
                      "w-full rounded-xl h-10 text-[13px] font-medium transition-colors",
                      colors.button,
                    )}
                    onClick={() => handleSubscribe(plan.id)}
                    disabled={checkoutLoading === plan.id}
                  >
                    {checkoutLoading === plan.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <>
                        {currentPlan === "FREE" ? "Jetzt starten" : "Upgrade"}
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Demo info */}
      <div className="rounded-xl bg-orange-50 border border-orange-100 p-5 text-center">
        <div className="flex items-center justify-center gap-2 mb-2">
          <span className="inline-flex items-center rounded-md bg-orange-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-orange-700">
            Demo-Phase
          </span>
        </div>
        <p className="text-[13px] text-slate-600">
          Du zahlst aktuell nur die echten KI-Kosten + einen kleinen Puffer. Die Software selbst ist in der Demo-Phase <strong>kostenlos</strong>.
          <br />
          1 Credit = 1 Cent KI-Kosten. Abo-Credits werden monatlich zurückgesetzt.{" "}
          {viaShopify ? "Abgerechnet über deine Shopify-Rechnung in USD, Steuern nach Shopify. Jederzeit kündbar im Shopify-Admin." : "Alle Preise zzgl. MwSt. Jederzeit kündbar."}
        </p>
      </div>

      {/* Top-Up Section */}
      <div>
        <div className="mb-4">
          <h2 className="text-[20px] font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Plus className="h-5 w-5 text-indigo-600" />
            Credits aufstocken
          </h2>
          <p className="mt-1 text-[14px] text-slate-500">
            Einmalige Credit-Pakete — werden zu deinem bestehenden Credit-Konto hinzugefügt und verfallen nicht am Monatsende.
          </p>
        </div>

        {!hasActiveSub && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 mb-4">
            <p className="text-[13px] text-amber-700">
              Ein aktives Abo ist erforderlich, um zusätzliche Credits zu kaufen. Wähle zuerst einen Plan oben.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {TOPUP_PACKAGES.map((pkg) => (
            <div
              key={pkg.id}
              className={cn(
                "relative rounded-xl border bg-white p-5 transition-all",
                pkg.bestValue
                  ? "border-indigo-200 ring-1 ring-indigo-200/50"
                  : "border-slate-100",
              )}
            >
              {/* Best value badge */}
              {pkg.bestValue && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white shadow-sm">
                    <Star className="h-3 w-3" />
                    Bestes Angebot
                  </span>
                </div>
              )}

              <div className="text-center">
                <h3 className="text-[15px] font-bold text-slate-900">{pkg.label}</h3>
                <p className="text-[24px] font-bold tracking-tight text-slate-900 mt-2">
                  {waehrung}{pkg.price}
                </p>
                <p className="text-[12px] text-slate-500 mt-0.5">
                  {pkg.credits.toLocaleString("de-DE")} Credits
                </p>

                {pkg.discount > 0 && (
                  <span className="inline-flex items-center gap-1 mt-2 rounded-full bg-green-50 px-2.5 py-0.5 text-[11px] font-semibold text-green-700">
                    <BadgePercent className="h-3 w-3" />
                    {pkg.discount}% Rabatt
                  </span>
                )}

                <Button
                  className={cn(
                    "w-full rounded-xl h-9 text-[12px] font-medium mt-4 transition-colors",
                    pkg.bestValue
                      ? "bg-indigo-600 hover:bg-indigo-700 text-white"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-700",
                  )}
                  onClick={() => handleTopUp(pkg.id)}
                  disabled={!hasActiveSub || topupLoading === pkg.id}
                >
                  {topupLoading === pkg.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    "Jetzt kaufen"
                  )}
                </Button>
              </div>
            </div>
          ))}
        </div>

        {/* Custom Amount Section */}
        <div className="rounded-xl border border-slate-100 bg-white p-6 mt-4">
          <h3 className="text-[15px] font-bold text-slate-900 mb-1">
            Eigener Betrag
          </h3>
          <p className="text-[12px] text-slate-500 mb-4">
            Lade einen individuellen Betrag zwischen 5 {waehrung} und 1.000 {waehrung} auf, gleicher Kurs wie die Credit-Pakete.
          </p>
          <div className="flex flex-col sm:flex-row items-start sm:items-end gap-4">
            <div className="w-full sm:w-48">
              <label htmlFor="custom-amount" className="block text-[12px] font-medium text-slate-600 mb-1.5">
                Betrag in EUR
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[13px] text-slate-400">{waehrung}</span>
                <Input
                  id="custom-amount"
                  type="number"
                  min={5}
                  max={1000}
                  step={1}
                  placeholder="20"
                  value={customAmount}
                  onChange={(e) => setCustomAmount(e.target.value)}
                  className="pl-7 rounded-xl h-10 text-[14px]"
                  disabled={!hasActiveSub}
                />
              </div>
            </div>
            <div className="flex items-center gap-4">
              {customAmount && Number(customAmount) >= 5 && Number(customAmount) <= 1000 && (
                <p className="text-[13px] text-slate-600">
                  <span className="font-semibold text-slate-900">
                    {waehrung}{Math.floor(Number(customAmount))}
                  </span>
                  {" = "}
                  <span className="font-semibold text-indigo-600">
                    {Math.floor(Math.floor(Number(customAmount)) * 71.4).toLocaleString("de-DE")} Credits
                  </span>
                </p>
              )}
              <Button
                className="rounded-xl h-10 px-6 text-[13px] font-medium bg-indigo-600 hover:bg-indigo-700 text-white transition-colors"
                onClick={handleCustomTopUp}
                disabled={!hasActiveSub || customTopupLoading || !customAmount || Number(customAmount) < 5 || Number(customAmount) > 1000}
              >
                {customTopupLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  "Aufladen"
                )}
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 mt-4 text-center">
          <p className="text-[12px] text-slate-400">
            Top-Up Credits kosten 1:1 (1 Credit = 1 Cent = echte KI-Kosten). Sie werden sofort zu deinem Credit-Konto hinzugefügt,
            verfallen nicht am Monatsende und werden erst nach deinen Abo-Credits verbraucht.
          </p>
        </div>
      </div>
    </div>
  );
}
