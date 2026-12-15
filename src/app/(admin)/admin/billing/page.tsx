"use client";

import { useState, useEffect, useCallback } from "react";
import { PageHeader } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { DataTable, type Column } from "@/components/admin/data-table";
import {
  DollarSign,
  TrendingUp,
  CreditCard,
  Users,
  RefreshCw,
  ExternalLink,
  FileText,
} from "lucide-react";

// ── Types ──

interface BillingData {
  balance: { available: number; pending: number; currency: string };
  revenue: {
    thisMonth: number;
    lastMonth: number;
    allTime: number;
    mrr: number;
  };
  activeSubscriptionCount: number;
  subscriptionBreakdown: Record<string, number>;
  payments: Payment[];
  subscriptions: Subscription[];
  payouts: Payout[];
  invoices: Invoice[];
}

interface Payment {
  id: string;
  amount: number;
  currency: string;
  status: string;
  customerName: string;
  customerEmail: string | null;
  description: string | null;
  created: number;
}

interface Subscription {
  id: string;
  agencyName: string;
  plan: string;
  credits: number;
  status: string;
  currentPeriodEnd: number;
  amount: number;
  currency: string;
}

interface Payout {
  id: string;
  amount: number;
  currency: string;
  status: string;
  arrivalDate: number;
  created: number;
}

interface Invoice {
  id: string;
  number: string | null;
  amount: number;
  currency: string;
  status: string | null;
  customerName: string;
  created: number;
  invoicePdf: string | null;
  hostedInvoiceUrl: string | null;
}

// ── Helpers ──

function formatCents(cents: number, currency = "eur") {
  return (cents / 100).toLocaleString("de-DE", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: 2,
  });
}

function formatDate(unix: number) {
  return new Date(unix * 1000).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatDateTime(unix: number) {
  return new Date(unix * 1000).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ── Status Badges ──

const paymentStatusConfig: Record<string, { label: string; classes: string }> = {
  succeeded: {
    label: "Erfolgreich",
    classes: "bg-emerald-50 text-emerald-700",
  },
  pending: { label: "Ausstehend", classes: "bg-amber-50 text-amber-700" },
  failed: { label: "Fehlgeschlagen", classes: "bg-red-50 text-red-700" },
};

const payoutStatusConfig: Record<string, { label: string; classes: string }> = {
  paid: { label: "Ausgezahlt", classes: "bg-emerald-50 text-emerald-700" },
  pending: { label: "Ausstehend", classes: "bg-amber-50 text-amber-700" },
  in_transit: {
    label: "Unterwegs",
    classes: "bg-blue-50 text-blue-700",
  },
  canceled: { label: "Storniert", classes: "bg-red-50 text-red-700" },
  failed: { label: "Fehlgeschlagen", classes: "bg-red-50 text-red-700" },
};

const invoiceStatusConfig: Record<string, { label: string; classes: string }> = {
  paid: { label: "Bezahlt", classes: "bg-emerald-50 text-emerald-700" },
  open: { label: "Offen", classes: "bg-amber-50 text-amber-700" },
  draft: { label: "Entwurf", classes: "bg-slate-100 text-slate-600" },
  void: { label: "Storniert", classes: "bg-red-50 text-red-700" },
  uncollectible: {
    label: "Uneinbringlich",
    classes: "bg-red-50 text-red-700",
  },
};

const subStatusConfig: Record<string, { label: string; classes: string }> = {
  active: { label: "Aktiv", classes: "bg-emerald-50 text-emerald-700" },
  past_due: { label: "Uberfaellig", classes: "bg-red-50 text-red-700" },
  canceled: { label: "Gekuendigt", classes: "bg-slate-100 text-slate-600" },
  trialing: { label: "Testphase", classes: "bg-blue-50 text-blue-700" },
};

const planBadge: Record<string, string> = {
  FREE: "bg-slate-100 text-slate-700",
  STARTER: "bg-blue-50 text-blue-700",
  GROWTH: "bg-indigo-50 text-indigo-700",
  PROFESSIONAL: "bg-violet-50 text-violet-700",
  AGENCY: "bg-amber-50 text-amber-700",
};

function StatusBadge({
  status,
  config,
}: {
  status: string;
  config: Record<string, { label: string; classes: string }>;
}) {
  const cfg = config[status] || {
    label: status,
    classes: "bg-slate-100 text-slate-600",
  };
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${cfg.classes}`}
    >
      {cfg.label}
    </span>
  );
}

// ── Table Columns ──

const paymentColumns: Column<Record<string, unknown>>[] = [
  {
    key: "created",
    label: "Datum",
    sortable: true,
    render: (row) => formatDateTime(row.created as number),
  },
  { key: "customerName", label: "Kunde", sortable: true },
  {
    key: "description",
    label: "Beschreibung",
    render: (row) => (
      <span className="max-w-[200px] truncate block text-slate-500">
        {(row.description as string) || "—"}
      </span>
    ),
  },
  {
    key: "amount",
    label: "Betrag",
    sortable: true,
    render: (row) =>
      formatCents(row.amount as number, row.currency as string),
  },
  {
    key: "status",
    label: "Status",
    render: (row) => (
      <StatusBadge
        status={row.status as string}
        config={paymentStatusConfig}
      />
    ),
  },
];

const subscriptionColumns: Column<Record<string, unknown>>[] = [
  { key: "agencyName", label: "Agentur", sortable: true },
  {
    key: "plan",
    label: "Plan",
    render: (row) => (
      <span
        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
          planBadge[row.plan as string] || planBadge.FREE
        }`}
      >
        {row.plan as string}
      </span>
    ),
  },
  {
    key: "credits",
    label: "Credits",
    sortable: true,
    render: (row) =>
      ((row.credits as number) / 100).toLocaleString("de-DE", {
        minimumFractionDigits: 2,
      }) + " €",
  },
  {
    key: "status",
    label: "Status",
    render: (row) => (
      <StatusBadge status={row.status as string} config={subStatusConfig} />
    ),
  },
  {
    key: "currentPeriodEnd",
    label: "Naechste Zahlung",
    sortable: true,
    render: (row) => formatDate(row.currentPeriodEnd as number),
  },
  {
    key: "amount",
    label: "Betrag",
    sortable: true,
    render: (row) =>
      formatCents(row.amount as number, row.currency as string),
  },
];

