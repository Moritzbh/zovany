"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ColorPicker } from "@/components/ui/color-picker";
import { FileDropzone } from "@/components/ui/file-dropzone";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, ArrowRight, ImageIcon, AlertCircle } from "lucide-react";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

interface FileData {
  name: string;
  data: string;
  mimeType: string;
}

interface AgencyData {
  logo: FileData[];
  website: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  brandFont: string;
}

interface Props {
  data: AgencyData;
  onChange: (data: AgencyData) => void;
  onNext: () => void;
  onBack: () => void;
}

interface ValidationErrors {
  website?: string;
}

const fonts = [
  "Inter",
  "Plus Jakarta Sans",
  "DM Sans",
  "Poppins",
  "Manrope",
  "Outfit",
  "Space Grotesk",
];

function isValidUrl(value: string): boolean {
  if (!value) return true; // Optional field
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function StepAgencyInfo({ data, onChange, onNext, onBack }: Props) {
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const update = (key: keyof AgencyData, value: string | FileData[]) =>
    onChange({ ...data, [key]: value });

  function validate(): boolean {
    const newErrors: ValidationErrors = {};

    if (data.website && !isValidUrl(data.website)) {
      newErrors.website = "Bitte gib eine gültige URL ein (z.B. https://meine-agentur.de)";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }

  function handleNext() {
    if (validate()) {
      onNext();
    }
  }

  function handleBlur(field: string) {
    setTouched((prev) => ({ ...prev, [field]: true }));
    validate();
  }

  return (
    <div className="animate-app-fade-in">
      <h2 className="text-[22px] font-bold tracking-tight text-slate-900">
        Deine Agentur
      </h2>
      <p className="mt-1.5 text-[14px] text-slate-500">
        {CLIENT_PORTAL_ENABLED
          ? "Diese Informationen werden für das Whitelabel-Kundenportal verwendet."
          : "Name, Logo und Farben deiner Agentur."}
      </p>

      <div className="mt-8 flex flex-col lg:flex-row gap-6">
        {/* Left column — Form */}
        <div className="lg:w-3/5 space-y-6">
          {/* Logo */}
          <div className="surface-elevated rounded-xl p-5">
            <Label className="text-[13px] font-semibold text-slate-700 mb-3 block">
              Logo
            </Label>
            <FileDropzone
              accept="image/*"
              maxSizeMb={2}
              files={data.logo}
              onChange={(files) => update("logo", files)}
              label="Logo hochladen"
              hint="PNG, JPG oder SVG, max. 2 MB"
            />
          </div>

          {/* Website */}
          <div className="surface-elevated rounded-xl p-5 space-y-2">
            <Label
              htmlFor="website"
              className="text-[13px] font-medium text-slate-700"
            >
              Website
            </Label>
            <Input
              id="website"
              value={data.website}
              onChange={(e) => {
                update("website", e.target.value);
                if (touched.website) validate();
              }}
              onBlur={() => handleBlur("website")}
              placeholder="https://meine-agentur.de"
              type="url"
              className={`h-11 rounded-xl ${
                errors.website && touched.website
                  ? "border-red-300 focus-visible:ring-red-200"
                  : ""
              }`}
            />
            {errors.website && touched.website && (
              <div className="flex items-center gap-1.5 text-[12px] text-red-500 mt-1">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                {errors.website}
              </div>
            )}
          </div>

          {/* Colors */}
          <div className="surface-elevated rounded-xl p-5">
            <Label className="text-[13px] font-semibold text-slate-700 mb-3 block">
              Farben (Corporate Identity)
            </Label>
            <div className="grid gap-4 sm:grid-cols-3">
              <ColorPicker
                label="Primärfarbe"
                value={data.primaryColor}
                onChange={(v) => update("primaryColor", v)}
              />
              <ColorPicker
                label="Sekundärfarbe"
                value={data.secondaryColor}
                onChange={(v) => update("secondaryColor", v)}
              />
              <ColorPicker
                label="Akzentfarbe"
                value={data.accentColor}
                onChange={(v) => update("accentColor", v)}
              />
            </div>
            {/* Gradient strip */}
            {(data.primaryColor ||
              data.secondaryColor ||
              data.accentColor) && (
              <div
                className="mt-4 h-3 w-full rounded-full"
                style={{
                  background: `linear-gradient(to right, ${data.primaryColor}, ${data.secondaryColor}, ${data.accentColor})`,
                }}
              />
            )}
          </div>

          {/* Font */}
          <div className="surface-elevated rounded-xl p-5 space-y-2">
            <Label className="text-[13px] font-medium text-slate-700">
              Schriftart
            </Label>
            <Select
              value={data.brandFont}
              onValueChange={(v) => update("brandFont", v ?? "")}
            >
              <SelectTrigger className="rounded-xl h-11">
                <SelectValue placeholder="Schriftart wählen" />
              </SelectTrigger>
              <SelectContent>
                {fonts.map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Right column — Live preview */}
        {CLIENT_PORTAL_ENABLED && (
          <div className="lg:w-2/5">
            <div className="surface-elevated rounded-xl overflow-hidden sticky top-6">
              <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider px-5 pt-4 pb-2">
                Portal-Vorschau
              </p>

              {/* Mini browser mockup */}
              <div className="mx-4 mb-4 rounded-xl border border-slate-200 overflow-hidden">
                {/* Browser top bar */}
                <div className="bg-slate-100 rounded-t-xl px-3 py-2 flex items-center gap-1.5">
                  <div className="h-2 w-2 rounded-full bg-red-400" />
                  <div className="h-2 w-2 rounded-full bg-yellow-400" />
                  <div className="h-2 w-2 rounded-full bg-green-400" />
                  <div className="ml-2 flex-1 h-5 rounded bg-white/80 border border-slate-200" />
                </div>

                {/* Browser body */}
                <div className="bg-white p-4 min-h-[220px]">
                  {/* Header bar */}
                  <div
                    className="h-10 rounded-lg flex items-center px-3 gap-2"
                    style={{ backgroundColor: data.primaryColor }}
                  >
                    {data.logo.length > 0 ? (
                      <img
                        src={data.logo[0].data}
                        alt="Logo"
                        className="h-6 w-6 rounded object-contain bg-white/20"
                      />
                    ) : (
                      <div className="h-6 w-6 rounded bg-white/20 flex items-center justify-center">
                        <ImageIcon className="h-3 w-3 text-white/60" />
                      </div>
                    )}
                    <div className="h-2 w-16 rounded-full bg-white/30" />
                  </div>

                  {/* Content preview */}
                  <div className="mt-4 space-y-3">
                    <div
                      className="text-[14px] font-semibold"
                      style={{
                        fontFamily: data.brandFont,
                        color: data.secondaryColor,
                      }}
                    >
                      Kundenportal
                    </div>
                    <div className="flex gap-2">
                      <div
                        className="h-8 rounded-lg flex-1"
                        style={{
                          backgroundColor: `${data.primaryColor}15`,
                        }}
                      />
                      <div
                        className="h-8 rounded-lg flex-1"
                        style={{
                          backgroundColor: `${data.accentColor}15`,
                        }}
                      />
                    </div>
                    <div className="flex gap-2">
                      <div className="h-2 w-20 rounded-full bg-slate-100" />
                      <div className="h-2 w-12 rounded-full bg-slate-100" />
                    </div>
                    <div
                      className="h-7 w-24 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: data.accentColor }}
                    >
                      <span
                        className="text-[10px] text-white font-medium"
                        style={{ fontFamily: data.brandFont }}
                      >
                        Button
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-10 flex gap-3">
        <Button
          variant="outline"
          onClick={onBack}
          className="gap-2 rounded-xl h-11"
        >
          <ArrowLeft className="h-4 w-4" />
          Zurück
        </Button>
        <Button
          onClick={handleNext}
          className="flex-1 gap-2 rounded-xl h-11 bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:opacity-90 transition-opacity"
        >
          Weiter
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
