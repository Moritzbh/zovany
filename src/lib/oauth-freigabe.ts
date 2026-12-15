/**
 * Prüfung der Freigabe-Anfrage (Seite und Formular teilen sie). Client und Rücksprung werden gegen die Registrierung
 * geprüft, bevor irgendwohin zurückgeleitet wird.
 */
import { prisma } from "@/lib/prisma";

export interface FreigabeAnfrage {
  clientId: string;
  clientName: string;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
}

export type FreigabePruefung = { ok: true; anfrage: FreigabeAnfrage } | { ok: false; zurueck: string | null; fehler: string; meldung: string }; // zurueck: an Claude melden, sonst Seite zeigen

export async function pruefeFreigabe(p: URLSearchParams): Promise<FreigabePruefung> {
  const clientId = p.get("client_id") ?? "";
  const redirectUri = p.get("redirect_uri") ?? "";
  const state = p.get("state");
  const client = clientId ? await prisma.oAuthClient.findUnique({ where: { clientId }, select: { name: true, redirectUris: true } }) : null;
  if (!client) return { ok: false, zurueck: null, fehler: "invalid_client", meldung: "Diese Verbindung ist Zovany nicht bekannt. Starte das Verbinden in Claude neu." };
  if (!client.redirectUris.includes(redirectUri)) return { ok: false, zurueck: null, fehler: "invalid_request", meldung: "Die Rücksprungadresse passt nicht zur Anmeldung von Claude." };
  const mitFehler = (fehler: string, meldung: string): FreigabePruefung => {
    const u = new URL(redirectUri);
    u.searchParams.set("error", fehler);
    u.searchParams.set("error_description", meldung);
    if (state) u.searchParams.set("state", state);
    return { ok: false, zurueck: u.toString(), fehler, meldung };
  };
  if (p.get("response_type") !== "code") return mitFehler("unsupported_response_type", "Nur response_type=code");
  const challenge = p.get("code_challenge") ?? "";
  if (p.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9\-_]{43,128}$/.test(challenge)) return mitFehler("invalid_request", "PKCE mit S256 ist Pflicht");
  return { ok: true, anfrage: { clientId, clientName: client.name, redirectUri, state, codeChallenge: challenge } };
}
