"use client";

import { useState, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Upload, ArrowLeft, ArrowRight, Loader2, CheckCircle, Check,
  Image as ImageIcon, Video, X, Link2, Type, MessageSquare,
  MousePointerClick, Globe, LayoutGrid, Info, Sparkles, Calendar, ShoppingBag, ExternalLink,
} from "lucide-react";
import { put } from "@vercel/blob/client";
import { toast } from "sonner";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

// ── Meta CTA Types ──
const META_CTA_OPTIONS = [
  { value: "SHOP_NOW", label: "Jetzt einkaufen" },
  { value: "LEARN_MORE", label: "Mehr erfahren" },
  { value: "SIGN_UP", label: "Registrieren" },
  { value: "BOOK_NOW", label: "Jetzt buchen" },
  { value: "CONTACT_US", label: "Kontaktiere uns" },
  { value: "DOWNLOAD", label: "Herunterladen" },
  { value: "GET_OFFER", label: "Angebot erhalten" },
  { value: "GET_QUOTE", label: "Angebot anfordern" },
  { value: "SUBSCRIBE", label: "Abonnieren" },
  { value: "WATCH_MORE", label: "Mehr ansehen" },
  { value: "APPLY_NOW", label: "Jetzt bewerben" },
  { value: "ORDER_NOW", label: "Jetzt bestellen" },
  { value: "SEND_MESSAGE", label: "Nachricht senden" },
] as const;

const PLATFORMS = ["Instagram", "Facebook", "Instagram + Facebook", "LinkedIn", "TikTok"];
const FORMATS = ["Single Image Ad", "Video Ad", "Carousel Ad", "Story Ad", "Reel"];
const FUNNEL_STAGES = [
  { value: "TOFU", label: "TOFU — Awareness" },
  { value: "MOFU", label: "MOFU — Consideration" },
  { value: "BOFU", label: "BOFU — Conversion" },
];

interface CreativeUploadDialogProps {
  clientId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploaded?: () => void;
}

type Step = "file" | "details" | "success";

// ── Info Tooltip Helper (CSS-only, no radix dependency) ──
function InfoTip({ text }: { text: string }) {
  return (
    <span className="relative group/tip inline-flex">
      <Info className="h-3.5 w-3.5 text-slate-400 hover:text-slate-600 cursor-help transition-colors" />
      <span className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[260px] rounded-lg bg-slate-900 px-3 py-2 text-[11px] leading-relaxed text-white shadow-lg opacity-0 group-hover/tip:opacity-100 transition-opacity duration-200 z-50">
        {text}
        <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-slate-900" />
      </span>
    </span>
  );
}

// ── Char Counter Helper ──
function CharCounter({ current, recommended, max }: { current: number; recommended: number; max: number }) {
  const color = current > max ? "text-red-500" : current > recommended ? "text-amber-500" : "text-emerald-500";
  return (
    <span className={`text-[11px] font-medium ${color}`}>
      {current}/{recommended}
    </span>
  );
}

