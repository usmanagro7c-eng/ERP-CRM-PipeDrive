/**
 * Encrypted + signed cookie session (AES-GCM + HMAC-SHA256 via Web Crypto, runs on Node and
 * Cloudflare Workers). The cookie carries the signed-in user's identity and backend session ids
 * so proxy requests can run with that user's Frappe permissions. It is HttpOnly and encrypted,
 * so browser scripts cannot read it and tampering is rejected.
 */

import { getCloudflareBinding } from "@/lib/cloudflare-bindings";

export const SESSION_COOKIE = "agrocrm_session";
export const HOST_SESSION_COOKIE = "__Host-agrocrm_session";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

export const PENDING_2FA_COOKIE = "agrocrm_2fa_pending";
export const PENDING_2FA_TTL_SECONDS = 5 * 60;

export interface SessionPayload {
  /** Random id used to revoke this specific login session. */
  jti?: string;
  /** Issued-at unix seconds. */
  iat?: number;
  /** Canonical Frappe user id (usually the email). */
  u: string;
  /** Display name. */
  n: string;
  /** User roles assigned in Frappe / ERP Backend */
  roles?: string[];
  /** True when user has System Manager, System User, or Administrator role */
  isSystemUser?: boolean;
  /** True when user is strictly a system user with no sales access */
  isDedicatedSystem?: boolean;
  /** ERP backend session id (sid) for user-scoped requests. */
  erpSid?: string;
  /** CRM backend session id (sid) for user-scoped requests. */
  crmSid?: string;
  /** Expiry, unix seconds. */
  exp: number;
}

export interface Pending2FAPayload {
  /** Frappe 2FA temporary id (server-side cached by ERP). */
  tmpId: string;
  /** Username/email entered by user (for UX only). */
  usr: string;
  /** Optional CRM sid captured during password step (best-effort). */
  crmSid?: string;
  /** Optional CRM 2FA tmp_id if CRM also requires OTP. */
  crmTmpId?: string;
  /** Expiry, unix seconds. */
  exp: number;
}

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded =
      text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string, usage: "sign" | "verify"): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

async function importAesKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`agrocrm.session:${secret}`));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function signSession(payload: SessionPayload, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await importAesKey(secret);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      aesKey,
      encoder.encode(JSON.stringify(payload)),
    ),
  );
  const body = `${toBase64Url(iv)}.${toBase64Url(encrypted)}`;
  const hmacKey = await importHmacKey(secret, "sign");
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(body)));
  return `${body}.${toBase64Url(signature)}`;
}

async function signEncryptedJson(
  payload: unknown,
  secret: string,
  purpose: string,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await importAesKey(`${purpose}:${secret}`);
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      aesKey,
      encoder.encode(JSON.stringify(payload)),
    ),
  );
  const body = `${toBase64Url(iv)}.${toBase64Url(encrypted)}`;
  const hmacKey = await importHmacKey(`${purpose}:${secret}`, "sign");
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(body)));
  return `${body}.${toBase64Url(signature)}`;
}

async function verifyEncryptedJson(
  token: string | undefined | null,
  secret: string,
  purpose: string,
): Promise<unknown | null> {
  if (!token) return null;
  const [ivPart, encryptedPart, signature, extra] = token.split(".");
  if (!ivPart || !encryptedPart || !signature || extra !== undefined) return null;

  const signatureBytes = fromBase64Url(signature);
  const iv = fromBase64Url(ivPart);
  const encrypted = fromBase64Url(encryptedPart);
  if (!signatureBytes || !iv || !encrypted) return null;

  const body = `${ivPart}.${encryptedPart}`;
  const hmacKey = await importHmacKey(`${purpose}:${secret}`, "verify");
  const valid = await crypto.subtle.verify("HMAC", hmacKey, signatureBytes, encoder.encode(body));
  if (!valid) return null;

  try {
    const aesKey = await importAesKey(`${purpose}:${secret}`);
    const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, encrypted);
    return JSON.parse(new TextDecoder().decode(decrypted)) as unknown;
  } catch {
    return null;
  }
}

