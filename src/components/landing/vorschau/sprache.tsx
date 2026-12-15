import { createContext, useContext } from "react";

/** Sprache der Vorschau. Die Startseite und das Video setzen sie über den Provider. */
export type Sprache = "de" | "en";

export const SpracheKontext = createContext<Sprache>("de");

/** Deutsche Zahlenschreibweise in englische: 1.780 € wird €1,780 und 16,8 % wird 16.8% */
export function enZahl(s: string): string {
  return s.replace(
    /(−)?(?<![\d.,])(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?(?!\d)(\s?)(€|%)?/g,
    (ganz, minus: string | undefined, vor: string, nach: string | undefined, luecke: string, einheit: string | undefined) => {
      if (!nach && !einheit && !vor.includes(".")) return ganz;
      const zahl = vor.replace(/\./g, ",") + (nach ? "." + nach.slice(1) : "");
      const m = minus ?? "";
      if (einheit === "€") return `${m}€${zahl}`;
      if (einheit === "%") return `${m}${zahl}%`;
      return `${m}${zahl}${luecke}`;
    }
  );
}

/** tx("deutsch", "english"). Ohne englischen Text wird nur die Zahlenschreibweise umgestellt. */
export function useTx() {
  const sprache = useContext(SpracheKontext);
  return (de: string, en?: string) => (sprache === "de" ? de : (en ?? enZahl(de)));
}
