"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  GalleryHorizontalEnd,
  LayoutDashboard,
  Users,
  Megaphone,
  BarChart3,
  Brain,
  BookOpen,
  HelpCircle,
  CalendarCheck,
  CalendarDays,
  Wallet,
  FlaskConical,
  Sunrise,
  Layers,
  Radar,
  ListTree,
  MousePointerClick,
  History,
  Settings2,
  X,
} from "lucide-react";
import { ALTE_OBERFLAECHE } from "@/config/features";
import { useMobileNav } from "@/components/layout/mobile-nav";
import "./rahmen.css";

type NavEintrag = { name: string; href: string; icon: React.ComponentType<{ className?: string }> };

/** Alles gilt für die aktive Brand (Brand-Switcher oben). */
const gruppen: { titel: string; eintraege: NavEintrag[] }[] = [
  {
    titel: "Zahlen",
    eintraege: [
      { name: "Tagesreport", href: "/tagesreport", icon: CalendarCheck },
      { name: "Profitabilität", href: "/profitabilitaet", icon: Wallet },
      { name: "Creatives", href: "/creatives", icon: GalleryHorizontalEnd },
      { name: "Historie", href: "/historie", icon: History },
      { name: "Angle-Bilanz", href: "/angles", icon: Layers },
    ],
  },
  {
    titel: "Kampagnen",
    eintraege: [
      { name: "Kampagnen-Board", href: "/kampagnen-board", icon: ListTree },
      { name: "Seiten-Analyse", href: "/seiten-analyse", icon: MousePointerClick },
      { name: "Testrunden", href: "/testrunden", icon: FlaskConical },
      { name: "Morgenbrief", href: "/morgenbrief", icon: Sunrise },
      { name: "Radar", href: "/radar", icon: Radar },
    ],
  },
  {
    titel: "Planung",
    eintraege: [{ name: "Event-Kalender", href: "/event-kalender", icon: CalendarDays }],
  },
  {
    titel: "Brand",
    eintraege: [{ name: "Brand-Einstellungen", href: "/brand", icon: Settings2 }],
  },
];

/** Nur mit NEXT_PUBLIC_ALTE_OBERFLAECHE=true sichtbar */
const alteNavigation: NavEintrag[] = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Kunden", href: "/clients", icon: Users },
  { name: "Brain", href: "/brain", icon: Brain },
  { name: "Kampagnen", href: "/campaigns", icon: Megaphone },
  { name: "Auswertung", href: "/auswertung", icon: BarChart3 },
];

interface SubscriptionInfo {
  plan: string;
  planName: string;
  balanceCents: number;
  monthlyCredits: number;
}

function Inhalt({ sub, onNavigate }: { sub: SubscriptionInfo | null; onNavigate?: () => void }) {
  const pathname = usePathname();

  // Füllstand der Credits als kleiner Punkt: Nenner max(Monatskontingent, Guthaben), damit Aufladungen passen
  const nenner = sub ? Math.max(sub.monthlyCredits, sub.balanceCents, 1) : 1;
  const anteil = sub ? sub.balanceCents / nenner : 0;
  const punkt = anteil > 0.5 ? "bg-emerald-400" : anteil > 0.2 ? "bg-amber-400" : "bg-red-400";

  const renderNavLink = (item: NavEintrag) => {
    const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
    return (
      <Link
        key={item.name}
        href={item.href}
        onClick={onNavigate}
        aria-current={isActive ? "page" : undefined}
        data-tour={item.href === "/clients" ? "sidebar-clients" : undefined}
        className={cn(
          "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400",
          isActive ? "bg-(--schale-2) text-slate-100" : "text-slate-400 hover:bg-(--schale-2) hover:text-slate-200"
        )}
      >
        <item.icon
          className={cn(
            "h-[18px] w-[18px] transition-colors duration-200",
            isActive ? "text-slate-200" : "text-slate-500 group-hover:text-slate-300"
          )}
        />
        {item.name}
      </Link>
    );
  };

  return (
    <>
      <div className="flex h-16 shrink-0 items-center px-5">
        <Link href="/tagesreport" onClick={onNavigate} className="flex items-center gap-2.5">
          <Image src="/white.png" alt="Zovany" width={160} height={122} className="h-14 w-auto" />
        </Link>
      </div>

      <div className="mx-4 h-px bg-(--schale-linie)" />

      <nav aria-label="Hauptnavigation" className="flex-1 space-y-5 overflow-y-auto px-3 pt-5 pb-3">
        {gruppen.map((g) => (
          <div key={g.titel}>
            <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-600">{g.titel}</p>
            <div className="space-y-0.5">{g.eintraege.map(renderNavLink)}</div>
          </div>
        ))}
        {ALTE_OBERFLAECHE && (
          <div>
            <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-600">Alte Oberfläche</p>
            <div className="space-y-0.5">{alteNavigation.map(renderNavLink)}</div>
          </div>
        )}
      </nav>

      {/* Unten kompakt: eine Zeile Plan und Credits, darunter Doku und Support */}
      <div className="shrink-0 border-t border-(--schale-linie) px-3 py-3">
        <Link
          href="/pricing"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12px] text-slate-400 transition-colors hover:bg-(--schale-2) hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
        >
          {sub ? (
            <>
              <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", punkt)} aria-hidden />
              <span className="font-medium text-slate-300">{sub.planName}</span>
              <span className="zahl ml-auto text-[11.5px] text-slate-300">{sub.balanceCents.toLocaleString("de-DE")} Credits</span>
            </>
          ) : (
            <span>Plan und Credits</span>
          )}
        </Link>
        <div className="mt-1 flex items-center gap-4 px-3 text-[12px] text-slate-500">
          <Link href="/docs" onClick={onNavigate} className="inline-flex items-center gap-1.5 py-1 hover:text-slate-300">
            <BookOpen className="h-3.5 w-3.5" /> Doku
          </Link>
          <Link href="/support" onClick={onNavigate} className="inline-flex items-center gap-1.5 py-1 hover:text-slate-300">
            <HelpCircle className="h-3.5 w-3.5" /> Support
          </Link>
        </div>
      </div>
    </>
  );
}

