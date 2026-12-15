"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CanvasPainter } from "./canvas-painter";
import { CampaignLauncher } from "./campaign-launcher";
import {
  Loader2,
  Image as ImageIcon,
  Wand2,
  Pencil,
  Type,
  AlertCircle,
  Download,
} from "lucide-react";

interface CreativeEditorProps {
  clientId: string;
  hasStyleguide: boolean;
}

export function CreativeEditor({
  clientId,
  hasStyleguide,
}: CreativeEditorProps) {
  const [prompt, setPrompt] = useState("");
  const [generatedImage, setGeneratedImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [editPrompt, setEditPrompt] = useState("");
  const [editLoading, setEditLoading] = useState(false);
  const [maskBlob, setMaskBlob] = useState<Blob | null>(null);
  const [headline, setHeadline] = useState("");
  const [primaryText, setPrimaryText] = useState("");
  const [textLoading, setTextLoading] = useState(false);
  const [generatedHeadlines, setGeneratedHeadlines] = useState<string[]>([]);
  const [generatedPrimaryTexts, setGeneratedPrimaryTexts] = useState<string[]>(
    []
  );
  const [error, setError] = useState<string | null>(null);

  async function generateImage() {
    if (!prompt) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai/image/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });

      const data = await res.json();
      if (res.ok && data.image) {
        setGeneratedImage(data.image);
      } else {
        setError(data.error || "Fehler bei der Bildgenerierung");
      }
    } catch (err) {
      console.error("Error generating image:", err);
      setError("Netzwerkfehler bei der Bildgenerierung");
    } finally {
      setLoading(false);
    }
  }

  async function editImage() {
    if (!generatedImage || !maskBlob || !editPrompt) return;
    setEditLoading(true);
    setError(null);

    try {
      const imageRes = await fetch(generatedImage);
      const imageBlob = await imageRes.blob();

      const formData = new FormData();
      formData.append("image", imageBlob, "image.png");
      formData.append("mask", maskBlob, "mask.png");
      formData.append("prompt", editPrompt);

      const res = await fetch("/api/ai/image/edit", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.image) {
        setGeneratedImage(data.image);
        setMaskBlob(null);
        setEditPrompt("");
      } else {
        setError(data.error || "Fehler bei der Bildbearbeitung");
      }
    } catch (err) {
      console.error("Error editing image:", err);
      setError("Netzwerkfehler bei der Bildbearbeitung");
    } finally {
      setEditLoading(false);
    }
  }

  async function generateTexts() {
    setTextLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/ai/texts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          context: prompt || "Allgemeine Werbekampagne",
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.texts) {
          const headlines = data.texts.headlines || [];
          const primaryTexts = data.texts.primaryTexts || [];
          setGeneratedHeadlines(headlines);
          setGeneratedPrimaryTexts(primaryTexts);
          setHeadline(headlines[0] || "");
          setPrimaryText(primaryTexts[0] || "");
        }
      } else {
        const data = await res.json();
        setError(data.error || "Fehler bei der Texterstellung");
      }
    } catch (err) {
      console.error("Error generating texts:", err);
      setError("Netzwerkfehler bei der Texterstellung");
    } finally {
      setTextLoading(false);
    }
  }

  if (!hasStyleguide) {
    return (
      <div className="animate-app-fade-in rounded-xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50">
            <ImageIcon className="h-4 w-4 text-violet-600" />
          </div>
          <h3 className="text-[15px] font-semibold text-slate-900">
            Creative Editor
          </h3>
        </div>
        <p className="mt-3 text-[13px] text-slate-500">
          Erstelle zuerst einen Styleguide, um Creatives generieren zu
          können.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="animate-app-fade-in rounded-xl border border-slate-100 bg-white">
        <div className="p-6 pb-0">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50">
              <ImageIcon className="h-4 w-4 text-violet-600" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                Creative Editor
              </h3>
              <p className="text-[13px] text-slate-500">
                Generiere Bilder und Werbetexte mit KI. Bearbeite sie mit dem
                Inpainting-Editor.
              </p>
            </div>
          </div>
        </div>
        <div className="space-y-6 p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50/50 px-4 py-3 text-sm text-red-600">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          <Tabs defaultValue="generate">
            <TabsList className="h-auto w-full justify-start gap-0 rounded-none border-b border-slate-100 bg-transparent p-0">
              <TabsTrigger
                value="generate"
                className="gap-1.5 rounded-none border-b-2 border-transparent px-4 py-2.5 text-[13px] text-slate-500 shadow-none data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:text-slate-900 data-[state=active]:shadow-none"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Generieren
              </TabsTrigger>
              {generatedImage && (
                <TabsTrigger
                  value="edit"
                  className="gap-1.5 rounded-none border-b-2 border-transparent px-4 py-2.5 text-[13px] text-slate-500 shadow-none data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:text-slate-900 data-[state=active]:shadow-none"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Bearbeiten
                </TabsTrigger>
              )}
              <TabsTrigger
                value="texts"
                className="gap-1.5 rounded-none border-b-2 border-transparent px-4 py-2.5 text-[13px] text-slate-500 shadow-none data-[state=active]:border-indigo-600 data-[state=active]:bg-transparent data-[state=active]:text-slate-900 data-[state=active]:shadow-none"
              >
                <Type className="h-3.5 w-3.5" />
                Werbetexte
              </TabsTrigger>
            </TabsList>

            <TabsContent value="generate" className="space-y-5 mt-6">
              <div className="space-y-2">
                <Label>Bild-Prompt</Label>
                <Textarea
                  placeholder="Beschreibe das Werbebild, z.B.: Ein modernes Büro mit natürlichem Licht, Produktpräsentation auf einem minimalistischen Schreibtisch"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                  className="rounded-xl"
                />
              </div>
              <Button
                onClick={generateImage}
                disabled={loading || !prompt}
                className="rounded-xl"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-300" />
                    Bild wird generiert...
                  </>
                ) : (
                  <>
                    <Wand2 className="mr-2 h-4 w-4" />
                    Bild generieren
                  </>
                )}
              </Button>

              {generatedImage && (
                <div className="animate-app-fade-in space-y-3">
                  <div className="overflow-hidden rounded-2xl border border-slate-100 shadow-sm">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={generatedImage}
                      alt="Generiertes Bild"
                      className="w-full"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 rounded-xl"
                    onClick={() => {
                      const link = document.createElement("a");
                      link.href = generatedImage;
                      link.download = "zovany-creative.png";
                      link.click();
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    Bild herunterladen
                  </Button>
                </div>
              )}
            </TabsContent>

            <TabsContent value="edit" className="space-y-5 mt-6">
              {generatedImage && (
                <>
                  <div className="space-y-2">
                    <Label>
                      Male über den Bereich, den du ändern möchtest
                    </Label>
                    <CanvasPainter
                      imageUrl={generatedImage}
                      onMaskGenerated={(blob) => setMaskBlob(blob)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Änderungsbeschreibung</Label>
                    <Input
                      placeholder="z.B.: Ändere den Hintergrund zu einem Strand bei Sonnenuntergang"
                      value={editPrompt}
                      onChange={(e) => setEditPrompt(e.target.value)}
                      className="h-11 rounded-xl"
                    />
                  </div>
                  <Button
                    onClick={editImage}
                    disabled={editLoading || !maskBlob || !editPrompt}
                    className="rounded-xl"
                  >
                    {editLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-300" />
                        Wird bearbeitet...
                      </>
                    ) : (
                      <>
                        <Pencil className="mr-2 h-4 w-4" />
                        Änderung anwenden
                      </>
                    )}
                  </Button>
                </>
              )}
            </TabsContent>

            <TabsContent value="texts" className="space-y-5 mt-6">
              <Button
                variant="outline"
                onClick={generateTexts}
                disabled={textLoading}
                className="gap-1.5 rounded-xl"
              >
                {textLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-300" />
                    Texte werden generiert...
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    Texte generieren
                  </>
                )}
              </Button>

              {/* Generated headline variants */}
              {generatedHeadlines.length > 1 && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    Generierte Headlines (klicke zum Auswählen)
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    {generatedHeadlines.map((h, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setHeadline(h)}
                        className={`rounded-xl border px-3.5 py-2 text-sm transition-all duration-200 ${
                          headline === h
                            ? "border-primary bg-accent text-primary shadow-sm"
                            : "border-slate-100 hover:bg-slate-50"
                        }`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Headline</Label>
                <Input
                  placeholder="Headline eingeben oder generieren lassen"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>

              {generatedPrimaryTexts.length > 1 && (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    Generierte Texte (klicke zum Auswählen)
                  </Label>
                  <div className="space-y-1.5">
                    {generatedPrimaryTexts.map((t, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPrimaryText(t)}
                        className={`block w-full rounded-xl border px-4 py-3 text-left text-sm transition-all duration-200 ${
                          primaryText === t
                            ? "border-primary bg-accent text-primary shadow-sm"
                            : "border-slate-100 hover:bg-slate-50"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label>Primary Text</Label>
                <Textarea
                  placeholder="Werbetext eingeben oder generieren lassen"
                  value={primaryText}
                  onChange={(e) => setPrimaryText(e.target.value)}
                  rows={3}
                  className="rounded-xl"
                />
              </div>

              {/* Preview */}
              {(generatedImage || headline || primaryText) && (
                <div className="animate-app-fade-in rounded-2xl border border-slate-100 p-5">
                  <h4 className="mb-4 text-sm font-medium">Vorschau</h4>
                  {generatedImage && (
                    <div className="mb-4 overflow-hidden rounded-xl">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={generatedImage}
                        alt="Preview"
                        className="w-full max-w-md"
                      />
                    </div>
                  )}
                  {headline && (
                    <p className="text-lg font-bold tracking-tight">
                      {headline}
                    </p>
                  )}
                  {primaryText && (
                    <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                      {primaryText}
                    </p>
                  )}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* Campaign Launcher */}
      {generatedImage && headline && (
        <CampaignLauncher
          clientId={clientId}
          imageUrl={generatedImage}
          headline={headline}
          primaryText={primaryText}
        />
      )}
    </div>
  );
}
