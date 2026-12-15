"use client";

import { useState, useEffect, useCallback } from "react";
import { usePortal } from "@/components/portal/portal-provider";
import { PortalNoteInline } from "@/components/portal/portal-note-inline";
import { usePortalBg } from "@/components/portal/portal-bg-context";
import { Badge } from "@/components/ui/badge";
import { getCreativeAspectRatio } from "@/lib/format-aspect-ratio";
import { getCampaignTypeConfig } from "@/lib/campaign-type-labels";
import {
  Loader2, Check, Play, Clock, MessageSquare, Send,
  AlertTriangle, CheckCircle2, Edit3, ChevronDown, ChevronUp,
  Calendar,
} from "lucide-react";
import { toast } from "sonner";

// ── Types ──

interface Comment {
  id: string;
  content: string;
  authorType: "agency" | "client" | "system";
  authorName: string;
  createdAt: string;
}

interface Creative {
  id: string;
  headline: string;
  primaryText: string;
  description: string | null;
  mediaType: string;
  imageUrl: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  videoDuration: number | null;
  platform: string;
  format: string;
  status: string;
  approvalStatus: string;
  lifecycleStatus: string;
  scheduledDate: string | null;
  agencyNote: string | null;
  campaignType: string | null;
  callToAction: string | null;
  websiteUrl: string | null;
  displayLink: string | null;
  comments: Comment[];
}

interface Stats {
  total: number;
  pendingApproval: number;
  approved: number;
  changesRequested: number;
}

// ── Status Config ──

const approvalLabels: Record<string, string> = {
  pending_client: "Wartet auf Ihre Freigabe",
  approved: "Freigegeben",
  changes_requested: "Änderungen angefordert",
  not_requested: "In Bearbeitung",
};

const approvalColors: Record<string, string> = {
  pending_client: "#F59E0B",
  approved: "#10B981",
  changes_requested: "#EF4444",
  not_requested: "#94A3B8",
};

const approvalIcons: Record<string, typeof AlertTriangle> = {
  pending_client: Clock,
  approved: CheckCircle2,
  changes_requested: Edit3,
  not_requested: Clock,
};

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0
    ? `${mins}:${secs.toString().padStart(2, "0")}`
    : `0:${secs.toString().padStart(2, "0")}`;
}