export function CreativeUploadDialog({
  clientId,
  open,
  onOpenChange,
  onUploaded,
}: CreativeUploadDialogProps) {
  const [step, setStep] = useState<Step>("file");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Ad fields
  const [headline, setHeadline] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [description, setDescription] = useState("");
  const [callToAction, setCallToAction] = useState("LEARN_MORE");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [displayLink, setDisplayLink] = useState("");
  const [platform, setPlatform] = useState("Instagram + Facebook");
  const [format, setFormat] = useState("Single Image Ad");
  const [funnelStage, setFunnelStage] = useState("");
  const [funnelReason, setFunnelReason] = useState("");
  const [notes, setNotes] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");

  // Post-upload state
  const [uploadedCreativeId, setUploadedCreativeId] = useState<string | null>(null);
  const [scheduleDate, setScheduleDate] = useState("");
  const [approving, setApproving] = useState(false);
  const [sendingToClient, setSendingToClient] = useState(false);
  const [approved, setApproved] = useState(false);
  const [sentToClient, setSentToClient] = useState(false);
  const [scheduled, setScheduled] = useState(false);

  // Brain Assist
  const [brainLoading, setBrainLoading] = useState(false);
  const [brainUsed, setBrainUsed] = useState(false);
  const [funnelMismatchWarning, setFunnelMismatchWarning] = useState("");
  const [campaignType, setCampaignType] = useState("");
  const [campaignTypeConfidence, setCampaignTypeConfidence] = useState(0);
  const [campaignTypeReasoning, setCampaignTypeReasoning] = useState("");
  const [detectedProducts, setDetectedProducts] = useState<Array<{ productId: string; productTitle: string; productUrl: string; confidence: number }>>([]);
  const [productUrlSource, setProductUrlSource] = useState<string | null>(null);

  // ── File selection ──
  const handleFileSelect = useCallback((f: File) => {
    setFile(f);
    if (f.type.startsWith("image/")) {
      const url = URL.createObjectURL(f);
      setPreview(url);
      setFormat("Single Image Ad");
    } else if (f.type.startsWith("video/")) {
      const url = URL.createObjectURL(f);
      setPreview(url);
      setFormat("Video Ad");
    }
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFileSelect(f);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) handleFileSelect(f);
  };

  // ── Convert file to base64 for Brain analysis ──
  const fileToBase64 = (f: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result as string;
        // Strip "data:...;base64," prefix
        resolve(result.split(",")[1]);
      };
      reader.onerror = reject;
      reader.readAsDataURL(f);
    });
  };

  // ── Extract multiple thumbnail frames from video for Brain analysis ──
  const extractVideoFrames = (f: File, count = 4): Promise<string> => {
    return new Promise((resolve, reject) => {
      const video = document.createElement("video");
      video.preload = "auto";
      video.muted = true;
      const url = URL.createObjectURL(f);
      video.src = url;

      video.onloadedmetadata = () => {
        const canvas = document.createElement("canvas");
        // Use a good resolution for analysis
        canvas.width = Math.min(video.videoWidth, 1280);
        canvas.height = Math.min(video.videoHeight, 720);
        const ctx = canvas.getContext("2d");
        if (!ctx) { reject(new Error("Canvas nicht verfügbar")); return; }

        const duration = video.duration;
        const frames: string[] = [];
        let captured = 0;

        // Capture frames at evenly spaced intervals (skip first/last 5%)
        const times = Array.from({ length: count }, (_, i) =>
          duration * (0.05 + (0.9 * i) / (count - 1))
        );

        const captureNext = () => {
          if (captured >= count) {
            URL.revokeObjectURL(url);
            // Return all frames concatenated — first frame as primary base64
            resolve(frames[0]);
            return;
          }
          video.currentTime = times[captured];
        };

        video.onseeked = () => {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
          frames.push(dataUrl.split(",")[1]);
          captured++;
          captureNext();
        };

        video.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error("Video konnte nicht geladen werden"));
        };

        captureNext();
      };

      video.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Video konnte nicht geladen werden"));
      };
    });
  };

  // ── Brain Assist ──
  // Max file size for inline base64 (4 MB — Vercel body limit is 4.5 MB)
  const BRAIN_MAX_BASE64_SIZE = 4 * 1024 * 1024;

  const handleBrainAssist = async () => {
    setBrainLoading(true);
    try {
      let fileBase64: string | undefined;
      let fileMimeType: string | undefined;

      if (file && file.type.startsWith("video/")) {
        // Video → extract thumbnail frame in browser, send as JPEG
        // Works for any video size since we only send a single frame (~50-150 KB)
        toast.info("Video-Frame wird für KI-Analyse extrahiert...");
        fileBase64 = await extractVideoFrames(file, 1);
        fileMimeType = "image/jpeg";
      } else if (file && file.size <= BRAIN_MAX_BASE64_SIZE) {
        // Small image → send as inline base64
        fileBase64 = await fileToBase64(file);
        fileMimeType = file.type;
      } else if (file) {
        // Large image (>4MB) → skip, Brain works from context only
      }

      const res = await fetch("/api/ai/creatives/brain-suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          platform,
          format,
          websiteUrl: websiteUrl || undefined,
          fileBase64,
          fileMimeType,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Brain-Vorschlag fehlgeschlagen");
      }

      const { suggestion } = await res.json();
      if (suggestion) {
        setHeadline(suggestion.headline || "");
        setPrimaryText(suggestion.primaryText || "");
        setDescription(suggestion.description || "");
        setCallToAction(suggestion.callToAction || "LEARN_MORE");
        setFunnelStage(suggestion.funnelStage || "");
        setFunnelReason(suggestion.funnelReason || "");
        setFunnelMismatchWarning(suggestion.funnelMismatchWarning || "");
        if (suggestion.websiteUrl) setWebsiteUrl(suggestion.websiteUrl);
        setCampaignType(suggestion.campaignType || "");
        setCampaignTypeConfidence(suggestion.campaignTypeConfidence || 0);
        setCampaignTypeReasoning(suggestion.campaignTypeReasoning || "");
        setDetectedProducts(suggestion.detectedProducts || []);
        setProductUrlSource(suggestion.productUrlSource || null);
        setBrainUsed(true);
        toast.success("Client Brain hat Vorschläge generiert");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "KI-Vorschlag fehlgeschlagen");
    } finally {
      setBrainLoading(false);
    }
  };

  // ── Upload (Direct-to-Blob) ──
  const handleUpload = async () => {
    if (!file) return;

    if (!headline.trim()) { toast.error("Bitte gib eine Headline ein"); return; }
    if (!primaryText.trim()) { toast.error("Bitte gib einen Primary Text ein"); return; }
    if (!websiteUrl.trim()) { toast.error("Bitte gib eine Website-URL ein"); return; }

    const mediaType = file.type.startsWith("video/") ? "video" : "image";

    setUploading(true);
    setUploadStatus("Token wird generiert...");

    try {
      // Step 1: Get a client token from the server (fast, <1s)
      const ext = file.name.split(".").pop() || (mediaType === "video" ? "mp4" : "jpg");
      const pathname = `creatives/${clientId}/${Date.now()}.${ext}`;

      const tokenRes = await fetch("/api/creatives/upload-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId, pathname }),
      });

      if (!tokenRes.ok) {
        const err = await tokenRes.json().catch(() => ({}));
        throw new Error(err.error || "Token-Generierung fehlgeschlagen");
      }

      const { clientToken } = await tokenRes.json();

      // Step 2: Upload directly from browser to Vercel Blob (bypasses 4.5MB serverless limit)
      setUploadStatus("Datei wird hochgeladen...");

      const blob = await put(pathname, file, {
        access: "public",
        token: clientToken,
      });

      // Step 3: Save metadata to database (fast JSON call, <1s)
      setUploadStatus("Wird gespeichert...");

      const res = await fetch("/api/creatives/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          blobUrl: blob.url,
          mediaType,
          headline: headline.trim(),
          primaryText: primaryText.trim(),
          description: description.trim(),
          callToAction,
          websiteUrl: websiteUrl.trim(),
          displayLink: displayLink.trim(),
          platform,
          format,
          funnelStage: funnelStage || undefined,
          campaignType: campaignType || undefined,
          campaignTypeConfidence: campaignTypeConfidence || undefined,
          campaignTypeReasoning: campaignTypeReasoning || undefined,
          notes: notes.trim() || undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Upload fehlgeschlagen");
      }

      const { creative } = await res.json();
      setUploadedCreativeId(creative?.id || null);
      setStep("success");
      onUploaded?.();
    } catch (error) {
      console.error("[Creative Upload] Error:", error);
      toast.error(error instanceof Error ? error.message : "Upload fehlgeschlagen");
    } finally {
      setUploading(false);
      setUploadStatus("");
    }
  };

  // ── Reset ──
  const resetForm = () => {
    setStep("file");
    setFile(null);
    setPreview(null);
    setHeadline("");
    setPrimaryText("");
    setDescription("");
    setCallToAction("LEARN_MORE");
    setWebsiteUrl("");
    setDisplayLink("");
    setPlatform("Instagram + Facebook");
    setFormat("Single Image Ad");
    setFunnelStage("");
    setFunnelReason("");
    setFunnelMismatchWarning("");
    setNotes("");
    setBrainUsed(false);
    setUploadedCreativeId(null);
    setScheduleDate("");
    setApproved(false);
    setSentToClient(false);
    setScheduled(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleClose = (isOpen: boolean) => {
    if (!isOpen) resetForm();
    onOpenChange(isOpen);
  };

  const fileSize = file ? (file.size / (1024 * 1024)).toFixed(1) : "0";
  const isVideo = file?.type.startsWith("video/");

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[640px] max-h-[90vh] overflow-y-auto p-0">
        {/* ── Header ── */}
        <DialogHeader className="px-6 pt-6 pb-0">
          <DialogTitle className="text-lg font-semibold">Creative hochladen</DialogTitle>
          {step !== "success" && (
            <div className="flex items-center gap-2 mt-3">
              <div className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full ${
                step === "file" ? "bg-orange-100 text-orange-700" : "bg-emerald-100 text-emerald-700"
              }`}>
                <span className="w-4 h-4 rounded-full bg-current/20 flex items-center justify-center text-[10px] font-bold">1</span>
                Datei
              </div>
              <ArrowRight className="h-3 w-3 text-slate-300" />
              <div className={`flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-full ${
                step === "details" ? "bg-orange-100 text-orange-700" : "bg-slate-100 text-slate-400"
              }`}>
                <span className="w-4 h-4 rounded-full bg-current/20 flex items-center justify-center text-[10px] font-bold">2</span>
                Ad-Details
              </div>
            </div>
          )}
        </DialogHeader>

        <div className="px-6 pb-6 pt-4">
          {/* ═══════════ STEP 1: File ═══════════ */}
          {step === "file" && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,video/mp4,video/quicktime,video/webm"
                className="hidden"
                onChange={handleInputChange}
              />

              {!file ? (
                <div
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-12 cursor-pointer transition-all duration-200 ${
                    isDragging ? "border-orange-400 bg-orange-50/50" : "border-slate-200 bg-slate-50/50 hover:border-orange-300 hover:bg-orange-50/30"
                  }`}
                >
                  <div className="rounded-2xl bg-white p-4 shadow-sm mb-4">
                    <Upload className="h-8 w-8 text-orange-500" />
                  </div>
                  <p className="text-sm font-semibold text-slate-700">Bild oder Video hierhin ziehen</p>
                  <p className="text-xs text-slate-500 mt-1">oder klicken zum Auswählen</p>
                  <p className="text-[11px] text-slate-400 mt-3">PNG, JPG, WebP bis 10 MB · MP4, MOV, WebM bis 100 MB</p>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                  <div className="relative bg-slate-100 flex items-center justify-center h-[240px]">
                    {preview && file?.type.startsWith("video/") ? (
                      <video
                        src={preview}
                        controls
                        preload="metadata"
                        playsInline
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : preview ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={preview} alt="Preview" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <div className="flex flex-col items-center gap-2 text-slate-400">
                        <Video className="h-12 w-12" />
                        <span className="text-sm font-medium">Video ausgewählt</span>
                      </div>
                    )}
                    <button
                      onClick={(e) => { e.stopPropagation(); setFile(null); setPreview(null); }}
                      className="absolute top-3 right-3 rounded-full bg-white/90 p-1.5 shadow-sm hover:bg-white transition-colors"
                    >
                      <X className="h-4 w-4 text-slate-600" />
                    </button>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between border-t border-slate-100">
                    <div className="flex items-center gap-2">
                      {isVideo ? <Video className="h-4 w-4 text-violet-500" /> : <ImageIcon className="h-4 w-4 text-orange-500" />}
                      <span className="text-sm font-medium text-slate-700 truncate max-w-[300px]">{file.name}</span>
                    </div>
                    <span className="text-xs text-slate-400">{fileSize} MB</span>
                  </div>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <Button onClick={() => setStep("details")} disabled={!file} className="rounded-xl bg-orange-500 hover:bg-orange-600 text-white px-6">
                  Weiter <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          )}

          {/* ═══════════ STEP 2: Details ═══════════ */}
          {step === "details" && (
            <div className="space-y-5">
              {/* File mini-preview */}
              <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2">
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview} alt="" className="h-10 w-10 rounded-lg object-cover" />
                ) : (
                  <div className="h-10 w-10 rounded-lg bg-violet-100 flex items-center justify-center">
                    <Video className="h-5 w-5 text-violet-500" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-slate-700 truncate">{file?.name}</p>
                  <p className="text-[11px] text-slate-400">{fileSize} MB · {isVideo ? "Video" : "Bild"}</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setStep("file")} className="text-xs text-slate-500">
                  <ArrowLeft className="h-3 w-3 mr-1" /> Ändern
                </Button>
              </div>

              {/* ── Brain Assist Button ── */}
              <button
                onClick={handleBrainAssist}
                disabled={brainLoading}
                className="w-full flex items-center gap-3 rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50 to-violet-50 px-4 py-3 text-left hover:from-indigo-100 hover:to-violet-100 transition-all disabled:opacity-60"
              >
                <div className="rounded-lg bg-white p-2 shadow-sm">
                  {brainLoading ? (
                    <Loader2 className="h-5 w-5 text-indigo-500 animate-spin" />
                  ) : (
                    <Sparkles className="h-5 w-5 text-indigo-500" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold text-indigo-900">
                    {brainLoading ? "Client Brain analysiert..." : brainUsed ? "Erneut vorschlagen lassen" : "Client Brain fragen"}
                  </p>
                  <p className="text-[11px] text-indigo-600/70">
                    KI generiert Headline, Text, CTA und Funnel-Empfehlung basierend auf Kundendaten
                  </p>
                </div>
              </button>

              {/* Brain funnel reason */}
              {funnelReason && (
                <div className="flex items-start gap-2 rounded-lg bg-indigo-50/50 border border-indigo-100 px-3 py-2">
                  <Sparkles className="h-3.5 w-3.5 text-indigo-500 mt-0.5 shrink-0" />
                  <p className="text-[11px] text-indigo-700 leading-relaxed">{funnelReason}</p>
                </div>
              )}

              {/* Funnel mismatch warning */}
              {funnelMismatchWarning && (
                <div className="flex items-start gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2">
                  <Info className="h-3.5 w-3.5 text-amber-600 mt-0.5 shrink-0" />
                  <p className="text-[11px] text-amber-800 leading-relaxed">{funnelMismatchWarning}</p>
                </div>
              )}

              {/* Campaign Type Badge from Brain */}
              {campaignType && (() => {
                const CT_LABELS: Record<string, { label: string; icon: string; color: string; bg: string; border: string }> = {
                  retargeting: { label: "Retargeting", icon: "🎯", color: "text-violet-700", bg: "bg-violet-50", border: "border-violet-200" },
                  prospecting: { label: "Prospecting", icon: "🔍", color: "text-blue-700", bg: "bg-blue-50", border: "border-blue-200" },
                  traffic: { label: "Traffic", icon: "🔗", color: "text-cyan-700", bg: "bg-cyan-50", border: "border-cyan-200" },
                  conversion: { label: "Conversion", icon: "💰", color: "text-emerald-700", bg: "bg-emerald-50", border: "border-emerald-200" },
                  awareness: { label: "Awareness", icon: "📢", color: "text-amber-700", bg: "bg-amber-50", border: "border-amber-200" },
                };
                const ct = CT_LABELS[campaignType];
                if (!ct) return null;
                return (
                  <div className={`flex items-start gap-2.5 rounded-xl ${ct.bg} border ${ct.border} px-4 py-3`}>
                    <span className="text-lg mt-0.5">{ct.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className={`text-sm font-semibold ${ct.color}`}>
                          Empfohlener Kampagnen-Typ: {ct.label}
                        </span>
                        <span className="text-[10px] font-medium text-slate-400 bg-white/60 px-1.5 py-0.5 rounded-full">
                          {campaignTypeConfidence}% sicher
                        </span>
                      </div>
                      {campaignTypeReasoning && (
                        <p className="mt-1 text-[11px] text-slate-600 leading-relaxed">{campaignTypeReasoning}</p>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Detected Products from Brain */}
              {detectedProducts.length > 0 && (
                <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 px-4 py-3">
                  <ShoppingBag className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-emerald-700">
                        {detectedProducts.length === 1
                          ? "Produkt erkannt"
                          : `${detectedProducts.length} Produkte erkannt`}
                      </span>
                      {productUrlSource === "single_product" && (
                        <span className="text-[10px] font-medium text-emerald-500 bg-white/60 px-1.5 py-0.5 rounded-full">
                          Produkt-URL gesetzt
                        </span>
                      )}
                      {productUrlSource === "collection" && (
                        <span className="text-[10px] font-medium text-emerald-500 bg-white/60 px-1.5 py-0.5 rounded-full">
                          Kollektions-URL gesetzt
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 space-y-1">
                      {detectedProducts.map((p, i) => (
                        <div key={i} className="flex items-center gap-1.5 text-[11px] text-emerald-800">
                          <span className="font-medium">{p.productTitle}</span>
                          <span className="text-emerald-400">·</span>
                          <span className="text-emerald-500">{p.confidence}%</span>
                          <a
                            href={p.productUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-auto text-emerald-500 hover:text-emerald-700"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ── Ad Copy ── */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <Type className="h-3.5 w-3.5" /> Ad-Texte
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[13px] font-medium">Headline *</Label>
                    <CharCounter current={headline.length} recommended={40} max={255} />
                  </div>
                  <Input
                    placeholder="z.B. 50% Rabatt auf alles"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    maxLength={255}
                    className="rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[13px] font-medium">Primary Text *</Label>
                    <CharCounter current={primaryText.length} recommended={125} max={2200} />
                  </div>
                  <Textarea
                    placeholder="Der Haupttext deiner Anzeige — wird über dem Bild angezeigt"
                    value={primaryText}
                    onChange={(e) => setPrimaryText(e.target.value)}
                    maxLength={2200}
                    rows={3}
                    className="rounded-xl resize-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-[13px] font-medium text-slate-600">Beschreibung</Label>
                    <CharCounter current={description.length} recommended={30} max={255} />
                  </div>
                  <Input
                    placeholder="Optionale Beschreibung unter der Headline"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={255}
                    className="rounded-xl"
                  />
                </div>
              </div>

              {/* ── CTA & Links ── */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <MousePointerClick className="h-3.5 w-3.5" /> Call-to-Action & Link
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium">Call-to-Action *</Label>
                    <Select value={callToAction} onValueChange={(v) => v && setCallToAction(v)}>
                      <SelectTrigger className="rounded-xl">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {META_CTA_OPTIONS.map((cta) => (
                          <SelectItem key={cta.value} value={cta.value}>{cta.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium flex items-center gap-1.5">
                      Display-Link
                      <InfoTip text="Die angezeigte URL in der Anzeige. Statt der vollen URL (z.B. meinshop.de/produkte?utm=...) wird dieser kurze Link angezeigt (z.B. meinshop.de). Optional — ohne wird automatisch die Domain der Website-URL genutzt." />
                    </Label>
                    <Input
                      placeholder="meinshop.de"
                      value={displayLink}
                      onChange={(e) => setDisplayLink(e.target.value)}
                      className="rounded-xl"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-slate-400" />
                    Website-URL *
                  </Label>
                  <Input
                    type="url"
                    placeholder="https://www.meinshop.de/aktion"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    className="rounded-xl"
                  />
                </div>
              </div>

              {/* ── Einstellungen ── */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <LayoutGrid className="h-3.5 w-3.5" /> Einstellungen
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-slate-400" /> Plattform
                    </Label>
                    <Select value={platform} onValueChange={(v) => v && setPlatform(v)}>
                      <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PLATFORMS.map((p) => (<SelectItem key={p} value={p}>{p}</SelectItem>))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium">Format</Label>
                    <Select value={format} onValueChange={(v) => v && setFormat(v)}>
                      <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {FORMATS.map((f) => (<SelectItem key={f} value={f}>{f}</SelectItem>))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium flex items-center gap-1.5">
                      <MessageSquare className="h-3.5 w-3.5 text-slate-400" /> Funnel
                      <InfoTip text="Bestimmt die Position im Kaufprozess. TOFU = neue Leute erreichen (Awareness). MOFU = Interesse vertiefen (Retargeting). BOFU = Kauf abschließen. Das Client Brain nutzt diese Info für Budgetverteilung und Kampagnenplanung." />
                    </Label>
                    <Select value={funnelStage} onValueChange={(v) => v && setFunnelStage(v)}>
                      <SelectTrigger className="rounded-xl"><SelectValue placeholder="Auswählen" /></SelectTrigger>
                      <SelectContent>
                        {FUNNEL_STAGES.map((s) => (<SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium text-slate-600">Notizen</Label>
                  <Textarea
                    placeholder="Interne Notizen zu diesem Creative (optional)"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    className="rounded-xl resize-none"
                  />
                </div>
              </div>

              {/* ── Actions ── */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <Button variant="ghost" onClick={() => setStep("file")} className="text-slate-500">
                  <ArrowLeft className="h-4 w-4 mr-1" /> Zurück
                </Button>
                <Button
                  onClick={handleUpload}
                  disabled={uploading || !headline.trim() || !primaryText.trim() || !websiteUrl.trim()}
                  className="rounded-xl bg-orange-500 hover:bg-orange-600 text-white px-6"
                >
                  {uploading ? (
                    <><Loader2 className="h-4 w-4 mr-2 animate-spin" />{uploadStatus || "Wird hochgeladen..."}</>
                  ) : (
                    <><Upload className="h-4 w-4 mr-2" />Hochladen</>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* ═══════════ SUCCESS with Quick Actions ═══════════ */}
          {step === "success" && (
            <div className="space-y-5">
              {/* Success header */}
              <div className="flex items-center gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3">
                <CheckCircle className="h-6 w-6 text-emerald-600 shrink-0" />
                <div>
                  <p className="text-sm font-semibold text-emerald-900">Creative erfolgreich hochgeladen!</p>
                  <p className="text-[11px] text-emerald-700/70">Du kannst es jetzt direkt freigeben und einplanen.</p>
                </div>
              </div>

              {/* Creative preview */}
              <div className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2">
                {preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview} alt="" className="h-12 w-12 rounded-lg object-cover" />
                ) : (
                  <div className="h-12 w-12 rounded-lg bg-violet-100 flex items-center justify-center">
                    <Video className="h-6 w-6 text-violet-500" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800 truncate">{headline}</p>
                  <p className="text-[11px] text-slate-500 truncate">{primaryText}</p>
                </div>
              </div>

              {/* ── Quick Actions ── */}
              <div className="space-y-3">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Quick Actions</p>

                {/* Schedule */}
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                  <Calendar className="h-5 w-5 text-indigo-500 shrink-0" />
                  <div className="flex-1">
                    <p className="text-[13px] font-medium text-slate-700">Einplanen</p>
                    {scheduled ? (
                      <p className="text-[11px] text-emerald-600 font-medium">
                        Geplant für {new Date(scheduleDate).toLocaleDateString("de-DE", { day: "2-digit", month: "long", year: "numeric" })}
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-400">Wann soll das Creative live gehen?</p>
                    )}
                  </div>
                  {!scheduled ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="date"
                        value={scheduleDate}
                        onChange={(e) => setScheduleDate(e.target.value)}
                        min={new Date().toISOString().split("T")[0]}
                        className="rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-700"
                      />
                      <Button
                        size="sm"
                        disabled={!scheduleDate || !uploadedCreativeId}
                        onClick={async () => {
                          if (!uploadedCreativeId || !scheduleDate) return;
                          try {
                            const res = await fetch(`/api/creatives/${uploadedCreativeId}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ scheduledDate: new Date(scheduleDate).toISOString() }),
                            });
                            if (res.ok) { setScheduled(true); onUploaded?.(); toast.success("Datum eingeplant"); }
                          } catch { toast.error("Fehler beim Einplanen"); }
                        }}
                        className="rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs px-3"
                      >
                        Planen
                      </Button>
                    </div>
                  ) : (
                    <CheckCircle className="h-5 w-5 text-emerald-500" />
                  )}
                </div>

                {/* Approve internally */}
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                  <Check className="h-5 w-5 text-emerald-500 shrink-0" />
                  <div className="flex-1">
                    <p className="text-[13px] font-medium text-slate-700">{CLIENT_PORTAL_ENABLED ? "Intern freigeben" : "Freigeben"}</p>
                    <p className="text-[11px] text-slate-400">
                      {approved ? "Freigegeben — bereit für Kampagne" : "Direkt als Agentur freigeben"}
                    </p>
                  </div>
                  {!approved ? (
                    <Button
                      size="sm"
                      disabled={approving || !uploadedCreativeId}
                      onClick={async () => {
                        if (!uploadedCreativeId) return;
                        setApproving(true);
                        try {
                          const res = await fetch(`/api/creatives/${uploadedCreativeId}/approve`, { method: "POST" });
                          if (res.ok) { setApproved(true); onUploaded?.(); toast.success("Creative freigegeben"); }
                        } catch { toast.error("Fehler bei Freigabe"); }
                        finally { setApproving(false); }
                      }}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-3"
                    >
                      {approving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Freigeben"}
                    </Button>
                  ) : (
                    <CheckCircle className="h-5 w-5 text-emerald-500" />
                  )}
                </div>

                {/* Send to client portal */}
                {CLIENT_PORTAL_ENABLED && (
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
                    <ArrowRight className="h-5 w-5 text-orange-500 shrink-0" />
                    <div className="flex-1">
                      <p className="text-[13px] font-medium text-slate-700">An Kunden senden</p>
                      <p className="text-[11px] text-slate-400">
                        {sentToClient ? "Im Kundenportal zur Freigabe" : "Zur Freigabe ins White-Label Portal senden"}
                      </p>
                    </div>
                    {!sentToClient ? (
                      <Button
                        size="sm"
                        disabled={sendingToClient || !uploadedCreativeId}
                        onClick={async () => {
                          if (!uploadedCreativeId) return;
                          setSendingToClient(true);
                          try {
                            const res = await fetch("/api/creatives/request-approval", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ creativeIds: [uploadedCreativeId] }),
                            });
                            if (res.ok) { setSentToClient(true); onUploaded?.(); toast.success("An Kunden gesendet"); }
                          } catch { toast.error("Fehler beim Senden"); }
                          finally { setSendingToClient(false); }
                        }}
                        className="rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs px-3"
                      >
                        {sendingToClient ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Senden"}
                      </Button>
                    ) : (
                      <CheckCircle className="h-5 w-5 text-emerald-500" />
                    )}
                  </div>
                )}
              </div>

              {/* Bottom actions */}
              <div className="flex gap-3 pt-2 border-t border-slate-100">
                <Button variant="outline" onClick={resetForm} className="rounded-xl flex-1">Weiteres hochladen</Button>
                <Button onClick={() => handleClose(false)} className="rounded-xl bg-slate-900 hover:bg-slate-800 text-white flex-1">Fertig</Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