const FOKUSSIERBAR = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Sidebar() {
  const pathname = usePathname();
  const { offen, schliessen } = useMobileNav();
  const [sub, setSub] = useState<SubscriptionInfo | null>(null);
  const schublade = useRef<HTMLDivElement>(null);
  const zuKnopf = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    fetch("/api/stripe/status")
      .then((res) => res.json())
      .then((data) => {
        if (!data.error) {
          setSub({
            plan: data.plan,
            planName: data.planName,
            balanceCents: data.balanceCents,
            monthlyCredits: data.monthlyCredits,
          });
        }
      })
      .catch(() => {});
  }, []);

  // Schublade: Fokus hinein, Escape und Tab-Falle, Seite dahinter sperren
  useEffect(() => {
    if (!offen) return;
    const vorher = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    zuKnopf.current?.focus();
    const taste = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        schliessen();
        return;
      }
      if (e.key !== "Tab" || !schublade.current) return;
      const ziele = Array.from(schublade.current.querySelectorAll<HTMLElement>(FOKUSSIERBAR));
      if (ziele.length === 0) return;
      const erstes = ziele[0];
      const letztes = ziele[ziele.length - 1];
      if (e.shiftKey && document.activeElement === erstes) {
        e.preventDefault();
        letztes.focus();
      } else if (!e.shiftKey && document.activeElement === letztes) {
        e.preventDefault();
        erstes.focus();
      }
    };
    document.addEventListener("keydown", taste);
    return () => {
      document.body.style.overflow = vorher;
      document.removeEventListener("keydown", taste);
    };
  }, [offen, schliessen]);

  // Auf lg und breiter gibt es keine Schublade: offen gebliebenen Zustand beim Vergrößern aufheben
  useEffect(() => {
    if (!offen) return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const pruefen = () => mq.matches && schliessen();
    mq.addEventListener("change", pruefen);
    return () => mq.removeEventListener("change", pruefen);
  }, [offen, schliessen]);

  // Navigation per Zurück-Taste o. ä. schließt die Schublade ebenfalls
  const letzterPfad = useRef(pathname);
  useEffect(() => {
    if (letzterPfad.current !== pathname && offen) schliessen();
    letzterPfad.current = pathname;
  }, [pathname, offen, schliessen]);

  return (
    <>
      <aside data-schale className="hidden h-screen w-[240px] shrink-0 flex-col border-r border-(--schale-linie) lg:flex">
        <Inhalt sub={sub} />
      </aside>

      {offen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={schliessen} aria-hidden />
          <div
            ref={schublade}
            id="mobile-navigation"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            data-schale
            className="absolute inset-y-0 left-0 flex w-[272px] max-w-[85vw] flex-col shadow-2xl"
          >
            <button
              ref={zuKnopf}
              onClick={schliessen}
              aria-label="Navigation schließen"
              className="absolute right-3 top-4 flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-(--schale-2) hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
            >
              <X className="h-5 w-5" />
            </button>
            <Inhalt sub={sub} onNavigate={schliessen} />
          </div>
        </div>
      )}
    </>
  );
}
