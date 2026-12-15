"use client";

import { useEffect } from "react";
import { ThemeProvider } from "next-themes";

/**
 * Theme nur für die App. Die Landingpage setzt ihre Farben selbst und reagiert nicht auf .dark.
 * data-zv-app steht auch am body, damit Dialoge und Menüs (Portale) dieselben Farben bekommen.
 */
export function AppTheme({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    document.body.setAttribute("data-zv-app", "");
    return () => document.body.removeAttribute("data-zv-app");
  }, []);
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem storageKey="zovany-theme" disableTransitionOnChange>
      {children}
    </ThemeProvider>
  );
}
