"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ColorPicker } from "@/components/ui/color-picker";
import { FileDropzone } from "@/components/ui/file-dropzone";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";
import {
  User,
  Loader2,
  Building2,
  Palette,
  Type,
  FileText,
  Globe,
  Shield,
  Mail,
  CreditCard,
  Download,
  Trash2,
  AlertTriangle,
  Database,
  Eye,
  Bell,
  Cpu,
  Monitor,
  Smartphone,
  LogOut,
  Clock,
  Link2,
  Lock,
  ExternalLink,
  Users,
  UserPlus,
  X,
  Crown,
  KeyRound,
} from "lucide-react";
import { BillingSettings } from "@/components/billing/billing-settings";
import { BYOKApiKeysPanel } from "@/components/settings/byok-api-keys-panel";
import { TeamManagement } from "@/components/settings/team-management";

interface FileData {
  name: string;
  data: string;
  mimeType: string;
}

interface AgencySettings {
  agencyName: string;
  logo: string | null;
  logoDark: string | null;
  website: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  brandFont: string;
  documents: string;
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

export default function SettingsPage() {
  const { data: session } = useSession();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") || "agency";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [settings, setSettings] = useState<AgencySettings | null>(null);
  const [loading, setLoading] = useState(true);

  const [agencyName, setAgencyName] = useState("");
  const [logo, setLogo] = useState<FileData[]>([]);
  const [logoDark, setLogoDark] = useState<FileData[]>([]);
  const [website, setWebsite] = useState("");
  const [primaryColor, setPrimaryColor] = useState("");
  const [secondaryColor, setSecondaryColor] = useState("");
  const [accentColor, setAccentColor] = useState("");
  const [brandFont, setBrandFont] = useState("");
  const [documents, setDocuments] = useState<FileData[]>([]);
  const [savingAgency, setSavingAgency] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleting, setDeleting] = useState(false);

