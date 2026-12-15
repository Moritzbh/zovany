"use client";

import { useState, useEffect } from "react";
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
import { MetaAdPreview } from "@/components/ui/meta-ad-preview";
import { CAMPAIGN_TYPE_CONFIG } from "@/lib/campaign-type-labels";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";

// ── Constants (same as upload dialog) ──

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
];

const PLATFORMS = ["Instagram", "Facebook", "Instagram + Facebook", "LinkedIn", "TikTok"];
const FORMATS = ["Single Image Ad", "Video Ad", "Carousel Ad", "Story Ad", "Reel"];
const FUNNEL_STAGES = [
  { value: "", label: "Nicht zugewiesen" },
  { value: "TOFU", label: "TOFU — Awareness" },
  { value: "MOFU", label: "MOFU — Consideration" },
  { value: "BOFU", label: "BOFU — Conversion" },
];

const CAMPAIGN_TYPES = [
  { value: "", label: "Nicht zugewiesen" },
  ...Object.entries(CAMPAIGN_TYPE_CONFIG).map(([key, cfg]) => ({
    value: key,
    label: `${cfg.icon} ${cfg.label}`,
  })),
];

// ── Types ──

export interface EditableCreative {
  id: string;
  headline: string;
  primaryText: string;
  description: string | null;
  callToAction: string;
  websiteUrl: string | null;
  displayLink: string | null;
  platform: string;
  format: string;
  funnelStage: string | null;
  campaignType?: string | null;
  pillar?: string;
  mediaType: string;
  imageUrl: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
}

interface CreativeEditDialogProps {
  creative: EditableCreative | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  clientName: string;
  clientLogo: string | null;
  clientWebsite: string | null;
}

// ── Component ──

