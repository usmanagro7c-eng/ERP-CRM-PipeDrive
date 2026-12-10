import { createFileRoute } from "@tanstack/react-router";

import { hasUnsafeSegments } from "@/lib/frappe-proxy";
import { erpnextBaseUrl, frappeBaseUrl, getSession, jsonResponse } from "@/lib/server-auth";

/**
 * Serves public files stored on Frappe/ERP backends through the app origin so
 * relative `/files/...` URLs resolve correctly. Uses the logged-in user's
 * backend session so file access follows Frappe permissions.
 */
export const Route = createFileRoute("/files/$")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await getSession(request);
        if (!session) {
          return jsonResponse({ error: "Unauthorized" }, 401);
        }

        const url = new URL(request.url);
        const splat = url.pathname.replace(/^\/files\//, "");
        let decodedSplat: string;
        try {
          decodedSplat = decodeURIComponent(splat);
        } catch {
          return jsonResponse({ error: "Invalid file path" }, 400);
        }
        if (!splat || hasUnsafeSegments(splat) || hasUnsafeSegments(decodedSplat)) {
          return jsonResponse({ error: "Invalid file path" }, 400);
        }

        const candidates = [
          session.crmSid ? { base: frappeBaseUrl(), sid: session.crmSid } : null,
          session.erpSid ? { base: erpnextBaseUrl(), sid: session.erpSid } : null,
        ].filter((c): c is { base: string; sid: string } => Boolean(c?.base && c?.sid));

        if (candidates.length === 0) {
          return jsonResponse({ error: "Session expired. Please sign in again." }, 401);
        }

        let lastStatus = 404;
        for (const candidate of candidates) {
          const target = `${candidate.base}/files/${splat}${url.search}`;
          try {
            const upstream = await fetch(target, {
              headers: { Accept: "*/*", Cookie: `sid=${candidate.sid}` },
              signal: AbortSignal.timeout(30_000),
            });
            if (!upstream.ok) {
              lastStatus = upstream.status;
              if (upstream.status === 404 || upstream.status === 403 || upstream.status === 401) continue;
              return jsonResponse({ error: `File not found (${upstream.status})` }, upstream.status);
            }
            const ct = upstream.headers.get("content-type") || "application/octet-stream";
            const buf = await upstream.arrayBuffer();
            const filename = (decodedSplat.split("/").pop() ?? "").replace(/["\r\n]/g, "");
            const outHeaders: Record<string, string> = {
              "Content-Type": ct,
              "Content-Disposition": `inline; filename="${filename}"`,
              "Cache-Control": "public, max-age=3600",
              "X-Content-Type-Options": "nosniff",
            };
            // Never let an uploaded HTML/SVG document run script on the app origin.
            if (/text\/html|image\/svg|application\/xml/i.test(ct)) {
              outHeaders["Content-Security-Policy"] = "sandbox";
            }
            return new Response(buf, { status: 200, headers: outHeaders });
          } catch {
            lastStatus = 502;
          }
        }

        return jsonResponse({ error: `File not found (${lastStatus})` }, lastStatus);
      },
    },
  },
});
