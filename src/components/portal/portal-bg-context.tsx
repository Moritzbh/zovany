"use client";

import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { usePortal } from "./portal-provider";

interface PortalBgContextValue {
  colors: string[];
  setColors: (colors: string[]) => void;
  resetToAgency: () => void;
}

const PortalBgContext = createContext<PortalBgContextValue | null>(null);

export function PortalBgProvider({ children }: { children: ReactNode }) {
  const { branding } = usePortal();

  const agencyColors = [
    branding?.primaryColor || "#6366F1",
    branding?.accentColor || "#06B6D4",
    branding?.secondaryColor || "#0F172A",
  ];

  const [colors, setColors] = useState<string[]>(agencyColors);

  // Update when branding loads
  useEffect(() => {
    if (branding) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setColors([
        branding.primaryColor || "#6366F1",
        branding.accentColor || "#06B6D4",
        branding.secondaryColor || "#0F172A",
      ]);
    }
  }, [branding]);

  const resetToAgency = () => {
    setColors(agencyColors);
  };

  return (
    <PortalBgContext.Provider value={{ colors, setColors, resetToAgency }}>
      {children}
    </PortalBgContext.Provider>
  );
}

export function usePortalBg() {
  const context = useContext(PortalBgContext);
  if (!context) {
    throw new Error("usePortalBg must be used within PortalBgProvider");
  }
  return context;
}
