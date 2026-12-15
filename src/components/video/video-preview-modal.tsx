"use client";

import { useEffect, useRef, useCallback } from "react";
import { X, Film, Clock } from "lucide-react";

interface VideoPreviewModalProps {
  videoUrl: string;
  thumbnailUrl?: string | null;
  duration?: number | null;
  headline?: string;
  open: boolean;
  onClose: () => void;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0
    ? `${mins}:${secs.toString().padStart(2, "0")}`
    : `0:${secs.toString().padStart(2, "0")}`;
}

export function VideoPreviewModal({
  videoUrl,
  thumbnailUrl,
  duration,
  headline,
  open,
  onClose,
}: VideoPreviewModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);

  // Escape key to close
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  // Auto-play when opened
  useEffect(() => {
    if (open && videoRef.current) {
      videoRef.current.play().catch(() => {});
    }
    if (!open && videoRef.current) {
      videoRef.current.pause();
    }
  }, [open]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent) => {
      if (e.target === backdropRef.current) onClose();
    },
    [onClose],
  );

  if (!open) return null;

  return (
    <div
      ref={backdropRef}
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      {/* Close button */}
      <button
        onClick={onClose}
        className="absolute top-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
      >
        <X className="h-5 w-5" />
      </button>

      {/* Video container */}
      <div className="relative w-full max-w-4xl mx-4">
        {/* Headline */}
        {headline && (
          <p className="mb-3 text-sm font-medium text-white/80 truncate px-1">
            {headline}
          </p>
        )}

        <div className="relative overflow-hidden rounded-xl bg-black shadow-2xl">
          <video
            ref={videoRef}
            src={videoUrl}
            poster={thumbnailUrl || undefined}
            controls
            preload="auto"
            playsInline
            className="w-full max-h-[80vh] object-contain"
          />

          {/* Duration badge */}
          {duration && (
            <div className="absolute top-3 right-3 flex items-center gap-1 rounded-lg bg-black/60 px-2 py-1 text-xs font-medium text-white backdrop-blur-sm pointer-events-none">
              <Clock className="h-3 w-3" />
              {formatDuration(duration)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
