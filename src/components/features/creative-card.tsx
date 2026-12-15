"use client";

import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Check,
  X,
  RefreshCw,
  Pencil,
  Save,
  Loader2,
  Calendar,
  Play,
} from "lucide-react";
import type { GeneratedCreativeData } from "@/types";
import { getCreativeAspectRatio } from "@/lib/format-aspect-ratio";
import { getCampaignTypeConfig } from "@/lib/campaign-type-labels";

interface CreativeCardProps {
  creative: GeneratedCreativeData;
  onApprove?: (id: string) => void;
  onReject?: (id: string) => void;
  onRegenerate?: (id: string) => void;
  onEdit?: (id: string, fields: { headline?: string; primaryText?: string; callToAction?: string }) => void;
  onImageReady?: (id: string) => void;
  showActions?: boolean;
}

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  GENERATING: { bg: "bg-amber-100 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400", label: "Bild wird geladen" },
  IMAGES_PENDING: { bg: "bg-amber-100 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400", label: "Bild wird geladen" },
  GENERATED: { bg: "bg-muted", text: "text-muted-foreground", label: "Bereit" },
  APPROVED: { bg: "bg-emerald-100 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-400", label: "Freigegeben" },
  REJECTED: { bg: "bg-red-100 dark:bg-red-950/40", text: "text-red-700 dark:text-red-400", label: "Abgelehnt" },
};

const PLATFORM_COLORS: Record<string, string> = {
  Instagram: "bg-pink-100 text-pink-700 dark:bg-pink-950/40 dark:text-pink-400",
  Facebook: "bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400",
  TikTok: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  LinkedIn: "bg-sky-100 text-sky-700 dark:bg-sky-950/40 dark:text-sky-400",
  YouTube: "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400",
  Pinterest: "bg-rose-100 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400",
};

