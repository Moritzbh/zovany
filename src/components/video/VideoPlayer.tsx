"use client";

import { Play, Clock, Film } from "lucide-react";
import { Badge } from "@/components/ui/badge";

interface VideoPlayerProps {
  videoUrl: string;
  thumbnailUrl?: string | null;
  duration?: number | null;
  format?: string;
  className?: string;
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return mins > 0
    ? `${mins}:${secs.toString().padStart(2, "0")}`
    : `0:${secs.toString().padStart(2, "0")}`;
}

export function VideoPlayer({
  videoUrl,
  thumbnailUrl,
  duration,
  format,
  className = "",
}: VideoPlayerProps) {
  return (
    <div className={`relative rounded-xl overflow-hidden bg-slate-900 ${className}`}>
      <video
        src={videoUrl}
        poster={thumbnailUrl || undefined}
        controls
        preload="metadata"
        className="w-full h-full object-cover"
        playsInline
      />

      {/* Overlay badges */}
      <div className="absolute top-2 right-2 flex flex-col items-end gap-1.5 pointer-events-none">
        {format && (
          <Badge
            variant="secondary"
            className="bg-black/50 text-white text-[10px] border-0 backdrop-blur-sm"
          >
            <Film className="h-2.5 w-2.5 mr-1" />
            {format}
          </Badge>
        )}
        {duration && (
          <Badge
            variant="secondary"
            className="bg-black/50 text-white text-[10px] border-0 backdrop-blur-sm"
          >
            <Clock className="h-2.5 w-2.5 mr-1" />
            {formatDuration(duration)}
          </Badge>
        )}
      </div>
    </div>
  );
}

interface VideoThumbnailProps {
  thumbnailUrl?: string | null;
  duration?: number | null;
  onClick?: () => void;
  className?: string;
}

export function VideoThumbnail({
  thumbnailUrl,
  duration,
  onClick,
  className = "",
}: VideoThumbnailProps) {
  return (
    <button
      onClick={onClick}
      className={`relative rounded-xl overflow-hidden bg-slate-100 group ${className}`}
    >
      {thumbnailUrl ? (
        <img
          src={thumbnailUrl}
          alt="Video thumbnail"
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-slate-100">
          <Film className="h-8 w-8 text-slate-300" />
        </div>
      )}

      {/* Play button overlay */}
      <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover:bg-black/30 transition-colors">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 shadow-lg group-hover:scale-110 transition-transform">
          <Play className="h-5 w-5 text-slate-800 ml-0.5" />
        </div>
      </div>

      {/* Duration badge */}
      {duration && (
        <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
          {formatDuration(duration)}
        </div>
      )}
    </button>
  );
}
