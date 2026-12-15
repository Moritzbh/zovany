/** Gemeinsame Teile der Seite „Creatives“: Vorschaubild in der Zeile, Formatname. */

import { ImageOff, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CreativeZeile } from "@/types/creatives";

/** `dekorativ`: in Tabellen steht der Titel direkt daneben, dann liest der Screenreader das Bild nicht noch einmal vor. */
export function Vorschau({ z, groesse = "klein", dekorativ }: { z: Pick<CreativeZeile, "vorschauBild" | "titel" | "format">; groesse?: "klein" | "mini"; dekorativ?: boolean }) {
  const k = groesse === "mini" ? "h-10 w-8" : "h-[60px] w-12";
  return (
    <span className={cn("relative block shrink-0 overflow-hidden rounded-md bg-slate-100", k)}>
      {z.vorschauBild ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={z.vorschauBild} alt={dekorativ ? "" : z.titel} loading="lazy" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-slate-400">
          <ImageOff className="h-4 w-4" aria-hidden />
          <span className="sr-only">Kein Vorschaubild</span>
        </span>
      )}
      {z.format === "video" && (
        <span className="absolute bottom-0.5 left-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/60 text-white">
          <Play className="h-2.5 w-2.5" aria-hidden />
          <span className="sr-only">Video</span>
        </span>
      )}
    </span>
  );
}

const FORMAT_NAME: Record<string, string> = { video: "Video", image: "Bild", carousel: "Karussell", dynamic: "Dynamisch", unknown: "Unbekannt" };
export const formatName = (f: string | null) => (f ? FORMAT_NAME[f] ?? f : "Unbekannt");

