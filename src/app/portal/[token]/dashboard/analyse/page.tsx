"use client";

import { usePortal } from "@/components/portal/portal-provider";
import { PortalNoteInline } from "@/components/portal/portal-note-inline";
import { usePortalBg } from "@/components/portal/portal-bg-context";
import { useState, useEffect, useRef, useCallback } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  Maximize2,
  Minimize2,
  ArrowDown,
  Palette,
  Type,
  MessageCircle,
  ImageIcon,
  Target,
  Gem,
  Sparkles,
  Search,
} from "lucide-react";

export default function PortalAnalysePage() {
  const { client, token, branding, loading } = usePortal();
  const { setColors, resetToAgency } = usePortalBg();
  const [hasHtml, setHasHtml] = useState<boolean | null>(null);
  const [iframeLoading, setIframeLoading] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [notes, setNotes] = useState<Array<{ id: string; content: string; createdAt: string }>>([]);
  const [styleguideStatus, setStyleguideStatus] = useState<string | null>(null);

  // Set background to client brand colors
  useEffect(() => {
    if (client?.styleguide) {
      const sg = client.styleguide as Record<string, unknown>;
      const brandColors = (sg.colors as string[]) || [];
      if (brandColors.length >= 2) {
        setColors(brandColors.slice(0, 4));
      }
    }
    return () => resetToAgency();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client]);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/portal/${token}/notes?context=analyse`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setNotes(Array.isArray(data) ? data : []))
      .catch(() => setNotes([]));
  }, [token]);

  // Track styleguide status from client data
  useEffect(() => {
    if (client?.styleguide) {
      const sg = client.styleguide as Record<string, unknown>;
      setStyleguideStatus(sg.status as string || null);
    }
  }, [client]);

  // Stable refs for polling logic to avoid interval recreation
  const hasHtmlRef = useRef(hasHtml);
  const statusRef = useRef(styleguideStatus);
  hasHtmlRef.current = hasHtml;
  statusRef.current = styleguideStatus;

  const checkHtml = useCallback(() => {
    if (!token) return;
    fetch(`/api/portal/${token}/styleguide-html`, { method: "HEAD" })
      .then((res) => {
        if (res.status === 200) {
          setHasHtml(true);
        } else if (res.status === 202) {
          setHasHtml(false);
          setStyleguideStatus("GENERATING");
        } else {
          setHasHtml(false);
        }
      })
      .catch(() => setHasHtml(false));
  }, [token]);

  // Initial check + polling
  useEffect(() => {
    if (!token) return;

    checkHtml();

    const interval = setInterval(() => {
      // Stop polling once HTML is available
      if (hasHtmlRef.current === true) return;

      checkHtml();

      // Also re-fetch client data to get updated status
      const isGenerating = statusRef.current === "GENERATING" || statusRef.current === "PENDING";
      if (isGenerating) {
        fetch(`/api/portal/${token}/client`)
          .then((res) => res.ok ? res.json() : null)
          .then((data) => {
            if (data?.client?.styleguide?.status) {
              setStyleguideStatus(data.client.styleguide.status);
            }
          })
          .catch(() => {});
      }
    }, 10_000);

    return () => clearInterval(interval);
  }, [token, checkHtml]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2
          className="h-8 w-8 animate-spin"
          style={{ color: "var(--portal-primary)" }}
        />
      </div>
    );
  }

  if (!client) {
    return (
      <div className="py-20 text-center text-slate-500">
        Daten konnten nicht geladen werden.
      </div>
    );
  }

  const styleguide = client.styleguide as Record<string, unknown> | null;

  // If Manus HTML is available, show iframe with browser chrome
  if (hasHtml === true) {
    return (
      <div className="space-y-6">
        {/* Header with gradient accent */}
        <div
          className="relative overflow-hidden rounded-2xl p-6 lg:p-8"
          style={{
            background: `linear-gradient(135deg, var(--portal-primary), color-mix(in srgb, var(--portal-primary) 65%, var(--portal-accent)))`,
          }}
        >
          <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10" style={{ background: "radial-gradient(circle, white, transparent 70%)", transform: "translate(30%, -30%)" }} />
          <div className="relative flex items-start justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
                <Search className="h-5 w-5 text-white" />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50 mb-1">
                  Markenanalyse
                </p>
                <h1 className="text-2xl font-bold text-white tracking-tight">
                  Ihr Brand Styleguide
                </h1>
                <p className="mt-1 text-sm text-white/60">
                  Ihre vollständige Markenidentität, visuell aufbereitet
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`/api/portal/${token}/pdf?type=analyse`}
                className="flex items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm px-4 py-2 text-xs font-medium text-white transition-all hover:bg-white/25"
              >
                <ArrowDown className="h-3.5 w-3.5" />
                PDF
              </a>
              <button
                onClick={() => setFullscreen(!fullscreen)}
                className="flex items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm px-4 py-2 text-xs font-medium text-white transition-all hover:bg-white/25"
              >
                {fullscreen ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
                {fullscreen ? "Verkleinern" : "Vollbild"}
              </button>
            </div>
          </div>
        </div>

        {/* Agency Notes */}
        <PortalNoteInline notes={notes} agencyName={branding?.name} />

        {/* Document Viewer with browser chrome */}
        <div
          className={`relative overflow-hidden rounded-2xl border border-slate-200/60 bg-white transition-all duration-500 ${
            fullscreen ? "fixed inset-4 z-50" : ""
          }`}
        >
          {/* Browser chrome bar */}
          <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/80">
            <div className="flex gap-1.5">
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
            </div>
            <div className="flex-1 mx-4">
              <div className="h-6 rounded-md bg-slate-100 flex items-center px-3">
                <span className="text-[10px] text-slate-400 truncate">
                  Brand Styleguide
                </span>
              </div>
            </div>
            {fullscreen && (
              <button
                onClick={() => setFullscreen(false)}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 transition-colors"
              >
                <Minimize2 className="h-3 w-3" />
                Schließen
              </button>
            )}
          </div>

          {iframeLoading && (
            <div className="absolute inset-0 top-[41px] flex items-center justify-center bg-white">
              <div className="flex flex-col items-center gap-3">
                <Loader2
                  className="h-8 w-8 animate-spin"
                  style={{ color: "var(--portal-primary)" }}
                />
                <p className="text-sm text-slate-400">
                  Styleguide wird geladen...
                </p>
              </div>
            </div>
          )}
          <iframe
            src={`/api/portal/${token}/styleguide-html`}
            className={`w-full border-0 ${fullscreen ? "h-[calc(100%-41px)]" : "h-[800px]"}`}
            onLoad={() => setIframeLoading(false)}
            title="Brand Styleguide"
          />
        </div>

        {/* Fullscreen overlay */}
        {fullscreen && (
          <div
            className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
            onClick={() => setFullscreen(false)}
          />
        )}
      </div>
    );
  }

  // If styleguide is still generating, show a clear loading state with progress
  const isStillGenerating = styleguideStatus === "GENERATING" || styleguideStatus === "PENDING";
  if (isStillGenerating && !hasHtml) {
    // Check if we have a manusOutputUrl as a live-preview fallback
    const manusUrl = styleguide ? (styleguide as Record<string, unknown>).manusOutputUrl as string | null : null;

    return (
      <div className="space-y-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
            Markenanalyse
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Analyse & Styleguide
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ihre Markenidentität wird gerade erstellt
          </p>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/30 py-20">
          <Loader2
            className="h-8 w-8 animate-spin mb-4"
            style={{ color: "var(--portal-primary)" }}
          />
          <Sparkles className="h-5 w-5 mb-3" style={{ color: "var(--portal-primary)", opacity: 0.5 }} />
          <p className="text-sm font-medium text-slate-900">
            Ihr Styleguide wird gerade von unserer KI erstellt
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Das dauert in der Regel 5–15 Minuten. Diese Seite aktualisiert sich automatisch.
          </p>
          {manusUrl && (
            <a
              href={manusUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium text-white transition-all hover:opacity-90"
              style={{ backgroundColor: "var(--portal-primary)" }}
            >
              <Maximize2 className="h-3 w-3" />
              Live-Fortschritt ansehen
            </a>
          )}
        </div>
      </div>
    );
  }

  // Fallback: manusOutputUrl iframe when HTML content is not stored locally
  if (hasHtml === false && styleguide) {
    const manusUrl = (styleguide as Record<string, unknown>).manusOutputUrl as string | null;
    if (manusUrl) {
      return (
        <div className="space-y-6">
          <div
            className="relative overflow-hidden rounded-2xl p-6 lg:p-8"
            style={{
              background: `linear-gradient(135deg, var(--portal-primary), color-mix(in srgb, var(--portal-primary) 65%, var(--portal-accent)))`,
            }}
          >
            <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10" style={{ background: "radial-gradient(circle, white, transparent 70%)", transform: "translate(30%, -30%)" }} />
            <div className="relative flex items-start justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
                  <Search className="h-5 w-5 text-white" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50 mb-1">
                    Markenanalyse
                  </p>
                  <h1 className="text-2xl font-bold text-white tracking-tight">
                    Ihr Brand Styleguide
                  </h1>
                  <p className="mt-1 text-sm text-white/60">
                    Ihre vollständige Markenidentität, visuell aufbereitet
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={manusUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm px-4 py-2 text-xs font-medium text-white transition-all hover:bg-white/25"
                >
                  <Maximize2 className="h-4 w-4" />
                  In neuem Tab öffnen
                </a>
              </div>
            </div>
          </div>
          <PortalNoteInline notes={notes} agencyName={branding?.name} />
          <div className="relative overflow-hidden rounded-2xl border border-slate-200/60 bg-white">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50/80">
              <div className="flex gap-1.5">
                <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
                <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
                <div className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              </div>
              <div className="flex-1 mx-4">
                <div className="h-6 rounded-md bg-slate-100 flex items-center px-3">
                  <span className="text-[10px] text-slate-400 truncate">
                    Brand Styleguide
                  </span>
                </div>
              </div>
            </div>
            {iframeLoading && (
              <div className="absolute inset-0 top-[41px] flex items-center justify-center bg-white">
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="h-8 w-8 animate-spin" style={{ color: "var(--portal-primary)" }} />
                  <p className="text-sm text-slate-400">Styleguide wird geladen...</p>
                </div>
              </div>
            )}
            <iframe
              src={manusUrl}
              className="w-full border-0 h-[800px]"
              onLoad={() => setIframeLoading(false)}
              title="Brand Styleguide"
              sandbox="allow-scripts allow-same-origin"
            />
          </div>
        </div>
      );
    }
  }

  // Fallback: Premium rendering from data
  if (!styleguide) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
            Markenanalyse
          </p>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Analyse & Styleguide
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ihre Markenidentität
          </p>
        </div>
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/30 py-20">
          <div
            className="h-3 w-10 rounded-full mb-5"
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--portal-primary) 20%, transparent)",
            }}
          />
          <p className="text-sm font-medium text-slate-900">
            Styleguide wird erstellt
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Bitte haben Sie etwas Geduld.
          </p>
        </div>
      </div>
    );
  }

  // Premium data-driven fallback
  const colors = (styleguide.colors as string[]) || [];
  const brandValues = (styleguide.brandValues as string[]) || [];
  let typography: Record<string, unknown> = {};
  try {
    typography =
      typeof styleguide.typography === "string"
        ? JSON.parse(styleguide.typography)
        : (styleguide.typography as Record<string, unknown>) || {};
  } catch {
    /* ignore */
  }
  let colorUsage: Array<Record<string, unknown>> = [];
  try {
    colorUsage =
      typeof styleguide.colorUsage === "string"
        ? JSON.parse(styleguide.colorUsage)
        : [];
  } catch {
    /* ignore */
  }

  return (
    <div className="space-y-8">
      {/* Header with gradient */}
      <div
        className="relative overflow-hidden rounded-2xl p-6 lg:p-8"
        style={{
          background: `linear-gradient(135deg, var(--portal-primary), color-mix(in srgb, var(--portal-primary) 65%, var(--portal-accent)))`,
        }}
      >
        <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10" style={{ background: "radial-gradient(circle, white, transparent 70%)", transform: "translate(30%, -30%)" }} />
        <div className="relative flex items-start justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm shrink-0">
              <Search className="h-5 w-5 text-white" />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/50 mb-1">
                Markenanalyse
              </p>
              <h1 className="text-2xl font-bold text-white tracking-tight">
                Ihr Brand Styleguide
              </h1>
              <p className="mt-1 text-sm text-white/60">
                Ihre Markenidentität und Gestaltungsrichtlinien
              </p>
            </div>
          </div>
          <a
            href={`/api/portal/${token}/pdf?type=analyse`}
            className="flex items-center gap-2 rounded-xl bg-white/15 backdrop-blur-sm px-4 py-2 text-xs font-medium text-white transition-all hover:bg-white/25 shrink-0"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            PDF herunterladen
          </a>
        </div>
      </div>

      {/* Agency Notes */}
      <PortalNoteInline notes={notes} agencyName={branding?.name} />

      {/* Brand Story Hero */}
      {!!(styleguide.brandStory || styleguide.brandPersonality) && (
        <div
          className="relative overflow-hidden rounded-2xl p-8 lg:p-10"
          style={{
            background: `linear-gradient(135deg, var(--portal-secondary), color-mix(in srgb, var(--portal-secondary) 85%, var(--portal-primary)))`,
          }}
        >
          <div className="relative">
            {!!styleguide.brandArchetype && (
              <Badge className="bg-white/15 text-white/80 border-white/10 mb-4 text-[10px]">
                {String(styleguide.brandArchetype)}
              </Badge>
            )}
            {!!styleguide.brandStory && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/40 mb-3">
                  Markengeschichte
                </p>
                <p className="text-base text-white/90 leading-relaxed max-w-3xl">
                  <span className="text-4xl font-serif float-left mr-3 mt-1 leading-[0.8] text-white">
                    {String(styleguide.brandStory)[0]}
                  </span>
                  {String(styleguide.brandStory).slice(1)}
                </p>
              </div>
            )}
            {!!styleguide.brandPersonality && (
              <div className="mt-6 pt-6 border-t border-white/10">
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-white/40 mb-3">
                  Markenpersönlichkeit
                </p>
                <p className="text-sm text-white/70 leading-relaxed">
                  {String(styleguide.brandPersonality)}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Brand Values */}
      {brandValues.length > 0 && (
        <div className="rounded-2xl border border-slate-100 bg-white p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: "color-mix(in srgb, var(--portal-primary) 10%, transparent)" }}>
              <Gem className="h-4 w-4" style={{ color: "var(--portal-primary)" }} />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Markenwerte
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {brandValues.map((value, i) => (
              <span
                key={i}
                className="inline-flex items-center rounded-full px-4 py-2 text-sm font-medium"
                style={{
                  backgroundColor:
                    "color-mix(in srgb, var(--portal-primary) 8%, transparent)",
                  color: "var(--portal-primary)",
                }}
              >
                {value}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Color Palette */}
      {colors.length > 0 && (
        <div className="rounded-2xl border border-slate-100 bg-white p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: "color-mix(in srgb, var(--portal-primary) 10%, transparent)" }}>
              <Palette className="h-4 w-4" style={{ color: "var(--portal-primary)" }} />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Farbpalette
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-5">
            {colors.map((color, i) => {
              const usage = colorUsage[i] as
                | Record<string, unknown>
                | undefined;
              return (
                <div key={i} className="group text-center">
                  <div
                    className="mx-auto h-20 w-20 rounded-2xl shadow-lg transition-transform duration-300 group-hover:scale-110 group-hover:shadow-xl"
                    style={{
                      backgroundColor: color,
                      boxShadow: `0 8px 25px ${color}40`,
                    }}
                  />
                  <p className="mt-3 text-xs font-mono text-slate-500">
                    {color}
                  </p>
                  {!!usage?.usage && (
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {String(usage.usage)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Typography */}
      {Object.keys(typography).length > 0 && (
        <div className="rounded-2xl border border-slate-100 bg-white p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: "color-mix(in srgb, var(--portal-accent) 10%, transparent)" }}>
              <Type className="h-4 w-4" style={{ color: "var(--portal-accent)" }} />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Typografie
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {!!typography.headingFont && (
              <div className="rounded-xl bg-slate-50/80 p-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-3">
                  Überschrift
                </p>
                <p className="text-2xl font-bold text-slate-900">
                  {String(typography.headingFont)}
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-200">
                  Aa Bb Cc
                </p>
              </div>
            )}
            {!!typography.bodyFont && (
              <div className="rounded-xl bg-slate-50/80 p-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-3">
                  Fließtext
                </p>
                <p className="text-2xl font-bold text-slate-900">
                  {String(typography.bodyFont)}
                </p>
                <p className="mt-2 text-3xl font-bold text-slate-200">
                  Aa Bb Cc
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tone of Voice */}
      {!!styleguide.toneOfVoice && (
        <div className="rounded-2xl border border-slate-100 bg-white p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100">
              <MessageCircle className="h-4 w-4 text-slate-500" />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Tonalität
            </p>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">
            {String(styleguide.toneOfVoice)}
          </p>
          {!!styleguide.addressForm && (
            <div className="mt-4 inline-flex items-center rounded-full bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
              Anrede: {String(styleguide.addressForm)}
            </div>
          )}
        </div>
      )}

      {/* Imagery Style */}
      {!!styleguide.imageryStyle && (
        <div className="rounded-2xl border border-slate-100 bg-white p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: "color-mix(in srgb, var(--portal-primary) 10%, transparent)" }}>
              <ImageIcon className="h-4 w-4" style={{ color: "var(--portal-primary)" }} />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Bildsprache
            </p>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">
            {String(styleguide.imageryStyle)}
          </p>
        </div>
      )}

      {/* Positioning */}
      {!!styleguide.positioning && (
        <div
          className="rounded-2xl p-6 border"
          style={{
            borderColor:
              "color-mix(in srgb, var(--portal-primary) 15%, transparent)",
            backgroundColor:
              "color-mix(in srgb, var(--portal-primary) 3%, white)",
          }}
        >
          <div className="flex items-center gap-3 mb-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ backgroundColor: "color-mix(in srgb, var(--portal-primary) 10%, transparent)" }}>
              <Target className="h-4 w-4" style={{ color: "var(--portal-primary)" }} />
            </div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400">
              Positionierung
            </p>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">
            {String(styleguide.positioning)}
          </p>
        </div>
      )}

      {hasHtml === null && (
        <div className="text-center py-4">
          <Loader2 className="h-5 w-5 animate-spin mx-auto text-slate-300" />
        </div>
      )}
    </div>
  );
}
