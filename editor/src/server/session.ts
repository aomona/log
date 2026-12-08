import type { EditorUser } from "@/types/editor";

export const SESSION_COOKIE_NAME = "log_editor_session";
export const OAUTH_STATE_COOKIE_NAME = "log_editor_oauth_state";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days
const OAUTH_STATE_TTL_SECONDS = 60 * 10; // 10 minutes

export interface EditorSessionPayload {
  accessToken: string;
  user: EditorUser;
  issuedAt: number;
  expiresAt: number;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array<ArrayBuffer> {
  const padded = input.replaceAll("-", "+").replaceAll("_", "/");
  const mod = padded.length % 4;
  const normalized = mod === 0 ? padded : padded + "=".repeat(4 - mod);
  const binary = atob(normalized);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveAesKey(secret: string): Promise<CryptoKey> {
  const raw = new TextEncoder().encode(secret);
  const hash = await crypto.subtle.digest("SHA-256", raw);
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptSession(
  payload: Omit<EditorSessionPayload, "issuedAt" | "expiresAt">,
  secret: string,
  now = Date.now(),
): Promise<string> {
  if (!secret) {
    throw new Error("EDITOR_SESSION_SECRET is required to encrypt sessions.");
  }
  const fullPayload: EditorSessionPayload = {
    ...payload,
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  const key = await deriveAesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(fullPayload));
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext),
  );
  const combined = new Uint8Array(iv.length + encrypted.length);
  combined.set(iv, 0);
  combined.set(encrypted, iv.length);
  return bytesToBase64Url(combined);
}

export async function decryptSession(
  token: string,
  secret: string,
  now = Date.now(),
): Promise<EditorSessionPayload | null> {
  if (!token || !secret) return null;
  try {
    const combined = base64UrlToBytes(token);
    if (combined.length <= 12) return null;
    const iv = combined.subarray(0, 12);
    const ciphertext = combined.subarray(12);
    const key = await deriveAesKey(secret);
    const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as EditorSessionPayload;
    if (
      !parsed ||
      typeof parsed.accessToken !== "string" ||
      !parsed.user?.login ||
      typeof parsed.expiresAt !== "number" ||
      parsed.expiresAt <= now
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookieHeader(header: string | null | undefined): Map<string, string> {
  const cookies = new Map<string, string>();
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = part.slice(0, eqIndex).trim();
    const value = part.slice(eqIndex + 1).trim();
    if (!name) continue;
    try {
      cookies.set(name, decodeURIComponent(value));
    } catch {
      cookies.set(name, value);
    }
  }
  return cookies;
}

export function isSecureRequest(requestUrl: string): boolean {
  try {
    const parsed = new URL(requestUrl);
    return parsed.protocol === "https:";
  } catch {
    return true;
  }
}

export function buildCookieHeader(
  name: string,
  value: string,
  options: { maxAgeSeconds: number; secure: boolean },
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds))}`,
  ];
  if (options.secure) {
    parts.push("Secure");
  }
  return parts.join("; ");
}

export function buildSessionCookie(value: string, secure: boolean): string {
  return buildCookieHeader(SESSION_COOKIE_NAME, value, {
    maxAgeSeconds: Math.floor(SESSION_TTL_MS / 1000),
    secure,
  });
}

export function buildClearSessionCookie(secure: boolean): string {
  return buildCookieHeader(SESSION_COOKIE_NAME, "", {
    maxAgeSeconds: 0,
    secure,
  });
}

export function buildOAuthStateCookie(state: string, secure: boolean): string {
  return buildCookieHeader(OAUTH_STATE_COOKIE_NAME, state, {
    maxAgeSeconds: OAUTH_STATE_TTL_SECONDS,
    secure,
  });
}

export function buildClearOAuthStateCookie(secure: boolean): string {
  return buildCookieHeader(OAUTH_STATE_COOKIE_NAME, "", {
    maxAgeSeconds: 0,
    secure,
  });
}

export function generateRandomState(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(24)));
}

export function verifySameOriginRequest(
  request: Request,
  configuredOrigin: string,
): { ok: true } | { ok: false; reason: string } {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return { ok: true };
  }
  const requestOrigin = new URL(request.url).origin;
  const allowed = new Set([requestOrigin, configuredOrigin.replace(/\/+$/, "")]);
  if (!allowed.has(originHeader)) {
    return { ok: false, reason: "Cross-origin mutation request blocked." };
  }
  return { ok: true };
}
