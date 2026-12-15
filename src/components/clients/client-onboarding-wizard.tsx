"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AiProcessingAnimation } from "@/components/ui/ai-processing-animation";
import { ManualBrandForm } from "@/components/clients/manual-brand-form";
import {
  Building2,
  Target,
  Sparkles,
  Link2,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Check,
  Copy,
  ExternalLink,
  Upload,
  FileText,
  Image as ImageIcon,
  X,
  Eye,
  TrendingUp,
  Heart,
  CheckCircle2,
  MapPin,
  Plus,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";

const industries = [
  "E-Commerce",
  "SaaS/Software",
  "Gastronomie",
  "Einzelhandel",
  "Dienstleistung",
  "Gesundheit & Fitness",
  "Immobilien",
  "Bildung",
  "Mode & Beauty",
  "Technologie",
  "Sonstiges",
];

const budgetRanges = [
  "< 1.000 €",
  "1.000 - 5.000 €",
  "5.000 - 10.000 €",
  "> 10.000 €",
];

const goalOptions = [
  { label: "Brand Awareness", icon: Eye, color: "indigo" },
  { label: "Lead-Generierung", icon: Target, color: "violet" },
  { label: "Umsatz", icon: TrendingUp, color: "emerald" },
  { label: "Engagement", icon: Heart, color: "rose" },
] as const;

const goalColorMap: Record<string, { bg: string; text: string; ring: string }> = {
  indigo: { bg: "bg-indigo-100", text: "text-indigo-600", ring: "ring-indigo-200" },
  violet: { bg: "bg-violet-100", text: "text-violet-600", ring: "ring-violet-200" },
  emerald: { bg: "bg-emerald-100", text: "text-emerald-600", ring: "ring-emerald-200" },
  rose: { bg: "bg-rose-100", text: "text-rose-600", ring: "ring-rose-200" },
};

function MetaStepIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02z" />
    </svg>
  );
}

const steps = [
  { label: "Basis", icon: Building2 },
  { label: "Kontext", icon: Target },
  { label: "Analyse", icon: Sparkles },
  { label: "Meta", iconComponent: MetaStepIcon },
  ...(CLIENT_PORTAL_ENABLED ? [{ label: "Portal", icon: Link2 }] : []),
];

const analysisSteps = [
  { label: "Website wird gecrawlt", key: "crawl" },
  { label: "Markenidentität wird analysiert", key: "brand" },
  { label: "Dokumente werden verarbeitet", key: "docs" },
  { label: "Wettbewerber werden recherchiert", key: "competitors" },
  { label: "Styleguide wird erstellt", key: "styleguide" },
  { label: "Strategien werden generiert", key: "strategies" },
];

interface UploadedDocument {
  name: string;
  url: string;
  mimeType: string;
  size: number;
  extractedText?: string;
}

interface UploadedLogo {
  name: string;
  url: string;
  mimeType: string;
  size: number;
}

interface GeoCity {
  name: string;
  radius: number;
}

interface FormData {
  name: string;
  website: string;
  instagramUrl: string;
  tiktokUrl: string;
  industry: string;
  targetAudience: string;
  budgetRange: string;
  goals: string[];
  documents: UploadedDocument[];
  logo: UploadedLogo | null;
  logoRightsConfirmed: boolean;
  geoCountries: string;
  geoRegions: string;
  geoCities: GeoCity[];
  geoZips: string;
  geoLocationTypes: string[];
}

const ALLOWED_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/gif",
  "image/webp",
  "image/svg+xml",
];

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildGeoPayload(fd: FormData) {
  const countries = fd.geoCountries.split(",").map((c) => c.trim()).filter(Boolean);
  const regions = fd.geoRegions.split(",").map((r) => r.trim()).filter(Boolean);
  const cities = fd.geoCities.filter((c) => c.name.trim());
  const zips = fd.geoZips.split(",").map((z) => z.trim()).filter(Boolean);

  const geoTargeting: Record<string, unknown> = {};
  if (countries.length > 0) geoTargeting.countries = countries;
  if (regions.length > 0) geoTargeting.regions = regions;
  if (cities.length > 0) {
    geoTargeting.cities = cities.map((c) => ({
      key: c.name.toLowerCase().replace(/\s+/g, "_"),
      name: c.name.trim(),
      radius: c.radius,
    }));
  }
  if (zips.length > 0) geoTargeting.zips = zips;
  if (fd.geoLocationTypes.length > 0) geoTargeting.locationTypes = fd.geoLocationTypes;

  const hasRegions = regions.length > 0;
  const hasCities = cities.length > 0;
  const hasZips = zips.length > 0;
  const geoScope = (hasCities || hasZips) ? "local" : hasRegions ? "regional" : "national";

  return {
    geoTargeting: Object.keys(geoTargeting).length > 0 ? geoTargeting : undefined,
    geoTargetingScope: geoScope,
  };
}