export async function verifySession(
  token: string | undefined | null,
  secret: string,
  now: number = Math.floor(Date.now() / 1000),
): Promise<SessionPayload | null> {
  if (!token) return null;
  const [ivPart, encryptedPart, signature, extra] = token.split(".");
  if (!ivPart || !encryptedPart || !signature || extra !== undefined) return null;

  const signatureBytes = fromBase64Url(signature);
  const iv = fromBase64Url(ivPart);
  const encrypted = fromBase64Url(encryptedPart);
  if (!signatureBytes || !iv || !encrypted) return null;

  const body = `${ivPart}.${encryptedPart}`;
  const hmacKey = await importHmacKey(secret, "verify");
  const valid = await crypto.subtle.verify("HMAC", hmacKey, signatureBytes, encoder.encode(body));
  if (!valid) return null;

  try {
    const aesKey = await importAesKey(secret);
    const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, aesKey, encrypted);
    const payload = JSON.parse(new TextDecoder().decode(decrypted)) as Partial<SessionPayload>;
    if (typeof payload.u !== "string" || typeof payload.exp !== "number" || payload.exp <= now) {
      return null;
    }
    return {
      ...(typeof payload.jti === "string" && payload.jti ? { jti: payload.jti } : {}),
      ...(typeof payload.iat === "number" ? { iat: payload.iat } : {}),
      u: payload.u,
      n: typeof payload.n === "string" ? payload.n : payload.u,
      ...(Array.isArray(payload.roles) ? { roles: payload.roles.map(String) } : {}),
      ...(payload.isSystemUser !== undefined
        ? { isSystemUser: Boolean(payload.isSystemUser) }
        : {}),
      ...(payload.isDedicatedSystem !== undefined
        ? { isDedicatedSystem: Boolean(payload.isDedicatedSystem) }
        : {}),
      ...(typeof payload.erpSid === "string" && payload.erpSid ? { erpSid: payload.erpSid } : {}),
      ...(typeof payload.crmSid === "string" && payload.crmSid ? { crmSid: payload.crmSid } : {}),
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

export interface SessionKvLike {
  get(key: string, type?: "text"): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

const memoryActiveSessions = new Set<string>();

export function createSessionId(): string {
  return crypto.randomUUID();
}

export async function registerSession(payload: SessionPayload): Promise<void> {
  if (payload.jti) memoryActiveSessions.add(payload.jti);
}

export async function isSessionActive(payload: SessionPayload): Promise<boolean> {
  if (!payload.jti) return true;
  const kv = getCloudflareBinding<SessionKvLike>("SESSION_KV");
  if (!kv) return true;
  return (await kv.get(`revoked-session:${payload.jti}`, "text")) === null;
}

export async function revokeSession(jti: string): Promise<void> {
  memoryActiveSessions.delete(jti);
  const kv = getCloudflareBinding<SessionKvLike>("SESSION_KV");
  if (kv) {
    await kv.put(`revoked-session:${jti}`, "1", { expirationTtl: SESSION_TTL_SECONDS });
  }
}

export async function signPending2FA(payload: Pending2FAPayload, secret: string): Promise<string> {
  return signEncryptedJson(payload, secret, "agrocrm.pending-2fa");
}

export async function verifyPending2FA(
  token: string | undefined | null,
  secret: string,
  now: number = Math.floor(Date.now() / 1000),
): Promise<Pending2FAPayload | null> {
  const payload = (await verifyEncryptedJson(
    token,
    secret,
    "agrocrm.pending-2fa",
  )) as Partial<Pending2FAPayload> | null;
  if (!payload) return null;
  if (typeof payload.tmpId !== "string" || !payload.tmpId) return null;
  if (typeof payload.usr !== "string" || !payload.usr) return null;
  if (typeof payload.exp !== "number" || payload.exp <= now) return null;
  return {
    tmpId: payload.tmpId,
    usr: payload.usr,
    ...(typeof payload.crmSid === "string" && payload.crmSid ? { crmSid: payload.crmSid } : {}),
    ...(typeof payload.crmTmpId === "string" && payload.crmTmpId
      ? { crmTmpId: payload.crmTmpId }
      : {}),
    exp: payload.exp,
  };
}

export function parseCookies(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    const name = part.slice(0, index).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(part.slice(index + 1).trim());
    } catch {
      cookies[name] = part.slice(index + 1).trim();
    }
  }
  return cookies;
}

export function buildSessionCookie(
  value: string,
  opts: { maxAge: number; secure: boolean },
): string {
  const name = SESSION_COOKIE;
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${opts.maxAge}`,
  ];
  if (opts.secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function clearSessionCookie(secure: boolean): string {
  return buildSessionCookie("", { maxAge: 0, secure });
}

export function buildPending2FACookie(
  value: string,
  opts: { maxAge: number; secure: boolean },
): string {
  const attrs = [
    `${PENDING_2FA_COOKIE}=${encodeURIComponent(value)}`,
    "Path=/api/auth/login",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${opts.maxAge}`,
  ];
  if (opts.secure) attrs.push("Secure");
  return attrs.join("; ");
}

export function clearPending2FACookie(secure: boolean): string {
  return buildPending2FACookie("", { maxAge: 0, secure });
}

/**
 * Cross-site request check for state-changing requests: if the browser sent an Origin
 * header it must match the host we are served from. (SameSite=Lax already blocks most
 * cross-site cookie use; this is a second layer.)
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const forwarded = request.headers.get("x-forwarded-host");
    const host = forwarded ?? request.headers.get("host") ?? new URL(request.url).host;
    return originHost === host || originHost === new URL(request.url).host;
  } catch {
    return false;
  }
}

/**
 * Whether the request reached us over HTTPS. Plain HTTP is only accepted for
 * local development, so the session cookie is always marked `Secure` in
 * production (even when a proxy forgets to send `x-forwarded-proto`).
 */
export function isSecureRequest(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0]?.trim() === "https";
  const url = new URL(request.url);
  if (url.protocol === "https:") return true;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  return !isLocalHost(host);
}

function isLocalHost(host: string): boolean {
  const name = host.split(":")[0]?.toLowerCase() ?? "";
  return name === "localhost" || name === "127.0.0.1" || name === "[::1]" || name === "0.0.0.0";
}