function formatDate(date: string): string {
  return new Date(date).toLocaleDateString("de-DE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function timeAgo(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `vor ${mins} Min.`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  return `vor ${days} Tag${days > 1 ? "en" : ""}`;
}

// ── CTA Label Mapping (Meta API values → German labels) ──

const CTA_LABELS: Record<string, string> = {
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

// ── Creative Card — Meta Ad Preview Style ──

function CreativeCard({
  creative,
  token,
  onUpdate,
  clientName,
  clientLogo,
  clientWebsite,
}: {
  creative: Creative;
  token: string;
  onUpdate: () => void;
  clientName: string;
  clientLogo: string | null;
  clientWebsite: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const [textExpanded, setTextExpanded] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [showChangeForm, setShowChangeForm] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [commenting, setCommenting] = useState(false);

  const isVideo = creative.mediaType === "video";
  const isPending = creative.approvalStatus === "pending_client";
  const isChangesRequested = creative.approvalStatus === "changes_requested";
  const isInstagram = creative.platform?.toLowerCase().includes("instagram");
  const primaryText = creative.primaryText || "";
  const isTextLong = primaryText.length > 125;
  const displayText = textExpanded || !isTextLong ? primaryText : primaryText.slice(0, 125).trimEnd();

  const ctaLabel = CTA_LABELS[creative.callToAction || "LEARN_MORE"] || "Mehr erfahren";
  const effectiveWebsiteUrl = creative.websiteUrl || clientWebsite || "";
  const displayUrl = creative.displayLink
    || (() => {
      if (!effectiveWebsiteUrl) return "";
      try { return new URL(effectiveWebsiteUrl).hostname.replace("www.", "").toUpperCase(); }
      catch { return effectiveWebsiteUrl.replace(/^https?:\/\/(www\.)?/, "").split("/")[0].toUpperCase(); }
    })();

  async function handleAction(action: "approve" | "request_changes" | "reject", comment?: string) {
    setUpdating(true);
    try {
      const res = await fetch(`/api/portal/${token}/creatives`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId: creative.id, action, comment }),
      });
      if (res.ok) {
        const labels = { approve: "Freigegeben", request_changes: "Änderungen gesendet", reject: "Abgelehnt" };
        toast.success(labels[action]);
        setShowChangeForm(false);
        setChangeNote("");
        onUpdate();
      } else {
        toast.error("Fehler beim Aktualisieren");
      }
    } catch {
      toast.error("Ein Fehler ist aufgetreten");
    } finally {
      setUpdating(false);
    }
  }

  async function handleComment() {
    if (!commentText.trim()) return;
    setCommenting(true);
    try {
      const res = await fetch(`/api/portal/${token}/creatives`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId: creative.id, content: commentText }),
      });
      if (res.ok) {
        toast.success("Kommentar gesendet");
        setCommentText("");
        onUpdate();
      }
    } catch {
      toast.error("Fehler beim Kommentieren");
    } finally {
      setCommenting(false);
    }
  }

  const clientComments = creative.comments?.filter((c) => c.authorType !== "system") || [];

  // ── Media Element (shared between FB and IG layouts) ──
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
        if (!isVideo && creative.imageUrl) {
          return <img src={creative.imageUrl} alt={creative.headline} className="h-full w-full object-cover" />;
        }
        if (isVideo && thumb) {
          return (
            <>
              <img src={thumb} alt={creative.headline} className="h-full w-full object-cover" />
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

  // ── CTA Button (clickable, links to websiteUrl) ──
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
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white transition-all duration-300 hover:shadow-md break-inside-avoid">

      {/* ═══ META AD PREVIEW ═══ */}
      <div className="bg-white">

        {/* ── Ad Header: Profile + Page Name + Sponsored ── */}
        <div className="flex items-center gap-2.5 px-4 pt-3.5 pb-2">
          {clientLogo ? (
            <img src={clientLogo} alt="" className="h-9 w-9 rounded-full object-cover border border-slate-100" />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-200 text-[11px] font-bold text-slate-500">
              {clientName.charAt(0)}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold text-slate-900 leading-tight truncate">{clientName}</p>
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
          /* Instagram shows NO headline, NO description, NO display URL — only: */
          /* Image → CTA (full-width) → Action bar → Caption */
          <>
            {/* Image/Video (directly below header) */}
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
            <div className="flex items-center justify-between px-4 py-2.5">
              <div className="flex items-center gap-4">
                <svg className="h-[22px] w-[22px] text-slate-800" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                <MessageSquare className="h-[21px] w-[21px] text-slate-800" />
                <Send className="h-[20px] w-[20px] text-slate-800 -rotate-45" />
              </div>
              {/* Bookmark icon (right side) */}
              <svg className="h-[22px] w-[22px] text-slate-800" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
              </svg>
            </div>

            {/* Instagram Caption: username + primary text */}
            {primaryText && (
              <div className="px-4 pb-3">
                <p className="text-[13px] text-slate-900 leading-relaxed">
                  <span className="font-semibold">{clientName} </span>
                  {displayText}
                  {isTextLong && !textExpanded && (
                    <>
                      {"... "}
                      <button onClick={() => setTextExpanded(true)} className="text-slate-400 hover:text-slate-600 font-normal">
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
            {/* Primary Text (above image — Facebook style) */}
            {primaryText && (
              <div className="px-4 pb-2.5">
                <p className="text-[14px] text-slate-800 leading-relaxed">
                  {displayText}
                  {isTextLong && !textExpanded && (
                    <>
                      {"... "}
                      <button onClick={() => setTextExpanded(true)} className="text-slate-400 hover:text-slate-600">
                        Mehr anzeigen
                      </button>
                    </>
                  )}
                </p>
              </div>
            )}

            {/* Image/Video */}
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
              {/* CTA Button */}
              <div className="shrink-0">{CtaButton}</div>
            </div>

            {/* Facebook Engagement Bar */}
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
          </>
        )}
      </div>

      {/* ═══ ZOVANY OVERLAY — Status, Campaign Type, Actions ═══ */}
      <div className="border-t border-slate-100 bg-slate-50/50">
        <div className="px-4 py-3 space-y-3">

          {/* Status + Campaign Type + Scheduled Date */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Approval Status */}
            <div
              className="flex items-center gap-1.5 rounded-full px-2.5 py-1"
              style={{
                backgroundColor: `${approvalColors[creative.approvalStatus] || "#94A3B8"}15`,
                border: `1px solid ${approvalColors[creative.approvalStatus] || "#94A3B8"}30`,
              }}
            >
              {(() => { const Icon = approvalIcons[creative.approvalStatus] || Clock; return <Icon className="h-3 w-3" style={{ color: approvalColors[creative.approvalStatus] }} />; })()}
              <span className="text-[10px] font-semibold" style={{ color: approvalColors[creative.approvalStatus] }}>
                {approvalLabels[creative.approvalStatus] || creative.approvalStatus}
              </span>
            </div>

            {/* Campaign Type Badge */}
            {(() => {
              const ctConfig = getCampaignTypeConfig(creative.campaignType);
              if (!ctConfig) return null;
              return (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border"
                  style={{
                    backgroundColor: `${ctConfig.color}15`,
                    color: ctConfig.color,
                    borderColor: `${ctConfig.color}30`,
                  }}
                >
                  {ctConfig.icon} {ctConfig.label}
                </span>
              );
            })()}

            {/* Scheduled Date */}
            {creative.scheduledDate && (
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                creative.approvalStatus === "approved"
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-indigo-50 text-indigo-700 border border-indigo-200"
              }`}>
                <Calendar className="h-2.5 w-2.5" />
                {formatDate(creative.scheduledDate)}
              </span>
            )}
          </div>

          {/* Agency explanation */}
          {creative.agencyNote && (
            <div className="rounded-xl bg-white p-3 border border-slate-100">
              <p className="text-[10px] font-medium text-slate-400 uppercase tracking-wider mb-1">
                Warum dieses Creative?
              </p>
              <p className="text-xs text-slate-600 leading-relaxed">
                {creative.agencyNote}
              </p>
            </div>
          )}

          {/* Changes requested banner */}
          {isChangesRequested && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 border border-red-100">
              <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-xs font-medium text-red-700">Änderungen angefordert</p>
                <p className="text-[11px] text-red-600 mt-0.5">Ihre Agentur arbeitet an den gewünschten Änderungen.</p>
              </div>
            </div>
          )}

          {/* Approval Actions */}
          {isPending && !showChangeForm && (
            <div className="flex gap-2">
              <button
                onClick={() => handleAction("approve")}
                disabled={updating}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-medium text-white transition-all hover:opacity-90 active:scale-[0.98]"
                style={{ backgroundColor: "#10B981" }}
              >
                {updating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                Freigeben
              </button>
              <button
                onClick={() => setShowChangeForm(true)}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 py-2.5 text-xs font-medium transition-all hover:bg-slate-50 active:scale-[0.98]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Änderungen
              </button>
            </div>
          )}

          {/* Change request form */}
          {showChangeForm && (
            <div className="space-y-2">
              <textarea
                value={changeNote}
                onChange={(e) => setChangeNote(e.target.value)}
                placeholder="Beschreiben Sie die gewünschten Änderungen..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-200 resize-none"
                rows={3}
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  onClick={() => handleAction("request_changes", changeNote)}
                  disabled={updating || !changeNote.trim()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-white transition-all hover:opacity-90 disabled:opacity-50"
                  style={{ backgroundColor: "var(--portal-primary)" }}
                >
                  {updating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Absenden
                </button>
                <button
                  onClick={() => { setShowChangeForm(false); setChangeNote(""); }}
                  className="rounded-xl bg-white border border-slate-200 px-4 py-2 text-xs text-slate-500 hover:bg-slate-50"
                >
                  Abbrechen
                </button>
              </div>
            </div>
          )}

          {/* Comments section */}
          {(clientComments.length > 0 || creative.approvalStatus !== "not_requested") && (
            <div className="border-t border-slate-100 pt-3">
              <button
                onClick={() => setExpanded(!expanded)}
                className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-600 transition-colors"
              >
                <MessageSquare className="h-3 w-3" />
                {clientComments.length} Kommentar{clientComments.length !== 1 ? "e" : ""}
                {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              </button>

              {expanded && (
                <div className="mt-2 space-y-2">
                  {clientComments.map((comment) => (
                    <div
                      key={comment.id}
                      className={`rounded-lg p-2 text-xs ${
                        comment.authorType === "client"
                          ? "bg-blue-50 border border-blue-100"
                          : "bg-white border border-slate-100"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-medium text-slate-700">
                          {comment.authorType === "agency" ? "Ihre Agentur" : "Sie"}
                        </span>
                        <span className="text-[10px] text-slate-400">{timeAgo(comment.createdAt)}</span>
                      </div>
                      <p className="text-slate-600">{comment.content}</p>
                    </div>
                  ))}

                  <div className="flex gap-2 mt-2">
                    <input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder="Kommentar schreiben..."
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-orange-200"
                      onKeyDown={(e) => e.key === "Enter" && handleComment()}
                    />
                    <button
                      onClick={handleComment}
                      disabled={commenting || !commentText.trim()}
                      className="rounded-lg px-3 py-1.5 text-xs text-white disabled:opacity-50"
                      style={{ backgroundColor: "var(--portal-primary)" }}
                    >
                      {commenting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main Page ──

export default function PortalCreativesPage() {
  const { client, token, branding, logos, loading } = usePortal();
  const { setColors, resetToAgency } = usePortalBg();
  const [filter, setFilter] = useState<string>("ALL");
  const [creatives, setCreatives] = useState<Creative[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 0, pendingApproval: 0, approved: 0, changesRequested: 0 });
  const [loadingCreatives, setLoadingCreatives] = useState(true);
  const [notes, setNotes] = useState<Array<{ id: string; content: string; createdAt: string }>>([]);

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

  const loadCreatives = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`/api/portal/${token}/creatives`);
      if (res.ok) {
        const data = await res.json();
        setCreatives(data.creatives || []);
        setStats(data.stats || { total: 0, pendingApproval: 0, approved: 0, changesRequested: 0 });
      }
    } catch {
      // Fallback to old data from portal provider
    } finally {
      setLoadingCreatives(false);
    }
  }, [token]);

  useEffect(() => {
    loadCreatives();
  }, [loadCreatives]);

  useEffect(() => {
    if (!token) return;
    fetch(`/api/portal/${token}/notes?context=creatives`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => setNotes(Array.isArray(data) ? data : []))
      .catch(() => setNotes([]));
  }, [token]);

  if (loading || loadingCreatives) {
    return (
      <div className="flex items-center justify-center py-32">
        <Loader2 className="h-8 w-8 animate-spin" style={{ color: "var(--portal-primary)" }} />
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

  const filtered = filter === "ALL"
    ? creatives
    : creatives.filter((c) => c.approvalStatus === filter);

  const filterOptions = [
    { value: "ALL", label: "Alle", count: stats.total },
    { value: "pending_client", label: "Zur Freigabe", count: stats.pendingApproval },
    { value: "approved", label: "Freigegeben", count: stats.approved },
    { value: "changes_requested", label: "Änderungen", count: stats.changesRequested },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-400 mb-1">
          Creatives
        </p>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          Ihre Anzeigen
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Prüfen, kommentieren und geben Sie Ihre Creatives frei
        </p>
      </div>

      {/* Stats bar */}
      {stats.total > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-white border border-slate-100 p-3">
            <p className="text-2xl font-bold text-slate-900">{stats.total}</p>
            <p className="text-[10px] text-slate-400 uppercase tracking-wider">Gesamt</p>
          </div>
          <div className="rounded-xl bg-amber-50 border border-amber-100 p-3">
            <p className="text-2xl font-bold text-amber-600">{stats.pendingApproval}</p>
            <p className="text-[10px] text-amber-500 uppercase tracking-wider">Zur Freigabe</p>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-3">
            <p className="text-2xl font-bold text-emerald-600">{stats.approved}</p>
            <p className="text-[10px] text-emerald-500 uppercase tracking-wider">Freigegeben</p>
          </div>
          <div className="rounded-xl bg-red-50 border border-red-100 p-3">
            <p className="text-2xl font-bold text-red-600">{stats.changesRequested}</p>
            <p className="text-[10px] text-red-500 uppercase tracking-wider">In Überarbeitung</p>
          </div>
        </div>
      )}

      {/* Urgent banner */}
      {stats.pendingApproval > 0 && (
        <div
          className="flex items-center gap-3 rounded-xl p-4 border"
          style={{
            backgroundColor: "color-mix(in srgb, var(--portal-primary) 5%, transparent)",
            borderColor: "color-mix(in srgb, var(--portal-primary) 20%, transparent)",
          }}
        >
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg shrink-0"
            style={{ backgroundColor: "var(--portal-primary)" }}
          >
            <Clock className="h-4 w-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-900">
              {stats.pendingApproval} Creative{stats.pendingApproval > 1 ? "s" : ""} warten auf Ihre Freigabe
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Bitte prüfen und freigeben, damit wir rechtzeitig veröffentlichen können.
            </p>
          </div>
        </div>
      )}

      {/* Agency Notes */}
      <PortalNoteInline notes={notes} agencyName={branding?.name} />

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2">
        {filterOptions.map((opt) => (
          <button
            key={opt.value}
            onClick={() => setFilter(opt.value)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium transition-all duration-200 ${
              filter === opt.value
                ? "text-white"
                : "text-slate-500 bg-slate-100/80 hover:bg-slate-100"
            }`}
            style={
              filter === opt.value
                ? { backgroundColor: "var(--portal-primary)" }
                : undefined
            }
          >
            {opt.label}
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                filter === opt.value
                  ? "bg-white/20 text-white"
                  : "bg-slate-200/80 text-slate-500"
              }`}
            >
              {opt.count}
            </span>
          </button>
        ))}
      </div>

      {/* Creatives Grid */}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/30 py-20">
          <div
            className="h-3 w-10 rounded-full mb-5"
            style={{
              backgroundColor: "color-mix(in srgb, var(--portal-primary) 20%, transparent)",
            }}
          />
          <p className="text-sm font-medium text-slate-900">Keine Creatives</p>
          <p className="mt-1 text-xs text-slate-400">
            {filter === "ALL"
              ? "Creatives werden hier angezeigt, sobald sie von Ihrer Agentur bereitgestellt wurden."
              : "Keine Creatives mit diesem Filter gefunden."}
          </p>
        </div>
      ) : (
        <div className="columns-1 gap-5 sm:columns-2 lg:columns-3 [&>*]:mb-5 [&>*]:break-inside-avoid">
          {filtered.map((creative) => (
            <CreativeCard
              key={creative.id}
              creative={creative}
              token={token!}
              onUpdate={loadCreatives}
              clientName={client?.name || ""}
              clientLogo={client?.logoUrl || null}
              clientWebsite={client?.website || null}
            />
          ))}
        </div>
      )}
    </div>
  );
}