const payoutColumns: Column<Record<string, unknown>>[] = [
  {
    key: "created",
    label: "Datum",
    sortable: true,
    render: (row) => formatDate(row.created as number),
  },
  {
    key: "amount",
    label: "Betrag",
    sortable: true,
    render: (row) =>
      formatCents(row.amount as number, row.currency as string),
  },
  {
    key: "status",
    label: "Status",
    render: (row) => (
      <StatusBadge
        status={row.status as string}
        config={payoutStatusConfig}
      />
    ),
  },
  {
    key: "arrivalDate",
    label: "Ankunftsdatum",
    sortable: true,
    render: (row) => formatDate(row.arrivalDate as number),
  },
];

const invoiceColumns: Column<Record<string, unknown>>[] = [
  {
    key: "created",
    label: "Datum",
    sortable: true,
    render: (row) => formatDate(row.created as number),
  },
  { key: "customerName", label: "Kunde", sortable: true },
  {
    key: "number",
    label: "Nr.",
    render: (row) => (
      <span className="font-mono text-xs text-slate-500">
        {(row.number as string) || "—"}
      </span>
    ),
  },
  {
    key: "amount",
    label: "Betrag",
    sortable: true,
    render: (row) =>
      formatCents(row.amount as number, row.currency as string),
  },
  {
    key: "status",
    label: "Status",
    render: (row) => (
      <StatusBadge
        status={(row.status as string) || "draft"}
        config={invoiceStatusConfig}
      />
    ),
  },
  {
    key: "invoicePdf",
    label: "PDF",
    render: (row) =>
      row.invoicePdf ? (
        <a
          href={row.invoicePdf as string}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-indigo-600 hover:text-indigo-800 transition-colors"
        >
          <FileText className="h-3.5 w-3.5" />
          <span className="text-xs">PDF</span>
          <ExternalLink className="h-3 w-3" />
        </a>
      ) : (
        <span className="text-slate-300">—</span>
      ),
  },
];

// ── Auto-refresh interval ──
const REFRESH_INTERVAL_MS = 60_000;

// ── Page Component ──

