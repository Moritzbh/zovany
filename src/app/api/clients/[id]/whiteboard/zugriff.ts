import type { NextResponse } from "next/server";
import { brandZugriff } from "@/lib/brand-zugriff";

export { fehlerAntwort } from "../kampagnen-board/zugriff";

/**
 * Angemeldet und Zugriff auf die Brand (eigene Agentur oder Brand-Freigabe); dazu der Anzeigename für Kommentare,
 * Bewertungen, Freigaben. `methode`: schreibende Anfragen sind für die Rolle „ansehen“ gesperrt.
 */
export async function whiteboardZugriff(
  clientId: string,
  methode: string,
): Promise<
  | { error: NextResponse; client?: never; userId?: never; userName?: never }
  | { error?: never; client: { id: string; name: string }; userId: string | null; userName: string }
> {
  const z = await brandZugriff(clientId, { methode });
  if (z.error) return { error: z.error };
  return { client: { id: z.client.id, name: z.client.name }, userId: z.user.id, userName: z.userName };
}

/** Body als JSON; null, wenn er fehlt oder kein JSON ist. */
export async function jsonBody(req: Request): Promise<unknown> {
  return req.json().catch(() => null);
}

/** Dynamische Pfadteile kommen je nach Next-Version schon entschlüsselt oder noch URL-kodiert an. */
export function entschluessele(teil: string): string {
  if (!teil.includes("%")) return teil;
  try {
    return decodeURIComponent(teil);
  } catch {
    return teil;
  }
}