export function CreativeCard({
  creative,
  onApprove,
  onReject,
  onRegenerate,
  onEdit,
  onImageReady,
  showActions = true,
}: CreativeCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editHeadline, setEditHeadline] = useState(creative.headline);
  const [editText, setEditText] = useState(creative.primaryText);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isCheckingImage, setIsCheckingImage] = useState(false);
  const [localImageUrl, setLocalImageUrl] = useState<string | null>(creative.imageUrl);
  const [localStatus, setLocalStatus] = useState(creative.status);

  const effectiveStatus = localImageUrl && localStatus === "GENERATING" ? "GENERATED" : localStatus;
  const status = STATUS_STYLES[effectiveStatus] || STATUS_STYLES.GENERATED;
  const isGenerating = effectiveStatus === "GENERATING";
  const displayImageUrl = localImageUrl || creative.imageUrl;

  const handleCheckImage = async () => {
    setIsCheckingImage(true);
    try {
      const res = await fetch("/api/ai/creatives/check-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId: creative.id }),
      });
      const data = await res.json();
      if (data.status === "ready" && data.imageUrl) {
        setLocalImageUrl(data.imageUrl);
        setLocalStatus("GENERATED");
        onImageReady?.(creative.id);
      }
    } catch {
      // silently fail
    } finally {
      setIsCheckingImage(false);
    }
  };

  // Auto-poll for image when no image yet and task exists
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    const needsPolling = !displayImageUrl && creative.nanoBananaTaskId;

    // Always clean up previous interval
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }

    if (!needsPolling) return;

    const poll = () => {
      fetch("/api/ai/creatives/check-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creativeId: creative.id }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.status === "ready" && data.imageUrl) {
            setLocalImageUrl(data.imageUrl);
            setLocalStatus("GENERATED");
            onImageReady?.(creative.id);
            if (pollRef.current) {
              clearInterval(pollRef.current);
              pollRef.current = null;
            }
          }
        })
        .catch(() => {});
    };

    poll(); // Immediate first check
    pollRef.current = setInterval(poll, 5000);

    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [displayImageUrl, creative.nanoBananaTaskId, creative.id, onImageReady]);

  const scheduledDate = new Date(creative.scheduledDate);

  const handleSaveEdit = () => {
    onEdit?.(creative.id, {
      headline: editHeadline,
      primaryText: editText,
    });
    setIsEditing(false);
  };

  const handleRegenerate = async () => {
    setIsRegenerating(true);
    onRegenerate?.(creative.id);
    // Parent will update via polling, reset local state after a short delay
    setTimeout(() => setIsRegenerating(false), 3000);
  };

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-100 bg-white transition-all duration-300 hover:shadow-lg hover:-translate-y-0.5">
      {/* Media area */}
      <div
        className="relative w-full overflow-hidden bg-slate-50"
        style={{ aspectRatio: getCreativeAspectRatio(creative.format, creative.platform) }}
      >
        {(() => {
          const isVideo = creative.mediaType === "video" || !!creative.videoUrl;
          if (isVideo && creative.videoUrl) {
            return (
              <video
                src={creative.videoUrl}
                poster={creative.thumbnailUrl || displayImageUrl || undefined}
                controls
                preload="metadata"
                playsInline
                className="h-full w-full object-cover"
              />
            );
          }
          if (isVideo && (creative.thumbnailUrl || displayImageUrl)) {
            return (
              <>
                <img
                  src={creative.thumbnailUrl || displayImageUrl || ""}
                  alt={creative.headline}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 shadow-lg">
                    <Play className="h-6 w-6 text-slate-800 ml-0.5" />
                  </div>
                </div>
              </>
            );
          }
          if (displayImageUrl) {
            return (
              <img
                src={displayImageUrl}
                alt={creative.headline}
                className="h-full w-full object-cover"
              />
            );
          }
          return (
            <div className="flex h-full w-full flex-col items-center justify-center gap-2">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground/50" />
              <span className="text-xs text-muted-foreground/50">
                Bild wird geladen...
              </span>
              {creative.nanoBananaTaskId && !isCheckingImage && (
                <button
                  onClick={handleCheckImage}
                  className="mt-2 text-xs text-indigo-500 hover:text-indigo-600 underline transition-colors"
                >
                  Jetzt prüfen
                </button>
              )}
            </div>
          );
        })()}

        {/* Status badge overlay */}
        <div className="absolute left-3 top-3">
          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${status.bg} ${status.text}`}>
            {status.label}
          </span>
        </div>
      </div>

      {/* Content */}
      <div className="p-4">
        {/* Badges row */}
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Badge
            variant="secondary"
            className={`rounded-full text-[10px] font-medium ${PLATFORM_COLORS[creative.platform] || ""}`}
          >
            {creative.platform}
          </Badge>
          <Badge variant="outline" className="rounded-full text-[10px]">
            {creative.format}
          </Badge>
          <Badge variant="outline" className="rounded-full text-[10px] border-dashed">
            {creative.pillar}
          </Badge>
          {(() => {
            const ctConfig = getCampaignTypeConfig(creative.campaignType);
            if (!ctConfig) return null;
            return (
              <Badge className={`rounded-full text-[10px] font-medium border ${ctConfig.badgeClass}`}>
                {ctConfig.icon} {ctConfig.label}
              </Badge>
            );
          })()}
        </div>

        {/* Headline */}
        {isEditing ? (
          <Input
            value={editHeadline}
            onChange={(e) => setEditHeadline(e.target.value)}
            className="mb-2 rounded-lg text-sm font-semibold"
          />
        ) : (
          <h4 className="mb-1 text-sm font-semibold leading-snug">
            {creative.headline}
          </h4>
        )}

        {/* Primary text */}
        {isEditing ? (
          <Textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            rows={3}
            className="mb-2 rounded-lg resize-none text-xs"
          />
        ) : (
          <p className="mb-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
            {creative.primaryText}
          </p>
        )}

        {/* Website URL */}
        {creative.websiteUrl && creative.websiteUrl.length > 0 && (
          <p className="mb-2 flex items-center gap-1 text-[10px] text-indigo-600 truncate">
            <span className="shrink-0">🔗</span>
            <span className="truncate">{creative.websiteUrl}</span>
          </p>
        )}

        {/* CTA + Date */}
        <div className="flex items-center justify-between">
          <span className="rounded-md bg-orange-100 px-2.5 py-1 text-[10px] font-semibold text-orange-700">
            {creative.callToAction.replace(/_/g, " ")}
          </span>
          <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <Calendar className="h-3 w-3" />
            {scheduledDate.toLocaleDateString("de-DE", {
              day: "2-digit",
              month: "2-digit",
            })}
          </span>
        </div>

        {/* Actions */}
        {showActions && !isGenerating && (
          <div className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-3">
            {isEditing ? (
              <>
                <Button
                  size="sm"
                  variant="default"
                  onClick={handleSaveEdit}
                  className="h-7 rounded-lg px-2.5 text-xs"
                >
                  <Save className="mr-1 h-3 w-3" />
                  Speichern
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setIsEditing(false);
                    setEditHeadline(creative.headline);
                    setEditText(creative.primaryText);
                  }}
                  className="h-7 rounded-lg px-2.5 text-xs"
                >
                  Abbrechen
                </Button>
              </>
            ) : (
              <>
                {creative.status !== "APPROVED" && (
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => onApprove?.(creative.id)}
                    className="h-7 rounded-lg px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700"
                  >
                    <Check className="mr-1 h-3 w-3" />
                    Freigeben
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setIsEditing(true)}
                  className="h-7 rounded-lg px-2 text-xs"
                >
                  <Pencil className="h-3 w-3" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={handleRegenerate}
                  disabled={isRegenerating}
                  className="h-7 rounded-lg px-2 text-xs"
                >
                  {isRegenerating ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3 w-3" />
                  )}
                </Button>
                {creative.status !== "REJECTED" && creative.status !== "APPROVED" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onReject?.(creative.id)}
                    className="h-7 rounded-lg px-2 text-xs text-red-500 hover:text-red-600"
                  >
                    <X className="h-3 w-3" />
                  </Button>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

