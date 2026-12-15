/**
 * PASSWORT ZURÜCKSETZEN — Token erzeugen und prüfen.
 *
 * In der Datenbank liegt nur der SHA-256-Hash des Tokens. Der Klartext steht ausschließlich
 * im Link in der E-Mail. Wer die Datenbank liest, kann damit kein Passwort zurücksetzen.
 * SHA-256 ohne Salt reicht hier, weil das Token 32 zufällige Bytes hat und nach einer Stunde verfällt.
 */

import { createHash, randomBytes, timingSafeEqual } from "crypto";

/** Wie lange ein Reset-Link gültig ist. */
export const RESET_TOKEN_TTL_MINUTES = 60;

/** Mindestabstand zwischen zwei Reset-Mails an dieselbe Adresse. */
export const RESET_THROTTLE_SECONDS = 120;

/** Mindestlänge für das neue Passwort, gleich wie bei der Registrierung. */
export const MIN_PASSWORD_LENGTH = 8;

export function hashResetToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function generateResetToken(): { raw: string; hash: string; expires: Date } {
  const raw = randomBytes(32).toString("base64url");
  return {
    raw,
    hash: hashResetToken(raw),
    expires: new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60_000),
  };
}

/** Vergleich in konstanter Zeit, damit die Laufzeit nichts über den Hash verrät. */
export function tokenHashesMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function isPasswordAcceptable(password: string): { ok: boolean; error?: string } {
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Das Passwort braucht mindestens ${MIN_PASSWORD_LENGTH} Zeichen.` };
  }
  if (password.length > 200) {
    return { ok: false, error: "Das Passwort ist zu lang." };
  }
  return { ok: true };
}
