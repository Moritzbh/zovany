import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/admin/page-header";
import { ArrowLeft, CheckCircle2, Circle } from "lucide-react";

export const dynamic = "force-dynamic";

const TYPE_LABELS: Record<string, { label: string; tone: string }> = {
  CLIENT_CREATE: { label: "Kunde angelegt", tone: "text-emerald-700 bg-emerald-50" },
  CRAWL_START: { label: "Brand-Crawl gestartet", tone: "text-blue-700 bg-blue-50" },
  CRAWL_COMPLETE: { label: "Brand-Crawl abgeschlossen", tone: "text-blue-700 bg-blue-50" },
  STRATEGY_GENERATE: { label: "Strategie generiert", tone: "text-violet-700 bg-violet-50" },
  CREATIVE_GENERATE: { label: "Creative erzeugt", tone: "text-orange-700 bg-orange-50" },
  CREATIVE_APPROVE: { label: "Creative freigegeben", tone: "text-emerald-700 bg-emerald-50" },
  CREATIVE_DEPLOY: { label: "An Meta deployed", tone: "text-indigo-700 bg-indigo-50" },
  META_CONNECT: { label: "Meta verbunden", tone: "text-indigo-700 bg-indigo-50" },
  META_DISCONNECT: { label: "Meta getrennt", tone: "text-red-700 bg-red-50" },
  PAGE_VIEW: { label: "Seitenaufruf", tone: "text-slate-600 bg-slate-100" },
  FEATURE_USE: { label: "Feature genutzt", tone: "text-slate-600 bg-slate-100" },
};

const FUNNEL_STEPS = [
  { type: "CLIENT_CREATE", label: "Kunde angelegt" },
  { type: "CRAWL_COMPLETE", label: "Brand gecrawlt" },
  { type: "STRATEGY_GENERATE", label: "Strategie generiert" },
  { type: "CREATIVE_GENERATE", label: "Creative erzeugt" },
  { type: "CREATIVE_APPROVE", label: "Creative freigegeben" },
  { type: "META_CONNECT", label: "Meta verbunden" },
  { type: "CREATIVE_DEPLOY", label: "Auf Meta deployed" },
] as const;

function relativeTime(d: Date): string {
  const sec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (sec < 60) return `vor ${sec} Sek.`;
  if (sec < 3600) return `vor ${Math.floor(sec / 60)} Min.`;
  if (sec < 86400) return `vor ${Math.floor(sec / 3600)} Std.`;
  return `vor ${Math.floor(sec / 86400)} T.`;
}

export default async function AgencyActivityPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) redirect("/login");
  const user = session.user as unknown as { isPlatformAdmin?: boolean };
  if (!user.isPlatformAdmin) redirect("/dashboard");

  const { id: agencyId } = await params;

  const [agency, events, lastLogin] = await Promise.all([
    prisma.agency.findUnique({
      where: { id: agencyId },
      select: { id: true, name: true, subscriptionPlan: true, createdAt: true },
    }),
    prisma.agencyActivityLog.findMany({
      where: { agencyId },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.loginActivity.findFirst({
      where: { user: { agencyId } },
      orderBy: { loginAt: "desc" },
      select: { loginAt: true, device: true, ipAddress: true },
    }),
  ]);

  if (!agency) redirect("/admin/agencies");

  // Build funnel map: which steps has the agency completed?
  const completedTypes = new Set(events.map((e) => e.type));
  const lastEvent = events[0];
  const isOnline = lastEvent && Date.now() - new Date(lastEvent.createdAt).getTime() < 5 * 60 * 1000;

  return (
    <div className="space-y-8">
      <div>
        <Link
          href={`/admin/agencies/${agencyId}`}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Zurück zu {agency.name}
        </Link>
      </div>

      <PageHeader
        title={`Aktivität: ${agency.name}`}
        description={`Plan: ${agency.subscriptionPlan} · ${events.length} Events erfasst`}
        breadcrumbs={[
          { label: "Agenturen", href: "/admin/agencies" },
          { label: agency.name, href: `/admin/agencies/${agency.id}` },
          { label: "Aktivität" },
        ]}
      />

      {/* Status row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">Status</div>
          <div className="mt-1 flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${isOnline ? "bg-emerald-500 animate-pulse" : "bg-slate-300"}`} />
            <span className="text-sm font-semibold text-slate-900">
              {isOnline ? "Aktiv (letzte 5 Min)" : "Inaktiv"}
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">Letzte Aktivität</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">
            {lastEvent ? relativeTime(new Date(lastEvent.createdAt)) : "Noch keine"}
          </div>
          {lastEvent && (
            <div className="mt-0.5 text-xs text-slate-500">
              {TYPE_LABELS[lastEvent.type]?.label || lastEvent.type}
            </div>
          )}
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-slate-500">Letzter Login</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">
            {lastLogin?.loginAt ? relativeTime(new Date(lastLogin.loginAt)) : "Nie"}
          </div>
          {lastLogin?.device && (
            <div className="mt-0.5 text-xs text-slate-500 truncate">{lastLogin.device}</div>
          )}
        </div>
      </div>

      {/* Funnel */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="text-sm font-semibold text-slate-900 mb-4">Funnel-Fortschritt</div>
        <div className="space-y-2">
          {FUNNEL_STEPS.map((step, i) => {
            const done = completedTypes.has(step.type);
            return (
              <div key={step.type} className="flex items-center gap-3">
                {done ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 flex-shrink-0" />
                ) : (
                  <Circle className="h-4 w-4 text-slate-300 flex-shrink-0" />
                )}
                <span className={`text-sm ${done ? "text-slate-900 font-medium" : "text-slate-400"}`}>
                  {i + 1}. {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Timeline */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-5 py-3">
          <div className="text-sm font-semibold text-slate-900">Event-Timeline</div>
          <div className="text-xs text-slate-500 mt-0.5">Letzte 200 Events, neueste zuerst</div>
        </div>
        {events.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Noch keine Events erfasst.</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {events.map((e) => {
              const conf = TYPE_LABELS[e.type] || { label: e.type, tone: "text-slate-600 bg-slate-100" };
              let parsedMeta: Record<string, unknown> | null = null;
              try {
                parsedMeta = e.metadata ? JSON.parse(e.metadata) : null;
              } catch { /* ignore */ }
              return (
                <div key={e.id} className="px-5 py-3 hover:bg-slate-50/50 transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${conf.tone}`}>
                        {conf.label}
                      </span>
                      {e.surface && (
                        <span className="text-xs text-slate-400">· {e.surface}</span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400 whitespace-nowrap">
                      {relativeTime(new Date(e.createdAt))}
                    </span>
                  </div>
                  {parsedMeta && (
                    <div className="mt-1.5 text-[11px] font-mono text-slate-500 truncate">
                      {Object.entries(parsedMeta).slice(0, 4).map(([k, v]) =>
                        `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`
                      ).join(" · ")}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
