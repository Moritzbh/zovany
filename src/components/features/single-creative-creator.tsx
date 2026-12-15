"use client";

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";

interface SingleCreativeCreatorProps {
  clientId: string;
  strategyId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
}

const platforms = ["Instagram", "Facebook", "LinkedIn", "TikTok"];
const formats = ["Single Image", "Carousel", "Story", "Reel"];
const ctas = [
  "Mehr erfahren",
  "Jetzt kaufen",
  "Jetzt anmelden",
  "Kontakt aufnehmen",
  "Herunterladen",
  "Jetzt buchen",
];

export function SingleCreativeCreator({
  clientId,
  strategyId,
  open,
  onOpenChange,
  onCreated,
}: SingleCreativeCreatorProps) {
  const [platform, setPlatform] = useState("Instagram");
  const [format, setFormat] = useState("Single Image");
  const [headline, setHeadline] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [callToAction, setCallToAction] = useState("Mehr erfahren");
  const [imagePrompt, setImagePrompt] = useState("");
  const [scheduledDate, setScheduledDate] = useState(
    new Date().toISOString().split("T")[0]
  );
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    if (!headline.trim() || !primaryText.trim()) {
      toast.error("Headline und Primary Text sind Pflichtfelder");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/ai/creatives/single", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          strategyId,
          platform,
          format,
          headline,
          primaryText,
          callToAction,
          imagePrompt,
          scheduledDate,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error || "Fehler beim Erstellen");
        return;
      }

      const result = await res.json();
      if (result.imageError) {
        toast.error(`Creative erstellt, aber Bild fehlgeschlagen: ${result.imageError}`);
      } else {
        toast.success("Creative erstellt!");
      }
      onOpenChange(false);
      onCreated?.();

      // Reset form
      setHeadline("");
      setPrimaryText("");
      setImagePrompt("");
    } catch {
      toast.error("Ein Fehler ist aufgetreten");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50">
              <Plus className="h-[18px] w-[18px] text-indigo-600" />
            </div>
            <span className="text-[15px] font-semibold text-slate-900">
              Einzelnes Creative erstellen
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Plattform</Label>
              <Select value={platform} onValueChange={(v) => setPlatform(v ?? "")}>
                <SelectTrigger className="h-11 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {platforms.map((p) => (
                    <SelectItem key={p} value={p}>
                      {p}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Format</Label>
              <Select value={format} onValueChange={(v) => setFormat(v ?? "")}>
                <SelectTrigger className="h-11 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {formats.map((f) => (
                    <SelectItem key={f} value={f}>
                      {f}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sc-headline">Headline *</Label>
            <Input
              id="sc-headline"
              className="h-11 rounded-xl"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="z.B. Entdecke unsere neue Kollektion"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sc-text">Primary Text *</Label>
            <Textarea
              id="sc-text"
              className="rounded-xl"
              value={primaryText}
              onChange={(e) => setPrimaryText(e.target.value)}
              placeholder="Der Haupttext des Ads..."
              rows={3}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Call to Action</Label>
              <Select value={callToAction} onValueChange={(v) => setCallToAction(v ?? "")}>
                <SelectTrigger className="h-11 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ctas.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sc-date">Geplantes Datum *</Label>
              <Input
                id="sc-date"
                className="h-11 rounded-xl"
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sc-prompt">
              Bild-Prompt{" "}
              <span className="text-xs text-slate-400">(optional)</span>
            </Label>
            <Textarea
              id="sc-prompt"
              className="rounded-xl"
              value={imagePrompt}
              onChange={(e) => setImagePrompt(e.target.value)}
              placeholder="Beschreibe das gewünschte Bild für die KI..."
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            className="rounded-xl"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Abbrechen
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={saving || !headline.trim() || !primaryText.trim()}
            className="gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700"
          >
            {saving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Wird erstellt...
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Creative erstellen
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
