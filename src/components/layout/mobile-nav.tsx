"use client";

/**
 * Zustand der Navigation unter `lg`: die Sidebar ist dort ausgeblendet und öffnet sich als Schublade
 * über den Menü-Knopf im Header. Beide Komponenten teilen sich den Zustand über diesen Kontext.
 */

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

interface MobileNavKontext {
  offen: boolean;
  oeffnen: () => void;
  schliessen: () => void;
  /** Menü-Knopf im Header, bekommt nach dem Schließen den Fokus zurück */
  knopfRef: React.RefObject<HTMLButtonElement | null>;
}

const Ctx = createContext<MobileNavKontext | null>(null);

export function MobileNavProvider({ children }: { children: React.ReactNode }) {
  const [offen, setOffen] = useState(false);
  const knopfRef = useRef<HTMLButtonElement | null>(null);
  const oeffnen = useCallback(() => setOffen(true), []);
  const schliessen = useCallback(() => {
    setOffen(false);
    // Nach dem Rendern zurück auf den Knopf, damit Tastaturnutzer nicht am Seitenanfang landen
    setTimeout(() => knopfRef.current?.focus(), 0);
  }, []);
  const wert = useMemo(() => ({ offen, oeffnen, schliessen, knopfRef }), [offen, oeffnen, schliessen]);
  return <Ctx.Provider value={wert}>{children}</Ctx.Provider>;
}

export function useMobileNav(): MobileNavKontext {
  const c = useContext(Ctx);
  if (!c) throw new Error("useMobileNav außerhalb von MobileNavProvider");
  return c;
}
