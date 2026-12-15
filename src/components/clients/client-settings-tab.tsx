"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  Save,
  RefreshCw,
  Link2,
  Copy,
  Check,
  ExternalLink,
  UserPlus,
  Trash2,
  Mail,
  Target,
  MapPin,
  Plus,
  ShoppingCart,
  Package,
  Building2,
  Image as ImageIcon,
  X,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import type { ClientData } from "./types";
import { MetaConnectButton } from "./meta-connect-button";
import { MetaHealthPanel } from "@/components/features/meta-health-panel";
import { DocumentUploader } from "@/components/clients/document-uploader";
import { CLIENT_PORTAL_ENABLED } from "@/config/features";
import { DatenimportCard, MarkenprofilCard, ShopifyAnschlussCard } from "@/components/clients/client-anschluss";

interface PortalUserData {
  id: string;
  email: string;
  name: string | null;
  status: string;
  createdAt: string;
}

interface ClientSettingsTabProps {
  client: ClientData;
  onUpdate: () => void;
}

export function ClientSettingsTab({ client, onUpdate }: ClientSettingsTabProps) {
  const [saving, setSaving] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [name, setName] = useState(client.name);
  const [website, setWebsite] = useState(client.website ?? "");
  const [instagramUrl, setInstagramUrl] = useState(client.instagramUrl ?? "");
  const [tiktokUrl, setTiktokUrl] = useState(client.tiktokUrl ?? "");
  const [industry, setIndustry] = useState(client.industry ?? "");
  const [targetAudience, setTargetAudience] = useState(client.targetAudience ?? "");
  const [budgetRange, setBudgetRange] = useState(client.budgetRange ?? "");
  const [goals, setGoals] = useState(client.goals ?? "");
  const [logoUrl, setLogoUrl] = useState(client.logoUrl ?? "");
  const [logoRightsConfirmed, setLogoRightsConfirmed] = useState(client.logoRightsConfirmed ?? true);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Funnel state
  const [businessType, setBusinessType] = useState(client.businessType ?? "");
  const [funnelUrlTofu, setFunnelUrlTofu] = useState(client.funnelUrlTofu ?? "");
  const [funnelUrlMofu, setFunnelUrlMofu] = useState(client.funnelUrlMofu ?? "");
  const [funnelUrlBofu, setFunnelUrlBofu] = useState(client.funnelUrlBofu ?? "");
  const [funnelSaving, setFunnelSaving] = useState(false);
  const [crawlingProducts, setCrawlingProducts] = useState(false);

  // Geo targeting state (Meta-style: all location types freely combinable)
  const [geoCountries, setGeoCountries] = useState<string>(
    (client.geoTargeting?.countries ?? ["DE"]).join(", ")
  );
  const [geoRegions, setGeoRegions] = useState<string>(
    (client.geoTargeting?.regions ?? []).join(", ")
  );
  const [geoCities, setGeoCities] = useState<Array<{ name: string; radius: number }>>(
    (client.geoTargeting?.cities ?? []).map((c) => ({ name: c.name, radius: c.radius ?? 25 }))
  );
  const [geoZips, setGeoZips] = useState<string>(
    (client.geoTargeting?.zips ?? []).join(", ")
  );
  const [geoExcludedCountries, setGeoExcludedCountries] = useState<string>(
    (client.geoTargeting?.excludedCountries ?? []).join(", ")
  );
  const [geoExcludedRegions, setGeoExcludedRegions] = useState<string>(
    (client.geoTargeting?.excludedRegions ?? []).join(", ")
  );
  const [geoExcludedCities, setGeoExcludedCities] = useState<string>(
    (client.geoTargeting?.excludedCities ?? []).join(", ")
  );
  const [geoExcludedZips, setGeoExcludedZips] = useState<string>(
    (client.geoTargeting?.excludedZips ?? []).join(", ")
  );
  const [geoLocationTypes, setGeoLocationTypes] = useState<string[]>(
    client.geoTargeting?.locationTypes ?? ["home", "recent"]
  );
  const [geoSaving, setGeoSaving] = useState(false);
  const [showGeoExclusions, setShowGeoExclusions] = useState(
    !!(client.geoTargeting?.excludedCountries?.length || client.geoTargeting?.excludedRegions?.length || client.geoTargeting?.excludedCities?.length || client.geoTargeting?.excludedZips?.length)
  );

  // Meta API state (now handled by MetaConnectButton component)
  // Portal state
  const [creatingPortal, setCreatingPortal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Portal users
  const [portalUsers, setPortalUsers] = useState<PortalUserData[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviting, setInviting] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [deleteConfirmUserId, setDeleteConfirmUserId] = useState<string | null>(null);

  const portalUrl = client.portalAccess
    ? client.portalAccess.subdomain
      ? `https://${client.portalAccess.subdomain}.${process.env.NEXT_PUBLIC_PORTAL_DOMAIN || "app.example.invalid"}`
      : `${mounted ? window.location.origin : ""}/portal/${client.portalAccess.token}`
    : null;

  const fetchPortalUsers = useCallback(async () => {
    if (!CLIENT_PORTAL_ENABLED || !client.portalAccess) return;
    setLoadingUsers(true);
    try {
      const res = await fetch(`/api/clients/${client.id}/portal/users`);
      if (res.ok) {
        const data = await res.json();
        setPortalUsers(data.users);
      }
    } catch {
      // silent
    } finally {
      setLoadingUsers(false);
    }
  }, [client.id, client.portalAccess]);

  useEffect(() => {
    fetchPortalUsers();
  }, [fetchPortalUsers]);


  async function handleFunnelSave() {
    setFunnelSaving(true);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          businessType: businessType || null,
          funnelUrlTofu: funnelUrlTofu || null,
          funnelUrlMofu: funnelUrlMofu || null,
          funnelUrlBofu: funnelUrlBofu || null,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Funnel-Konfiguration gespeichert");
      onUpdate();
    } catch {
      toast.error("Fehler beim Speichern");
    } finally {
      setFunnelSaving(false);
    }
  }

  async function handleGeoSave() {
    setGeoSaving(true);
    try {
      const countries = geoCountries.split(",").map((c) => c.trim()).filter(Boolean);
      const regions = geoRegions.split(",").map((r) => r.trim()).filter(Boolean);
      const cities = geoCities.filter((c) => c.name.trim());
      const zips = geoZips.split(",").map((z) => z.trim()).filter(Boolean);
      const excludedCountries = geoExcludedCountries.split(",").map((c) => c.trim()).filter(Boolean);
      const excludedRegions = geoExcludedRegions.split(",").map((r) => r.trim()).filter(Boolean);
      const excludedCities = geoExcludedCities.split(",").map((c) => c.trim()).filter(Boolean);
      const excludedZips = geoExcludedZips.split(",").map((z) => z.trim()).filter(Boolean);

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
      if (excludedCountries.length > 0) geoTargeting.excludedCountries = excludedCountries;
      if (excludedRegions.length > 0) geoTargeting.excludedRegions = excludedRegions;
      if (excludedCities.length > 0) geoTargeting.excludedCities = excludedCities;
      if (excludedZips.length > 0) geoTargeting.excludedZips = excludedZips;
      if (geoLocationTypes.length > 0) geoTargeting.locationTypes = geoLocationTypes;

      // Derive scope automatically from what's configured
      const hasRegions = regions.length > 0;
      const hasCities = cities.length > 0;
      const hasZips = zips.length > 0;
      const geoScope = (hasCities || hasZips) ? "local" : hasRegions ? "regional" : "national";

      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          geoTargeting: Object.keys(geoTargeting).length > 0 ? geoTargeting : null,
          geoTargetingScope: geoScope,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Geo-Targeting gespeichert");
      onUpdate();
    } catch {
      toast.error("Fehler beim Speichern");
    } finally {
      setGeoSaving(false);
    }
  }

  async function handleCrawlProducts() {
    setCrawlingProducts(true);
    try {
      const res = await fetch(`/api/clients/${client.id}/products`, {
        method: "POST",
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      toast.success(`${data.count} Produktseiten erkannt`);
      onUpdate();
    } catch {
      toast.error("Fehler beim Scannen der Produktseiten");
    } finally {
      setCrawlingProducts(false);
    }
  }

  async function handleLogoUpload(file: File) {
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
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) {
        toast.error("Logo-Upload fehlgeschlagen");
        return;
      }
      const data = await res.json();
      setLogoUrl(data.url);
      toast.success("Logo hochgeladen");
    } catch {
      toast.error("Logo-Upload fehlgeschlagen");
    } finally {
      setIsUploadingLogo(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(`/api/clients/${client.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          website: website || null,
          instagramUrl: instagramUrl || null,
          tiktokUrl: tiktokUrl || null,
          industry: industry || null,
          targetAudience: targetAudience || null,
          budgetRange: budgetRange || null,
          goals: goals || null,
          logoUrl: logoUrl || null,
          logoRightsConfirmed,
        }),
      });
      if (!res.ok) throw new Error();
      toast.success("Einstellungen gespeichert");
      onUpdate();
    } catch {
      toast.error("Fehler beim Speichern");
    } finally {
      setSaving(false);
    }
  }

  async function handleRestartAnalysis() {
    setRestarting(true);
    try {
      const res = await fetch("/api/ai/styleguide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: client.id }),
      });
      if (!res.ok) throw new Error();
      toast.success("Analyse wird neu gestartet");
      onUpdate();
    } catch {
      toast.error("Fehler beim Neustart der Analyse");
    } finally {
      setRestarting(false);
    }
  }

  async function createPortal() {
    setCreatingPortal(true);
    try {
      const res = await fetch(`/api/clients/${client.id}/portal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        toast.success("Portal-Zugang erstellt");
        onUpdate();
      } else {
        toast.error("Fehler beim Erstellen");
      }
    } catch {
      toast.error("Ein Fehler ist aufgetreten");
    } finally {
      setCreatingPortal(false);
    }
  }

  async function togglePortal() {
    if (!client.portalAccess) return;
    try {
      const res = await fetch(`/api/clients/${client.id}/portal`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !client.portalAccess.isActive }),
      });
      if (res.ok) {
        toast.success(client.portalAccess.isActive ? "Portal deaktiviert" : "Portal aktiviert");
        onUpdate();
      }
    } catch {
      toast.error("Ein Fehler ist aufgetreten");
    }
  }

  function copyLink() {
    if (!portalUrl) return;
    navigator.clipboard.writeText(portalUrl);
    setCopied(true);
    toast.success("Link kopiert");
    setTimeout(() => setCopied(false), 2000);
  }

  async function inviteUser(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    try {
      const res = await fetch(`/api/clients/${client.id}/portal/users`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          name: inviteName.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`${inviteEmail.trim()} eingeladen`);
        setInviteEmail("");
        setInviteName("");
        fetchPortalUsers();
      } else {
        toast.error(data.error || "Fehler beim Einladen");
      }
    } catch {
      toast.error("Ein Fehler ist aufgetreten");
    } finally {
      setInviting(false);
    }
  }

  async function deleteUser(userId: string) {
    setDeletingUserId(userId);
    try {
      const res = await fetch(`/api/clients/${client.id}/portal/users?userId=${userId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        toast.success("Nutzer entfernt");
        fetchPortalUsers();
      } else {
        toast.error("Fehler beim Entfernen");
      }
    } catch {
      toast.error("Ein Fehler ist aufgetreten");
    } finally {
      setDeletingUserId(null);
    }
  }

  return (
    <div className="animate-app-fade-in space-y-8 max-w-2xl">
      {/* Meta Integration */}
      <div className="animate-app-fade-in-up app-stagger-4 rounded-xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50">
            <svg className="h-4 w-4 text-blue-600" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2.04c-5.5 0-10 4.49-10 10.02 0 5 3.66 9.15 8.44 9.9v-7H7.9v-2.9h2.54V9.85c0-2.51 1.49-3.89 3.78-3.89 1.09 0 2.23.19 2.23.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56v1.88h2.78l-.45 2.9h-2.33v7a10 10 0 0 0 8.44-9.9c0-5.53-4.5-10.02-10-10.02z" />
            </svg>
          </div>
          <h3 className="text-[15px] font-semibold text-slate-900">Meta-Verbindung</h3>
        </div>
        <p className="mt-1 ml-11 text-[13px] text-slate-500">
          Werbekonto verbinden. Zovany zieht danach alle Anzeigen mit Texten, Bildern, Videos und Tageszahlen und baut den Tagesreport darauf.
        </p>

        <MetaConnectButton clientId={client.id} onConnectionChange={onUpdate} />

        {/* Meta Health Panel */}
        <div className="mt-4">
          <MetaHealthPanel clientId={client.id} />
        </div>
      </div>

      <ShopifyAnschlussCard clientId={client.id} />
      <DatenimportCard clientId={client.id} />
      <MarkenprofilCard clientId={client.id} />

      {/* Client Info */}
      <div className="animate-app-fade-in-up app-stagger-1 rounded-xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50">
            <Building2 className="h-4 w-4 text-indigo-600" />
          </div>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">Kundeneinstellungen</h3>
            <p className="text-[13px] text-slate-500">
              Bearbeite die grundlegenden Informationen dieses Kunden.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="settings-name">Name</Label>
            <Input id="settings-name" value={name} onChange={(e) => setName(e.target.value)} className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-website">Website</Label>
            <Input id="settings-website" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://..." className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-instagram">Instagram</Label>
            <Input id="settings-instagram" value={instagramUrl} onChange={(e) => setInstagramUrl(e.target.value)} placeholder="https://instagram.com/..." className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-tiktok">TikTok</Label>
            <Input id="settings-tiktok" value={tiktokUrl} onChange={(e) => setTiktokUrl(e.target.value)} placeholder="https://tiktok.com/@..." className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-industry">Branche</Label>
            <Input id="settings-industry" value={industry} onChange={(e) => setIndustry(e.target.value)} className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-budget">Budgetrahmen</Label>
            <Input id="settings-budget" value={budgetRange} onChange={(e) => setBudgetRange(e.target.value)} placeholder="z.B. 1.000 - 5.000 EUR" className="h-11 rounded-xl" />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="settings-audience">Zielgruppe</Label>
            <Textarea id="settings-audience" value={targetAudience} onChange={(e) => setTargetAudience(e.target.value)} rows={3} placeholder="Zielgruppe beschreiben..." className="rounded-xl" />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="settings-goals">Ziele</Label>
            <Textarea id="settings-goals" value={goals} onChange={(e) => setGoals(e.target.value)} rows={2} placeholder="Kampagnenziele..." className="rounded-xl" />
          </div>

          {/* Logo Upload */}
          <div className="space-y-2 sm:col-span-2">
            <Label>Kundenlogo</Label>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  handleLogoUpload(e.target.files[0]);
                  e.target.value = "";
                }
              }}
            />
            {logoUrl ? (
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                <img
                  src={logoUrl}
                  alt="Kundenlogo"
                  className="h-10 w-10 rounded-lg object-contain border border-slate-100"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-700">Logo hochgeladen</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setLogoUrl(""); setLogoRightsConfirmed(false); }}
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
            {logoUrl && (
              <label className="flex items-start gap-2 cursor-pointer mt-2">
                <input
                  type="checkbox"
                  checked={logoRightsConfirmed}
                  onChange={(e) => setLogoRightsConfirmed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs text-slate-600 leading-relaxed">
                  Ich bestätige, dass ich/meine Agentur über alle erforderlichen Nutzungsrechte am hochgeladenen Logo verfügt und diese Rechte zur Verarbeitung und Integration in Werbematerialien einräumt.
                </span>
              </label>
            )}
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <Button onClick={handleSave} disabled={saving} className="gap-2 rounded-xl h-11 bg-indigo-600 hover:bg-indigo-700">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Speichern
          </Button>
          <Button variant="outline" onClick={handleRestartAnalysis} disabled={restarting || client.workflowStatus === "ANALYZING"} className="gap-2 rounded-xl h-11">
            {restarting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Analyse neu starten
          </Button>
        </div>
      </div>

      {/* Context Documents — feeds Client-Brain */}
      <div className="animate-app-fade-in-up app-stagger-2 rounded-xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50">
            <Package className="h-4 w-4 text-blue-600" />
          </div>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">Kontextdokumente</h3>
            <p className="text-[13px] text-slate-500">
              Lade ergänzende Briefings, Zielgruppen-Analysen, Branding-Docs hoch — fließt in jeden AI-Call zum Client-Brain.
            </p>
          </div>
        </div>
        <div className="mt-6">
          <DocumentUploader clientId={client.id} />
        </div>
      </div>

      {/* Funnel Configuration */}
      <div className="animate-app-fade-in-up app-stagger-3 rounded-xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50">
            <Target className="h-4 w-4 text-violet-600" />
          </div>
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">Funnel-Konfiguration</h3>
            <p className="text-[13px] text-slate-500">
              Bestimme wohin die Werbeanzeigen je nach Funnel-Stufe verlinken sollen.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-5">
          {/* Business Type */}
          <div className="space-y-2">
            <Label>Art des Geschäfts</Label>
            <Select value={businessType} onValueChange={(v) => setBusinessType(v ?? "")}>
              <SelectTrigger className="rounded-xl">
                <SelectValue placeholder="Bitte auswählen..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ecommerce">E-Commerce / Online-Shop</SelectItem>
                <SelectItem value="local_service">Lokales Gewerbe (Restaurant, Handwerk, etc.)</SelectItem>
                <SelectItem value="saas">SaaS / Software</SelectItem>
                <SelectItem value="other">Sonstige</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* E-Commerce: Product pages info */}
          {businessType === "ecommerce" ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-indigo-500" />
                <span className="text-sm font-medium text-slate-900">Automatische Produkterkennung</span>
                {client.productPages && client.productPages.length > 0 && (
                  <Badge variant="secondary" className="text-[10px] bg-emerald-50 text-emerald-700">
                    {client.productPages.length} Produkte
                  </Badge>
                )}
              </div>
              <p className="text-xs text-slate-500">
                Produktseiten werden automatisch von der Website erkannt. Die KI wählt bei jeder Anzeige die passende Produktseite als Link.
              </p>

              {client.productPages && client.productPages.length > 0 && (
                <div className="max-h-40 overflow-y-auto space-y-1">
                  {client.productPages.slice(0, 20).map((p, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-slate-600">
                      <Package className="h-3 w-3 shrink-0 text-slate-300" />
                      <span className="truncate">{p.title}</span>
                      {p.price && (
                        <span className="shrink-0 text-slate-400">{p.price}</span>
                      )}
                    </div>
                  ))}
                  {client.productPages.length > 20 && (
                    <p className="text-[10px] text-slate-400">
                      +{client.productPages.length - 20} weitere Produkte
                    </p>
                  )}
                </div>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={handleCrawlProducts}
                disabled={crawlingProducts || !client.website}
                className="gap-1.5 rounded-xl"
              >
                {crawlingProducts ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Produktseiten scannen
              </Button>
            </div>
          ) : businessType ? (
            /* Non-ecommerce: Manual funnel URLs */
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="funnel-tofu">
                  TOFU — Awareness
                  <span className="ml-1.5 text-xs font-normal text-slate-400">
                    (Noch kein Interesse)
                  </span>
                </Label>
                <Input
                  id="funnel-tofu"
                  value={funnelUrlTofu}
                  onChange={(e) => setFunnelUrlTofu(e.target.value)}
                  placeholder="z.B. Blog, Über-uns-Seite"
                  className="h-11 rounded-xl"
                />
                <p className="text-[11px] text-slate-400">
                  Wohin sollen Personen die noch nichts vom Kunden wissen?
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="funnel-mofu">
                  MOFU — Consideration
                  <span className="ml-1.5 text-xs font-normal text-slate-400">
                    (Interesse geweckt)
                  </span>
                </Label>
                <Input
                  id="funnel-mofu"
                  value={funnelUrlMofu}
                  onChange={(e) => setFunnelUrlMofu(e.target.value)}
                  placeholder="z.B. Leistungen, Angebot, Speisekarte"
                  className="h-11 rounded-xl"
                />
                <p className="text-[11px] text-slate-400">
                  Für Personen die bereits Interesse zeigen und mehr erfahren wollen.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="funnel-bofu">
                  BOFU — Conversion
                  <span className="ml-1.5 text-xs font-normal text-slate-400">
                    (Kaufbereit)
                  </span>
                </Label>
                <Input
                  id="funnel-bofu"
                  value={funnelUrlBofu}
                  onChange={(e) => setFunnelUrlBofu(e.target.value)}
                  placeholder="z.B. Kontaktformular, Buchungsseite, Terminbuchung"
                  className="h-11 rounded-xl"
                />
                <p className="text-[11px] text-slate-400">
                  Für kaufbereite Personen. Wenn leer wird die Hauptwebsite verwendet.
                </p>
              </div>
            </div>
          ) : null}

          {businessType && (
            <Button
              onClick={handleFunnelSave}
              disabled={funnelSaving}
              className="gap-2 rounded-xl h-11 bg-indigo-600 hover:bg-indigo-700"
            >
              {funnelSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Funnel-Konfiguration speichern
            </Button>
          )}
        </div>
      </div>

      {/* Geo-Targeting */}
      <div className="animate-app-fade-in-up app-stagger-3 rounded-xl border border-slate-100 bg-white p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50">
            <MapPin className="h-4 w-4 text-emerald-600" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Geo-Targeting</h3>
            <p className="text-[13px] text-slate-500">
              Standort-Targeting wie bei Meta: Länder, Regionen, Städte und PLZ frei kombinierbar.
            </p>
          </div>
        </div>

        <div className="mt-6 space-y-5">
          {/* Included Locations */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span className="text-[13px] font-medium text-slate-700">Eingeschlossene Standorte</span>
            </div>

            {/* Countries */}
            <div className="space-y-2">
              <Label>Länder</Label>
              <Input
                value={geoCountries}
                onChange={(e) => setGeoCountries(e.target.value)}
                placeholder="DE, AT, CH"
                className="h-11 rounded-xl"
              />
              <p className="text-[11px] text-slate-400">
                Ländercodes kommagetrennt (z.B. DE für Deutschland, AT für Österreich)
              </p>
            </div>

            {/* Regions */}
            <div className="space-y-2">
              <Label>Regionen / Bundesländer</Label>
              <Input
                value={geoRegions}
                onChange={(e) => setGeoRegions(e.target.value)}
                placeholder="z.B. Bayern, Nordrhein-Westfalen, Wien, Zürich"
                className="h-11 rounded-xl"
              />
              <p className="text-[11px] text-slate-400">
                Kommagetrennt. Kann mit Ländern kombiniert werden — Meta schränkt dann auf diese Regionen ein.
              </p>
            </div>

            {/* Cities with radius */}
            <div className="space-y-3">
              <Label>Städte mit Umkreis</Label>
              <p className="text-[11px] text-slate-400">
                Anzeigen werden im definierten Umkreis um die Stadt ausgespielt. Frei kombinierbar mit Ländern und Regionen.
              </p>
              {geoCities.map((city, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input
                    value={city.name}
                    onChange={(e) => {
                      const updated = [...geoCities];
                      updated[i] = { ...updated[i], name: e.target.value };
                      setGeoCities(updated);
                    }}
                    placeholder="Stadtname (z.B. München)"
                    className="h-10 rounded-xl flex-1"
                  />
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Input
                      type="number"
                      value={city.radius}
                      onChange={(e) => {
                        const updated = [...geoCities];
                        updated[i] = { ...updated[i], radius: Number(e.target.value) || 25 };
                        setGeoCities(updated);
                      }}
                      className="h-10 w-20 rounded-xl text-center"
                      min={1}
                      max={80}
                    />
                    <span className="text-xs text-slate-400">km</span>
                  </div>
                  <button
                    onClick={() => setGeoCities(geoCities.filter((_, j) => j !== i))}
                    className="text-slate-400 hover:text-red-500 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setGeoCities([...geoCities, { name: "", radius: 25 }])}
                className="gap-1.5 rounded-xl"
              >
                <Plus className="h-3.5 w-3.5" />
                Stadt hinzufügen
              </Button>
            </div>

            {/* Postal Codes */}
            <div className="space-y-2">
              <Label>Postleitzahlen</Label>
              <Input
                value={geoZips}
                onChange={(e) => setGeoZips(e.target.value)}
                placeholder="z.B. 80331, 10115, 20095"
                className="h-11 rounded-xl"
              />
              <p className="text-[11px] text-slate-400">
                Kommagetrennt. Ermöglicht präzises Targeting auf PLZ-Ebene.
              </p>
            </div>
          </div>

          {/* Divider */}
          <div className="border-t border-slate-100" />

          {/* Excluded Locations */}
          <div className="space-y-4">
            <button
              onClick={() => setShowGeoExclusions(!showGeoExclusions)}
              className="flex items-center gap-2 text-[13px] font-medium text-slate-700 hover:text-slate-900 transition-colors"
            >
              <div className="h-1.5 w-1.5 rounded-full bg-red-400" />
              Ausgeschlossene Standorte
              <span className="text-[11px] text-slate-400">
                {showGeoExclusions ? "▾" : "▸"}
              </span>
            </button>

            {showGeoExclusions && (
              <div className="space-y-4 pl-3 border-l-2 border-red-100">
                <p className="text-[11px] text-slate-400">
                  Schließe bestimmte Standorte aus dem Targeting aus — genau wie bei Meta.
                </p>
                <div className="space-y-2">
                  <Label className="text-slate-600">Länder ausschließen</Label>
                  <Input
                    value={geoExcludedCountries}
                    onChange={(e) => setGeoExcludedCountries(e.target.value)}
                    placeholder="z.B. AT"
                    className="h-10 rounded-xl"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-slate-600">Regionen ausschließen</Label>
                  <Input
                    value={geoExcludedRegions}
                    onChange={(e) => setGeoExcludedRegions(e.target.value)}
                    placeholder="z.B. Sachsen, Brandenburg"
                    className="h-10 rounded-xl"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-slate-600">Städte ausschließen</Label>
                  <Input
                    value={geoExcludedCities}
                    onChange={(e) => setGeoExcludedCities(e.target.value)}
                    placeholder="z.B. Berlin, Hamburg"
                    className="h-10 rounded-xl"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-slate-600">PLZ ausschließen</Label>
                  <Input
                    value={geoExcludedZips}
                    onChange={(e) => setGeoExcludedZips(e.target.value)}
                    placeholder="z.B. 10115, 10117"
                    className="h-10 rounded-xl"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Divider */}
          <div className="border-t border-slate-100" />

          {/* Location Types */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-1.5 rounded-full bg-blue-500" />
              <span className="text-[13px] font-medium text-slate-700">Personen an diesem Standort</span>
            </div>
            <p className="text-[11px] text-slate-400">
              Bestimme, welche Personen am gewählten Standort erreicht werden sollen — wie bei Meta auf Anzeigengruppen-Ebene.
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                { value: "home", label: "Wohnen hier", desc: "Personen, deren Zuhause in diesem Gebiet liegt" },
                { value: "recent", label: "Kürzlich hier", desc: "Personen, die kürzlich an diesem Ort waren" },
                { value: "travel", label: "Reisen hierhin", desc: "Personen, die an diesen Ort reisen" },
              ].map((type) => (
                <button
                  key={type.value}
                  onClick={() => {
                    setGeoLocationTypes((prev) =>
                      prev.includes(type.value)
                        ? prev.filter((t) => t !== type.value)
                        : [...prev, type.value]
                    );
                  }}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-[12px] transition-all ${
                    geoLocationTypes.includes(type.value)
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-slate-200 bg-white text-slate-500 hover:border-slate-300"
                  }`}
                  title={type.desc}
                >
                  <div className={`h-3.5 w-3.5 rounded border flex items-center justify-center ${
                    geoLocationTypes.includes(type.value)
                      ? "border-emerald-500 bg-emerald-500"
                      : "border-slate-300"
                  }`}>
                    {geoLocationTypes.includes(type.value) && (
                      <Check className="h-2.5 w-2.5 text-white" />
                    )}
                  </div>
                  {type.label}
                </button>
              ))}
            </div>
          </div>

          <Button
            onClick={handleGeoSave}
            disabled={geoSaving}
            className="gap-2 rounded-xl h-11 bg-emerald-600 hover:bg-emerald-700"
          >
            {geoSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Geo-Targeting speichern
          </Button>
        </div>
      </div>

      {/* Portal */}
      {CLIENT_PORTAL_ENABLED && (
        <div className="animate-app-fade-in-up app-stagger-4 rounded-xl border border-slate-100 bg-white p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50">
              <Link2 className="h-4 w-4 text-emerald-600" />
            </div>
            <div className="flex items-center gap-2">
              <h3 className="text-[15px] font-semibold text-slate-900">Kundenportal</h3>
              {client.portalAccess && (
                <Badge
                  variant="secondary"
                  className={`text-[10px] ${client.portalAccess.isActive ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}
                >
                  {client.portalAccess.isActive ? "Aktiv" : "Inaktiv"}
                </Badge>
              )}
            </div>
          </div>
          <p className="mt-1 ml-11 text-[13px] text-slate-500">
            Teile ein Portal mit deinem Kunden zur Freigabe von Inhalten.
          </p>

          <div className="mt-6">
            {!client.portalAccess ? (
              <Button onClick={createPortal} disabled={creatingPortal} className="gap-2 rounded-xl h-11 bg-indigo-600 hover:bg-indigo-700">
                {creatingPortal ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                Portal-Zugang erstellen
              </Button>
            ) : (
              <div className="space-y-6">
                {/* Portal Link */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <Label className="text-xs text-slate-500 mb-1.5 block">Portal-Link</Label>
                  <div className="flex items-center gap-2">
                    <Input readOnly value={portalUrl || ""} className="rounded-xl font-mono text-[12px] bg-white h-11" />
                    <Button variant="outline" size="icon" onClick={copyLink} className="shrink-0 rounded-xl h-11 w-11">
                      {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={togglePortal} className="gap-1.5 rounded-xl">
                    {client.portalAccess.isActive ? "Deaktivieren" : "Aktivieren"}
                  </Button>
                  {portalUrl && (
                    <a href={portalUrl} target="_blank" rel="noopener noreferrer">
                      <Button variant="outline" size="sm" className="gap-1.5 rounded-xl">
                        <ExternalLink className="h-3.5 w-3.5" />
                        Portal öffnen
                      </Button>
                    </a>
                  )}
                </div>

                {/* Portal Users */}
                <div className="border-t border-slate-100 pt-5">
                  <div className="flex items-center gap-2 mb-4">
                    <Mail className="h-4 w-4 text-slate-400" />
                    <h4 className="text-sm font-semibold text-slate-900">Portal-Nutzer</h4>
                    <Badge variant="secondary" className="text-[10px]">
                      {portalUsers.length}
                    </Badge>
                  </div>

                  {/* User list */}
                  {loadingUsers ? (
                    <div className="flex items-center gap-2 py-4 text-sm text-slate-400">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Laden…
                    </div>
                  ) : portalUsers.length > 0 ? (
                    <div className="space-y-2 mb-4">
                      {portalUsers.map((user) => (
                        <div
                          key={user.id}
                          className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white px-4 py-3 app-card-hover"
                        >
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-xs font-medium text-slate-600">
                            {user.email[0].toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-medium text-slate-900">
                                {user.name || user.email}
                              </span>
                              <Badge
                                variant="secondary"
                                className={`text-[10px] shrink-0 ${
                                  user.status === "active"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {user.status === "active" ? "Aktiv" : "Eingeladen"}
                              </Badge>
                            </div>
                            {user.name && (
                              <p className="truncate text-xs text-slate-500">{user.email}</p>
                            )}
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteConfirmUserId(user.id)}
                            disabled={deletingUserId === user.id}
                            className="h-8 w-8 p-0 text-slate-400 hover:text-red-500 shrink-0"
                          >
                            {deletingUserId === user.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Trash2 className="h-3.5 w-3.5" />
                            )}
                          </Button>

                          {/* Delete confirmation */}
                          {deleteConfirmUserId === user.id && (
                            <div className="col-span-full flex items-center gap-3 rounded-lg bg-red-50 border border-red-100 p-3 mt-1">
                              <AlertTriangle className="h-4 w-4 text-red-500 shrink-0" />
                              <p className="flex-1 text-[11px] text-red-700">
                                Nutzer wirklich entfernen? Der Zugang zum Portal geht verloren.
                              </p>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setDeleteConfirmUserId(null)}
                                className="h-7 text-[11px]"
                              >
                                Abbrechen
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => { deleteUser(user.id); setDeleteConfirmUserId(null); }}
                                className="h-7 text-[11px] bg-red-500 text-white hover:bg-red-600 border-0"
                              >
                                Entfernen
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400 mb-4">
                      Noch keine Nutzer eingeladen. Lade den ersten Nutzer ein.
                    </p>
                  )}

                  {/* Invite form */}
                  <form onSubmit={inviteUser} className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-4 space-y-3">
                    <p className="text-xs font-medium text-slate-600">Neuen Nutzer einladen</p>
                    <div className="flex gap-2">
                      <Input
                        type="email"
                        required
                        placeholder="E-Mail-Adresse"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        className="bg-white text-sm h-11 rounded-xl"
                      />
                      <Input
                        type="text"
                        placeholder="Name (optional)"
                        value={inviteName}
                        onChange={(e) => setInviteName(e.target.value)}
                        className="bg-white text-sm max-w-[160px] h-11 rounded-xl"
                      />
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={inviting || !inviteEmail.trim()}
                      className="gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700"
                    >
                      {inviting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="h-3.5 w-3.5" />
                      )}
                      Einladen
                    </Button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
