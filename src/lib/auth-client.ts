import { queryOptions } from "@tanstack/react-query";

export interface SessionUser {
  user: string;
  name: string;
  roles?: string[];
  isSystemUser?: boolean;
  isDedicatedSystem?: boolean;
}

export interface Login2FAChallenge {
  requires2fa: true;
  tmp_id: string;
  verification: {
    method: string;
    prompt?: string;
    setup?: boolean;
    token_delivery?: boolean;
    qrcode?: string;
  };
}

export type LoginResult = ({ ok: true } & SessionUser) | ({ ok: false } & Login2FAChallenge);

export class AuthError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "AuthError";
  }
}

export const SESSION_QUERY_KEY = ["session"] as const;

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    return ((await response.json()) as Record<string, unknown>) ?? {};
  } catch {
    return {};
  }
}

export async function fetchSession(): Promise<SessionUser | null> {
  const response = await fetch("/api/auth/me", { credentials: "same-origin" });
  if (response.status === 401) return null;
  if (!response.ok) throw new AuthError(response.status, "Could not check your session");
  const data = await readJson(response);
  return {
    user: String(data["user"] ?? ""),
    name: String(data["name"] ?? data["user"] ?? ""),
    roles: Array.isArray(data["roles"]) ? (data["roles"] as string[]) : [],
    isSystemUser: Boolean(data["isSystemUser"]),
    isDedicatedSystem: Boolean(data["isDedicatedSystem"]),
  };
}

export const sessionQueryOptions = () =>
  queryOptions({
    queryKey: SESSION_QUERY_KEY,
    queryFn: fetchSession,
    staleTime: 60_000,
    retry: false,
  });

function toSessionUser(data: Record<string, unknown>, fallbackUser: string): SessionUser {
  return {
    user: String(data["user"] ?? fallbackUser),
    name: String(data["name"] ?? fallbackUser),
    roles: Array.isArray(data["roles"]) ? (data["roles"] as string[]) : [],
    isSystemUser: Boolean(data["isSystemUser"]),
    isDedicatedSystem: Boolean(data["isDedicatedSystem"]),
  };
}

export async function login(usr: string, pwd: string): Promise<LoginResult> {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ usr, pwd }),
  });
  const data = await readJson(response);
  if (!response.ok) {
    throw new AuthError(
      response.status,
      String(data["error"] ?? `Sign in failed (${response.status})`),
    );
  }

  if (data["requires2fa"] === true && typeof data["tmp_id"] === "string") {
    const v = (data["verification"] ?? {}) as Record<string, unknown>;
    return {
      ok: false,
      requires2fa: true,
      tmp_id: String(data["tmp_id"]),
      verification: {
        method: typeof v["method"] === "string" ? v["method"] : "OTP App",
        ...(typeof v["prompt"] === "string" ? { prompt: v["prompt"] } : {}),
        ...(typeof v["setup"] === "boolean" ? { setup: v["setup"] } : {}),
        ...(typeof v["token_delivery"] === "boolean"
          ? { token_delivery: v["token_delivery"] }
          : {}),
        ...(typeof v["qrcode"] === "string" && v["qrcode"].startsWith("data:image/")
          ? { qrcode: v["qrcode"] }
          : {}),
      },
    };
  }

  return { ok: true, ...toSessionUser(data, usr) };
}

export async function verifyLoginOtp(otp: string, tmpId: string): Promise<SessionUser> {
  const response = await fetch("/api/auth/login", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ otp, tmp_id: tmpId }),
  });
  const data = await readJson(response);
  if (!response.ok) {
    throw new AuthError(
      response.status,
      String(data["error"] ?? `Verification failed (${response.status})`),
    );
  }
  return toSessionUser(data, "");
}

export async function logout(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
}
