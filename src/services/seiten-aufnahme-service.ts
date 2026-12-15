/**
 * SEITEN-AUFNAHME · Screenshot und Seitenkarte einer Zielseite für die Seiten-Analyse, von selbst und ohne Doppellauf.
 *
 * Die Aufnahme selbst macht `nimmScreenshotAuf` (Chromium, Handy-Format, Tracking gesperrt). Hier liegt, wann sie
 * fällig ist und dass je Seite nur ein Lauf gleichzeitig läuft:
 *   fällig   kein Screenshot, keine Seitenkarte, älter als AUFNAHME_FRISCH_TAGE oder älter als die letzte Änderung
 *            der Seite (Version)
 *   Sperre   im Speicher des Prozesses und als Zeile `aufnahme-laeuft:<Schlüssel>` in `BoardBild` (ohne Migration),
 *            damit auch zwei Instanzen auf Vercel dieselbe Seite nicht gleichzeitig aufnehmen. Eine Sperre, die älter
 *            als vier Minuten ist, gilt als liegengeblieben.
 * Nach der Aufnahme wird die Lage des Kaufknopfs mit der Seitenkarte davor verglichen und an die jüngste Version der
 * Seite gehängt („Kaufknopf 0,8 Bildschirme höher“).
 */
import { prisma } from "@/lib/prisma";
import { bildUrlFuer, funnelSchluessel, screenshotName } from "@/services/kampagnen-board-service";
import { ladeSeitenkarte, nimmScreenshotAuf, pruefeScreenshotUrl, seitenkarteName, type ScreenshotErgebnis } from "@/services/funnel-screenshot-service";
import { ergaenzeVersion, ladeVersionen } from "@/services/seite-live-service";
import { aufnahmeFaellig } from "@/services/seiten-aufnahme-regel";
import type { AufnahmeAntwort, Seitenkarte } from "@/types/seiten-analyse";

export { aufnahmeFaellig };

const SPERRE_MS = 4 * 60_000;
const sperreName = (schluessel: string): string => `aufnahme-laeuft:${schluessel}`;
const laufend = new Map<string, Promise<ScreenshotErgebnis>>();

const komma = (x: number): string => x.toFixed(1).replace(".", ",");

/** „Kaufknopf 0,8 Bildschirme höher“: Vergleich der Lage in zwei Seitenkarten, leer unter einem Viertel Bildschirm */
export function kaufknopfVergleich(alt: Seitenkarte | null, neu: Seitenkarte | null): string[] {
  if (!alt || !neu || alt.kaufknopfOben === null || neu.kaufknopfOben === null || !(neu.fensterHoehe > 0)) return [];
  const um = (alt.kaufknopfOben - neu.kaufknopfOben) / neu.fensterHoehe;
  if (Math.abs(um) < 0.25) return [];
  return [`Kaufknopf ${komma(Math.abs(um))} Bildschirme ${um > 0 ? "höher" : "tiefer"} (jetzt ${komma(neu.kaufknopfOben / neu.fensterHoehe)} Bildschirme tief)`];
}

async function standDerSeite(clientId: string, schluessel: string): Promise<{ screenshot: { url: string; stand: string } | null; karte: string | null; letzteAenderung: string | null }> {
  const [bild, karte, versionen] = await Promise.all([
    prisma.boardBild.findFirst({ where: { clientId, name: screenshotName(schluessel) }, select: { id: true, createdAt: true }, orderBy: { createdAt: "desc" } }),
    prisma.boardBild.findFirst({ where: { clientId, name: seitenkarteName(schluessel) }, select: { createdAt: true }, orderBy: { createdAt: "desc" } }),
    ladeVersionen(clientId, schluessel),
  ]);
  const letzte = (versionen.get(schluessel) ?? []).find((v) => !v.erste) ?? null;
  return { screenshot: bild ? { url: bildUrlFuer(clientId, bild.id), stand: bild.createdAt.toISOString() } : null, karte: karte?.createdAt.toISOString() ?? null, letzteAenderung: letzte?.zeit ?? null };
}

/** Sperre holen: false, wenn ein anderer Lauf die Seite gerade aufnimmt */
async function sperren(clientId: string, schluessel: string): Promise<string | null> {
  const name = sperreName(schluessel);
  const offen = await prisma.boardBild.findFirst({ where: { clientId, name, createdAt: { gte: new Date(Date.now() - SPERRE_MS) } }, select: { id: true } });
  if (offen) return null;
  await prisma.boardBild.deleteMany({ where: { clientId, name } });
  const s = await prisma.boardBild.create({ data: { clientId, name, mime: "text/plain", bytes: 0, daten: new Uint8Array(0) }, select: { id: true } });
  return s.id;
}

export interface AufnahmeOptionen {
  /** auch aufnehmen, wenn die Aufnahme frisch ist (Knopf „Neu aufnehmen“) */
  erzwingen?: boolean;
  frischTage?: number;
}

/**
 * Nimmt die Zielseite auf, wenn die Aufnahme fällig ist (oder erzwungen wird). Läuft schon ein Lauf für die Seite,
 * kommt „laeuft“ zurück und nichts wird gestartet.
 */
export async function nimmSeiteAuf(clientId: string, seite: unknown, opt: AufnahmeOptionen = {}): Promise<AufnahmeAntwort & { ergebnis?: ScreenshotErgebnis }> {
  const { schluessel } = pruefeScreenshotUrl(seite);
  const vorher = await standDerSeite(clientId, schluessel);
  if (!opt.erzwingen && !aufnahmeFaellig({ screenshot: vorher.screenshot?.stand ?? null, seitenkarte: vorher.karte, letzteAenderung: vorher.letzteAenderung, frischTage: opt.frischTage })) {
    const karte = await ladeSeitenkarte(clientId, schluessel);
    return { zustand: "frisch", screenshot: vorher.screenshot, abschnitte: karte?.abschnitte.length ?? null };
  }
  const merk = `${clientId}|${schluessel}`;
  if (laufend.has(merk)) return { zustand: "laeuft", screenshot: vorher.screenshot, abschnitte: null };
  const sperre = await sperren(clientId, schluessel);
  if (!sperre) return { zustand: "laeuft", screenshot: vorher.screenshot, abschnitte: null };
  const lauf = nimmScreenshotAuf(clientId, seite);
  laufend.set(merk, lauf);
  try {
    const r = await lauf;
    await ergaenzeVersion(clientId, schluessel, kaufknopfVergleich(r.seitenkarteVorher, r.seitenkarte)).catch(() => undefined);
    return { zustand: "fertig", screenshot: { url: r.url, stand: r.stand }, abschnitte: r.seitenkarte?.abschnitte.length ?? null, ergebnis: r };
  } finally {
    laufend.delete(merk);
    await prisma.boardBild.deleteMany({ where: { id: sperre } }).catch(() => undefined);
  }
}

/** Schlüssel einer Adresse oder eines Schlüssels, null wenn ungültig */
export const schluesselVon = (seite: string): string | null => funnelSchluessel(/^[a-z][a-z0-9+.-]*:\/\//i.test(seite) ? seite : `https://${seite}`);
