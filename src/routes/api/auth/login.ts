import { createFileRoute } from "@tanstack/react-router";

import { ensureCloudflareEnv } from "@/lib/cloudflare-bindings";
import { clientIp, loginAttemptKey, resolveLoginRateLimiter } from "@/lib/login-rate-limit";
import {
  erpnextBaseUrl,
  frappeBaseUrl,
  isDedicatedSystemUser,
  isSystemUserRoles,
  isUserAllowed,
  jsonResponse,
  sessionSecret,
} from "@/lib/server-auth";
import {
  PENDING_2FA_COOKIE,
  PENDING_2FA_TTL_SECONDS,
  SESSION_TTL_SECONDS,
  buildPending2FACookie,
  buildSessionCookie,
  clearPending2FACookie,
  isSameOrigin,
  isSecureRequest,
  parseCookies,
  signPending2FA,
  signSession,
  verifyPending2FA,
} from "@/lib/session";

/**
 * Sign in with an ERP Backend username + password. Credentials are verified only against
 * the ERP Backend site (dev06); we keep a signed, HttpOnly session cookie carrying the user's
 * id, display name, roles, and system-user flags.
 *
 * If ERP has 2FA enabled, the password step returns a 2FA challenge and the client must
 * complete login by posting { otp, tmp_id } to the same endpoint.
 *
 * Failed attempts are rate limited per IP + username (see lib/login-rate-limit.ts).
 */
