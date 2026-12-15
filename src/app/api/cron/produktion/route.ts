import { NextResponse } from "next/server";
import { schliesseHaengendeJobs } from "@/services/produktion-service";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/produktion
 * Führt offene Produktionsaufträge weiter: Status bei KnightVision abfragen, fertige Videos nach Blob kopieren und ans
 * Creative hängen, wartende Videos starten, sobald ihr Startbild da ist, Bildaufträge ohne Rückruf nach einer Stunde
 * als Fehler markieren. Schickt nie einen Auftrag ein zweites Mal ab.
 */
export async function GET(req: Request) {
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  try {
    return NextResponse.json(await schliesseHaengendeJobs({ budgetMs: 240_000 }));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[Cron Produktion]", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
