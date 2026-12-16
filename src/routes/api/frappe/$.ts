import { createFileRoute } from "@tanstack/react-router";

import {
  BLOCKED_LINK_TARGETS,
  DEFAULT_LINK_TARGETS,
  ERPNEXT_DOCTYPES,
  MAIN_DOCTYPES,
  MAX_MAIN_ROWS,
  MAX_REFERENCE_ROWS,
  MAX_UPLOAD_BYTES,
  ORG_DOCTYPE,
  READ_ONLY_RESOURCES,
  VALIDATED_METHODS,
  bodyContradictsDocType,
  buildLinkQuery,
  capPageLength,
  classifyRequest,
  doctypeFromResourcePath,
  isErpNextRequest,
  isPlainObject,
  linkTargetsFromMeta,
  referenceScopeFor,
  sanitizeReadOnlyQuery,
  validateMethodBody,
  validateUploadForm,
  type ReferenceScope,
  type UploadInfo,
} from "@/lib/frappe-proxy";
import {
  erpnextBaseUrl,
  frappeBaseUrl,
  getSession,
  isSystemUserRoles,
  jsonResponse,
  sessionSecret,
} from "@/lib/server-auth";
import { isSameOrigin } from "@/lib/session";

/**
 * Authenticated, allow-listed proxy to CRM Backend (dev03) and ERP Backend (dev06).
 *
 * - Requires a signed-in session (cookie set by /api/auth/login).
 * - Holds integration credentials server-side; the browser never sees them.
 * - Routes Quotation, Sales Order, Item, and Customer directly to ERP Backend (dev06).
 * - Routes CRM Leads, Deals, Tasks, Organizations, and Contacts to CRM Backend (dev03).
 */

const PROXY_PREFIX = "/api/frappe/";
const META_TTL_MS = 5 * 60 * 1000;

const linkTargetsCache = new Map<string, { targets: Set<string>; expires: number }>();

