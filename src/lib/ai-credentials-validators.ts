/**
 * Provider-specific input validation + live "Verbindung testen" probes.
 *
 * Validators are cheap, sync, format-only checks (good enough to catch typos).
 * Probes do a real API ping to verify the key is accepted by the provider.
 *
 * NEVER return the plaintext key in error messages — only metadata.
 */

import type { AiProvider } from "@prisma/client";

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

/**
 * Sync format validation — runs before saving to avoid storing junk.
 */
export function validateCredentialFormat(
  provider: AiProvider,
  payload: string,
  metadata?: { projectId?: string; location?: string },
): ValidationResult {
  // Strip BOM (U+FEFF) + outer whitespace — common when users paste JSON
  // copied from Cloud Console which sometimes includes a UTF-8 BOM marker.
  const trimmed = payload.replace(/^\uFEFF/, "").trim();
  if (!trimmed) return { ok: false, error: "Schlüssel ist leer" };

  switch (provider) {
    case "GEMINI_API": {
      // Google gibt zwei Formate aus: die alten Standard-Keys "AIza…" (39 Zeichen) und seit 2026 die
      // neuen Auth-Keys "AQ.Ab…" aus AI Studio, die deutlich länger sind. Neu erstellte Schlüssel sind
      // Auth-Keys, und Standard-Keys lehnt Google ab September 2026 ab.
      // Deshalb hier bewusst KEINE Präfix- oder Längenprüfung: die Form der Schlüssel ändert sich,
      // die Wahrheit ist die Live-Prüfung in probeGeminiApi() gegen die Google-API.
      if (/\s/.test(trimmed)) {
        return { ok: false, error: "Der Schlüssel enthält Leerzeichen oder einen Zeilenumbruch. Bitte am Stück einfügen." };
      }
      if (trimmed.length < 20) {
        return { ok: false, error: "Der Schlüssel ist zu kurz. Bitte den vollständigen Schlüssel aus Google AI Studio kopieren." };
      }
      return { ok: true };
    }

    case "VERTEX_AI": {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        return { ok: false, error: "Service-Account-JSON ist kein gültiges JSON." };
      }
      if (parsed.type !== "service_account") {
        return { ok: false, error: 'JSON enthält kein "type": "service_account".' };
      }
      if (!parsed.private_key || !parsed.client_email) {
        return { ok: false, error: "Im JSON fehlen private_key oder client_email." };
      }
      if (!metadata?.projectId) {
        return { ok: false, error: "Bitte Google-Cloud-Projekt-ID angeben." };
      }
      return { ok: true };
    }

    case "NANOBANANA":
      if (trimmed.length < 20) {
        return { ok: false, error: "NanoBanana-Schlüssel scheint zu kurz." };
      }
      return { ok: true };

    case "OPENAI":
      if (!trimmed.startsWith("sk-") || trimmed.length < 30) {
        return { ok: false, error: 'OpenAI-Keys beginnen mit "sk-".' };
      }
      return { ok: true };

    case "ANTHROPIC":
      if (/\s/.test(trimmed)) {
        return { ok: false, error: "Der Schlüssel enthält Leerzeichen oder einen Zeilenumbruch. Bitte am Stück einfügen." };
      }
      if (!trimmed.startsWith("sk-ant-") || trimmed.length < 30) {
        return { ok: false, error: 'Anthropic-Keys beginnen mit "sk-ant-".' };
      }
      return { ok: true };

    case "KNIGHTVISION":
      if (/\s/.test(trimmed)) {
        return { ok: false, error: "Der Schlüssel enthält Leerzeichen oder einen Zeilenumbruch. Bitte am Stück einfügen." };
      }
      if (!trimmed.startsWith("kv_") || trimmed.length < 20) {
        return { ok: false, error: 'KnightVision-Partner-Keys beginnen mit "kv_".' };
      }
      return { ok: true };
  }
}

/**
 * Live probe — issues a real, low-cost API call to verify the key is accepted.
 * On success: returns ok=true. On failure: returns ok=false + error message
 * (sanitized — never echoes the key back).
 */
export async function probeCredential(
  provider: AiProvider,
  payload: string,
  metadata?: { projectId?: string; location?: string },
): Promise<ValidationResult> {
  try {
    switch (provider) {
      case "GEMINI_API":
        return await probeGeminiApi(payload);
      case "VERTEX_AI":
        return await probeVertex(payload, metadata);
      case "NANOBANANA":
        return await probeNanoBanana(payload);
      case "OPENAI":
        return await probeOpenAI(payload);
      case "ANTHROPIC":
        return await probeAnthropic(payload);
      case "KNIGHTVISION":
        return await probeKnightVision(payload);
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Unbekannter Fehler" };
  }
}

async function probeGeminiApi(apiKey: string): Promise<ValidationResult> {
  // Use the public list-models endpoint — cheapest possible auth check.
  // Pass the key as x-goog-api-key header to avoid leaking it into URL
  // logs (Vercel edge logs / proxies / Sentry URL capture).
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
    method: "GET",
    headers: { "x-goog-api-key": apiKey },
  });
  if (res.ok) return { ok: true };
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    return { ok: false, error: "Schlüssel wurde von Google abgelehnt (ungültig oder nicht aktiviert)." };
  }
  return { ok: false, error: `Google antwortet mit Status ${res.status}.` };
}

