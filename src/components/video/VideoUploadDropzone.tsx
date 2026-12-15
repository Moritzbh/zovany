"use client";

import { useState, useCallback } from "react";
import { Upload, Film, Cloud, Loader2, CheckCircle, AlertCircle } from "lucide-react";
import { toast } from "sonner";

interface VideoUploadDropzoneProps {
  clientId: string;
  onUploadComplete: (video: {
    id: string;
    name: string;
    url: string;
    mimeType: string;
    size: number;
  }) => void;
}

type UploadState = "idle" | "uploading" | "success" | "error";
type ImportSource = "google_drive" | "dropbox";

export function VideoUploadDropzone({
  clientId,
  onUploadComplete,
}: VideoUploadDropzoneProps) {
  const [state, setState] = useState<UploadState>("idle");
  const [progress, setProgress] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [importUrl, setImportUrl] = useState("");
  const [importSource, setImportSource] = useState<ImportSource>("google_drive");

  const handleFile = useCallback(
    async (file: File) => {
      const allowedTypes = [
        "video/mp4",
        "video/quicktime",
        "video/webm",
        "video/x-msvideo",
      ];

      if (!allowedTypes.includes(file.type)) {
        toast.error("Format nicht erlaubt. Erlaubt: MP4, MOV, WebM, AVI");
        return;
      }

      if (file.size > 500 * 1024 * 1024) {
        toast.error("Video zu groß. Maximum: 500 MB");
        return;
      }

      setState("uploading");
      setProgress(0);

      const formData = new FormData();
      formData.append("file", file);
      formData.append("clientId", clientId);

      try {
        // Simulate progress (XHR would give real progress)
        const progressInterval = setInterval(() => {
          setProgress((p) => Math.min(p + 10, 90));
        }, 500);

        const res = await fetch("/api/upload/video", {
          method: "POST",
          body: formData,
        });

        clearInterval(progressInterval);

        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || "Upload fehlgeschlagen");
        }

        const data = await res.json();
        setProgress(100);
        setState("success");
        onUploadComplete(data);
        toast.success("Video hochgeladen");

        // Reset after delay
        setTimeout(() => {
          setState("idle");
          setProgress(0);
        }, 2000);
      } catch (error) {
        setState("error");
        toast.error(
          error instanceof Error ? error.message : "Upload fehlgeschlagen"
        );
        setTimeout(() => {
          setState("idle");
          setProgress(0);
        }, 3000);
      }
    },
    [clientId, onUploadComplete]
  );

  async function handleImport() {
    if (!importUrl.trim()) {
      toast.error("Bitte URL eingeben");
      return;
    }

    setState("uploading");
    setProgress(20);

    try {
      const res = await fetch("/api/upload/video/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          sourceUrl: importUrl,
          source: importSource,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Import fehlgeschlagen");
      }

      const data = await res.json();
      setProgress(100);
      setState("success");
      onUploadComplete(data);
      toast.success("Video importiert");
      setImportUrl("");
      setShowImport(false);

      setTimeout(() => {
        setState("idle");
        setProgress(0);
      }, 2000);
    } catch (error) {
      setState("error");
      toast.error(
        error instanceof Error ? error.message : "Import fehlgeschlagen"
      );
      setTimeout(() => {
        setState("idle");
        setProgress(0);
      }, 3000);
    }
  }

  return (
    <div className="space-y-4">
      {/* Drop Zone */}
      <div
        className={`relative rounded-2xl border-2 border-dashed transition-all duration-300 ${
          dragActive
            ? "border-orange-400 bg-orange-50/50"
            : state === "success"
              ? "border-emerald-300 bg-emerald-50/30"
              : state === "error"
                ? "border-red-300 bg-red-50/30"
                : "border-slate-200 bg-slate-50/30 hover:border-slate-300 hover:bg-slate-50/50"
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const file = e.dataTransfer.files[0];
          if (file) handleFile(file);
        }}
      >
        <label className="flex cursor-pointer flex-col items-center justify-center py-10 px-6">
          <input
            type="file"
            accept="video/mp4,video/quicktime,video/webm,video/x-msvideo"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
            disabled={state === "uploading"}
          />

          {state === "uploading" ? (
            <>
              <Loader2 className="h-10 w-10 text-orange-500 animate-spin mb-3" />
              <p className="text-sm font-medium text-slate-700">
                Video wird hochgeladen...
              </p>
              <div className="mt-3 h-2 w-48 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full rounded-full bg-orange-500 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-1 text-xs text-slate-400">{progress}%</p>
            </>
          ) : state === "success" ? (
            <>
              <CheckCircle className="h-10 w-10 text-emerald-500 mb-3" />
              <p className="text-sm font-medium text-emerald-700">
                Video erfolgreich hochgeladen
              </p>
            </>
          ) : state === "error" ? (
            <>
              <AlertCircle className="h-10 w-10 text-red-500 mb-3" />
              <p className="text-sm font-medium text-red-700">
                Upload fehlgeschlagen
              </p>
            </>
          ) : (
            <>
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 mb-3">
                <Film className="h-6 w-6 text-slate-400" />
              </div>
              <p className="text-sm font-medium text-slate-700">
                Video hierher ziehen oder klicken
              </p>
              <p className="mt-1 text-xs text-slate-400">
                MP4, MOV, WebM, AVI (max. 500 MB)
              </p>
            </>
          )}
        </label>
      </div>

      {/* Cloud Import Toggle */}
      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-slate-100" />
        <button
          onClick={() => setShowImport(!showImport)}
          className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 transition-colors"
        >
          <Cloud className="h-3.5 w-3.5" />
          {showImport ? "Schließen" : "Aus Cloud importieren"}
        </button>
        <div className="h-px flex-1 bg-slate-100" />
      </div>

      {/* Cloud Import Form */}
      {showImport && (
        <div className="rounded-xl border border-slate-100 bg-white p-4 space-y-3">
          <div className="flex gap-2">
            <button
              onClick={() => setImportSource("google_drive")}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                importSource === "google_drive"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
              }`}
            >
              Google Drive
            </button>
            <button
              onClick={() => setImportSource("dropbox")}
              className={`flex-1 rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                importSource === "dropbox"
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-500 hover:bg-slate-200"
              }`}
            >
              Dropbox
            </button>
          </div>

          <div className="flex gap-2">
            <input
              type="url"
              placeholder={
                importSource === "google_drive"
                  ? "Google Drive Freigabe-Link..."
                  : "Dropbox Freigabe-Link..."
              }
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-orange-300 focus:outline-none focus:ring-1 focus:ring-orange-300"
            />
            <button
              onClick={handleImport}
              disabled={state === "uploading" || !importUrl.trim()}
              className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-medium text-white hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {state === "uploading" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