export function CreativeEditDialog({
  creative,
  open,
  onOpenChange,
  onSaved,
  clientName,
  clientLogo,
  clientWebsite,
}: CreativeEditDialogProps) {
  const [form, setForm] = useState({
    headline: "",
    primaryText: "",
    description: "",
    callToAction: "LEARN_MORE",
    websiteUrl: "",
    displayLink: "",
    platform: "Instagram + Facebook",
    format: "Single Image Ad",
    funnelStage: "",
    campaignType: "",
    pillar: "",
  });
  const [saving, setSaving] = useState(false);

  // Initialize form when creative changes
  useEffect(() => {
    if (creative) {
      setForm({
        headline: creative.headline || "",
        primaryText: creative.primaryText || "",
        description: creative.description || "",
        callToAction: creative.callToAction || "LEARN_MORE",
        websiteUrl: creative.websiteUrl || "",
        displayLink: creative.displayLink || "",
        platform: creative.platform || "Instagram + Facebook",
        format: creative.format || "Single Image Ad",
        funnelStage: creative.funnelStage || "",
        campaignType: creative.campaignType || "",
        pillar: creative.pillar || "",
      });
    }
  }, [creative]);

  if (!creative) return null;

  const set = (field: string, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const handleSave = async () => {
    setSaving(true);
    try {
      // Only send changed fields
      const changes: Record<string, string | null> = {};
      const original: Record<string, string> = {
        headline: creative.headline || "",
        primaryText: creative.primaryText || "",
        description: creative.description || "",
        callToAction: creative.callToAction || "",
        websiteUrl: creative.websiteUrl || "",
        displayLink: creative.displayLink || "",
        platform: creative.platform || "",
        format: creative.format || "",
        funnelStage: creative.funnelStage || "",
        campaignType: creative.campaignType || "",
        pillar: creative.pillar || "",
      };

      for (const [key, value] of Object.entries(form)) {
        if (value !== original[key]) {
          changes[key] = value || null;
        }
      }

      if (Object.keys(changes).length === 0) {
        toast.info("Keine Änderungen");
        onOpenChange(false);
        return;
      }

      const res = await fetch(`/api/creatives/${creative.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(changes),
      });

      if (res.ok) {
        toast.success("Creative aktualisiert");
        onSaved();
        onOpenChange(false);
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || "Fehler beim Speichern");
      }
    } catch {
      toast.error("Ein Fehler ist aufgetreten");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-hidden p-0">
        <DialogHeader className="px-6 pt-5 pb-0">
          <DialogTitle className="text-base">Creative bearbeiten</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col lg:flex-row gap-0 overflow-hidden" style={{ maxHeight: "calc(90vh - 80px)" }}>
          {/* Left: Live Preview */}
          <div className="lg:w-[340px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-100 overflow-y-auto p-4 bg-slate-50/50">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-2">Vorschau</p>
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <MetaAdPreview
                creative={{
                  headline: form.headline,
                  primaryText: form.primaryText,
                  description: form.description || null,
                  mediaType: creative.mediaType,
                  imageUrl: creative.imageUrl,
                  videoUrl: creative.videoUrl,
                  thumbnailUrl: creative.thumbnailUrl,
                  platform: form.platform,
                  format: form.format,
                  callToAction: form.callToAction,
                  websiteUrl: form.websiteUrl || null,
                  displayLink: form.displayLink || null,
                }}
                pageName={clientName}
                pageLogo={clientLogo}
                fallbackWebsiteUrl={clientWebsite}
                hideEngagement
              />
            </div>
          </div>

          {/* Right: Form */}
          <div className="flex-1 overflow-y-auto p-6 space-y-5">

            {/* Text fields */}
            <div className="space-y-3">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Texte</p>
              <div>
                <Label htmlFor="edit-headline" className="text-xs text-slate-600">Headline</Label>
                <Input
                  id="edit-headline"
                  value={form.headline}
                  onChange={(e) => set("headline", e.target.value)}
                  placeholder="Max 40 Zeichen"
                  maxLength={80}
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="edit-primaryText" className="text-xs text-slate-600">Primärtext</Label>
                <Textarea
                  id="edit-primaryText"
                  value={form.primaryText}
                  onChange={(e) => set("primaryText", e.target.value)}
                  placeholder="Text über dem Bild (Facebook) / Caption (Instagram)"
                  rows={3}
                  className="mt-1 resize-none"
                />
              </div>
              <div>
                <Label htmlFor="edit-description" className="text-xs text-slate-600">Beschreibung</Label>
                <Input
                  id="edit-description"
                  value={form.description}
                  onChange={(e) => set("description", e.target.value)}
                  placeholder="Kurze Beschreibung unter Headline"
                  className="mt-1"
                />
              </div>
            </div>

            {/* Links */}
            <div className="space-y-3">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Links</p>
              <div>
                <Label htmlFor="edit-websiteUrl" className="text-xs text-slate-600">Ziel-URL (Landing Page)</Label>
                <Input
                  id="edit-websiteUrl"
                  type="url"
                  value={form.websiteUrl}
                  onChange={(e) => set("websiteUrl", e.target.value)}
                  placeholder="https://..."
                  className="mt-1"
                />
              </div>
              <div>
                <Label htmlFor="edit-displayLink" className="text-xs text-slate-600">Display Link (optional)</Label>
                <Input
                  id="edit-displayLink"
                  value={form.displayLink}
                  onChange={(e) => set("displayLink", e.target.value)}
                  placeholder="z.B. beispiel.de/angebot"
                  className="mt-1"
                />
              </div>
            </div>

            {/* Selects — 2-column grid */}
            <div className="space-y-3">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">Einstellungen</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-slate-600">Call-to-Action</Label>
                  <select
                    value={form.callToAction}
                    onChange={(e) => set("callToAction", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  >
                    {META_CTA_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-slate-600">Funnelstufe</Label>
                  <select
                    value={form.funnelStage}
                    onChange={(e) => set("funnelStage", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  >
                    {FUNNEL_STAGES.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-slate-600">Kampagnentyp</Label>
                  <select
                    value={form.campaignType}
                    onChange={(e) => set("campaignType", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  >
                    {CAMPAIGN_TYPES.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-slate-600">Plattform</Label>
                  <select
                    value={form.platform}
                    onChange={(e) => set("platform", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-slate-600">Format</Label>
                  <select
                    value={form.format}
                    onChange={(e) => set("format", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                  >
                    {FORMATS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-xs text-slate-600">Pillar / Thema</Label>
                  <Input
                    value={form.pillar}
                    onChange={(e) => set("pillar", e.target.value)}
                    placeholder="z.B. Testimonial, Angebot"
                    className="mt-1"
                  />
                </div>
              </div>
            </div>

            {/* Save */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={saving}>
                Abbrechen
              </Button>
              <Button
                size="sm"
                onClick={handleSave}
                disabled={saving}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Speichern
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
