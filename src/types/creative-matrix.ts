/**
 * CREATIVE-MATRIX · Vertrag.
 *
 * Jede Zeile ist ein Creative, jede Spalte eine strategische Entscheidung (Plattform, Angebot, Funnel-Stufe, Avatar,
 * Kaufmotiv, Content-Säule, Format …) plus das Ergebnis (Performance). Vorbild: Creative Matrix von Nehal Kazim
 * (AdPros, Evolve Marrakesh 2026). Die Spalten sind je Kunde frei anpassbar.
 *
 * Auswahlwerte werden als Options-ID gespeichert, damit Umbenennen nichts kaputt macht. Von außen (API) dürfen
 * Spalten und Optionen auch per Name angesprochen werden.
 */
import { z } from "zod";

export const MATRIX_FARBEN = ["grau", "rot", "orange", "gelb", "gruen", "dunkelgruen", "blau", "lila"] as const;
export type MatrixFarbe = (typeof MATRIX_FARBEN)[number];

/** Bedeutung einer Performance-Option für die Auswertung. */
export const BEDEUTUNGEN = ["offen", "loser", "winner", "breakthrough"] as const;
export type Bedeutung = (typeof BEDEUTUNGEN)[number];

/**
 * Rolle einer Spalte: Performance zählt in der Auswertung, die übrigen füllt „Aus dem Konto übernehmen“ bzw.
 * „Automatisch ausfüllen“ ohne KI vor (Angebot aus der Ziel-URL, Funnel-Stufe aus den Namen, Avatar nur per KI).
 * Jede Rolle höchstens einmal je Matrix.
 */
/** hooktyp und videoformat füllt die Videoanalyse (Gemini) seit 30.09.2026 */
export const ROLLEN = ["performance", "plattform", "format", "hook", "angle", "angebot", "funnel", "avatar", "hooktyp", "videoformat"] as const;
export type Rolle = (typeof ROLLEN)[number];

export const SPALTEN_TYPEN = ["auswahl", "text", "zahl"] as const;
export type SpaltenTyp = (typeof SPALTEN_TYPEN)[number];

const ID = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, "ID: Kleinbuchstaben, Ziffern, Bindestrich, bis 40 Zeichen");

export const OptionSchema = z.object({
  id: ID,
  wert: z.string().trim().min(1, "Option ohne Namen").max(80),
  farbe: z.enum(MATRIX_FARBEN).optional(),
  bedeutung: z.enum(BEDEUTUNGEN).optional(),
});
export type MatrixOption = z.infer<typeof OptionSchema>;

export const SpalteSchema = z.object({
  id: ID,
  name: z.string().trim().min(1, "Spalte ohne Namen").max(60),
  gruppe: z.string().trim().min(1).max(40),
  typ: z.enum(SPALTEN_TYPEN),
  optionen: z.array(OptionSchema).max(200).optional(),
  rolle: z.enum(ROLLEN).optional(),
  hinweis: z.string().max(300).optional(),
});
export type MatrixSpalte = z.infer<typeof SpalteSchema>;

export const SpaltenSchema = z
  .array(SpalteSchema)
  .max(60, "Höchstens 60 Spalten")
  .superRefine((spalten, ctx) => {
    const ids = new Set<string>();
    const namen = new Set<string>();
    const rollen = new Set<string>();
    spalten.forEach((s, i) => {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: `Spalten-ID doppelt: ${s.id}` });
      ids.add(s.id);
      const n = s.name.toLowerCase();
      if (namen.has(n)) ctx.addIssue({ code: "custom", path: [i, "name"], message: `Spaltenname doppelt: ${s.name}` });
      namen.add(n);
      if (s.rolle) {
        if (rollen.has(s.rolle)) ctx.addIssue({ code: "custom", path: [i, "rolle"], message: `Rolle doppelt: ${s.rolle}` });
        rollen.add(s.rolle);
      }
      if (s.typ === "auswahl") {
        const oids = new Set<string>();
        const owerte = new Set<string>();
        for (const o of s.optionen ?? []) {
          if (oids.has(o.id)) ctx.addIssue({ code: "custom", path: [i, "optionen"], message: `Options-ID doppelt in ${s.name}: ${o.id}` });
          oids.add(o.id);
          const w = o.wert.toLowerCase();
          if (owerte.has(w)) ctx.addIssue({ code: "custom", path: [i, "optionen"], message: `Option doppelt in ${s.name}: ${o.wert}` });
          owerte.add(w);
        }
      }
    });
  });

/** Wert in einer Zelle, wie er von außen kommt: Options-ID oder -Name, Text, Zahl; null leert die Zelle. */
export const ZellWertSchema = z.union([z.string().max(2000), z.number().finite(), z.null()]);

const MONAT = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Monat als JJJJ-MM");

