import { createFileRoute } from "@tanstack/react-router";

import { erpnextBaseUrl, frappeBaseUrl, getSession, jsonResponse } from "@/lib/server-auth";
import { clearSessionCookie, isSameOrigin, isSecureRequest, revokeSession } from "@/lib/session";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOrigin(request))
          return jsonResponse({ error: "Cross-site request blocked" }, 403);
        const session = await getSession(request);
        if (session?.jti) await revokeSession(session.jti);

        const logoutCalls: Array<Promise<Response>> = [];
        if (session?.erpSid) {
          logoutCalls.push(
            fetch(`${erpnextBaseUrl()}/api/method/logout`, {
              method: "POST",
              headers: { Cookie: `sid=${session.erpSid}`, Accept: "application/json" },
              signal: AbortSignal.timeout(5000),
            }).catch(() => new Response(null, { status: 502 })),
          );
        }
        if (session?.crmSid) {
          logoutCalls.push(
            fetch(`${frappeBaseUrl()}/api/method/logout`, {
              method: "POST",
              headers: { Cookie: `sid=${session.crmSid}`, Accept: "application/json" },
              signal: AbortSignal.timeout(5000),
            }).catch(() => new Response(null, { status: 502 })),
          );
        }
        if (logoutCalls.length) await Promise.allSettled(logoutCalls);
        return jsonResponse({ ok: true }, 200, {
          "Set-Cookie": clearSessionCookie(isSecureRequest(request)),
        });
      },
    },
  },
});
