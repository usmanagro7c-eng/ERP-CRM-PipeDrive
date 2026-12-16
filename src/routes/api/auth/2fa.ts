import { createFileRoute } from "@tanstack/react-router";

import { ensureCloudflareEnv } from "@/lib/cloudflare-bindings";
import { clientIp, loginAttemptKey, resolveLoginRateLimiter } from "@/lib/login-rate-limit";
import { erpnextBaseUrl, getSession, isSystemUserRoles, jsonResponse } from "@/lib/server-auth";
import { isSameOrigin } from "@/lib/session";

type SystemSettings2FA = {
  enable_two_factor_auth?: number;
  two_factor_method?: string;
  otp_issuer_name?: string;
  bypass_2fa_for_retricted_ip_users?: number;
};

async function erpFetch(sessionSid: string, path: string, init?: RequestInit) {
  const base = erpnextBaseUrl();
  return fetch(`${base}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      Cookie: `sid=${sessionSid}`,
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
}

async function get2FAStatus(request: Request): Promise<Response> {
  await ensureCloudflareEnv();
  const session = await getSession(request);
  if (!session) return jsonResponse({ error: "Not authenticated" }, 401);
  if (!session.erpSid) {
    return jsonResponse({
      supported: true,
      configured: false,
      reason: "No ERP session available. Please sign in again.",
    });
  }

  let system: SystemSettings2FA | null = null;
  let systemReadable = false;
  try {
    const res = await erpFetch(
      session.erpSid,
      "/api/resource/System%20Settings/System%20Settings?fields=" +
        encodeURIComponent(
          JSON.stringify([
            "enable_two_factor_auth",
            "two_factor_method",
            "otp_issuer_name",
            "bypass_2fa_for_retricted_ip_users",
          ]),
        ),
    );
    if (res.ok) {
      const data = (await res.json()) as { data?: SystemSettings2FA };
      system = data.data ?? null;
      systemReadable = true;
    }
  } catch {
    // ignore
  }

  // Check if user's roles indicate admin capability; also useful for UI.
  const isSystemUser = Boolean(session.isSystemUser) || isSystemUserRoles(session.roles ?? []);

  return jsonResponse({
    supported: true,
    user: session.u,
    isSystemUser,
    systemReadable,
    system: system
      ? {
          enabled: Boolean(system.enable_two_factor_auth),
          method: system.two_factor_method || "OTP App",
          otpIssuer: system.otp_issuer_name || "Frappe Framework",
          bypassRestrictedIp: Boolean(system.bypass_2fa_for_retricted_ip_users),
        }
      : null,
  });
}

async function post2FAAction(request: Request): Promise<Response> {
  await ensureCloudflareEnv();
  if (!isSameOrigin(request)) return jsonResponse({ error: "Cross-site request blocked" }, 403);
  if (!request.headers.get("content-type")?.includes("application/json"))
    return jsonResponse({ error: "Content-Type must be application/json" }, 415);
  const session = await getSession(request);
  if (!session) return jsonResponse({ error: "Not authenticated" }, 401);
  if (!session.erpSid)
    return jsonResponse({ error: "ERP session missing. Please sign in again." }, 401);

  const limiter = resolveLoginRateLimiter();
  const attemptKey = loginAttemptKey(clientIp(request), `2fa-reset:${session.u}`);
  const before = await limiter.check(attemptKey);
  if (before.blocked) {
    return jsonResponse({ error: "Too many OTP reset requests. Try again later." }, 429, {
      "Retry-After": String(before.retryAfterSeconds),
    });
  }

  let body: { action?: unknown; user?: unknown } = {};
  try {
    body = (await request.json()) as { action?: unknown; user?: unknown };
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400);
  }

  const action = typeof body.action === "string" ? body.action : "";
  if (action !== "reset_otp_secret") {
    return jsonResponse({ error: "Unsupported action" }, 400);
  }

  const targetUser =
    typeof body.user === "string" && body.user.trim() ? body.user.trim() : session.u;

  // Only allow self-reset unless system user (Frappe also enforces this).
  const isSystemUser = Boolean(session.isSystemUser) || isSystemUserRoles(session.roles ?? []);
  if (targetUser !== session.u && !isSystemUser) {
    return jsonResponse({ error: "Not permitted" }, 403);
  }

  try {
    const res = await erpFetch(session.erpSid, "/api/method/frappe.twofactor.reset_otp_secret", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user: targetUser }),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      void data;
      const after = await limiter.recordFailure(attemptKey);
      if (after.blocked) {
        return jsonResponse({ error: "Too many OTP reset requests. Try again later." }, 429, {
          "Retry-After": String(after.retryAfterSeconds),
        });
      }
      return jsonResponse(
        { error: "Could not reset the OTP secret. Please try again." },
        res.status >= 500 ? 502 : res.status,
      );
    }
    await limiter.reset(attemptKey);

    return jsonResponse({
      ok: true,
      message: "OTP secret reset. Re-registration will be required on next login.",
    });
  } catch {
    return jsonResponse({ error: "Failed to reset OTP secret" }, 502);
  }
}

export const Route = createFileRoute("/api/auth/2fa")({
  server: {
    handlers: {
      GET: ({ request }) => get2FAStatus(request),
      POST: ({ request }) => post2FAAction(request),
    },
  },
});
