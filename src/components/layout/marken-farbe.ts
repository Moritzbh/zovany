/**
 * Ruhige, unterscheidbare Farbe je Brand für das Buchstaben-Zeichen, wenn kein Logo hinterlegt ist.
 * Fest aus der ID abgeleitet, damit dieselbe Brand überall dieselbe Farbe hat.
 * Jede Farbe hat mit weißer Schrift mindestens 6:1 Kontrast (WCAG AA verlangt 4,5:1).
 */
const PALETTE = [
  "#3F5A73", // Schieferblau
  "#4A6356", // Salbei
  "#6B4E3D", // Walnuss
  "#5B4B73", // Pflaume hell
  "#6E4555", // Beere
  "#3E6570", // Petrol
  "#5E5A3A", // Oliv
  "#7A4A3A", // Rost
] as const;

export function markenFarbe(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