async function login(request: Request): Promise<Response> {
  const secret = sessionSecret();
  if (!secret) {
    return jsonResponse(
      { error: "Server is not configured: set SESSION_SECRET (32+ characters)." },
      503,
    );
  }
  if (!isSameOrigin(request)) return jsonResponse({ error: "Cross-site request blocked" }, 403);

  let usr = "";
  let pwd = "";
  let otp = "";
  let tmpId = "";
  try {
    const body = (await request.json()) as {
      usr?: unknown;
      pwd?: unknown;
      otp?: unknown;
      tmp_id?: unknown;
    };
    usr = typeof body.usr === "string" ? body.usr.trim() : "";
    pwd = typeof body.pwd === "string" ? body.pwd : "";
    otp = typeof body.otp === "string" ? body.otp.trim() : "";
    tmpId = typeof body.tmp_id === "string" ? body.tmp_id.trim() : "";
  } catch {
    return jsonResponse({ error: "Invalid request" }, 400);
  }

  const isOtpStep = Boolean(otp || tmpId);
  if (isOtpStep) {
    if (
      !otp ||
      !tmpId ||
      otp.length > 20 ||
      tmpId.length > 120 ||
      !/^[A-Za-z0-9._:-]+$/.test(tmpId)
    ) {
      return jsonResponse({ error: "Enter a valid verification code" }, 400);
    }
  } else {
    if (!usr || !pwd || usr.length > 140 || pwd.length > 200) {
      return jsonResponse({ error: "Enter your username and password" }, 400);
    }
  }

  await ensureCloudflareEnv();
  const limiter = resolveLoginRateLimiter();
  const attemptKey = isOtpStep
    ? loginAttemptKey(clientIp(request), `otp:${tmpId}`)
    : loginAttemptKey(clientIp(request), usr);
  const before = await limiter.check(attemptKey);
  if (before.blocked) {
    return jsonResponse(
      { error: `Too many failed sign-in attempts. Try again in ${before.retryAfterSeconds}s.` },
      429,
      { "Retry-After": String(before.retryAfterSeconds) },
    );
  }

  const effectiveBase = erpnextBaseUrl();
  if (!effectiveBase) {
    return jsonResponse(
      { error: "Server is not configured: set ERPNEXT_BASE_URL for ERP backend login." },
      503,
    );
  }

  const pendingCookie = parseCookies(request.headers.get("cookie"))[PENDING_2FA_COOKIE];
  const pending2fa = isOtpStep ? await verifyPending2FA(pendingCookie, secret) : null;
  if (isOtpStep && (!pending2fa || pending2fa.tmpId !== tmpId)) {
    return jsonResponse({ error: "2FA session expired or invalid. Please sign in again." }, 401, {
      "Set-Cookie": clearPending2FACookie(isSecureRequest(request)),
    });
  }

  let loginResponse: Response;
  try {
    loginResponse = await fetch(`${effectiveBase}/api/method/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(isOtpStep ? { otp, tmp_id: tmpId } : { usr, pwd }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    loginResponse = new Response(null, { status: 502 });
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await loginResponse.clone().json()) as Record<string, unknown>;
  } catch {
    // non-json response
  }

  if (loginResponse.status === 401 || loginResponse.status === 403) {
    const after = await limiter.recordFailure(attemptKey);
    if (after.blocked) {
      return jsonResponse(
        {
          error: `Too many failed sign-in attempts. Try again in ${after.retryAfterSeconds}s.`,
        },
        429,
        { "Retry-After": String(after.retryAfterSeconds) },
      );
    }
    const msg = isOtpStep ? "Invalid verification code" : "Invalid username or password";
    return jsonResponse({ error: msg }, 401);
  }
  if (!loginResponse.ok) {
    if (loginResponse.status === 523) {
      return jsonResponse(
        {
          error:
            "Backend ERP/CRM server is currently unreachable (Cloudflare 523). Please check if your backend server is online.",
        },
        502,
      );
    }
    return jsonResponse({ error: `Login failed (${loginResponse.status})` }, 502);
  }

  // Frappe 2FA: password accepted but OTP required. Do not mint a session yet.
  const verification = payload["verification"];
  const responseTmpId = typeof payload["tmp_id"] === "string" ? payload["tmp_id"] : "";
  const is2FAChallenge =
    !isOtpStep &&
    Boolean(responseTmpId) &&
    verification &&
    typeof verification === "object" &&
    payload["message"] !== "Logged In";

  if (is2FAChallenge) {
    const v = verification as Record<string, unknown>;
    const method = typeof v["method"] === "string" ? v["method"] : "OTP App";
    const prompt = typeof v["prompt"] === "string" ? v["prompt"] : undefined;
    const setup = typeof v["setup"] === "boolean" ? v["setup"] : undefined;
    const tokenDelivery =
      typeof v["token_delivery"] === "boolean" ? v["token_delivery"] : undefined;
    const qrcode =
      typeof v["qrcode"] === "string" && v["qrcode"].startsWith("data:image/")
        ? v["qrcode"]
        : undefined;

    // Best-effort CRM sid capture while we still have the password.
    // If CRM also has 2FA enabled, capture its tmp_id so we can verify the same OTP later.
    let crmSid: string | undefined;
    let crmTmpId: string | undefined;
    const crmBase = frappeBaseUrl();
    if (crmBase) {
      try {
        const crmLogin = await fetch(`${crmBase}/api/method/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ usr, pwd }),
          signal: AbortSignal.timeout(15_000),
        });
        const crmCookie = crmLogin.headers.get("set-cookie") ?? "";
        const sid = /(?:^|[,\s])sid=([^;,\s]+)/.exec(crmCookie)?.[1];
        if (sid && sid !== "Guest") {
          crmSid = sid;
        } else if (crmLogin.ok) {
          const crmPayload = (await crmLogin.clone().json().catch(() => ({}))) as Record<string, unknown>;
          const crmVerification = crmPayload["verification"];
          const crmRespTmpId = typeof crmPayload["tmp_id"] === "string" ? crmPayload["tmp_id"] : "";
          if (crmRespTmpId && crmVerification && typeof crmVerification === "object" && crmPayload["message"] !== "Logged In") {
            crmTmpId = crmRespTmpId;
          }
        }
      } catch {
        // ignore - CRM sid is best-effort
      }
    }

    const pendingToken = await signPending2FA(
      {
        tmpId: responseTmpId,
        usr,
        ...(pwd ? { pwd } : {}),
        ...(crmSid ? { crmSid } : {}),
        ...(crmTmpId ? { crmTmpId } : {}),
        exp: Math.floor(Date.now() / 1000) + PENDING_2FA_TTL_SECONDS,
      },
      secret,
    );

    return jsonResponse(
      {
        requires2fa: true,
        tmp_id: responseTmpId,
        verification: {
          method,
          ...(prompt ? { prompt } : {}),
          ...(setup !== undefined ? { setup } : {}),
          ...(tokenDelivery !== undefined ? { token_delivery: tokenDelivery } : {}),
          ...(qrcode ? { qrcode } : {}),
        },
      },
      200,
      {
        "Set-Cookie": buildPending2FACookie(pendingToken, {
          maxAge: PENDING_2FA_TTL_SECONDS,
          secure: isSecureRequest(request),
        }),
      },
    );
  }

  let fullName = isOtpStep ? pending2fa?.usr || usr || "User" : usr;
  if (typeof payload["full_name"] === "string" && payload["full_name"]) {
    fullName = payload["full_name"];
  }

  // Resolve canonical user id & roles using ERP session cookie (auth authority).
  let userId = isOtpStep ? pending2fa?.usr || usr || "" : usr;
  let roles: string[] = [];
  const erpSetCookie = loginResponse.headers.get("set-cookie") ?? "";
  const erpSid = /(?:^|[,\s])sid=([^;,\s]+)/.exec(erpSetCookie)?.[1];
  if (erpSid && erpSid !== "Guest") {
    try {
      const who = await fetch(`${effectiveBase}/api/method/frappe.auth.get_logged_user`, {
        headers: { Cookie: `sid=${erpSid}`, Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });
      if (who.ok) {
        const data = (await who.json()) as { message?: unknown };
        if (typeof data.message === "string" && data.message) userId = data.message;
      }
    } catch {
      // fall back to typed username
    }

    try {
      // Fetch user document to get assigned roles
      const userRes = await fetch(
        `${effectiveBase}/api/resource/User/${encodeURIComponent(userId)}`,
        {
          headers: { Cookie: `sid=${erpSid}`, Accept: "application/json" },
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (userRes.ok) {
        const userData = (await userRes.json()) as {
          data?: { roles?: Array<{ role?: string } | string> };
        };
        const rawRoles = userData.data?.roles;
        if (Array.isArray(rawRoles)) {
          roles = rawRoles.map((r) => (typeof r === "string" ? r : (r.role ?? ""))).filter(Boolean);
        }
      } else {
        // Fallback: try desk form load getdoc
        const docRes = await fetch(
          `${effectiveBase}/api/method/frappe.desk.form.load.getdoc?doctype=User&name=${encodeURIComponent(userId)}`,
          {
            headers: { Cookie: `sid=${erpSid}`, Accept: "application/json" },
            signal: AbortSignal.timeout(10_000),
          },
        );
        if (docRes.ok) {
          const docData = (await docRes.json()) as {
            docs?: Array<{ roles?: Array<{ role?: string } | string> }>;
          };
          const rawRoles = docData.docs?.[0]?.roles;
          if (Array.isArray(rawRoles)) {
            roles = rawRoles
              .map((r) => (typeof r === "string" ? r : (r.role ?? "")))
              .filter(Boolean);
          }
        }
      }
    } catch {
      // proceed with fallback or empty roles
    }

    if (userId.toLowerCase() === "administrator" && !roles.includes("Administrator")) {
      roles.push("Administrator");
    }
  }

  // If OTP was verified but ERP did not return a usable sid, do not mint a local session.
  if (!erpSid || erpSid === "Guest") {
    return jsonResponse(
      {
        error: isOtpStep
          ? "Verification succeeded but session could not be established. Please sign in again."
          : "Login failed: ERP session was not established.",
      },
      502,
      { "Set-Cookie": clearPending2FACookie(isSecureRequest(request)) },
    );
  }

  // Best-effort CRM session for user-scoped CRM permissions. ERP remains the login authority.
  let crmSid: string | undefined = pending2fa?.crmSid;
  if (!crmSid) {
    const crmBase = frappeBaseUrl();
    if (crmBase) {
      try {
        if (!isOtpStep) {
          const crmLogin = await fetch(`${crmBase}/api/method/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ usr, pwd }),
            signal: AbortSignal.timeout(15_000),
          });
          if (crmLogin.ok) {
            const crmCookie = crmLogin.headers.get("set-cookie") ?? "";
            const sid = /(?:^|[,\s])sid=([^;,\s]+)/.exec(crmCookie)?.[1];
            if (sid && sid !== "Guest") crmSid = sid;
          }
        } else if (pending2fa?.pwd) {
          // Password step captured no CRM sid (CRM may require 2FA too). Reuse pending creds.
          const crmLogin = await fetch(`${crmBase}/api/method/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({ usr: pending2fa.usr, pwd: pending2fa.pwd }),
            signal: AbortSignal.timeout(15_000),
          });
          const crmCookie = crmLogin.headers.get("set-cookie") ?? "";
          let sid = /(?:^|[,\s])sid=([^;,\s]+)/.exec(crmCookie)?.[1];
          if (sid && sid !== "Guest") {
            crmSid = sid;
          } else if (crmLogin.ok) {
            const crmPayload = (await crmLogin.clone().json().catch(() => ({}))) as Record<string, unknown>;
            const crmTmp = pending2fa.crmTmpId || (typeof crmPayload["tmp_id"] === "string" ? crmPayload["tmp_id"] : "");
            const crmNeeds2FA = Boolean(crmTmp) && crmPayload["message"] !== "Logged In";
            if (crmNeeds2FA && crmTmp) {
              // Try same OTP against CRM 2FA.
              const crmOtpRes = await fetch(`${crmBase}/api/method/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ otp, tmp_id: crmTmp }),
                signal: AbortSignal.timeout(15_000),
              });
              if (crmOtpRes.ok) {
                const otpCookie = crmOtpRes.headers.get("set-cookie") ?? "";
                sid = /(?:^|[,\s])sid=([^;,\s]+)/.exec(otpCookie)?.[1];
                if (sid && sid !== "Guest") crmSid = sid;
              }
            }
          }
        }
      } catch {
        // CRM session unavailable; CRM requests will be denied with a clear error.
      }
    }
  }

  if (!isUserAllowed(userId, usr || userId)) {
    return jsonResponse({ error: "This account is not allowed to use this app" }, 403, {
      "Set-Cookie": clearPending2FACookie(isSecureRequest(request)),
    });
  }

  await limiter.reset(attemptKey);

  const isSystemUser = isSystemUserRoles(roles);
  const isDedicatedSystem = isDedicatedSystemUser(roles);

  const token = await signSession(
    {
      u: userId,
      n: fullName,
      roles,
      isSystemUser,
      isDedicatedSystem,
      ...(erpSid && erpSid !== "Guest" ? { erpSid } : {}),
      ...(crmSid ? { crmSid } : {}),
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    },
    secret,
  );
  const response = jsonResponse(
    { user: userId, name: fullName, roles, isSystemUser, isDedicatedSystem },
    200,
  );
  // Set only session cookie here. Multiple Set-Cookie headers can be dropped by the dev SSR layer.
  response.headers.append(
    "Set-Cookie",
    buildSessionCookie(token, {
      maxAge: SESSION_TTL_SECONDS,
      secure: isSecureRequest(request),
    }),
  );
  return response;
}

export const Route = createFileRoute("/api/auth/login")({
  server: { handlers: { POST: ({ request }) => login(request) } },
});