export default function BillingPage() {
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const fetchData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await fetch("/api/admin/billing");
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Fehler beim Laden der Billing-Daten");
      }
      const json = await res.json();
      setData(json);
      setError(null);
      setLastRefresh(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchData(false);
  }, [fetchData]);

  // Auto-refresh every 60s
  useEffect(() => {
    const interval = setInterval(() => fetchData(true), REFRESH_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        <RefreshCw className="mr-2 h-5 w-5 animate-spin" />
        Stripe-Daten werden geladen...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3">
        <p className="text-red-500">{error || "Fehler beim Laden"}</p>
        <button
          onClick={() => fetchData(false)}
          className="rounded-lg bg-slate-100 px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 transition-colors"
        >
          Erneut versuchen
        </button>
      </div>
    );
  }

  const revenueTrend =
    data.revenue.lastMonth > 0
      ? Math.round(
          ((data.revenue.thisMonth - data.revenue.lastMonth) /
            data.revenue.lastMonth) *
            100
        )
      : 0;

  return (
    <div>
      <PageHeader
        title="Billing"
        description="Stripe-Umsatz, Abonnements und Auszahlungen in Echtzeit"
        actions={
          <div className="flex items-center gap-3">
            {lastRefresh && (
              <span className="text-xs text-slate-400">
                Aktualisiert:{" "}
                {lastRefresh.toLocaleTimeString("de-DE", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })}
              </span>
            )}
            <button
              onClick={() => fetchData(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`}
              />
              Aktualisieren
            </button>
          </div>
        }
      />

      {/* ── Stat Cards ── */}
      <div className="grid grid-cols-1 gap-4 mb-8 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Stripe-Guthaben"
          value={formatCents(data.balance.available, data.balance.currency)}
          subtitle={`${formatCents(data.balance.pending, data.balance.currency)} ausstehend`}
          icon={DollarSign}
          color="emerald"
        />
        <StatCard
          title="MRR"
          value={formatCents(data.revenue.mrr)}
          subtitle="Monthly Recurring Revenue"
          icon={TrendingUp}
          color="emerald"
        />
        <StatCard
          title="Umsatz diesen Monat"
          value={formatCents(data.revenue.thisMonth)}
          subtitle={`Letzter Monat: ${formatCents(data.revenue.lastMonth)}`}
          icon={CreditCard}
          color={revenueTrend >= 0 ? "emerald" : "red"}
          trend={
            data.revenue.lastMonth > 0
              ? { value: revenueTrend, label: "vs. Vormonat" }
              : undefined
          }
        />
        <StatCard
          title="Aktive Abonnements"
          value={data.activeSubscriptionCount}
          subtitle={Object.entries(data.subscriptionBreakdown)
            .filter(([, count]) => count > 0)
            .map(([plan, count]) => `${count}x ${plan}`)
            .join(", ")}
          icon={Users}
        />
      </div>

      {/* ── Letzte Zahlungen ── */}
      <h2 className="mb-3 text-lg font-semibold text-slate-900">
        Letzte Zahlungen
      </h2>
      <div className="mb-8">
        <DataTable
          columns={paymentColumns}
          data={data.payments as unknown as Record<string, unknown>[]}
          searchKey="customerName"
          emptyMessage="Keine Zahlungen vorhanden"
        />
      </div>

      {/* ── Aktive Abonnements ── */}
      <h2 className="mb-3 text-lg font-semibold text-slate-900">
        Aktive Abonnements
      </h2>
      <div className="mb-8">
        <DataTable
          columns={subscriptionColumns}
          data={data.subscriptions as unknown as Record<string, unknown>[]}
          searchKey="agencyName"
          emptyMessage="Keine aktiven Abonnements"
        />
      </div>

      {/* ── Auszahlungen ── */}
      <h2 className="mb-3 text-lg font-semibold text-slate-900">
        Auszahlungen
      </h2>
      <div className="mb-8">
        <DataTable
          columns={payoutColumns}
          data={data.payouts as unknown as Record<string, unknown>[]}
          emptyMessage="Keine Auszahlungen vorhanden"
        />
      </div>

      {/* ── Rechnungen ── */}
      <h2 className="mb-3 text-lg font-semibold text-slate-900">
        Rechnungen
      </h2>
      <div className="mb-8">
        <DataTable
          columns={invoiceColumns}
          data={data.invoices as unknown as Record<string, unknown>[]}
          searchKey="customerName"
          emptyMessage="Keine Rechnungen vorhanden"
        />
      </div>
    </div>
  );
}
