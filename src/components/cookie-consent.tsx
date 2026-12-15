"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Shield, Settings } from "lucide-react";

type ConsentState = "pending" | "accepted" | "customized";
type CookieCategories = {
  necessary: true; // always true
  statistics: boolean;
  marketing: boolean;
};

const CONSENT_KEY = "zovany_cookie_consent";
const CONSENT_VERSION = "1";

function getStoredConsent(): CookieCategories | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.version !== CONSENT_VERSION) return null;
    return parsed.categories;
  } catch {
    return null;
  }
}

function storeConsent(categories: CookieCategories) {
  localStorage.setItem(
    CONSENT_KEY,
    JSON.stringify({
      version: CONSENT_VERSION,
      categories,
      timestamp: new Date().toISOString(),
    })
  );
}

export function CookieConsent() {
  const [state, setState] = useState<ConsentState>("pending");
  const [showDetails, setShowDetails] = useState(false);
  const [categories, setCategories] = useState<CookieCategories>({
    necessary: true,
    statistics: false,
    marketing: false,
  });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const stored = getStoredConsent();
    if (stored) {
      setState("accepted"); // eslint-disable-line react-hooks/set-state-in-effect
    } else {
      // small delay for smoother page load
      const timer = setTimeout(() => setVisible(true), 800);
      return () => clearTimeout(timer);
    }
  }, []);

  if (state === "accepted" || !visible) return null;

  function handleAcceptAll() {
    const all: CookieCategories = { necessary: true, statistics: true, marketing: true };
    storeConsent(all);
    setState("accepted");
  }

  function handleAcceptNecessary() {
    const minimal: CookieCategories = { necessary: true, statistics: false, marketing: false };
    storeConsent(minimal);
    setState("accepted");
  }

  function handleSaveCustom() {
    storeConsent(categories);
    setState("accepted");
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-4 sm:p-6 pointer-events-none">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/10 backdrop-blur-[2px] pointer-events-auto" />

      {/* Banner */}
      <div className="relative w-full max-w-xl animate-app-fade-in-up pointer-events-auto">
        <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-slate-200/40 overflow-hidden">
          {/* Header */}
          <div className="px-6 pt-6 pb-0">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-50">
                  <Shield className="h-4 w-4 text-slate-600" />
                </div>
                <div>
                  <h3 className="text-[15px] font-semibold text-slate-900">Cookie-Einstellungen</h3>
                  <p className="text-[12px] text-slate-400 mt-0.5">Ihre Privatsphäre ist uns wichtig</p>
                </div>
              </div>
            </div>
          </div>

          {/* Body */}
          <div className="px-6 py-4">
            <p className="text-[13px] leading-relaxed text-slate-500">
              Wir verwenden ausschließlich technisch notwendige Cookies für den Betrieb dieser Plattform.
              Weitere Informationen finden Sie in unserer{" "}
              <Link href="/datenschutz" className="text-indigo-600 hover:text-indigo-500 transition-colors font-medium">
                Datenschutzerklärung
              </Link>
              {" "}und unserer{" "}
              <Link href="/cookies" className="text-indigo-600 hover:text-indigo-500 transition-colors font-medium">
                Cookie-Richtlinie
              </Link>
              .
            </p>

            {/* Detail toggle */}
            {showDetails && (
              <div className="mt-4 space-y-3 animate-app-fade-in">
                {/* Necessary - always on */}
                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                  <div>
                    <p className="text-[13px] font-medium text-slate-700">Technisch notwendig</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Login, Session, Sicherheit</p>
                  </div>
                  <div className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600">
                    Immer aktiv
                  </div>
                </div>

                {/* Statistics - prepared */}
                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                  <div>
                    <p className="text-[13px] font-medium text-slate-700">Statistik</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Derzeit nicht in Verwendung</p>
                  </div>
                  <button
                    onClick={() => setCategories((c) => ({ ...c, statistics: !c.statistics }))}
                    className={`relative h-5 w-9 rounded-full transition-colors duration-200 ${
                      categories.statistics ? "bg-indigo-500" : "bg-slate-200"
                    }`}
                    disabled
                    title="Derzeit nicht verfügbar"
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        categories.statistics ? "translate-x-4" : ""
                      }`}
                    />
                  </button>
                </div>

                {/* Marketing - prepared */}
                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                  <div>
                    <p className="text-[13px] font-medium text-slate-700">Marketing</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">Derzeit nicht in Verwendung</p>
                  </div>
                  <button
                    onClick={() => setCategories((c) => ({ ...c, marketing: !c.marketing }))}
                    className={`relative h-5 w-9 rounded-full transition-colors duration-200 ${
                      categories.marketing ? "bg-indigo-500" : "bg-slate-200"
                    }`}
                    disabled
                    title="Derzeit nicht verfügbar"
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                        categories.marketing ? "translate-x-4" : ""
                      }`}
                    />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="border-t border-slate-100 px-6 py-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                onClick={() => setShowDetails(!showDetails)}
                className="flex items-center gap-1.5 text-[12px] text-slate-400 hover:text-slate-600 transition-colors"
              >
                <Settings className="h-3.5 w-3.5" />
                {showDetails ? "Weniger anzeigen" : "Details anzeigen"}
              </button>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleAcceptNecessary}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-[13px] font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                >
                  Nur notwendige
                </button>
                {showDetails ? (
                  <button
                    onClick={handleSaveCustom}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-slate-800 transition-colors"
                  >
                    Auswahl speichern
                  </button>
                ) : (
                  <button
                    onClick={handleAcceptAll}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-[13px] font-medium text-white hover:bg-slate-800 transition-colors"
                  >
                    Alle akzeptieren
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
