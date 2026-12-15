"use client";

import { createContext, useContext, useEffect, useState, useMemo, type ReactNode } from "react";
import { pickAgencyLogo } from "@/lib/utils";

export interface AgencyBranding {
  name: string;
  logo: string | null;
  logoDark: string | null;
  website: string | null;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  brandFont: string;
}

export interface ResolvedLogo {
  src: string;
  needsInvert: boolean;
}

export interface ResolvedBrandingLogos {
  /** Logo for dark backgrounds (sidebar, login) */
  dark: ResolvedLogo | null;
  /** Logo for light backgrounds (header, emails) */
  light: ResolvedLogo | null;
}

export interface PortalClient {
  id: string;
  name: string;
  website: string | null;
  logoUrl: string | null;
  industry: string | null;
  targetAudience: string | null;
  budgetRange: string | null;
  goals: string | null;
  workflowStatus: string;
  styleguide: Record<string, unknown> | null;
  strategies: Record<string, unknown>[];
  campaigns: Record<string, unknown>[];
  creativeBatches: Record<string, unknown>[];
  competitors: Record<string, unknown>[];
  marketAnalysis: Record<string, unknown> | null;
  adPerformances: Record<string, unknown>[];
}

interface PortalContextValue {
  client: PortalClient | null;
  branding: AgencyBranding | null;
  /** Pre-resolved logo variants for light/dark backgrounds */
  logos: ResolvedBrandingLogos;
  loading: boolean;
  error: string | null;
  token: string;
  /** Base path for portal navigation links. "/portal/{token}/dashboard" or "/dashboard" on subdomains. */
  basePath: string;
  /** Whether the portal is accessed via a white-label subdomain */
  isSubdomain: boolean;
  refresh: () => Promise<void>;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function PortalProvider({
  children,
  token,
  isSubdomain = false,
}: {
  children: ReactNode;
  token: string;
  isSubdomain?: boolean;
}) {
  const basePath = isSubdomain ? "/dashboard" : `/portal/${token}/dashboard`;
  const [client, setClient] = useState<PortalClient | null>(null);
  const [branding, setBranding] = useState<AgencyBranding | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      const res = await fetch(`/api/portal/${token}/client`);
      if (!res.ok) {
        if (res.status === 401) {
          window.location.href = isSubdomain ? "/" : `/portal/${token}`;
          return;
        }
        throw new Error("Fehler beim Laden der Daten");
      }
      const data = await res.json();
      setClient(data.client);
      setBranding(data.branding);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unbekannter Fehler");
    } finally {
      setLoading(false);
    }
  };

  const logos = useMemo<ResolvedBrandingLogos>(() => ({
    dark: branding ? pickAgencyLogo(branding.logo, branding.logoDark, "dark") : null,
    light: branding ? pickAgencyLogo(branding.logo, branding.logoDark, "light") : null,
  }), [branding]);

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <PortalContext.Provider
      value={{ client, branding, logos, loading, error, token, basePath, isSubdomain, refresh: fetchData }}
    >
      {children}
    </PortalContext.Provider>
  );
}

export function usePortal() {
  const context = useContext(PortalContext);
  if (!context) {
    throw new Error("usePortal must be used within a PortalProvider");
  }
  return context;
}