async function probeVertex(
  serviceAccountJson: string,
  metadata?: { projectId?: string; location?: string },
): Promise<ValidationResult> {
  if (!metadata?.projectId) return { ok: false, error: "Projekt-ID fehlt." };

  let parsed: { type?: string; private_key?: string; client_email?: string };
  try {
    parsed = JSON.parse(serviceAccountJson);
  } catch {
    return { ok: false, error: "JSON ist nicht parsebar." };
  }
  if (parsed.type !== "service_account" || !parsed.private_key || !parsed.client_email) {
    return { ok: false, error: "Service-Account-JSON ist unvollständig." };
  }

  // Mint an access token via JWT-bearer (RFC 7523) using node:crypto only.
  // Then call the Vertex AI list-models endpoint to verify the token is
  // accepted AND the project has Vertex AI enabled with sufficient
  // permissions.
  const { createSign } = await import("node:crypto");
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT" };
  const claim = {
    iss: parsed.client_email,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  };
  const b64url = (obj: object) =>
    Buffer.from(JSON.stringify(obj))
      .toString("base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  const signingInput = `${b64url(header)}.${b64url(claim)}`;
  let assertion: string;
  try {
    const signer = createSign("RSA-SHA256");
    signer.update(signingInput);
    const signature = signer
      .sign(parsed.private_key, "base64")
      .replace(/=/g, "")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
    assertion = `${signingInput}.${signature}`;
  } catch (err) {
    return {
      ok: false,
      error: `Privater Schlüssel ungültig: ${err instanceof Error ? err.message : "RSA-Signatur fehlgeschlagen"}.`,
    };
  }

  // Exchange JWT for access token
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!tokenRes.ok) {
    let msg = `Token-Mint fehlgeschlagen (HTTP ${tokenRes.status}).`;
    try {
      const errBody = (await tokenRes.json()) as { error_description?: string; error?: string };
      if (errBody.error_description || errBody.error) {
        msg = `Google OAuth: ${errBody.error_description || errBody.error}.`;
      }
    } catch { /* keep generic message */ }
    return { ok: false, error: msg };
  }
  const tokenData = (await tokenRes.json()) as { access_token?: string };
  if (!tokenData.access_token) {
    return { ok: false, error: "Google hat kein access_token zurückgegeben." };
  }

  // Verify Vertex AI is reachable + enabled in this project
  const location = metadata.location || "europe-west3";
  const vertexRes = await fetch(
    `https://${location}-aiplatform.googleapis.com/v1/projects/${encodeURIComponent(metadata.projectId)}/locations/${encodeURIComponent(location)}/publishers/google/models?pageSize=1`,
    { headers: { Authorization: `Bearer ${tokenData.access_token}` } },
  );
  if (vertexRes.ok) return { ok: true };
  if (vertexRes.status === 403) {
    return {
      ok: false,
      error:
        "Vertex AI lehnt den Schlüssel ab — vermutlich ist die Vertex AI API im Projekt nicht aktiviert oder der Service-Account hat nicht die Rolle 'Vertex AI User'.",
    };
  }
  if (vertexRes.status === 404) {
    return {
      ok: false,
      error: `Region '${location}' nicht gefunden — bitte gültige Region eintragen (z. B. europe-west3).`,
    };
  }
  return { ok: false, error: `Vertex AI antwortet mit Status ${vertexRes.status}.` };
}

async function probeNanoBanana(apiKey: string): Promise<ValidationResult> {
  // NanoBanana doesn't have a documented free auth-only endpoint. A failing
  // GET to their record-info endpoint with a fake taskId returns 401 on bad
  // key vs 400 on bad taskId — we accept both as "auth ok".
  const res = await fetch("https://api.nanobananaapi.ai/api/v1/nanobanana/record-info?taskId=health-check", {
    method: "GET",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: "Schlüssel wurde von NanoBanana abgelehnt." };
  }
  // 400 / 404 / 200 — auth went through
  return { ok: true };
}

async function probeOpenAI(apiKey: string): Promise<ValidationResult> {
  const res = await fetch("https://api.openai.com/v1/models", {
    method: "GET",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (res.ok) return { ok: true };
  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: "Schlüssel wurde von OpenAI abgelehnt." };
  }
  return { ok: false, error: `OpenAI antwortet mit Status ${res.status}.` };
}

async function probeAnthropic(apiKey: string): Promise<ValidationResult> {
  // List-models is the cheapest authenticated call. Key goes in the header,
  // never in the URL.
  const res = await fetch("https://api.anthropic.com/v1/models", {
    method: "GET",
    headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
  });
  if (res.ok) return { ok: true };
  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: "Schlüssel wurde von Anthropic abgelehnt." };
  }
  return { ok: false, error: `Anthropic antwortet mit Status ${res.status}.` };
}

async function probeKnightVision(apiKey: string): Promise<ValidationResult> {
  // /credits ist kostenlos und braucht nur den Partner-Schlüssel im Header.
  const res = await fetch("https://knightvision.tech/api/v1/partner/credits", {
    method: "GET",
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (res.ok) return { ok: true };
  if (res.status === 401 || res.status === 403) {
    return { ok: false, error: "Schlüssel wurde von KnightVision abgelehnt." };
  }
  return { ok: false, error: `KnightVision antwortet mit Status ${res.status}.` };
}
