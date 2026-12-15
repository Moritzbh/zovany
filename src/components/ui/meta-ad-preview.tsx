"use client";

import { useState } from "react";
import { Play, MessageSquare, Send } from "lucide-react";
import { getCreativeAspectRatio } from "@/lib/format-aspect-ratio";

const TEXT_TRUNCATE_LENGTH = 125;

// ── CTA Label Mapping (Meta API values → German labels) ──

export const CTA_LABELS: Record<string, string> = {
  SHOP_NOW: "Jetzt einkaufen",
  LEARN_MORE: "Mehr erfahren",
  SIGN_UP: "Registrieren",
  BOOK_NOW: "Jetzt buchen",
  CONTACT_US: "Kontaktiere uns",
  DOWNLOAD: "Herunterladen",
  GET_OFFER: "Angebot erhalten",
  GET_QUOTE: "Angebot anfordern",
  SUBSCRIBE: "Abonnieren",
  WATCH_MORE: "Mehr ansehen",
  APPLY_NOW: "Jetzt bewerben",
  ORDER_NOW: "Jetzt bestellen",
  SEND_MESSAGE: "Nachricht senden",
};

// ── Types ──

export interface MetaAdCreative {
  headline: string;
  primaryText: string;
  description?: string | null;
  mediaType?: string | null;
  imageUrl: string | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  platform: string;
  format: string;
  callToAction?: string | null;
  websiteUrl?: string | null;
  displayLink?: string | null;
}

export interface MetaAdPreviewProps {
  creative: MetaAdCreative;
  /** Page name shown in the ad header (client/brand name) */
  pageName: string;
  /** Page logo URL */
  pageLogo?: string | null;
  /** Fallback website URL when creative has none */
  fallbackWebsiteUrl?: string | null;
  /** Hide engagement bar (likes, comments, share) */
  hideEngagement?: boolean;
  /** Additional className for the outer wrapper */
  className?: string;
}

// ── Component ──

