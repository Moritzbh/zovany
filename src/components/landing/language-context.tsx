"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { LANG_STORAGE_KEY, type Lang } from "@/lib/landing-i18n";

type LanguageContextValue = {
  lang: Lang;
  setLang: (lang: Lang) => void;
};

const LanguageContext = createContext<LanguageContextValue | null>(null);

function isLang(v: unknown): v is Lang {
  return v === "en" || v === "de";
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  // Start with English to avoid SSR/CSR hydration mismatch; pick up persisted
  // value on the client in useEffect.
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (isLang(stored)) {
        // Hydration-safe: read persisted language after mount to avoid
        // SSR/CSR markup mismatch. The cascading-render warning is acceptable
        // here because the effect runs exactly once on mount.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLangState(stored);
      }
    } catch {
      // ignore storage errors (private mode, disabled storage, etc.)
    }
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const value = useMemo(() => ({ lang, setLang }), [lang, setLang]);

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used inside a <LanguageProvider>");
  }
  return ctx;
}

/**
 * Convenience hook returning a `t` function already bound to the current
 * language. Components call it as `t(landingStrings.section.key)`.
 */
export function useT() {
  const { lang } = useLanguage();
  return useCallback(
    (s: { en: string; de: string }) => s[lang],
    [lang]
  );
}