async function allowedLinkTargets(baseUrl: string, sid: string): Promise<Set<string>> {
  const cached = linkTargetsCache.get(baseUrl);
  if (cached && cached.expires > Date.now()) return cached.targets;
  const fallback = new Set([...DEFAULT_LINK_TARGETS]);
  try {
    const response = await fetch(
      `${baseUrl}/api/method/frappe.desk.form.load.getdoctype?doctype=${encodeURIComponent(ORG_DOCTYPE)}`,
      {
        headers: { Cookie: `sid=${sid}`, Accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) {
      return fallback;
    }
    const payload = (await response.json()) as { docs?: unknown[]; message?: { docs?: unknown[] } };
    const dynamicTargets = linkTargetsFromMeta(payload.docs?.[0] ?? payload.message?.docs?.[0]);
    const targets = new Set([...DEFAULT_LINK_TARGETS, ...dynamicTargets]);
    // Never expose sensitive DocTypes, not even through metadata.
    for (const blocked of BLOCKED_LINK_TARGETS) targets.delete(blocked);
    linkTargetsCache.set(baseUrl, { targets, expires: Date.now() + META_TTL_MS });
    return targets;
  } catch {
    return fallback;
  }
}

/**
 * Parse and validate a multipart upload. The body has already been buffered,
 * so it is re-read from the buffer instead of cloning the (used) request.
 */ async function readUploadInfo(
  body: ArrayBuffer,
  contentType: string,
): Promise<{ ok: true; info: UploadInfo } | { ok: false; status: number; reason: string }> {
  let form: FormData;
  try {
    form = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch {
    return { ok: false, status: 400, reason: "Could not read the upload form" };
  }
  return validateUploadForm(form);
}

async function forward(request: Request): Promise<Response> {
  if (!sessionSecret()) {
    return jsonResponse(
      {
        _proxy_error: "Server is not configured. Set SESSION_SECRET (32+ characters).",
      },
      503,
    );
  }

  const session = await getSession(request);
  if (!session) return jsonResponse({ _proxy_error: "Not authenticated" }, 401);

  if (request.method !== "GET" && !isSameOrigin(request)) {
    return jsonResponse({ _proxy_error: "Cross-site request blocked" }, 403);
  }

  const incoming = new URL(request.url);
  let rawPath: string;
  try {
    rawPath = decodeURIComponent(incoming.pathname.slice(PROXY_PREFIX.length));
  } catch {
    return jsonResponse({ _proxy_error: "Bad path" }, 400);
  }

  const classification = classifyRequest(request.method, rawPath, incoming.searchParams);
  if (!classification) {
    return jsonResponse({ _proxy_error: `Blocked ${request.method} ${rawPath}` }, 403);
  }
  if (
    request.method === "POST" &&
    rawPath.startsWith("api/method/") &&
    !VALIDATED_METHODS.has(rawPath)
  ) {
    return jsonResponse({ _proxy_error: "Method body policy missing" }, 403);
  }

  // Notification settings access control:
  // - System Users / Admins: full access to CRM Notification Settings and administrative notify RPCs.
  // - Regular Authenticated Users:
  //     - Allowed to GET CRM Notification Settings (read-only)
  //     - Allowed to read/save their own row via custom_crm_sync.api.notify.*user_notification_settings RPCs
  //     - Allowed to trigger send_user_test_notification
  //     - Blocked from PUT on CRM Notification Settings and administrative notify RPCs
  const isCrmNotificationResource = rawPath.startsWith("api/resource/CRM Notification Settings");
  const isCustomNotifyMethod = rawPath.startsWith("api/method/custom_crm_sync.api.notify.");

  let isSystemAllowed = Boolean(session.isSystemUser);
  if (!isSystemAllowed && session.roles && session.roles.length > 0) {
    isSystemAllowed = isSystemUserRoles(session.roles);
  }
  if (!isSystemAllowed && session.u.toLowerCase() === "administrator") {
    isSystemAllowed = true;
  }

  if (isCrmNotificationResource || isCustomNotifyMethod) {
    if (!isSystemAllowed) {
      const isAllowedRegularPath =
        (isCrmNotificationResource && request.method === "GET") ||
        rawPath === "api/method/custom_crm_sync.api.notify.get_user_notification_settings" ||
        rawPath === "api/method/custom_crm_sync.api.notify.save_user_notification_settings" ||
        rawPath === "api/method/custom_crm_sync.api.notify.send_user_test_notification";

      if (!isAllowedRegularPath) {
        return jsonResponse(
          {
            _proxy_error:
              "Forbidden: Administrative notification settings are restricted to System Users only.",
          },
          403,
        );
      }
    }
  }

  let body: ArrayBuffer | undefined;
  let bodyDocType: string | undefined;

  if (request.method !== "GET" && request.method !== "DELETE") {
    body = await request.arrayBuffer();
    if (body.byteLength > MAX_UPLOAD_BYTES + 1024 * 1024) {
      return jsonResponse({ _proxy_error: "Request too large" }, 413);
    }
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      try {
        const text = new TextDecoder().decode(body);
        const parsed = JSON.parse(text);
        if (parsed && typeof (parsed as Record<string, unknown>)["doctype"] === "string") {
          bodyDocType = (parsed as Record<string, unknown>)["doctype"] as string;
        } else if (parsed && typeof (parsed as Record<string, unknown>)["dt"] === "string") {
          bodyDocType = (parsed as Record<string, unknown>)["dt"] as string;
        } else if (parsed && (parsed as Record<string, unknown>)["doc"]) {
          const rawDoc = (parsed as Record<string, unknown>)["doc"];
          const docObj =
            typeof rawDoc === "string"
              ? (JSON.parse(rawDoc) as Record<string, unknown>)
              : (rawDoc as Record<string, unknown>);
          if (docObj && typeof docObj["doctype"] === "string") {
            bodyDocType = docObj["doctype"];
          }
        }
      } catch {
        // ignore JSON parse error here
      }
    }
  }

  // Uploads carry their target DocType in the multipart body, so they have to
  // be parsed before the target site can be chosen.
  let uploadInfo: UploadInfo | undefined;
  if (classification.kind === "upload") {
    const length = Number(request.headers.get("content-length") ?? "0");
    if (length > MAX_UPLOAD_BYTES) {
      return jsonResponse({ _proxy_error: "File too large (max 10 MB)" }, 413);
    }
    if (!body) {
      return jsonResponse({ _proxy_error: "Upload needs a body" }, 400);
    }
    const parsed = await readUploadInfo(
      body,
      request.headers.get("content-type") ?? "multipart/form-data",
    );
    if (!parsed.ok) {
      return jsonResponse({ _proxy_error: parsed.reason }, parsed.status);
    }
    uploadInfo = parsed.info;
  }

  // Validate the body of the allow-listed RPC methods and of writes on a main
  // resource, then forward the sanitized body.
  let forwardBody = body;
  if (body && VALIDATED_METHODS.has(rawPath)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return jsonResponse({ _proxy_error: "Invalid JSON body" }, 400);
    }
    const result = validateMethodBody(rawPath, parsed);
    if (!result.ok) {
      return jsonResponse({ _proxy_error: result.reason }, 403);
    }
    // The author of a comment is taken from the signed-in session, never from
    // the request body (which is stripped by validateMethodBody). The Frappe
    // site is reached with the integration API key, so it cannot infer the
    // author itself and requires both fields explicitly.
    if (rawPath === "api/method/frappe.desk.form.utils.add_comment") {
      result.body["comment_by"] = session.u;
      result.body["comment_email"] = session.u;
    }

    if (rawPath === "api/method/custom_crm_sync.api.notify.save_user_notification_settings") {
      const payloadObj = isPlainObject(result.body["payload"])
        ? (result.body["payload"] as Record<string, unknown>)
        : result.body;
      if (!isSystemAllowed || !payloadObj["user"]) {
        payloadObj["user"] = session.u;
      }
    }

    if (
      rawPath === "api/method/custom_crm_sync.api.notify.get_user_notification_settings" ||
      rawPath === "api/method/custom_crm_sync.api.notify.send_user_test_notification"
    ) {
      if (!isSystemAllowed || !result.body["user"]) {
        result.body["user"] = session.u;
      }
    }
    forwardBody = new TextEncoder().encode(JSON.stringify(result.body)).buffer as ArrayBuffer;
    bodyDocType =
      typeof result.body["doctype"] === "string"
        ? result.body["doctype"]
        : typeof result.body["dt"] === "string"
          ? result.body["dt"]
          : undefined;
    if (!bodyDocType && typeof result.body["reference_doctype"] === "string") {
      // add_comment addresses its parent document with "reference_doctype".
      bodyDocType = result.body["reference_doctype"];
    }
    if (!bodyDocType && result.body["doc"]) {
      try {
        const docObj =
          typeof result.body["doc"] === "string"
            ? (JSON.parse(result.body["doc"]) as Record<string, unknown>)
            : (result.body["doc"] as Record<string, unknown>);
        if (docObj && typeof docObj["doctype"] === "string") {
          bodyDocType = docObj["doctype"];
        }
      } catch {
        // ignore
      }
    }
  }

  if (body && (request.method === "POST" || request.method === "PUT")) {
    const urlDocType = doctypeFromResourcePath(rawPath);
    if (urlDocType && MAIN_DOCTYPES.has(urlDocType)) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(new TextDecoder().decode(body));
      } catch {
        parsed = undefined;
      }
      if (bodyContradictsDocType(urlDocType, parsed)) {
        return jsonResponse({ _proxy_error: `Body doctype does not match ${urlDocType}` }, 403);
      }
    }
  }

  // A File / Comment / Communication list read must be scoped to one parent
  // document before anything is forwarded.
  let scope: ReferenceScope | undefined;
  if (classification.kind === "scoped-read") {
    const doctype = classification.doctype ?? "";
    scope = referenceScopeFor(doctype, incoming.searchParams) ?? undefined;
    if (!scope) {
      return jsonResponse(
        {
          _proxy_error: `Reading ${doctype} requires a reference filter on an allowed document`,
        },
        403,
      );
    }
  }

  // Determine whether this request targets ERP Backend (dev06) or CRM Backend (dev03)
  const isErpNext = uploadInfo
    ? uploadInfo.isErpNext
    : (scope ? ERPNEXT_DOCTYPES.has(scope.doctype) : false) ||
      isErpNextRequest(rawPath, incoming.searchParams, bodyDocType);

  const targetBaseUrl = isErpNext ? erpnextBaseUrl() : frappeBaseUrl();
  if (!targetBaseUrl) {
    return jsonResponse(
      {
        _proxy_error: isErpNext
          ? "Server is not configured: set ERPNEXT_BASE_URL."
          : "Server is not configured: set FRAPPE_BASE_URL.",
      },
      503,
    );
  }

  // Use the logged-in user's backend session so Frappe permissions apply per user.
  const targetSid = isErpNext ? session.erpSid : session.crmSid;
  if (!targetSid) {
    return jsonResponse(
      {
        _proxy_error: isErpNext
          ? "ERP session missing. Please sign in again."
          : "CRM session missing for this user. Please sign in again or contact an administrator.",
      },
      403,
    );
  }

  const targetAuthHeader = `sid=${targetSid}`;
  const headers = new Headers({ Cookie: targetAuthHeader, Accept: "application/json" });
  if (forwardBody) {
    const contentType = request.headers.get("content-type");
    if (contentType) headers.set("Content-Type", contentType);
  }

  let search = incoming.search;

  try {
    if (classification.kind === "link-read") {
      const dt = classification.doctype;
      if (!dt || BLOCKED_LINK_TARGETS.has(dt)) {
        return jsonResponse({ _proxy_error: `Blocked read of ${dt}` }, 403);
      }
      if (!DEFAULT_LINK_TARGETS.has(dt)) {
        const targets = await allowedLinkTargets(targetBaseUrl, targetSid);
        if (!targets.has(dt)) {
          return jsonResponse({ _proxy_error: `Blocked read of ${dt}` }, 403);
        }
      }
      search = `?${buildLinkQuery(incoming.searchParams, dt)}`;
    }

    if (classification.kind === "scoped-read") {
      search = `?${capPageLength(incoming.searchParams, MAX_REFERENCE_ROWS)}`;
    } else if (classification.kind === "org-read") {
      const listDt = doctypeFromResourcePath(rawPath);
      if (listDt && READ_ONLY_RESOURCES.has(listDt)) {
        search = `?${sanitizeReadOnlyQuery(incoming.searchParams, listDt, MAX_MAIN_ROWS)}`;
      } else if (!rawPath.slice("api/resource/".length).includes("/")) {
        // A list read may never ask for an unbounded page.
        search = `?${capPageLength(incoming.searchParams, MAX_MAIN_ROWS)}`;
      }
    }

    const target = `${targetBaseUrl}/${rawPath.split("/").map(encodeURIComponent).join("/")}${search}`;
    const init: RequestInit = {
      method: request.method,
      headers,
      signal: AbortSignal.timeout(30_000),
    };
    if (forwardBody) init.body = forwardBody;
    const upstream = await fetch(target, init);

    const responseHeaders = new Headers();
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) responseHeaders.set("Content-Type", upstreamType);
    responseHeaders.set("Cache-Control", "no-store");
    responseHeaders.set("Alt-Svc", "clear");
    const upstreamBody = await upstream.arrayBuffer();
    if (!upstream.ok) {
      const status = upstream.status >= 500 ? 502 : upstream.status;
      return jsonResponse(
        { _proxy_error: status === 502 ? "Upstream request failed" : "Request failed" },
        status,
      );
    }
    return new Response(upstreamBody, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return jsonResponse(
      {
        _proxy_error: `Could not reach ${isErpNext ? "ERP Backend" : "CRM Backend"}. Check network or credentials.`,
      },
      502,
    );
  }
}

export const Route = createFileRoute("/api/frappe/$")({
  server: {
    handlers: {
      GET: ({ request }) => forward(request),
      POST: ({ request }) => forward(request),
      PUT: ({ request }) => forward(request),
      DELETE: ({ request }) => forward(request),
    },
  },
});