export function MetaAdPreview({
  creative,
  pageName,
  pageLogo,
  fallbackWebsiteUrl,
  hideEngagement = false,
  className = "",
}: MetaAdPreviewProps) {
  const [textExpanded, setTextExpanded] = useState(false);
  // Track image load failures so unrenderable URLs (CORS, 4xx, expired blob,
  // wrong content-type) fall back to the existing media placeholder instead
  // of showing the browser's broken-image icon.
  const [mediaFailed, setMediaFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const isVideo = creative.mediaType === "video" || !!creative.videoUrl;
  const isInstagram = creative.platform?.toLowerCase().includes("instagram");

  const ctaLabel = CTA_LABELS[creative.callToAction || "LEARN_MORE"] || "Mehr erfahren";
  const primaryText = creative.primaryText || "";
  const isTextLong = primaryText.length > TEXT_TRUNCATE_LENGTH;
  const displayText = textExpanded || !isTextLong
    ? primaryText
    : primaryText.slice(0, TEXT_TRUNCATE_LENGTH).trimEnd();
  const effectiveWebsiteUrl = creative.websiteUrl || fallbackWebsiteUrl || "";
  const displayUrl = creative.displayLink
    || (() => {
      if (!effectiveWebsiteUrl) return "";
      try { return new URL(effectiveWebsiteUrl).hostname.replace("www.", "").toUpperCase(); }
      catch { return effectiveWebsiteUrl.replace(/^https?:\/\/(www\.)?/, "").split("/")[0].toUpperCase(); }
    })();

  // ── Media Element ──
  const MediaPreview = (
    <div
      className="relative bg-slate-100 overflow-hidden"
      style={{ aspectRatio: getCreativeAspectRatio(creative.format, creative.platform) }}
    >
      {(() => {
        const thumb = creative.thumbnailUrl || creative.imageUrl;
        if (isVideo && creative.videoUrl) {
          return (
            <video
              src={creative.videoUrl}
              poster={thumb || undefined}
              controls
              preload="metadata"
              className="h-full w-full object-cover"
              playsInline
            />
          );
        }
        if (!isVideo && creative.imageUrl && !mediaFailed) {
          return (
            <img
              src={creative.imageUrl}
              alt={creative.headline}
              onError={() => setMediaFailed(true)}
              className="h-full w-full object-cover"
            />
          );
        }
        if (isVideo && thumb && !mediaFailed) {
          return (
            <>
              <img
                src={thumb}
                alt={creative.headline}
                onError={() => setMediaFailed(true)}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 flex items-center justify-center bg-black/10">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-black/50 backdrop-blur-sm">
                  <Play className="h-6 w-6 text-white ml-0.5" />
                </div>
              </div>
            </>
          );
        }
        return (
          <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200">
            {isVideo ? (
              <>
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/80 shadow-sm mb-2">
                  <Play className="h-6 w-6 text-slate-400 ml-0.5" />
                </div>
                <span className="text-xs text-slate-400 font-medium">Video wird vorbereitet</span>
              </>
            ) : (
              <div className="h-10 w-10 rounded-xl bg-slate-200" />
            )}
          </div>
        );
      })()}
    </div>
  );

  // ── CTA Button (Facebook style — compact, right-aligned) ──
  const CtaButton = effectiveWebsiteUrl ? (
    <a
      href={effectiveWebsiteUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-4 py-2 text-[13px] font-semibold text-slate-800 transition-all hover:bg-slate-200 active:scale-[0.98] no-underline"
    >
      {ctaLabel}
    </a>
  ) : (
    <span className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-[13px] font-semibold text-slate-400">
      {ctaLabel}
    </span>
  );

  return (
    <div className={`overflow-hidden bg-white ${className}`}>
      {/* ── Ad Header: Profile + Page Name + Sponsored ── */}
      <div className="flex items-center gap-2.5 px-4 pt-3.5 pb-2">
        {pageLogo && !logoFailed ? (
          <img
            src={pageLogo}
            alt=""
            onError={() => setLogoFailed(true)}
            className="h-9 w-9 rounded-full object-cover border border-slate-100"
          />
        ) : (
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-500">
            {pageName.charAt(0)}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-slate-900 leading-tight truncate">{pageName}</p>
          <div className="flex items-center gap-1">
            <span className="text-[11px] text-slate-400">Gesponsert</span>
            <svg className="h-2.5 w-2.5 text-slate-400" viewBox="0 0 16 16" fill="currentColor">
              <path d="M8 0a8 8 0 1 0 0 16A8 8 0 0 0 8 0zm0 14.5a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13z" />
            </svg>
          </div>
        </div>
        {/* Platform indicator */}
        <div className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
          {isInstagram ? "Instagram" : "Facebook"}
        </div>
      </div>

      {isInstagram ? (
        /* ═══ INSTAGRAM LAYOUT ═══ */
        /* Instagram: NO headline, NO description, NO display URL */
        <>
          {MediaPreview}

          {/* Instagram CTA Banner (full-width, directly below image) */}
          {effectiveWebsiteUrl && (
            <a
              href={effectiveWebsiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-between bg-white border-b border-slate-100 px-4 py-2.5 text-[13px] font-semibold text-[#0095F6] transition-colors hover:bg-slate-50 no-underline"
            >
              <span>{ctaLabel}</span>
              <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </a>
          )}

          {/* Instagram Action Bar */}
          {!hideEngagement && (
            <div className="flex items-center justify-between px-4 py-2.5">
              <div className="flex items-center gap-4">
                <svg className="h-[22px] w-[22px] text-slate-800" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                <MessageSquare className="h-[21px] w-[21px] text-slate-800" />
                <Send className="h-[20px] w-[20px] text-slate-800 -rotate-45" />
              </div>
              <svg className="h-[22px] w-[22px] text-slate-800" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
            </div>
          )}

          {/* Instagram Caption */}
          {primaryText && (
            <div className="px-4 pb-3">
              <p className="text-[13px] text-slate-900 leading-relaxed">
                <span className="font-semibold">{pageName} </span>
                {displayText}
                {isTextLong && !textExpanded && (
                  <>
                    {"... "}
                    <button
                      onClick={() => setTextExpanded(true)}
                      className="text-slate-400 hover:text-slate-600 font-normal"
                    >
                      mehr
                    </button>
                  </>
                )}
              </p>
            </div>
          )}
        </>
      ) : (
        /* ═══ FACEBOOK LAYOUT ═══ */
        <>
          {/* Primary Text (above image) */}
          {primaryText && (
            <div className="px-4 pb-2.5">
              <p className="text-[14px] text-slate-800 leading-relaxed">
                {displayText}
                {isTextLong && !textExpanded && (
                  <>
                    {"... "}
                    <button
                      onClick={() => setTextExpanded(true)}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      Mehr anzeigen
                    </button>
                  </>
                )}
              </p>
            </div>
          )}

          {MediaPreview}

          {/* Facebook Info Bar (grey background with Headline + CTA) */}
          <div className="flex items-center gap-3 bg-[#F0F2F5] px-4 py-3">
            <div className="flex-1 min-w-0">
              {displayUrl && (
                <p className="text-[11px] font-normal text-slate-500 uppercase tracking-wide truncate">
                  {displayUrl}
                </p>
              )}
              <h3 className="text-[15px] font-semibold text-slate-900 leading-snug truncate">
                {creative.headline}
              </h3>
              {creative.description && (
                <p className="text-[13px] text-slate-500 truncate">{creative.description}</p>
              )}
            </div>
            <div className="shrink-0">{CtaButton}</div>
          </div>

          {/* Facebook Engagement Bar */}
          {!hideEngagement && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2">
              <div className="flex items-center gap-5">
                <span className="flex items-center gap-1.5 text-[13px] text-slate-500">
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3" />
                  </svg>
                  Gefällt mir
                </span>
                <span className="flex items-center gap-1.5 text-[13px] text-slate-500">
                  <MessageSquare className="h-4 w-4" />
                  Kommentieren
                </span>
                <span className="flex items-center gap-1.5 text-[13px] text-slate-500">
                  <Send className="h-4 w-4 -rotate-45" />
                  Teilen
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
