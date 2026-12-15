"use client";

import { useScrollReveal } from "./use-scroll-reveal";
import {
  Palette,
  Building2,
  ShieldCheck,
  Search,
  PenTool,
  ImageIcon,
  BarChart3,
  Calendar,
  LayoutDashboard,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";
import { landingStrings } from "@/lib/landing-i18n";
import { useT } from "./language-context";

export function WhitelabelSection() {
  const ref = useScrollReveal();
  const t = useT();

  const sidebarNav = [
    { icon: LayoutDashboard, label: t(landingStrings.whitelabel.navOverview), active: true },
    { icon: Search, label: t(landingStrings.whitelabel.navAnalysis), active: false, dot: true },
    { icon: PenTool, label: t(landingStrings.whitelabel.navStrategy), active: false, dot: true },
    { icon: ImageIcon, label: t(landingStrings.whitelabel.navCreatives), active: false, dot: true },
    { icon: BarChart3, label: t(landingStrings.whitelabel.navReporting), active: false, dot: true },
    { icon: Calendar, label: t(landingStrings.whitelabel.navCalendar), active: false },
  ];

  const progressSteps = [
    { icon: Search, label: t(landingStrings.whitelabel.stepAnalysis) },
    { icon: PenTool, label: t(landingStrings.whitelabel.stepStrategy) },
    { icon: ImageIcon, label: t(landingStrings.whitelabel.stepCreatives) },
    { icon: BarChart3, label: t(landingStrings.whitelabel.stepCampaign) },
  ];

  const stats = [
    { icon: ImageIcon, label: t(landingStrings.whitelabel.statCreatives), value: "0", color: "text-orange-500", bg: "bg-orange-50" },
    { icon: BarChart3, label: t(landingStrings.whitelabel.statApproved), value: "0", color: "text-emerald-500", bg: "bg-emerald-50" },
    { icon: null, label: t(landingStrings.whitelabel.statPending), value: "0", color: "text-amber-500", bg: "bg-amber-50" },
    { icon: PenTool, label: t(landingStrings.whitelabel.statStrategies), value: "0", color: "text-indigo-500", bg: "bg-indigo-50" },
  ];

  const benefits = [
    { icon: Palette, title: t(landingStrings.whitelabel.benefitBrandingTitle), desc: t(landingStrings.whitelabel.benefitBrandingDesc) },
    { icon: Building2, title: t(landingStrings.whitelabel.benefitIsolatedTitle), desc: t(landingStrings.whitelabel.benefitIsolatedDesc) },
    { icon: ShieldCheck, title: t(landingStrings.whitelabel.benefitNoBrandingTitle), desc: t(landingStrings.whitelabel.benefitNoBrandingDesc) },
  ];

  return (
    <section id="whitelabel" className="relative py-20 sm:py-40 overflow-hidden" ref={ref}>
      {/* Background */}
      <div className="absolute inset-0 bg-gradient-to-b from-white via-slate-50/60 to-white" />
      <div className="absolute top-1/3 right-0 w-[600px] h-[600px] rounded-full bg-indigo-50/40 blur-[150px]" />
      <div className="absolute bottom-1/4 left-0 w-[400px] h-[400px] rounded-full bg-orange-50/30 blur-[120px]" />

      <div className="relative mx-auto max-w-6xl px-6">
        {/* Header — centered */}
        <div className="text-center mb-12 sm:mb-20">
          <p className="reveal mb-5 text-[13px] font-semibold uppercase tracking-[0.15em] text-indigo-500">
            {t(landingStrings.whitelabel.eyebrow)}
          </p>
          <h2 className="reveal reveal-delay-1 text-2xl sm:text-4xl md:text-[3.25rem] font-bold tracking-tight text-slate-900 sm:leading-[1.15] max-w-3xl mx-auto">
            {t(landingStrings.whitelabel.headlineLine1)}{" "}
            <span className="text-gradient-hero-warm">{t(landingStrings.whitelabel.headlineLine2)}</span>
          </h2>
          <p className="reveal reveal-delay-2 mt-6 text-lg text-slate-500 max-w-xl mx-auto">
            {t(landingStrings.whitelabel.body)}
          </p>
        </div>

        {/* Main content — full-width portal mockup */}
        <div className="reveal-scale reveal-delay-2">
          <div className="relative">
            {/* Ambient glow behind mockup */}
            <div className="absolute -inset-6 rounded-3xl bg-gradient-to-br from-indigo-100/40 via-transparent to-orange-100/30 blur-[40px]" />

            {/* Portal mockup — browser frame style */}
            <div className="relative rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-slate-200/50 overflow-hidden">
              {/* Browser chrome */}
              <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-3 bg-slate-50/80">
                <div className="flex gap-1.5">
                  <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
                  <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
                  <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
                </div>
                <div className="flex-1 flex justify-center">
                  <div className="flex items-center gap-2 rounded-lg bg-white border border-slate-200 px-4 py-1.5 text-[11px] text-slate-400 min-w-[200px] sm:min-w-[300px]">
                    <svg className="h-3 w-3 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                    {t(landingStrings.whitelabel.mockupUrl)}
                  </div>
                </div>
                <div className="w-14" />
              </div>

              {/* Portal content */}
              <div className="flex min-h-[320px] sm:min-h-[480px]">
                {/* Sidebar — dark warm theme like real portal */}
                <div className="hidden sm:flex flex-col w-56 shrink-0 bg-gradient-to-b from-[#2d1f1f] to-[#1a1212] text-white">
                  {/* Agency branding / Logo */}
                  <div className="px-5 py-5 border-b border-white/10">
                    <div className="flex items-center justify-center">
                      <div className="h-10 w-10 rounded-xl border-2 border-dashed border-white/30 flex items-center justify-center">
                        <span className="text-[8px] font-medium text-white/50 text-center leading-tight">{t(landingStrings.whitelabel.yourLogoLine1)}<br/>{t(landingStrings.whitelabel.yourLogoLine2)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Navigation */}
                  <div className="p-3 space-y-0.5 flex-1">
                    {sidebarNav.map((item, i) => (
                      <div
                        key={i}
                        className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12px] font-medium transition-colors ${
                          item.active
                            ? "bg-orange-500 text-white"
                            : "text-white/50 hover:text-white/70"
                        }`}
                      >
                        <item.icon className="h-4 w-4" />
                        <span className="flex-1">{item.label}</span>
                        {item.dot && !item.active && (
                          <div className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Bottom — "IHR PARTNER" */}
                  <div className="px-4 py-4 border-t border-white/10">
                    <div className="flex flex-col items-center gap-2">
                      <div className="h-8 w-8 rounded-lg border border-dashed border-white/20 flex items-center justify-center">
                        <span className="text-[7px] text-white/40">Logo</span>
                      </div>
                      <p className="text-[10px] uppercase tracking-wider text-white/30 font-medium">{t(landingStrings.whitelabel.yourPartner)}</p>
                    </div>
                  </div>
                </div>

                {/* Main content area */}
                <div className="flex-1 p-5 sm:p-7 bg-gradient-to-br from-orange-50/30 via-white to-white">
                  {/* Top bar with client name */}
                  <div className="flex items-center justify-between mb-2">
                    <div>
                      <p className="text-[11px] text-slate-400">{t(landingStrings.whitelabel.clientPortalLabel)}</p>
                    </div>
                    <span className="text-[11px] text-slate-400 cursor-pointer">{t(landingStrings.whitelabel.signOut)}</span>
                  </div>

                  {/* Welcome header */}
                  <div className="mb-5">
                    <div className="flex items-baseline gap-3">
                      <h3 className="text-xl font-bold text-slate-800">{t(landingStrings.whitelabel.welcomeHeadline)}</h3>
                      <span className="text-[12px] text-slate-400">{t(landingStrings.whitelabel.managedBy)}</span>
                    </div>
                    <p className="text-[12px] text-slate-400 mt-1">{t(landingStrings.whitelabel.welcomeSubline)}</p>
                  </div>

                  {/* Status bar — green */}
                  <div className="flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3 mb-5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    <span className="text-[12px] font-medium text-emerald-700">{t(landingStrings.whitelabel.statusOnTrack)}</span>
                  </div>

                  {/* Progress section */}
                  <div className="rounded-xl border border-slate-100 bg-white p-4 mb-5">
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-4">{t(landingStrings.whitelabel.yourProgress)}</p>
                    <div className="grid grid-cols-4 gap-3">
                      {progressSteps.map((step, i) => (
                        <div key={i} className="flex flex-col items-center gap-2">
                          <div className="h-9 w-9 rounded-full border border-slate-200 bg-slate-50 flex items-center justify-center">
                            <step.icon className="h-4 w-4 text-slate-400" />
                          </div>
                          <span className="text-[10px] text-slate-500 font-medium">{step.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Stats row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                    {stats.map((stat, i) => (
                      <div key={i} className="rounded-xl border border-slate-100 bg-white p-4">
                        <div className={`h-8 w-8 rounded-lg ${stat.bg} flex items-center justify-center mb-2`}>
                          {stat.icon ? <stat.icon className={`h-4 w-4 ${stat.color}`} /> : (
                            <svg className={`h-4 w-4 ${stat.color}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                          )}
                        </div>
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 mb-1">{stat.label}</p>
                        <span className="text-2xl font-bold text-slate-800">{stat.value}</span>
                      </div>
                    ))}
                  </div>

                  {/* Next steps */}
                  <div className="rounded-xl border border-slate-100 bg-white p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <svg className="h-4 w-4 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">{t(landingStrings.whitelabel.yourNextSteps)}</p>
                    </div>
                    <div className="flex items-center gap-3 rounded-lg bg-slate-50/60 px-4 py-3">
                      <div className="h-8 w-8 rounded-lg bg-orange-50 flex items-center justify-center shrink-0">
                        <Search className="h-4 w-4 text-orange-500" />
                      </div>
                      <span className="text-[12px] font-medium text-slate-600 flex-1">{t(landingStrings.whitelabel.reviewAnalysis)}</span>
                      <ChevronRight className="h-4 w-4 text-slate-300" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Benefits row — below mockup */}
        <div className="reveal reveal-delay-3 mt-16 grid grid-cols-1 sm:grid-cols-3 gap-6">
          {benefits.map((b, i) => (
            <div key={i} className="flex items-start gap-4 rounded-2xl border border-slate-100 bg-white p-5 hover-lift">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50">
                <b.icon className="h-5 w-5 text-indigo-500" />
              </div>
              <div>
                <h4 className="text-sm font-semibold text-slate-800">{b.title}</h4>
                <p className="text-[13px] text-slate-500 mt-1 leading-relaxed">{b.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
