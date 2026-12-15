/**
 * TOKEN ENCRYPTION — Encrypt Meta tokens at rest
 *
 * Uses AES-256-GCM for authenticated encryption.
 * Encryption key from TOKEN_ENCRYPTION_KEY env var.
 */

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // 96 bits for GCM
const _TAG_LENGTH = 16; // 128 bits auth tag

// Startup validation: ensure TOKEN_ENCRYPTION_KEY is set
if (!process.env.TOKEN_ENCRYPTION_KEY) {
  console.error(
    "CRITICAL: TOKEN_ENCRYPTION_KEY environment variable is not set. " +
    "Token encryption/decryption will fail. Set a 64-character hex key."
  );
}

function getEncryptionKey(): Buffer {
  const key = process.env.TOKEN_ENCRYPTION_KEY;
  if (!key) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY is not set. Cannot encrypt/decrypt tokens without an encryption key."
    );
  }
  // Key should be 32 bytes hex-encoded (64 chars)
  if (key.length === 64) {
    return Buffer.from(key, "hex");
  }
  // If shorter, derive a key by padding/hashing
  const padded = key.padEnd(32, "0").slice(0, 32);
  return Buffer.from(padded, "utf-8");
}

/**
 * Encrypt a plaintext token. Returns base64-encoded ciphertext.
 * Format: enc:iv:authTag:ciphertext (all base64)
 */
export function encryptToken(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "base64");
  encrypted += cipher.final("base64");
  const authTag = cipher.getAuthTag();

  return `enc:${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted}`;
}

/**
 * Decrypt a token. Only accepts encrypted tokens (enc: prefix).
 * Plaintext tokens are rejected — all tokens must be encrypted.
 */
export function decryptToken(stored: string): string {
  if (!stored.startsWith("enc:")) {
    console.warn(
      "Attempted to decrypt a plaintext (unencrypted) token. " +
      "All tokens must be encrypted. Re-save the token to encrypt it."
    );
    throw new Error(
      "Token is not encrypted. All stored tokens must use encryption. " +
      "Please re-save the Meta access token to encrypt it."
    );
  }

  const parts = stored.split(":");
  if (parts.length !== 4) {
    throw new Error("Invalid encrypted token format");
  }

  const key = getEncryptionKey();
  const iv = Buffer.from(parts[1], "base64");
  const authTag = Buffer.from(parts[2], "base64");
  const encrypted = parts[3];

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encrypted, "base64", "utf8");
  decrypted += decipher.final("utf8");
  return decrypted;
}

/**
 * Check if a stored token is encrypted.
 */
export function isTokenEncrypted(stored: string): boolean {
  return stored.startsWith("enc:");
}

/**
 * Check if encryption is configured.
 */
export function isEncryptionConfigured(): boolean {
  return !!process.env.TOKEN_ENCRYPTION_KEY;
}
