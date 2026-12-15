/**
 * AI CREDENTIAL ENCRYPTION — AES-256-GCM for BYOK API keys
 *
 * Encrypts agency-owned API keys (Gemini, Vertex AI, NanoBanana, OpenAI)
 * before storing in DB. Uses a dedicated master key
 * (AI_CREDENTIAL_MASTER_KEY) separate from TOKEN_ENCRYPTION_KEY used for
 * Meta tokens — compromise of one does not affect the other.
 *
 * Key format: 32 bytes (256 bits), base64-encoded.
 * Generate via: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 *
 * Ciphertext format: "aiv1:<iv_b64>:<authTag_b64>:<ciphertext_b64>"
 *   - aiv1 = "AI Credential v1" — version prefix for future format migrations
 *   - iv   = 12 bytes (96 bits) random initialization vector for GCM
 */

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const KEY_LENGTH = 32;
const VERSION_PREFIX = "aiv1";

function getMasterKey(): Buffer {
  const raw = process.env.AI_CREDENTIAL_MASTER_KEY;
  if (!raw) {
    throw new Error(
      "AI_CREDENTIAL_MASTER_KEY is not set. BYOK encryption is unavailable. " +
        "Generate with: node -e \"console.log(require('crypto').randomBytes(32).toString('base64'))\"",
    );
  }
  const key = Buffer.from(raw, "base64");
  if (key.length !== KEY_LENGTH) {
    throw new Error(
      `AI_CREDENTIAL_MASTER_KEY must decode to ${KEY_LENGTH} bytes (got ${key.length}). ` +
        "Expected base64-encoded 32-byte value.",
    );
  }
  return key;
}

export function encryptCredential(plaintext: string): string {
  if (!plaintext) {
    throw new Error("Cannot encrypt empty plaintext");
  }
  const key = getMasterKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const ciphertext = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    VERSION_PREFIX,
    iv.toString("base64"),
    authTag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(":");
}

export function decryptCredential(stored: string): string {
  if (!stored.startsWith(`${VERSION_PREFIX}:`)) {
    throw new Error(
      `Invalid AI credential format. Expected "${VERSION_PREFIX}:" prefix.`,
    );
  }
  const parts = stored.split(":");
  if (parts.length !== 4) {
    throw new Error("Invalid AI credential format: expected 4 colon-separated parts");
  }

  const key = getMasterKey();
  const iv = Buffer.from(parts[1], "base64");
  const authTag = Buffer.from(parts[2], "base64");
  const ciphertext = Buffer.from(parts[3], "base64");

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const plaintext = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

/**
 * Verifies the master key is configured and valid. Use at startup or in
 * health-check endpoints. Does not log or expose the key itself.
 */
export function isMasterKeyConfigured(): boolean {
  try {
    getMasterKey();
    return true;
  } catch {
    return false;
  }
}