  // Privacy tab state
  const [privacySettings, setPrivacySettings] = useState({
    marketingEmails: true,
    productUpdateEmails: true,
    securityAlertEmails: true,
    aiDataProcessingConsent: true,
    consentUpdatedAt: null as string | null,
  });
  const [privacyLoading, setPrivacyLoading] = useState(false);
  const [privacySaving, setPrivacySaving] = useState(false);
  const [loginActivities, setLoginActivities] = useState<
    { id: string; device: string | null; ipAddress: string | null; userAgent: string | null; loginAt: string }[]
  >([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((res) => res.json())
      .then((data) => {
        if (data.settings) {
          setSettings(data.settings);
          setAgencyName(data.settings.agencyName || "");
          setWebsite(data.settings.website || "");
          setPrimaryColor(data.settings.primaryColor || "");
          setSecondaryColor(data.settings.secondaryColor || "");
          setAccentColor(data.settings.accentColor || "");
          setBrandFont(data.settings.brandFont || "");
          if (data.settings.logo) {
            try {
              const parsed = JSON.parse(data.settings.logo);
              setLogo(Array.isArray(parsed) ? parsed : []);
            } catch {
              setLogo([]);
            }
          }
          if (data.settings.logoDark) {
            try {
              const parsed = JSON.parse(data.settings.logoDark);
              setLogoDark(Array.isArray(parsed) ? parsed : []);
            } catch {
              setLogoDark([]);
            }
          }
          if (data.settings.documents) {
            try {
              const parsed = JSON.parse(data.settings.documents);
              setDocuments(Array.isArray(parsed) ? parsed : []);
            } catch {
              setDocuments([]);
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Load privacy settings and login activity when privacy tab is selected
  useEffect(() => {
    if (activeTab !== "privacy") return;

    if (!privacyLoading && !privacySettings.consentUpdatedAt) {
      setPrivacyLoading(true);
      fetch("/api/account/privacy")
        .then((res) => res.json())
        .then((data) => {
          if (data.settings) {
            setPrivacySettings({
              marketingEmails: data.settings.marketingEmails,
              productUpdateEmails: data.settings.productUpdateEmails,
              securityAlertEmails: data.settings.securityAlertEmails,
              aiDataProcessingConsent: data.settings.aiDataProcessingConsent,
              consentUpdatedAt: data.settings.consentUpdatedAt,
            });
          }
        })
        .catch(() => {})
        .finally(() => setPrivacyLoading(false));
    }

    if (!sessionsLoading && loginActivities.length === 0) {
      setSessionsLoading(true);
      fetch("/api/account/sessions")
        .then((res) => res.json())
        .then((data) => {
          if (data.activities) {
            setLoginActivities(data.activities);
          }
        })
        .catch(() => {})
        .finally(() => setSessionsLoading(false));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  async function handleSavePrivacy() {
    setPrivacySaving(true);
    try {
      const res = await fetch("/api/account/privacy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(privacySettings),
      });
      if (res.ok) {
        const data = await res.json();
        setPrivacySettings((prev) => ({
          ...prev,
          consentUpdatedAt: data.settings.consentUpdatedAt,
        }));
        toast.success("Datenschutz-Einstellungen gespeichert");
      } else {
        toast.error("Fehler beim Speichern");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setPrivacySaving(false);
    }
  }

  async function handleSignOutAll() {
    setSigningOutAll(true);
    try {
      const res = await fetch("/api/account/sessions", { method: "DELETE" });
      if (res.ok) {
        toast.success("Alle anderen Sitzungen wurden beendet");
      } else {
        toast.error("Fehler beim Beenden der Sitzungen");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setSigningOutAll(false);
    }
  }

  async function handleSaveAgency() {
    setSavingAgency(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agencyName,
          logo: JSON.stringify(logo),
          logoDark: JSON.stringify(logoDark),
          website,
          primaryColor,
          secondaryColor,
          accentColor,
          brandFont,
          documents: JSON.stringify(documents),
        }),
      });

      if (res.ok) {
        toast.success("Einstellungen gespeichert");
      } else {
        toast.error("Fehler beim Speichern");
      }
    } catch {
      toast.error("Netzwerkfehler");
    } finally {
      setSavingAgency(false);
    }
  }

  async function handleExportData() {
    setExporting(true);
    try {
      const res = await fetch("/api/account/export");
      if (!res.ok) throw new Error("Export fehlgeschlagen");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.headers.get("Content-Disposition")?.match(/filename="(.+)"/)?.[1] || "zovany-datenexport.json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Datenexport heruntergeladen");
    } catch {
      toast.error("Fehler beim Datenexport");
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteAccount() {
    if (deleteConfirmation !== "LÖSCHEN") {
      toast.error("Bitte gib 'LÖSCHEN' ein, um die Löschung zu bestätigen");
      return;
    }
    setDeleting(true);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "LÖSCHEN" }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Fehler bei der Kontolöschung");
        setDeleting(false);
        return;
      }
      toast.success("Konto wird gelöscht. Du wirst abgemeldet...");
      setTimeout(() => {
        signOut({ callbackUrl: "/login" });
      }, 2000);
    } catch {
      toast.error("Netzwerkfehler bei der Kontolöschung");
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-8 animate-app-fade-in">
        <div>
          <div className="h-7 w-40 rounded-md bg-slate-100 animate-skeleton-pulse" />
          <div className="mt-2 h-4 w-64 rounded-md bg-slate-50 animate-skeleton-pulse" />
        </div>
        <div className="space-y-6">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-slate-100 bg-white p-6">
              <div className="h-5 w-24 rounded-md bg-slate-100 animate-skeleton-pulse" />
              <div className="mt-4 h-10 rounded-lg bg-slate-50 animate-skeleton-pulse" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-app-fade-in">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight text-slate-900">Einstellungen</h1>
        <p className="mt-1.5 text-[14px] text-slate-500">
          Verwalte deine Agentur- und Account-Einstellungen
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList>
          <TabsTrigger value="agency" className="gap-2">
            <Building2 className="h-4 w-4" />
            Agentur
          </TabsTrigger>
          <TabsTrigger value="team" className="gap-2">
            <Users className="h-4 w-4" />
            Team
          </TabsTrigger>
          <TabsTrigger value="profile" className="gap-2">
            <User className="h-4 w-4" />
            Profil
          </TabsTrigger>
          <TabsTrigger value="api-keys" className="gap-2">
            <KeyRound className="h-4 w-4" />
            API-Keys
          </TabsTrigger>
          <TabsTrigger value="billing" className="gap-2">
            <CreditCard className="h-4 w-4" />
            Abrechnung
          </TabsTrigger>
          <TabsTrigger value="privacy" className="gap-2">
            <Eye className="h-4 w-4" />
            Datenschutz
          </TabsTrigger>
          <TabsTrigger value="data" className="gap-2">
            <Database className="h-4 w-4" />
            Konto & Daten
          </TabsTrigger>
        </TabsList>

        {/* ===== TAB: Agentur ===== */}
        <TabsContent value="agency" className="mt-6 space-y-6 animate-app-fade-in">
          {/* Agenturname */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50">
                <Building2 className="h-4 w-4 text-orange-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Agenturname</h2>
                <p className="text-[12px] text-slate-500">
                  Der Name deiner Agentur
                </p>
              </div>
            </div>
            <div className="p-6">
              <div className="space-y-2">
                <Label htmlFor="agencyName" className="text-[13px] font-medium text-slate-700">Name</Label>
                <Input
                  id="agencyName"
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  placeholder="Meine Agentur"
                  className="h-10 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Logos */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
                <Building2 className="h-4 w-4 text-indigo-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Logos</h2>
                <p className="text-[12px] text-slate-500">
                  {CLIENT_PORTAL_ENABLED
                    ? "Werden automatisch je nach Hintergrund im Kundenportal verwendet"
                    : "Werden automatisch je nach Hintergrund verwendet"}
                </p>
              </div>
            </div>
            <div className="p-6 space-y-6">
              {/* Logo for light backgrounds */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <div className="h-5 w-5 rounded border border-slate-200 bg-white" />
                  <span className="text-[13px] font-medium text-slate-700">
                    Logo für helle Hintergründe
                  </span>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-4">
                  <FileDropzone
                    accept="image/*"
                    maxSizeMb={2}
                    files={logo}
                    onChange={setLogo}
                    label="Logo hochladen (hell)"
                    hint="PNG, JPG oder SVG, max. 2 MB — dunkles Logo auf hellem Grund"
                  />
                  {logo.length > 0 && logo[0].data && (
                    <div className="mt-3 flex justify-center rounded-lg border border-slate-200 bg-white p-4">
                      <img src={logo[0].data} alt="Vorschau hell" className="h-12 w-auto object-contain" />
                    </div>
                  )}
                </div>
              </div>

              {/* Logo for dark backgrounds */}
              <div>
                <div className="flex items-center gap-2 mb-3">
                  <div className="h-5 w-5 rounded border border-slate-600 bg-slate-800" />
                  <span className="text-[13px] font-medium text-slate-700">
                    Logo für dunkle Hintergründe
                  </span>
                </div>
                <div className="rounded-lg border border-slate-100 bg-slate-50/50 p-4">
                  <FileDropzone
                    accept="image/*"
                    maxSizeMb={2}
                    files={logoDark}
                    onChange={setLogoDark}
                    label="Logo hochladen (dunkel)"
                    hint="PNG, JPG oder SVG, max. 2 MB — helles Logo auf dunklem Grund"
                  />
                  {logoDark.length > 0 && logoDark[0].data && (
                    <div className="mt-3 flex justify-center rounded-lg border border-slate-700 bg-slate-900 p-4">
                      <img src={logoDark[0].data} alt="Vorschau dunkel" className="h-12 w-auto object-contain" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Website */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50">
                <Globe className="h-4 w-4 text-blue-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Website</h2>
              </div>
            </div>
            <div className="p-6">
              <div className="space-y-2">
                <Label htmlFor="website" className="text-[13px] font-medium text-slate-700">URL</Label>
                <Input
                  id="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://meine-agentur.de"
                  type="url"
                  className="h-10 rounded-xl"
                />
              </div>
            </div>
          </div>

          {/* Colors */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50">
                <Palette className="h-4 w-4 text-violet-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Corporate Identity</h2>
                <p className="text-[12px] text-slate-500">
                  {CLIENT_PORTAL_ENABLED ? "Farben für das Whitelabel-Kundenportal" : "Farben deiner Agentur"}
                </p>
              </div>
            </div>
            <div className="p-6 space-y-5">
              <div className="grid gap-4 sm:grid-cols-3">
                <ColorPicker
                  label="Primärfarbe"
                  value={primaryColor}
                  onChange={setPrimaryColor}
                />
                <ColorPicker
                  label="Sekundärfarbe"
                  value={secondaryColor}
                  onChange={setSecondaryColor}
                />
                <ColorPicker
                  label="Akzentfarbe"
                  value={accentColor}
                  onChange={setAccentColor}
                />
              </div>
              {/* Live preview */}
              {(primaryColor || secondaryColor || accentColor) && (
                <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4">
                  <p className="text-[11px] font-medium text-slate-400 uppercase tracking-wider mb-3">
                    {CLIENT_PORTAL_ENABLED ? "Portal-Vorschau" : "Vorschau"}
                  </p>
                  <div className="flex items-center gap-3">
                    {primaryColor && (
                      <div className="flex flex-col items-center gap-1.5">
                        <div
                          className="h-10 w-10 rounded-xl shadow-sm border border-white"
                          style={{ backgroundColor: primaryColor }}
                        />
                        <span className="text-[10px] text-slate-400 font-mono">{primaryColor}</span>
                      </div>
                    )}
                    {secondaryColor && (
                      <div className="flex flex-col items-center gap-1.5">
                        <div
                          className="h-10 w-10 rounded-xl shadow-sm border border-white"
                          style={{ backgroundColor: secondaryColor }}
                        />
                        <span className="text-[10px] text-slate-400 font-mono">{secondaryColor}</span>
                      </div>
                    )}
                    {accentColor && (
                      <div className="flex flex-col items-center gap-1.5">
                        <div
                          className="h-10 w-10 rounded-xl shadow-sm border border-white"
                          style={{ backgroundColor: accentColor }}
                        />
                        <span className="text-[10px] text-slate-400 font-mono">{accentColor}</span>
                      </div>
                    )}
                    {primaryColor && (
                      <div className="ml-auto flex items-center gap-2">
                        <div
                          className="h-7 rounded-lg px-3 flex items-center text-[11px] font-medium text-white"
                          style={{ backgroundColor: primaryColor }}
                        >
                          Button
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Font */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50">
                <Type className="h-4 w-4 text-amber-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Schriftart</h2>
              </div>
            </div>
            <div className="p-6">
              <div className="space-y-2">
                <Label className="text-[13px] font-medium text-slate-700">Brand-Schriftart</Label>
                <Select value={brandFont} onValueChange={(v) => setBrandFont(v ?? "")}>
                  <SelectTrigger className="rounded-xl">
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
              {brandFont && (
                <div className="mt-3 rounded-lg bg-slate-50 p-3">
                  <p className="text-[11px] text-slate-400 mb-1">Vorschau</p>
                  <p className="text-[18px] font-bold text-slate-900" style={{ fontFamily: brandFont }}>
                    Aa Bb Cc Dd Ee
                  </p>
                  <p className="text-[13px] text-slate-600 mt-0.5" style={{ fontFamily: brandFont }}>
                    Die schnelle braune Fox springt über den faulen Hund.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Documents */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50">
                <FileText className="h-4 w-4 text-emerald-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Dokumente</h2>
                <p className="text-[12px] text-slate-500">
                  Brand Guidelines, Portfolios oder andere Referenzen
                </p>
              </div>
            </div>
            <div className="p-6">
              <FileDropzone
                accept="application/pdf,image/*"
                maxSizeMb={10}
                multiple
                files={documents}
                onChange={setDocuments}
                label="Dokumente hochladen"
                hint="PDF oder Bilder, max. 10 MB pro Datei"
              />
            </div>
          </div>

          {/* Portal Domain */}
          {CLIENT_PORTAL_ENABLED && (
            <div className="rounded-xl border border-slate-100 bg-white">
              <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
                  <Globe className="h-4 w-4 text-indigo-600" />
                </div>
                <div>
                  <h2 className="text-[14px] font-semibold text-slate-900">Portal-Domain</h2>
                  <p className="text-[12px] text-slate-500">
                    Deine Kunden erreichen ihr Portal über eine eigene Subdomain
                  </p>
                </div>
              </div>
              <div className="p-6 space-y-5">
                {/* Current auto-domain */}
                <div className="space-y-2">
                  <Label className="text-[13px] font-medium text-slate-700">Standard-Domain</Label>
                  <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
                    <Link2 className="h-4 w-4 text-slate-400 shrink-0" />
                    <span className="text-[13px] text-slate-600 font-mono">
                      kundenname-agenturname.app.example.invalid
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Wird automatisch für jeden Kunden erstellt. Kein Setup nötig.
                  </p>
                </div>

                {/* Custom domain (future) */}
                <div className="relative space-y-2">
                  <div className="flex items-center gap-2">
                    <Label className="text-[13px] font-medium text-slate-700">Eigene Domain</Label>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-700 uppercase tracking-wider">
                      <Lock className="h-2.5 w-2.5" />
                      Bald verfügbar
                    </span>
                  </div>
                  <div className="opacity-50 pointer-events-none">
                    <Input
                      placeholder="portal.deine-agentur.de"
                      disabled
                      className="rounded-xl h-11 font-mono text-[13px]"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Verbinde deine eigene Domain, damit Kunden das Portal unter deiner Marke erreichen —
                    z.B. <span className="font-medium">kunde.portal.deine-agentur.de</span>
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Save button */}
          <div className="flex justify-end pt-2">
            <Button
              onClick={handleSaveAgency}
              disabled={savingAgency}
              className="rounded-xl h-10 px-6 bg-slate-900 text-white hover:bg-slate-800 text-[13px] font-medium"
            >
              {savingAgency ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Wird gespeichert...
                </>
              ) : (
                "Einstellungen speichern"
              )}
            </Button>
          </div>
        </TabsContent>

        {/* ===== TAB: Team ===== */}
        <TabsContent value="team" className="mt-6 space-y-6 animate-app-fade-in">
          <TeamManagement />
        </TabsContent>

        {/* ===== TAB: Profil ===== */}
        <TabsContent value="profile" className="mt-6 space-y-6 animate-app-fade-in">
          {/* Profile Info */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100">
                <User className="h-4 w-4 text-slate-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Persönliche Daten</h2>
                <p className="text-[12px] text-slate-500">Deine Account-Informationen</p>
              </div>
            </div>
            <div className="p-6">
              {/* Avatar */}
              <div className="flex items-center gap-4 mb-6 pb-6 border-b border-slate-100">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 text-white text-lg font-bold">
                  {session?.user?.name
                    ? session.user.name.split(" ").map((n) => n[0]).join("").toUpperCase()
                    : "U"}
                </div>
                <div>
                  <p className="text-[15px] font-semibold text-slate-900">
                    {session?.user?.name || "Benutzer"}
                  </p>
                  <p className="text-[13px] text-slate-500">
                    {settings?.agencyName || "Agentur"}
                  </p>
                </div>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <div className="space-y-2">
                  <Label className="text-[13px] font-medium text-slate-600 flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" />
                    Name
                  </Label>
                  <Input value={session?.user?.name || ""} disabled className="rounded-xl bg-slate-50" />
                </div>
                <div className="space-y-2">
                  <Label className="text-[13px] font-medium text-slate-600 flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5" />
                    E-Mail
                  </Label>
                  <Input value={session?.user?.email || ""} disabled className="rounded-xl bg-slate-50" />
                </div>
              </div>
            </div>
          </div>

          {/* Security */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50">
                <Shield className="h-4 w-4 text-red-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Sicherheit</h2>
                <p className="text-[12px] text-slate-500">Passwort und Zugangsdaten</p>
              </div>
            </div>
            <div className="p-6">
              <div className="flex items-center justify-between rounded-xl bg-slate-50 p-4">
                <div>
                  <p className="text-[13px] font-medium text-slate-700">Passwort</p>
                  <p className="text-[12px] text-slate-500 mt-0.5">
                    Zuletzt aktualisiert bei Registrierung
                  </p>
                </div>
                <Button variant="outline" size="sm" className="rounded-xl text-[12px]" disabled>
                  Ändern
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ===== TAB: API-Keys (BYOK) ===== */}
        <TabsContent value="api-keys" className="mt-6 space-y-6 animate-app-fade-in">
          <div className="rounded-xl border border-slate-100 bg-white p-6">
            <BYOKApiKeysPanel variant="settings" />
          </div>
        </TabsContent>

        {/* ===== TAB: Abrechnung ===== */}
        <TabsContent value="billing" className="mt-6 animate-app-fade-in">
          <BillingSettings />
        </TabsContent>

        {/* ===== TAB: Datenschutz ===== */}
        <TabsContent value="privacy" className="mt-6 space-y-6 animate-app-fade-in">
          {privacyLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
            </div>
          ) : (
            <>
              {/* Communication Preferences */}
              <div className="rounded-xl border border-slate-100 bg-white">
                <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50">
                    <Bell className="h-4 w-4 text-blue-600" />
                  </div>
                  <div>
                    <h2 className="text-[14px] font-semibold text-slate-900">Kommunikationspräferenzen</h2>
                    <p className="text-[12px] text-slate-500">
                      Lege fest, welche E-Mails du von uns erhältst
                    </p>
                  </div>
                </div>
                <div className="p-6 space-y-4">
                  <label className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3.5 cursor-pointer group">
                    <div className="flex items-center gap-3">
                      <Mail className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="text-[13px] font-medium text-slate-700">Marketing-E-Mails</p>
                        <p className="text-[12px] text-slate-500">Neuigkeiten, Angebote und Produkt-Highlights</p>
                      </div>
                    </div>
                    <div className="relative">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={privacySettings.marketingEmails}
                        onChange={(e) =>
                          setPrivacySettings((prev) => ({ ...prev, marketingEmails: e.target.checked }))
                        }
                      />
                      <div className="h-6 w-11 rounded-full bg-slate-200 peer-checked:bg-indigo-600 transition-colors" />
                      <div className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
                    </div>
                  </label>

                  <label className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3.5 cursor-pointer group">
                    <div className="flex items-center gap-3">
                      <Bell className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="text-[13px] font-medium text-slate-700">Produkt-Updates</p>
                        <p className="text-[12px] text-slate-500">Benachrichtigungen zu neuen Features und Verbesserungen</p>
                      </div>
                    </div>
                    <div className="relative">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={privacySettings.productUpdateEmails}
                        onChange={(e) =>
                          setPrivacySettings((prev) => ({ ...prev, productUpdateEmails: e.target.checked }))
                        }
                      />
                      <div className="h-6 w-11 rounded-full bg-slate-200 peer-checked:bg-indigo-600 transition-colors" />
                      <div className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
                    </div>
                  </label>

                  <label className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3.5 cursor-pointer group">
                    <div className="flex items-center gap-3">
                      <Shield className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="text-[13px] font-medium text-slate-700">Sicherheitsmeldungen</p>
                        <p className="text-[12px] text-slate-500">Neue Logins, Passwortänderungen und kritische Warnungen</p>
                      </div>
                    </div>
                    <div className="relative">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={privacySettings.securityAlertEmails}
                        onChange={(e) =>
                          setPrivacySettings((prev) => ({ ...prev, securityAlertEmails: e.target.checked }))
                        }
                      />
                      <div className="h-6 w-11 rounded-full bg-slate-200 peer-checked:bg-indigo-600 transition-colors" />
                      <div className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
                    </div>
                  </label>
                </div>
              </div>

              {/* AI Data Processing */}
              <div className="rounded-xl border border-slate-100 bg-white">
                <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50">
                    <Cpu className="h-4 w-4 text-violet-600" />
                  </div>
                  <div>
                    <h2 className="text-[14px] font-semibold text-slate-900">KI-Datenverarbeitung</h2>
                    <p className="text-[12px] text-slate-500">
                      Einwilligung zur Verarbeitung durch KI-Dienste
                    </p>
                  </div>
                </div>
                <div className="p-6">
                  <div className="rounded-xl bg-violet-50/50 border border-violet-100 p-4 mb-4">
                    <p className="text-[13px] text-slate-600 leading-relaxed">
                      Zovany nutzt KI-Dienste (Gemini, Manus AI, Nano Banana) zur Analyse, Strategieerstellung und Creative-Generierung.
                      Alle Daten werden gemäß unserer AVV (Auftragsverarbeitungsverträge) verarbeitet.
                      Es werden <strong>keine personenbezogenen Daten</strong> an KI-Anbieter übermittelt — nur anonymisierte Marken- und Kampagnendaten.
                    </p>
                  </div>

                  <label className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3.5 cursor-pointer">
                    <div className="flex items-center gap-3">
                      <Cpu className="h-4 w-4 text-slate-400" />
                      <div>
                        <p className="text-[13px] font-medium text-slate-700">KI-Verarbeitung erlauben</p>
                        <p className="text-[12px] text-slate-500">Erforderlich für Analyse, Strategie und Creative-Generierung</p>
                      </div>
                    </div>
                    <div className="relative">
                      <input
                        type="checkbox"
                        className="sr-only peer"
                        checked={privacySettings.aiDataProcessingConsent}
                        onChange={(e) =>
                          setPrivacySettings((prev) => ({ ...prev, aiDataProcessingConsent: e.target.checked }))
                        }
                      />
                      <div className="h-6 w-11 rounded-full bg-slate-200 peer-checked:bg-indigo-600 transition-colors" />
                      <div className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5" />
                    </div>
                  </label>

                  {privacySettings.consentUpdatedAt && (
                    <p className="mt-3 text-[11px] text-slate-400">
                      Letzte Änderung: {new Date(privacySettings.consentUpdatedAt).toLocaleDateString("de-DE", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  )}
                </div>
              </div>

              {/* Login Activity */}
              <div className="rounded-xl border border-slate-100 bg-white">
                <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50">
                    <Clock className="h-4 w-4 text-amber-600" />
                  </div>
                  <div className="flex-1">
                    <h2 className="text-[14px] font-semibold text-slate-900">Login-Aktivität</h2>
                    <p className="text-[12px] text-slate-500">Letzte Anmeldungen an deinem Konto</p>
                  </div>
                  <Button
                    onClick={handleSignOutAll}
                    disabled={signingOutAll}
                    variant="outline"
                    size="sm"
                    className="rounded-xl text-[12px] border-red-200 text-red-600 hover:bg-red-50"
                  >
                    {signingOutAll ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LogOut className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    Überall abmelden
                  </Button>
                </div>
                <div className="p-6">
                  {sessionsLoading ? (
                    <div className="flex items-center justify-center py-6">
                      <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
                    </div>
                  ) : loginActivities.length === 0 ? (
                    <p className="text-[13px] text-slate-500 text-center py-6">
                      Keine Login-Aktivität vorhanden
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {loginActivities.map((activity) => (
                        <div key={activity.id} className="flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white">
                            {activity.device === "Mobil" ? (
                              <Smartphone className="h-4 w-4 text-slate-400" />
                            ) : (
                              <Monitor className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-medium text-slate-700">
                              {activity.device || "Unbekanntes Gerät"}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {activity.ipAddress || "IP nicht verfügbar"}
                            </p>
                          </div>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap">
                            {new Date(activity.loginAt).toLocaleDateString("de-DE", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Save button */}
              <div className="flex justify-end pt-2">
                <Button
                  onClick={handleSavePrivacy}
                  disabled={privacySaving}
                  className="rounded-xl h-10 px-6 bg-slate-900 text-white hover:bg-slate-800 text-[13px] font-medium"
                >
                  {privacySaving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Wird gespeichert...
                    </>
                  ) : (
                    "Datenschutz-Einstellungen speichern"
                  )}
                </Button>
              </div>
            </>
          )}
        </TabsContent>

        {/* ===== TAB: Konto & Daten ===== */}
        <TabsContent value="data" className="mt-6 space-y-6 animate-app-fade-in">
          {/* Data Export */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50">
                <Download className="h-4 w-4 text-blue-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Datenexport</h2>
                <p className="text-[12px] text-slate-500">
                  Lade alle bei uns gespeicherten Daten herunter (Art.&thinsp;20 DSGVO)
                </p>
              </div>
            </div>
            <div className="p-6">
              <p className="text-[13px] text-slate-600 mb-4">
                Du kannst jederzeit eine vollständige Kopie aller bei Zovany gespeicherten personenbezogenen Daten anfordern.
                Der Export enthält dein Profil, Agenturdaten, Kunden, Strategien, Kampagnen und Creatives im JSON-Format.
              </p>
              <Button
                onClick={handleExportData}
                disabled={exporting}
                variant="outline"
                className="rounded-xl h-10 px-5 text-[13px] font-medium"
              >
                {exporting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Export wird erstellt...
                  </>
                ) : (
                  <>
                    <Download className="mr-2 h-4 w-4" />
                    Meine Daten exportieren (JSON)
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* DSGVO Info */}
          <div className="rounded-xl border border-slate-100 bg-white">
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
                <Shield className="h-4 w-4 text-indigo-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-slate-900">Datenschutz</h2>
                <p className="text-[12px] text-slate-500">Deine Rechte nach DSGVO</p>
              </div>
            </div>
            <div className="p-6">
              <div className="space-y-2 text-[13px] text-slate-600">
                <p>Du hast jederzeit das Recht auf:</p>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>Auskunft</strong> — Welche Daten wir über dich speichern</li>
                  <li><strong>Berichtigung</strong> — Korrektur unrichtiger Daten</li>
                  <li><strong>Löschung</strong> — Löschung deiner Daten (siehe unten)</li>
                  <li><strong>Datenübertragbarkeit</strong> — Export deiner Daten (siehe oben)</li>
                </ul>
                <p className="mt-3">
                  Weitere Informationen findest du in unserer{" "}
                  <a href="/datenschutz" target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:text-indigo-500 transition-colors">
                    Datenschutzerklärung
                  </a>.
                </p>
              </div>
            </div>
          </div>

          {/* Danger Zone: Account Deletion */}
          <div className="rounded-xl border border-red-200 bg-white">
            <div className="flex items-center gap-3 border-b border-red-100 px-6 py-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-50">
                <AlertTriangle className="h-4 w-4 text-red-600" />
              </div>
              <div>
                <h2 className="text-[14px] font-semibold text-red-700">Gefahrenzone</h2>
                <p className="text-[12px] text-red-500">Unwiderrufliche Aktionen</p>
              </div>
            </div>
            <div className="p-6">
              {!showDeleteDialog ? (
                <div>
                  <p className="text-[13px] text-slate-600 mb-4">
                    Wenn du dein Konto löschst, werden alle Daten innerhalb von 30 Tagen endgültig und unwiderruflich gelöscht.
                    Dies umfasst dein Profil, deine Agentur, alle Kunden, Strategien, Kampagnen und Creatives.
                  </p>
                  <Button
                    onClick={() => setShowDeleteDialog(true)}
                    variant="outline"
                    className="rounded-xl h-10 px-5 text-[13px] font-medium border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    Konto löschen...
                  </Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-xl bg-red-50 border border-red-100 p-4">
                    <p className="text-[13px] font-semibold text-red-700 mb-2">
                      Bist du sicher? Diese Aktion kann nicht rückgängig gemacht werden.
                    </p>
                    <ul className="text-[12px] text-red-600 space-y-1 list-disc pl-4">
                      <li>Dein Profil und Login werden gelöscht</li>
                      <li>Alle Agenturdaten (Logo, CI, Dokumente) werden entfernt</li>
                      <li>Alle Kunden inkl. Styleguides, Strategien, Kampagnen und Creatives werden gelöscht</li>
                      <li>Alle KI-generierten Inhalte und Analysen gehen verloren</li>
                      <li>Meta-Verknüpfungen werden getrennt</li>
                      {CLIENT_PORTAL_ENABLED && <li>Portalzugänge für Endkunden werden deaktiviert</li>}
                    </ul>
                  </div>

                  <div className="space-y-2">
                    <label className="text-[13px] font-medium text-slate-700">
                      Tippe <span className="font-bold text-red-600">LÖSCHEN</span> zur Bestätigung:
                    </label>
                    <Input
                      value={deleteConfirmation}
                      onChange={(e) => setDeleteConfirmation(e.target.value)}
                      placeholder="LÖSCHEN"
                      className="rounded-xl h-10 max-w-xs border-red-200 focus:border-red-400 focus:ring-red-400"
                    />
                  </div>

                  <div className="flex gap-3">
                    <Button
                      onClick={() => {
                        setShowDeleteDialog(false);
                        setDeleteConfirmation("");
                      }}
                      variant="outline"
                      className="rounded-xl h-10 px-5 text-[13px]"
                    >
                      Abbrechen
                    </Button>
                    <Button
                      onClick={handleDeleteAccount}
                      disabled={deleteConfirmation !== "LÖSCHEN" || deleting}
                      className="rounded-xl h-10 px-5 text-[13px] font-medium bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                    >
                      {deleting ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Wird gelöscht...
                        </>
                      ) : (
                        <>
                          <Trash2 className="mr-2 h-4 w-4" />
                          Konto unwiderruflich löschen
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* Legal links */}
      <div className="mt-12 border-t border-slate-100 pt-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="text-[11px] font-medium uppercase tracking-[0.15em] text-slate-300">Rechtliches</span>
          <a href="/impressum" target="_blank" rel="noopener noreferrer" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
            Impressum
          </a>
          <a href="/datenschutz" target="_blank" rel="noopener noreferrer" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
            Datenschutz
          </a>
          <a href="/agb" target="_blank" rel="noopener noreferrer" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
            AGB
          </a>
          <a href="/cookies" target="_blank" rel="noopener noreferrer" className="text-[12px] text-slate-400 hover:text-slate-500 transition-colors">
            Cookies
          </a>
        </div>
      </div>
    </div>
  );
}