export function ClientOnboardingWizard() {
  const router = useRouter();
  const { data: session } = useSession();
  const isDemoPlan =
    (session?.user as unknown as { subscriptionPlan?: string } | undefined)?.subscriptionPlan ===
    "DEMO";
  const [step, setStep] = useState(0);
  const [formData, setFormData] = useState<FormData>({
    name: "",
    website: "",
    instagramUrl: "",
    tiktokUrl: "",
    industry: "",
    targetAudience: "",
    budgetRange: "",
    goals: [],
    documents: [],
    logo: null,
    logoRightsConfirmed: true,
    geoCountries: "DE",
    geoRegions: "",
    geoCities: [],
    geoZips: "",
    geoLocationTypes: ["home", "recent"],
  });
  const [clientId, setClientId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [analysisStarted, setAnalysisStarted] = useState(false);
  const [analysisMessageIndex, setAnalysisMessageIndex] = useState(0);
  const [portalUrl, setPortalUrl] = useState<string | null>(null);
  const [portalSubdomain, setPortalSubdomain] = useState<string | null>(null);
  const [portalEmail, setPortalEmail] = useState("");
  const [copied, setCopied] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number; fileName: string } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const messageRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const initializedRef = useRef(false);

  const updateField = useCallback(
    <K extends keyof FormData>(key: K, value: FormData[K]) => {
      setFormData((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const toggleGoal = useCallback((goal: string) => {
    setFormData((prev) => ({
      ...prev,
      goals: prev.goals.includes(goal)
        ? prev.goals.filter((g) => g !== goal)
        : [...prev.goals, goal],
    }));
  }, []);

  // Cleanup intervals on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      if (messageRef.current) clearInterval(messageRef.current);
    };
  }, []);

  // Restore state from sessionStorage on mount
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    try {
      const saved = sessionStorage.getItem("zovany-client-onboarding");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.formData) setFormData(parsed.formData);
        if (parsed.step != null) setStep(CLIENT_PORTAL_ENABLED ? parsed.step : Math.min(parsed.step, 3));
        if (parsed.clientId) { setClientId(parsed.clientId); setAnalysisStarted(true); }
        if (parsed.portalUrl) setPortalUrl(parsed.portalUrl);
        if (parsed.portalSubdomain) setPortalSubdomain(parsed.portalSubdomain);
        if (parsed.portalEmail) setPortalEmail(parsed.portalEmail);
        // If we were on analysis step, resume polling
        if (parsed.step === 2 && parsed.clientId) {
          setIsSubmitting(true);
          pollRef.current = setInterval(async () => {
            try {
              const statusRes = await fetch(`/api/clients/${parsed.clientId}`);
              const statusData = await statusRes.json();
              if (statusData.client?.workflowStatus !== "ANALYZING") {
                if (pollRef.current) clearInterval(pollRef.current);
                setIsSubmitting(false);
                setStep(3);
                toast.success("Analyse abgeschlossen!");
              }
            } catch { /* continue polling */ }
          }, 5000);
        }
      }
    } catch { /* ignore parse errors */ }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Persist state to sessionStorage on change
  useEffect(() => {
    if (!initializedRef.current) return;
    try {
      sessionStorage.setItem("zovany-client-onboarding", JSON.stringify({
        formData, step, clientId, portalUrl, portalSubdomain, portalEmail,
      }));
    } catch { /* storage full or unavailable */ }
  }, [formData, step, clientId, portalUrl, portalSubdomain, portalEmail]);

  // Cycle analysis messages
  useEffect(() => {
    if (step === 2 && isSubmitting) {
      messageRef.current = setInterval(() => {
        setAnalysisMessageIndex((prev) => (prev + 1) % analysisSteps.length);
      }, 3000);
      return () => {
        if (messageRef.current) clearInterval(messageRef.current);
      };
    }
  }, [step, isSubmitting]);

  async function uploadLogo(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Nur Bilddateien erlaubt");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Logo darf max. 5 MB groß sein");
      return;
    }
    setIsUploadingLogo(true);
    try {
      const fd = new window.FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) {
        const data = await res.json();
        toast.error(data.error || "Logo-Upload fehlgeschlagen");
        return;
      }
      const data = await res.json();
      setFormData((prev) => ({
        ...prev,
        logo: { name: data.name, url: data.url, mimeType: data.mimeType, size: data.size },
      }));
      toast.success("Logo hochgeladen");
    } catch {
      toast.error("Logo-Upload fehlgeschlagen");
    } finally {
      setIsUploadingLogo(false);
    }
  }

  async function uploadFiles(files: FileList | File[]) {
    const fileArray = Array.from(files);
    const validFiles = fileArray.filter((file) => {
      if (!ALLOWED_TYPES.includes(file.type)) {
        toast.error(`${file.name}: Dateityp nicht erlaubt`);
        return false;
      }
      if (file.size > MAX_FILE_SIZE) {
        toast.error(`${file.name}: Datei zu groß (max. 15 MB)`);
        return false;
      }
      return true;
    });

    if (validFiles.length === 0) return;

    setIsUploading(true);

    const newDocs: UploadedDocument[] = [];

    for (let i = 0; i < validFiles.length; i++) {
      const file = validFiles[i];
      setUploadProgress({ current: i + 1, total: validFiles.length, fileName: file.name });
      try {
        const fd = new window.FormData();
        fd.append("file", file);

        const res = await fetch("/api/upload", {
          method: "POST",
          body: fd,
        });

        if (!res.ok) {
          const data = await res.json();
          toast.error(`${file.name}: ${data.error || "Upload fehlgeschlagen"}`);
          continue;
        }

        const data = await res.json();
        newDocs.push({
          name: data.name,
          url: data.url,
          mimeType: data.mimeType,
          size: data.size,
          ...(data.extractedText && { extractedText: data.extractedText }),
        });
      } catch {
        toast.error(`${file.name}: Upload fehlgeschlagen`);
      }
    }

    if (newDocs.length > 0) {
      setFormData((prev) => ({
        ...prev,
        documents: [...prev.documents, ...newDocs],
      }));
      toast.success(
        newDocs.length === 1
          ? "Dokument hochgeladen"
          : `${newDocs.length} Dokumente hochgeladen`
      );
    }

    setIsUploading(false);
    setUploadProgress(null);
  }

  function removeDocument(index: number) {
    setFormData((prev) => ({
      ...prev,
      documents: prev.documents.filter((_, i) => i !== index),
    }));
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files.length > 0) {
      uploadFiles(e.dataTransfer.files);
    }
  }

  async function submitClient() {
    setIsSubmitting(true);
    setAnalysisStarted(true);
    setAnalysisMessageIndex(0);

    try {
      const res = await fetch("/api/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name,
          website: formData.website || undefined,
          instagramUrl: formData.instagramUrl || undefined,
          tiktokUrl: formData.tiktokUrl || undefined,
          industry: formData.industry || undefined,
          targetAudience: formData.targetAudience || undefined,
          budgetRange: formData.budgetRange || undefined,
          goals: formData.goals.length > 0 ? formData.goals.join(", ") : undefined,
          documents: formData.documents.length > 0 ? formData.documents : undefined,
          logoUrl: formData.logo?.url || undefined,
          logoRightsConfirmed: formData.logoRightsConfirmed || undefined,
          portalEmail: portalEmail.trim() || undefined,
          ...buildGeoPayload(formData),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.error(data.error || "Fehler beim Erstellen des Kunden");
        setIsSubmitting(false);
        return;
      }

      const id = data.client.id;
      setClientId(id);

      // Portal is auto-created with the client
      if (data.portalUrl) {
        setPortalUrl(data.portalUrl);
        setPortalSubdomain(data.subdomain);
      }

      // DEMO plan: no analysis runs server-side. Stop the spinner; the
      // step-2 render shows the lock screen with a manual-skip button.
      if (isDemoPlan) {
        setIsSubmitting(false);
        return;
      }

      // Poll for analysis completion
      pollRef.current = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/clients/${id}`);
          const statusData = await statusRes.json();

          if (statusData.client?.workflowStatus !== "ANALYZING") {
            if (pollRef.current) clearInterval(pollRef.current);
            setIsSubmitting(false);
            setStep(3);
            toast.success("Analyse abgeschlossen!");
          }
        } catch {
          // Continue polling on error
        }
      }, 5000);
    } catch {
      toast.error("Ein Fehler ist aufgetreten");
      setIsSubmitting(false);
    }
  }

  function copyLink() {
    if (!portalUrl) return;
    navigator.clipboard.writeText(portalUrl);
    setCopied(true);
    toast.success("Link kopiert!");
    setTimeout(() => setCopied(false), 2000);
  }

  function canProceed(): boolean {
    if (step === 0) {
      if (!formData.name.trim()) return false;
      // If logo is uploaded, rights must be confirmed
      if (formData.logo && !formData.logoRightsConfirmed) return false;
      return true;
    }
    if (step === 1) return true;
    if (step === 3) return true; // Meta step is optional
    return false;
  }

  function handleNext() {
    if (step === 1 && !analysisStarted) {
      setStep(2);
      submitClient();
    } else if (step === 1 && analysisStarted) {
      // Already submitted — just jump to analysis view
      setStep(2);
    } else if (step === 3) {
      setStep(4);
    } else if (step < 4) {
      setStep(step + 1);
    }
  }

  function handleBack() {
    if (step === 1) setStep(0);
    else if (step === 2) setStep(1);
    else if (step === 3) setStep(2);
    else if (step === 4) setStep(3);
  }

  return (
    <div className="mx-auto max-w-2xl">
      {/* Step Indicator */}
      <div className="mb-10" data-tour="wizard-stepper">
        <div className="flex items-center justify-between">
          {steps.map((s, i) => {
            const isActive = i === step;
            const isComplete = i < step;
            const IconComponent = s.icon;
            const CustomIcon = (s as { iconComponent?: React.FC<{ className?: string }> }).iconComponent;
            // For DEMO users, the "Analyse" step is replaced by manual brand
            // entry — relabel so the indicator matches what they actually see.
            const label = isDemoPlan && s.label === "Analyse" ? "Markendaten" : s.label;
            return (
              <div key={s.label} className="flex items-center">
                <div className="flex flex-col items-center gap-1.5">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold transition-all ${
                      isComplete
                        ? "bg-indigo-600 text-white"
                        : isActive
                          ? "bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-sm ring-4 ring-indigo-100"
                          : "bg-slate-100 text-slate-400"
                    }`}
                  >
                    {isComplete ? (
                      <Check className="h-4 w-4" />
                    ) : IconComponent ? (
                      <IconComponent className="h-4 w-4" />
                    ) : CustomIcon ? (
                      <CustomIcon className="h-4 w-4" />
                    ) : (
                      <span>{i + 1}</span>
                    )}
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      isActive
                        ? "text-transparent bg-clip-text bg-gradient-to-r from-indigo-600 to-violet-600 font-semibold"
                        : isComplete
                          ? "text-slate-700"
                          : "text-slate-400"
                    }`}
                  >
                    {label}
                  </span>
                </div>
                {i < steps.length - 1 && (
                  <div
                    className={`mx-2 h-[2px] w-10 sm:w-16 transition-colors duration-500 ${
                      i < step ? "bg-indigo-600" : "bg-slate-200"
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Step 0: Basis — Grouped Cards */}
      {step === 0 && (
        <div className="animate-app-fade-in space-y-6">
          <div>
            <h2 className="text-[22px] font-bold tracking-tight text-slate-900">
              Grundinformationen
            </h2>
            <p className="mt-1 text-[14px] text-slate-500">
              Gib die grundlegenden Informationen zum Kunden ein.
            </p>
          </div>

          {/* Card 1: Unternehmen */}
          <div className="surface-elevated rounded-xl p-5 space-y-4 app-stagger-1">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
                <Building2 className="h-4 w-4 text-indigo-600" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">Unternehmen</h3>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Kundenname *</Label>
                <Input
                  id="name"
                  placeholder="z.B. Musterfirma GmbH"
                  value={formData.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  required
                  className="h-11 rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="website">Website</Label>
                <Input
                  id="website"
                  type="url"
                  placeholder="https://www.beispiel.de"
                  value={formData.website}
                  onChange={(e) => updateField("website", e.target.value)}
                  className="h-11 rounded-xl"
                />
                <p className="text-xs text-slate-500">
                  Die KI crawlt die Website und extrahiert Markeninformationen
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="industry">Branche</Label>
                <Select
                  value={formData.industry}
                  onValueChange={(v) => updateField("industry", v ?? "")}
                >
                  <SelectTrigger className="h-11 rounded-xl">
                    <SelectValue placeholder="Branche auswählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {industries.map((ind) => (
                      <SelectItem key={ind} value={ind}>
                        {ind}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Card 2: Social Media */}
          <div className="surface-elevated rounded-xl p-5 space-y-4 app-stagger-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-pink-50">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <defs>
                    <linearGradient id="ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#F58529" />
                      <stop offset="50%" stopColor="#DD2A7B" />
                      <stop offset="100%" stopColor="#8134AF" />
                    </linearGradient>
                  </defs>
                  <rect x="2" y="2" width="20" height="20" rx="5" stroke="url(#ig-grad)" strokeWidth="2" fill="none" />
                  <circle cx="12" cy="12" r="4.5" stroke="url(#ig-grad)" strokeWidth="2" fill="none" />
                  <circle cx="17.5" cy="6.5" r="1.25" fill="url(#ig-grad)" />
                </svg>
              </div>
              <h3 className="text-sm font-semibold text-slate-800">Social Media</h3>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="instagramUrl" className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 to-purple-600">
                    <svg className="h-3 w-3 text-white" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
                    </svg>
                  </span>
                  Instagram
                </Label>
                <Input
                  id="instagramUrl"
                  type="url"
                  placeholder="https://instagram.com/beispiel"
                  value={formData.instagramUrl}
                  onChange={(e) => updateField("instagramUrl", e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tiktokUrl" className="flex items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900">
                    <svg className="h-3 w-3 text-white" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.34-6.34V8.75a8.18 8.18 0 004.76 1.52V6.84a4.84 4.84 0 01-1-.15z" />
                    </svg>
                  </span>
                  TikTok
                </Label>
                <Input
                  id="tiktokUrl"
                  type="url"
                  placeholder="https://tiktok.com/@beispiel"
                  value={formData.tiktokUrl}
                  onChange={(e) => updateField("tiktokUrl", e.target.value)}
                  className="h-11 rounded-xl"
                />
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Die KI analysiert Content-Stil, Posting-Frequenz und Engagement der Profile
            </p>
          </div>

          {/* Card 3: Markenidentität */}
          <div className="surface-elevated rounded-xl p-5 space-y-4 app-stagger-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50">
                <ImageIcon className="h-4 w-4 text-violet-600" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">Markenidentität</h3>
            </div>

            <div className="space-y-2">
              <Label>Kundenlogo</Label>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) {
                    uploadLogo(e.target.files[0]);
                    e.target.value = "";
                  }
                }}
              />
              {formData.logo ? (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                  <img
                    src={formData.logo.url}
                    alt="Logo"
                    className="h-10 w-10 rounded-lg object-contain border border-slate-100"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-700">{formData.logo.name}</p>
                    <p className="text-xs text-slate-400">{formatFileSize(formData.logo.size)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFormData((prev) => ({ ...prev, logo: null, logoRightsConfirmed: false }))}
                    className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  disabled={isUploadingLogo}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 px-4 py-4 text-sm text-slate-500 hover:border-slate-300 hover:bg-slate-50 transition-colors"
                >
                  {isUploadingLogo ? (
                    <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
                  ) : (
                    <ImageIcon className="h-5 w-5 text-slate-400" />
                  )}
                  {isUploadingLogo ? "Wird hochgeladen..." : "Logo hochladen (max. 5 MB)"}
                </button>
              )}
              <label className={`flex items-start gap-2 cursor-pointer mt-2 transition-opacity ${formData.logo ? "opacity-100" : "opacity-40 pointer-events-none"}`}>
                <input
                  type="checkbox"
                  checked={formData.logoRightsConfirmed}
                  onChange={(e) => updateField("logoRightsConfirmed", e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  disabled={!formData.logo}
                />
                <span className="text-xs text-slate-600 leading-relaxed">
                  Ich bestätige, dass ich/meine Agentur über alle erforderlichen Nutzungsrechte am hochgeladenen Logo verfügt und diese Rechte zur Verarbeitung und Integration in Werbematerialien einräumt.
                </span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Step 1: Kontext — Icon Cards for Goals */}
      {step === 1 && (
        <div className="animate-app-fade-in space-y-6">
          <div>
            <h2 className="text-[22px] font-bold tracking-tight text-slate-900">
              Kontext & Ziele
            </h2>
            <p className="mt-1 text-[14px] text-slate-500">
              Diese Informationen helfen der KI, bessere Strategien zu
              entwickeln.
            </p>
          </div>

          {/* Info banner if analysis already started */}
          {analysisStarted && (
            <div className="flex items-center gap-3 rounded-xl bg-indigo-50 border border-indigo-100 p-4">
              <Sparkles className="h-4 w-4 text-indigo-600 shrink-0" />
              <span className="text-sm text-indigo-800">
                Die Analyse läuft bereits im Hintergrund. Änderungen hier haben keinen Einfluss auf die laufende Analyse.
              </span>
            </div>
          )}

          {/* Card 1: Zielgruppe & Ziele */}
          <div className="surface-elevated rounded-xl p-5 space-y-4 app-stagger-1">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
                <Target className="h-4 w-4 text-indigo-600" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">Zielgruppe & Ziele</h3>
            </div>

            <div className="space-y-2">
              <Label htmlFor="targetAudience">Zielgruppe</Label>
              <textarea
                id="targetAudience"
                className="flex min-h-[100px] w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                placeholder="z.B. Frauen zwischen 25-45, interessiert an nachhaltiger Mode, mittleres bis hohes Einkommen..."
                value={formData.targetAudience}
                onChange={(e) => updateField("targetAudience", e.target.value)}
              />
            </div>

            {/* Portal invitation email */}
            {CLIENT_PORTAL_ENABLED && (
              <div className="space-y-2">
                <Label htmlFor="portalEmail">E-Mail des Kunden (optional)</Label>
                <Input
                  id="portalEmail"
                  type="email"
                  placeholder="kunde@beispiel.de"
                  value={portalEmail}
                  onChange={(e) => setPortalEmail(e.target.value)}
                  className="h-11 rounded-xl"
                />
                <p className="text-xs text-slate-400">
                  Dein Kunde wird automatisch per E-Mail zum Portal eingeladen
                </p>
              </div>
            )}

            {/* Goals as selectable icon cards */}
            <div className="space-y-2">
              <Label>Ziele</Label>
              <div className="grid grid-cols-2 gap-3">
                {goalOptions.map((goal) => {
                  const isSelected = formData.goals.includes(goal.label);
                  const colors = goalColorMap[goal.color];
                  const GoalIcon = goal.icon;
                  return (
                    <div
                      key={goal.label}
                      onClick={() => toggleGoal(goal.label)}
                      className={`relative rounded-xl border-2 p-4 cursor-pointer transition-all ${
                        isSelected
                          ? "border-indigo-300 bg-indigo-50/50 shadow-sm"
                          : "border-slate-200 bg-white hover:border-slate-300"
                      }`}
                    >
                      {isSelected && (
                        <div className="absolute top-2.5 right-2.5">
                          <div className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600">
                            <Check className="h-3 w-3 text-white" />
                          </div>
                        </div>
                      )}
                      <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${colors.bg}`}>
                        <GoalIcon className={`h-5 w-5 ${colors.text}`} />
                      </div>
                      <p className="mt-2.5 text-sm font-semibold text-slate-800">{goal.label}</p>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs text-slate-500">
                Wähle die primären Ziele für diesen Kunden aus
              </p>
            </div>

          </div>

          {/* Card 2: Budget & Dokumente */}
          <div className="surface-elevated rounded-xl p-5 space-y-4 app-stagger-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50">
                <FileText className="h-4 w-4 text-violet-600" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">Budget & Dokumente</h3>
            </div>

            <div className="space-y-2">
              <Label>Budget-Range</Label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {budgetRanges.map((range) => {
                  const isSelected = formData.budgetRange === range;
                  return (
                    <div
                      key={range}
                      onClick={() => updateField("budgetRange", isSelected ? "" : range)}
                      className={`rounded-xl border-2 px-4 py-3 text-center cursor-pointer transition-all text-sm ${
                        isSelected
                          ? "border-indigo-300 bg-indigo-50/50 font-medium text-indigo-700"
                          : "border-slate-200 text-slate-600 hover:border-slate-300"
                      }`}
                    >
                      {range}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Document Upload Section */}
            <div className="space-y-2">
              <Label>Dokumente zum Kunden</Label>
              <div
                className={`relative rounded-xl border-2 border-dashed transition-colors ${
                  isDragOver
                    ? "border-indigo-400 bg-indigo-50"
                    : "border-slate-200 bg-slate-50/50 hover:border-slate-300"
                }`}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.txt,.md,.markdown,.png,.jpg,.jpeg,.gif,.webp,.svg"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      uploadFiles(e.target.files);
                      e.target.value = "";
                    }
                  }}
                />
                <div
                  className="flex flex-col items-center justify-center py-8 px-4 cursor-pointer"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="h-8 w-8 text-indigo-500 animate-spin mb-2" />
                      <p className="text-sm font-medium text-slate-700">
                        {uploadProgress ? `${uploadProgress.current} von ${uploadProgress.total} Dateien` : "Wird hochgeladen..."}
                      </p>
                      {uploadProgress && (
                        <>
                          <p className="text-xs text-slate-500 mt-1 truncate max-w-[200px]">{uploadProgress.fileName}</p>
                          <div className="w-full max-w-[200px] h-1.5 rounded-full bg-slate-100 mt-3">
                            <div
                              className="h-1.5 rounded-full bg-indigo-500 transition-all duration-300"
                              style={{ width: `${(uploadProgress.current / uploadProgress.total) * 100}%` }}
                            />
                          </div>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      <Upload className="h-8 w-8 text-slate-400 mb-2" />
                      <p className="text-sm font-medium text-slate-700">
                        Dateien hierher ziehen oder klicken
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Max. 15 MB pro Datei · unbegrenzte Anzahl
                      </p>
                    </>
                  )}
                  <div className="flex gap-1.5 mt-3 flex-wrap justify-center">
                    {["PDF", "DOCX", "TXT", "PNG", "JPG"].map((type) => (
                      <span
                        key={type}
                        className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500"
                      >
                        {type}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Je mehr Input von Anfang an vorhanden ist, desto besser werden
                die Ergebnisse. Z.B. Zielgruppenanalysen, Branding-Guidelines,
                Marktforschung oder bestehende Strategiedokumente.
              </p>

              {/* Uploaded Documents List */}
              {formData.documents.length > 0 && (
                <div className="space-y-2 mt-3">
                  {formData.documents.map((doc, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5"
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100">
                        {doc.mimeType === "application/pdf" ? (
                          <FileText className="h-4 w-4 text-red-500" />
                        ) : (
                          <ImageIcon className="h-4 w-4 text-indigo-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-700">
                          {doc.name}
                        </p>
                        <p className="text-xs text-slate-400">
                          {formatFileSize(doc.size)}
                          {doc.extractedText && (
                            <span className="ml-2 text-green-600">
                              Text extrahiert
                            </span>
                          )}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeDocument(idx)}
                        className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Card 3: Geo-Targeting */}
          <div className="surface-elevated rounded-xl p-5 space-y-4 app-stagger-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50">
                <MapPin className="h-4 w-4 text-emerald-600" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Geo-Targeting</h3>
                <p className="text-xs text-slate-400 mt-0.5">Wo sollen die Anzeigen ausgespielt werden?</p>
              </div>
            </div>

            {/* Countries */}
            <div className="space-y-2">
              <Label>Länder</Label>
              <Input
                value={formData.geoCountries}
                onChange={(e) => updateField("geoCountries", e.target.value)}
                placeholder="DE, AT, CH"
                className="h-11 rounded-xl"
              />
              <p className="text-[11px] text-slate-400">
                Ländercodes kommagetrennt (z.B. DE, AT, CH)
              </p>
            </div>

            {/* Regions */}
            <div className="space-y-2">
              <Label>Regionen / Bundesländer</Label>
              <Input
                value={formData.geoRegions}
                onChange={(e) => updateField("geoRegions", e.target.value)}
                placeholder="z.B. Bayern, Nordrhein-Westfalen, Wien"
                className="h-11 rounded-xl"
              />
              <p className="text-[11px] text-slate-400">
                Optional — schränkt die Ausspielung auf bestimmte Regionen ein
              </p>
            </div>

            {/* Cities with radius */}
            <div className="space-y-3">
              <Label>Städte mit Umkreis</Label>
              <p className="text-[11px] text-slate-400">
                Für lokale Geschäfte — Anzeigen werden im definierten Umkreis ausgespielt.
              </p>
              {formData.geoCities.map((city, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    value={city.name}
                    onChange={(e) => {
                      const updated = [...formData.geoCities];
                      updated[i] = { ...updated[i], name: e.target.value };
                      updateField("geoCities", updated);
                    }}
                    placeholder="z.B. München"
                    className="h-10 rounded-xl flex-1"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Input
                      type="number"
                      value={city.radius}
                      onChange={(e) => {
                        const updated = [...formData.geoCities];
                        updated[i] = { ...updated[i], radius: Number(e.target.value) || 25 };
                        updateField("geoCities", updated);
                      }}
                      className="h-10 w-20 rounded-xl text-center"
                      min={1}
                      max={80}
                    />
                    <span className="text-xs text-slate-400">km</span>
                  </div>
                  <button
                    onClick={() => updateField("geoCities", formData.geoCities.filter((_, j) => j !== i))}
                    className="text-slate-400 hover:text-red-500 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => updateField("geoCities", [...formData.geoCities, { name: "", radius: 25 }])}
                className="gap-1.5 rounded-xl"
              >
                <Plus className="h-3.5 w-3.5" />
                Stadt hinzufügen
              </Button>
            </div>

            {/* Postal codes */}
            <div className="space-y-2">
              <Label>Postleitzahlen</Label>
              <Input
                value={formData.geoZips}
                onChange={(e) => updateField("geoZips", e.target.value)}
                placeholder="z.B. 80331, 10115, 20095"
                className="h-11 rounded-xl"
              />
              <p className="text-[11px] text-slate-400">
                Optional — für PLZ-genaues Targeting
              </p>
            </div>

            {/* Location Types */}
            <div className="space-y-2">
              <Label>Personen an diesem Standort</Label>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: "home", label: "Wohnen hier" },
                  { value: "recent", label: "Kürzlich hier" },
                  { value: "travel", label: "Reisen hierhin" },
                ].map((type) => (
                  <button
                    key={type.value}
                    type="button"
                    onClick={() => {
                      const current = formData.geoLocationTypes;
                      updateField(
                        "geoLocationTypes",
                        current.includes(type.value)
                          ? current.filter((t) => t !== type.value)
                          : [...current, type.value]
                      );
                    }}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[12px] transition-all ${
                      formData.geoLocationTypes.includes(type.value)
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-slate-200 bg-white text-slate-500 hover:border-slate-300"
                    }`}
                  >
                    <div className={`h-3.5 w-3.5 rounded border flex items-center justify-center ${
                      formData.geoLocationTypes.includes(type.value)
                        ? "border-emerald-500 bg-emerald-500"
                        : "border-slate-300"
                    }`}>
                      {formData.geoLocationTypes.includes(type.value) && (
                        <Check className="h-2.5 w-2.5 text-white" />
                      )}
                    </div>
                    {type.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Analyse — Demo plan shows lock banner + inline manual form */}
      {step === 2 && isDemoPlan && (
        <div className="animate-app-fade-in space-y-6 py-4">
          <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-slate-100 to-slate-200">
              <Lock className="h-5 w-5 text-slate-500" />
            </div>
            <div className="flex-1">
              <h2 className="text-sm font-semibold text-slate-900">
                Automatische Analyse im Demo gesperrt
              </h2>
              <p className="mt-1 text-[13px] text-slate-600">
                Trag die Markendaten manuell ein — sie fließen ins Client Brain wie eine echte
                Analyse. Du kannst diesen Schritt auch überspringen und später beim Kunden
                ergänzen.
              </p>
            </div>
          </div>

          {clientId ? (
            <ManualBrandForm clientId={clientId} />
          ) : (
            <div className="flex items-center justify-center rounded-xl border border-slate-200 bg-white py-12">
              <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
            </div>
          )}

          <div className="flex items-center justify-between">
            <Button variant="ghost" onClick={() => setStep(1)}>
              <ArrowLeft className="mr-2 h-4 w-4" />
              Zurück
            </Button>
            <Button
              onClick={() => setStep(3)}
              className="gap-2 h-11 px-8 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:from-indigo-700 hover:to-violet-700 shadow-sm shadow-indigo-200/50"
            >
              Weiter mit Meta
              <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {step === 2 && !isDemoPlan && (
        <div className="animate-app-fade-in py-8">
          <AiProcessingAnimation
            steps={analysisSteps}
            activeStep={analysisSteps[analysisMessageIndex]?.key}
            title="KI-Analyse läuft"
            subtitle="Die KI analysiert die Marke, erstellt einen Styleguide und recherchiert Wettbewerber. Das kann einige Minuten dauern."
            estimatedTime="~15 Minuten"
            returnMessage="Du kannst diese Seite verlassen — wir benachrichtigen dich, wenn alles fertig ist."
          />

          {/* Continue button — analysis keeps running in background */}
          {isSubmitting && (
            <div className="mt-8 flex flex-col items-center gap-3">
              <Button
                onClick={() => setStep(3)}
                className="gap-2 h-11 px-8 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:from-indigo-700 hover:to-violet-700 shadow-sm shadow-indigo-200/50"
              >
                Weiter mit Onboarding
                <ArrowRight className="h-4 w-4" />
              </Button>
              <p className="text-[12px] text-slate-400 text-center">
                Die Analyse läuft im Hintergrund weiter
              </p>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Meta Connect */}
      {step === 3 && (
        <div className="animate-app-fade-in space-y-6">
          <div>
            <h2 className="text-[22px] font-bold tracking-tight text-slate-900">
              Meta Ad Account verbinden
            </h2>
            <p className="mt-1 text-[14px] text-slate-500">
              Verbinde Meta, damit die KI auf echte Performance-Daten zugreifen kann.
            </p>
          </div>

          <div className="surface-elevated rounded-xl p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 flex items-center justify-center shadow-sm shadow-blue-200">
                <svg className="h-6 w-6 text-white" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02z" />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Meta Business API</h3>
                <p className="text-xs text-slate-500">Kampagnen automatisch erstellen & optimieren</p>
              </div>
            </div>

            {clientId ? (
              <Button
                onClick={async () => {
                  try {
                    const res = await fetch(`/api/meta/oauth/authorize?clientId=${clientId}`);
                    if (!res.ok) {
                      const data = await res.json().catch(() => ({}));
                      throw new Error(data.error || "Fehler beim Verbinden");
                    }
                    const { url } = await res.json();
                    window.location.href = url;
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Verbindung fehlgeschlagen");
                  }
                }}
                className="gap-2 rounded-xl h-11 bg-blue-600 hover:bg-blue-700 text-white"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02z" />
                </svg>
                Mit Meta verbinden
              </Button>
            ) : (
              <div className="flex items-center gap-2 py-2 text-sm text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                Kunde wird angelegt …
              </div>
            )}
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 text-xs text-slate-500 leading-relaxed">
            Du kannst den Ad Account auch später in den Kundeneinstellungen verbinden — entweder über
            den &bdquo;Mit Meta verbinden&ldquo;-Button oben oder im Tab &bdquo;Einstellungen&ldquo; beim Kunden.
          </div>

          <div className="flex items-center justify-between">
            <Button variant="outline" onClick={handleBack} className="h-11 rounded-xl text-slate-600">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Zurück
            </Button>
            <Button
              onClick={() => {
                if (CLIENT_PORTAL_ENABLED) { setStep(4); return; }
                sessionStorage.removeItem("zovany-client-onboarding");
                router.push(`/clients/${clientId}`);
              }}
              className="h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:from-indigo-700 hover:to-violet-700 shadow-sm shadow-indigo-200/50"
            >
              {CLIENT_PORTAL_ENABLED ? "Weiter" : "Zum Kunden"}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Portal */}
      {step === 4 && CLIENT_PORTAL_ENABLED && (
        <div className="animate-app-fade-in space-y-6">
          {/* Success badge */}
          <div className="flex items-center gap-3 rounded-xl bg-emerald-50 p-4">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span className="text-sm font-medium text-emerald-800">
              Kunde erfolgreich eingerichtet
            </span>
          </div>

          <div>
            <h2 className="text-[22px] font-bold tracking-tight text-slate-900">
              Kunden-Portal
            </h2>
            <p className="mt-1 text-[14px] text-slate-500">
              Dein Kunde hat automatisch ein eigenes White-Label-Portal erhalten
              — ohne dein Branding, nur das deiner Agentur.
            </p>
          </div>

          {portalUrl ? (
            <div className="space-y-4">
              {/* Email invitation confirmation */}
              {portalEmail.trim() && (
                <div className="flex items-center gap-3 rounded-xl bg-indigo-50 p-4">
                  <Check className="h-5 w-5 text-indigo-600 shrink-0" />
                  <span className="text-sm text-indigo-800">
                    Einladung an <strong>{portalEmail.trim()}</strong> wurde versendet
                  </span>
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-indigo-500" />
                  <span className="text-xs font-medium text-slate-500 uppercase tracking-wide">
                    Portal-Adresse
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    readOnly
                    value={portalUrl}
                    className="h-11 rounded-xl bg-white font-mono text-sm"
                  />
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={copyLink}
                    className="shrink-0 h-11 w-11 rounded-xl"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-green-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <p className="text-xs text-slate-400">
                  {portalEmail.trim()
                    ? "Dein Kunde kann sich über den Link oder die E-Mail-Einladung anmelden."
                    : "Teile diesen Link mit deinem Kunden. Dort kann er Inhalte freigeben und Feedback geben."}
                </p>
              </div>

              <div className="flex items-center gap-3">
                <Button variant="outline" onClick={handleBack} className="h-11 rounded-xl text-slate-600">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Zurück
                </Button>
                <Button
                  onClick={() => { sessionStorage.removeItem("zovany-client-onboarding"); router.push(`/clients/${clientId}`); }}
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:from-indigo-700 hover:to-violet-700 shadow-sm shadow-indigo-200/50"
                >
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Zum Kunden
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-slate-500">
                Das Portal konnte nicht automatisch erstellt werden. Du kannst es
                jederzeit in den Kunden-Einstellungen einrichten.
              </p>
              <div className="flex items-center gap-3">
                <Button variant="outline" onClick={handleBack} className="h-11 rounded-xl text-slate-600">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Zurück
                </Button>
                <Button
                  onClick={() => { sessionStorage.removeItem("zovany-client-onboarding"); router.push(`/clients/${clientId}`); }}
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:from-indigo-700 hover:to-violet-700 shadow-sm shadow-indigo-200/50"
                >
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Zum Kunden
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Navigation — Steps 0, 1, and 2 (back button) */}
      {step <= 1 && (
        <div className="mt-8 flex items-center justify-between">
          <Button
            variant="outline"
            onClick={handleBack}
            disabled={step === 0}
            className="h-11 rounded-xl text-slate-600"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Zurück
          </Button>

          <Button
            onClick={handleNext}
            disabled={!canProceed() || isUploading}
            className="h-11 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white hover:from-indigo-700 hover:to-violet-700 shadow-sm shadow-indigo-200/50"
          >
            {step === 1 && !analysisStarted
              ? isDemoPlan
                ? "Markendaten eintragen"
                : "Analyse starten"
              : "Weiter"}
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