export const ZeileAnlegenSchema = z.object({
  titel: z.string().trim().max(200).nullish(),
  monat: MONAT.nullish(),
  adId: z.string().trim().regex(/^\d{5,25}$/, "adId ist die Meta-ID der Anzeige (nur Ziffern)").nullish(),
  kennung: z.string().trim().max(60).nullish(),
  notiz: z.string().max(4000).nullish(),
  /** Schlüssel: Spalten-ID oder Spaltenname (ohne Groß/Klein) */
  werte: z.record(z.string(), ZellWertSchema).optional(),
});
export type ZeileAnlegen = z.infer<typeof ZeileAnlegenSchema>;

export const ZeilenAnlegenBodySchema = z.object({
  zeilen: z.array(ZeileAnlegenSchema).min(1).max(200),
  /** Unbekannte Auswahlwerte als neue Option anlegen statt abzulehnen */
  optionenErgaenzen: z.boolean().optional(),
});

export const ZeileAendernSchema = ZeileAnlegenSchema.extend({
  optionenErgaenzen: z.boolean().optional(),
});
export type ZeileAendern = z.infer<typeof ZeileAendernSchema>;

export const SpaltenSpeichernSchema = z.object({
  version: z.number().int().min(0),
  spalten: SpaltenSchema,
});

export const UebernehmenSchema = z.object({
  /** Anzeigen ab diesem Tag (JJJJ-MM-TT), Standard 90 Tage zurück */
  seit: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** Nur Anzeigen, die im Zeitraum Geld ausgegeben haben (Standard ja) */
  nurMitSpend: z.boolean().optional(),
});

// ─────────────── Antworten ───────────────

export interface MatrixKopf {
  version: number; // 0 = noch nie gespeichert (Standardspalten)
  spalten: MatrixSpalte[];
  geaendertAm: string | null;
  geaendertVon: string | null;
}

export interface ZeileAnsicht {
  id: string;
  nummer: number;
  titel: string | null;
  monat: string | null;
  adId: string | null;
  kennung: string | null;
  notiz: string | null;
  /** gespeicherte Werte: Spalten-ID → Options-ID | Text | Zahl */
  werte: Record<string, string | number>;
  /** Herkunft je Zelle: auto (Regel ohne KI) oder ki (Claude); fehlt = von Hand oder per API gesetzt */
  quelle: Record<string, "auto" | "ki">;
  /** wann „Automatisch ausfüllen“ die Zeile bearbeitet hat */
  automatischAm: string | null;
  /** lesbar: Spaltenname → Optionsname | Text | Zahl (unbekannte Options-IDs fallen weg) */
  lesbar: Record<string, string | number>;
  anzeige: {
    name: string;
    status: string | null;
    bildUrl: string | null;
    mediaType: string | null;
  } | null;
  /** Spend der verknüpften Anzeige in den letzten 28 Tagen und Anteil am Spend des Kunden (0 bis 1) */
  spend28: number | null;
  anteil28: number | null;
  geaendertVon: string | null;
  geaendertAm: string;
}

export interface AuswertungOption {
  optionId: string;
  wert: string;
  anzahl: number;
  winner: number;
  breakthrough: number;
  loser: number;
  offen: number;
}

export interface AuswertungSpalte {
  spalteId: string;
  name: string;
  gruppe: string;
  optionen: AuswertungOption[];
}

export interface MatrixAnsicht {
  client: { id: string; name: string; waehrung: string | null };
  matrix: MatrixKopf;
  zeilen: ZeileAnsicht[];
  /** Summe Spend des Kunden in den letzten 28 Tagen (Basis für anteil28) */
  spendGesamt28: number | null;
  /** je Auswahlspalte: wie oft jede Option vorkommt und wie sie abschneidet (nur mit Performance-Spalte) */
  auswertung: AuswertungSpalte[];
}

export const AusfuellenSchema = z.object({
  /** Nur diese Zeilen (sonst alle, die noch nicht automatisch ausgefüllt wurden) */
  zeilenIds: z.array(z.string()).max(300).optional(),
  /** Auch Zeilen, die schon ausgefüllt wurden (leere Zellen erneut versuchen) */
  erneut: z.boolean().optional(),
});

export interface AusfuellenErgebnis {
  /** Zellen, die ohne KI gesetzt wurden (Angebot, Funnel-Stufe, Plattform, Format, Angle, Hook) */
  regelFelder: number;
  /** Zeilen, die Claude in diesem Aufruf bearbeitet hat, und die Zellen, die dabei gefüllt wurden */
  kiZeilen: number;
  kiFelder: number;
  /** Zeilen, die noch auf Claude warten (nächster Aufruf) */
  offen: number;
  /** Warum Claude nicht lief */
  grund?: "kein_claude" | "nichts_offen";
  kostenCents?: number;
}
