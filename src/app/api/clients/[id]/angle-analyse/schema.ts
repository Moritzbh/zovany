import { z } from "zod";

const text = (max: number) => z.string().max(max, `höchstens ${max} Zeichen`).nullable().optional();

const TiefeSchema = z
  .object({ desire: text(400), schmerz: text(400), emotion: text(400), moment: text(400), beleg: text(400) })
  .optional();

export const KatalogEingabeSchema = z.object({
  name: z.string().trim().min(1, "Name fehlt").max(80, "höchstens 80 Zeichen"),
  kernaussage: text(400),
  avatar: text(200),
  produkt: text(200),
  tiefe: TiefeSchema,
  statusHand: z.enum(["gewinner", "verlierer", "ausgereizt", "pausiert"]).nullable().optional(),
  notiz: text(2000),
});

export const VorschlagSchema = z.object({
  tage: z.union([z.literal(7), z.literal(14), z.literal(30), z.literal(90)], { message: "Zeitraum muss 7, 14, 30 oder 90 Tage sein" }).optional(),
});

export const UebernahmeSchema = z.object({
  angles: z.array(KatalogEingabeSchema).max(60, "höchstens 60 Angles"),
  anzeigen: z
    .array(
      z.object({
        adId: z.string().trim().min(1, "Anzeige fehlt").max(40),
        angle: z.string().trim().min(1, "Angle fehlt").max(80, "höchstens 80 Zeichen"),
        quelle: z.enum(["claude", "namen", "manuell"]),
        konfidenz: z.number().min(0).max(1).nullable().optional(),
      }),
    )
    .max(2000, "höchstens 2000 Anzeigen"),
});

export const AnzeigeSchema = z.object({
  angle: z.string().trim().max(80, "höchstens 80 Zeichen").nullable(),
});
