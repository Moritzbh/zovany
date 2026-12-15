"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

const OPTIONEN = [
  { wert: "light", label: "Hell", Icon: Sun },
  { wert: "dark", label: "Dunkel", Icon: Moon },
  { wert: "system", label: "Wie das System", Icon: Monitor },
] as const;

/** Umschalter Hell, Dunkel, System oben im Kopf. Die Wahl merkt sich next-themes im Browser. */
export function ThemeWahl() {
  const { theme, setTheme } = useTheme();
  const [bereit, setBereit] = useState(false);
  useEffect(() => setBereit(true), []);
  const aktiv = bereit ? theme ?? "system" : "system";
  return (
    <div role="radiogroup" aria-label="Darstellung" className="flex items-center rounded-lg border border-slate-200 p-0.5">
      {OPTIONEN.map(({ wert, label, Icon }) => (
        <button
          key={wert}
          type="button"
          role="radio"
          aria-checked={aktiv === wert}
          aria-label={label}
          title={label}
          onClick={() => setTheme(wert)}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400",
            aktiv === wert && "bg-slate-100 text-slate-900",
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </button>
      ))}
    </div>
  );
}
