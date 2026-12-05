/**
 * Thin API layer between the UI and the Frappe backend. Every call goes
 * through the same-origin, authenticated proxy route (/api/frappe/*), which injects
 * the Frappe credentials server-side — no key or secret ever reaches the
 * browser. Point PROXY_BASE elsewhere to swap backends.
 */

export const PROXY_BASE = "/api/frappe";
export const ORG_DOCTYPE = "CRM Organization";
export const DEAL_DOCTYPE = "CRM Deal";
export const DEAL_STATUS_DOCTYPE = "CRM Deal Status";
export const LEAD_DOCTYPE = "CRM Lead";
export const LEAD_STATUS_DOCTYPE = "CRM Lead Status";
export const TASK_DOCTYPE = "CRM Task";
export const CONTACT_DOCTYPE = "Contact";
export const QUOTATION_DOCTYPE = "Quotation";
export const SALES_ORDER_DOCTYPE = "Sales Order";
export const ITEM_DOCTYPE = "Item";
export const NOTE_DOCTYPE = "Note";
export const CALL_LOG_DOCTYPE = "CRM Call Log";
export const FILE_DOCTYPE = "File";
export const COMMENT_DOCTYPE = "Comment";
export const COMMUNICATION_DOCTYPE = "Communication";

export class FrappeApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "FrappeApiError";
  }
}

/** Pull the human-readable message out of a Frappe error payload. */
export function extractFrappeErrorMessage(payload: unknown): string | undefined {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (typeof record["_server_messages"] === "string" && record["_server_messages"]) {
      try {
        const messages = JSON.parse(record["_server_messages"]);
        if (Array.isArray(messages) && messages.length > 0) {
          const texts = messages.map((message) => {
            try {
              const parsed = typeof message === "string" ? JSON.parse(message) : message;
              const text = (parsed as { message?: unknown })?.message;
              return text == null ? String(message) : String(text);
            } catch {
              return String(message);
            }
          });
          return texts.join("; ");
        }
      } catch {
        // fall through to other shapes
      }
    }
    if (typeof record["message"] === "string" && record["message"]) return record["message"];
    if (typeof record["exc_type"] === "string" && record["exc_type"]) return record["exc_type"];
    if (typeof record["exc"] === "string" && record["exc"]) return record["exc"].split("\n")[0];
  }
  if (typeof payload === "string" && payload) {
    if (/<html|<!doctype/i.test(payload)) {
      const titleMatch = payload.match(/<title>([^<]*)<\/title>/i);
      const title = titleMatch?.[1]?.trim() || "Internal Server Error";
      return `Backend server returned ${title} (500). Please check your CRM Backend server.`;
    }
    return payload.slice(0, 300);
  }
  return undefined;
}

export async function proxyRequest(
  path: string,
  init: { method?: string; body?: unknown; formData?: FormData } = {},
): Promise<unknown> {
  const method = init.method ?? "GET";
  const headers: Record<string, string> = {};
  let body: BodyInit | null = null;
  if (init.formData) {
    body = init.formData;
  } else if (init.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }

  let response: Response;
  try {
    response = await fetch(`${PROXY_BASE}/${path}`, { method, headers, body });
  } catch {
    throw new FrappeApiError(0, "Network error: could not reach the app backend.");
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    const proxyMessage =
      payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)["_proxy_error"]
        : undefined;
    throw new FrappeApiError(
      response.status,
      (proxyMessage as string | undefined) ??
        extractFrappeErrorMessage(payload) ??
        `Request failed (${response.status})`,
    );
  }
  return payload;
}

export function message(payload: unknown): unknown {
  if (payload && typeof payload === "object" && "message" in payload) {
    return (payload as Record<string, unknown>)["message"];
  }
  return payload;
}

export function unwrapResourceData<T>(payload: unknown): T {
  if (payload && typeof payload === "object" && "data" in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export type FrappeFilterTuple = [string, string, string | number | string[]];

export interface ListParams {
  search?: string | undefined;
  searchField?: string | undefined;
  filters?: FrappeFilterTuple[] | undefined;
  limit: number;
  start: number;
  orderBy?: string | undefined;
}

function buildListQuery(params: ListParams, defaultSearchField = "organization_name"): string {
  const query = new URLSearchParams();
  query.set("fields", JSON.stringify(["*"]));
  query.set("limit_page_length", String(params.limit));
  query.set("limit_start", String(params.start));
  query.set("order_by", params.orderBy ?? "modified desc");
  const filters = [...(params.filters ?? [])];
  if (params.search) {
    filters.push([params.searchField ?? defaultSearchField, "like", `%${params.search}%`]);
  }
  if (filters.length > 0) {
    query.set("filters", JSON.stringify(filters));
  }
  return query.toString();
}

const knownOrganizations = new Map<string, string>();
const knownCustomers = new Map<string, string>();

export async function listOrganizations(params: ListParams): Promise<Record<string, unknown>[]> {
  const payload = await proxyRequest(`api/resource/${ORG_DOCTYPE}?${buildListQuery(params)}`);
  const data = unwrapResourceData<unknown>(payload);
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  for (const row of rows) {
    const docname = typeof row["name"] === "string" ? row["name"].trim() : "";
    const orgLabel =
      typeof row["organization_name"] === "string" ? row["organization_name"].trim() : "";
    if (docname) knownOrganizations.set(docname.toLowerCase(), docname);
    if (orgLabel && docname) knownOrganizations.set(orgLabel.toLowerCase(), docname);
  }
  return rows;
}

export async function countOrganizations(
  search = "",
  filters: Array<[string, string, string]> = [],
): Promise<number> {
  const query = new URLSearchParams({ doctype: ORG_DOCTYPE });
  const all = [...filters];
  if (search) all.push(["organization_name", "like", `%${search}%`]);
  if (all.length > 0) query.set("filters", JSON.stringify(all));
  const payload = await proxyRequest(`api/method/frappe.client.get_count?${query.toString()}`);
  const value = message(payload);
  return typeof value === "number" ? value : Number(value) || 0;
}

export async function getDocTypeMeta(doctype: string = ORG_DOCTYPE): Promise<FrappeMetaResponse> {
  const payload = await proxyRequest(
    `api/method/frappe.desk.form.load.getdoctype?doctype=${encodeURIComponent(doctype)}`,
  );
  const meta = payload as { docs?: unknown[]; message?: { docs?: unknown[] } } | undefined;
  const doc = meta?.docs?.[0] ?? meta?.message?.docs?.[0];
  if (!doc || typeof doc !== "object") {
    throw new FrappeApiError(500, `Could not load metadata for ${doctype}.`);
  }
  return doc as FrappeMetaResponse;
}

export async function getOrganization(name: string): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${ORG_DOCTYPE}/${encodeURIComponent(name)}`);
  const data = unwrapResourceData<unknown>(payload);
  if (!data || typeof data !== "object") {
    throw new FrappeApiError(500, "Unexpected response for organization detail.");
  }
  return data as Record<string, unknown>;
}

export async function createOrganization(
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${ORG_DOCTYPE}`, {
    method: "POST",
    body: values,
  });
  const data = unwrapResourceData<unknown>(payload);
  const org = (data ?? {}) as Record<string, unknown>;
  const docname = typeof org["name"] === "string" ? org["name"].trim() : "";
  const orgLabel =
    typeof org["organization_name"] === "string" ? org["organization_name"].trim() : "";
  if (docname) knownOrganizations.set(docname.toLowerCase(), docname);
  if (orgLabel && docname) knownOrganizations.set(orgLabel.toLowerCase(), docname);
  return org;
}

export async function updateOrganization(
  name: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${ORG_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "PUT",
    body: values,
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Record<string, unknown>;
}

export async function deleteOrganization(name: string): Promise<void> {
  await proxyRequest(`api/resource/${ORG_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export interface DealStatus {
  name: string;
  deal_status?: string;
  type?: string;
  probability?: number;
  color?: string;
  position?: number;
}

export async function getDealStatuses(): Promise<DealStatus[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify(["name", "deal_status", "type", "probability", "color", "position"]),
    limit_page_length: "0",
    order_by: "position asc",
  });
  const payload = await proxyRequest(`api/resource/${DEAL_STATUS_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as DealStatus[]) : [];
}

export async function deleteDealStatus(name: string): Promise<void> {
  await proxyRequest(`api/resource/${DEAL_STATUS_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function createDealStatus(values: {
  deal_status: string;
  type?: string;
  color?: string;
  position?: number;
}): Promise<void> {
  await proxyRequest(`api/resource/${DEAL_STATUS_DOCTYPE}`, {
    method: "POST",
    body: {
      deal_status: values.deal_status,
      type: values.type || "Open",
      color: values.color || "gray",
      position: values.position ?? 99,
    },
  });
}

/**
 * Create a CRM Territory in the Frappe backend. The doctype is
 * `autoname: field:territory_name` so the record is named after the value.
 * Only the System Manager / Sales Manager / Sales User roles are permitted
 * to create territories by the backend's own permissions.
 */
export async function createTerritory(territoryName: string): Promise<void> {
  const name = territoryName.trim();
  if (!name) throw new Error("Territory name is required.");
  await proxyRequest(`api/resource/CRM%20Territory`, {
    method: "POST",
    body: { territory_name: name },
  });
}

export async function listDeals(params: ListParams): Promise<Record<string, unknown>[]> {
  const query = buildListQuery(params, "organization");
  const payload = await proxyRequest(`api/resource/${DEAL_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}

export async function countDeals(search = "", filters: FrappeFilterTuple[] = []): Promise<number> {
  const query = new URLSearchParams({ doctype: DEAL_DOCTYPE });
  const all = [...filters];
  if (search) all.push(["organization", "like", `%${search}%`]);
  if (all.length > 0) query.set("filters", JSON.stringify(all));
  const payload = await proxyRequest(`api/method/frappe.client.get_count?${query.toString()}`);
  const value = message(payload);
  return typeof value === "number" ? value : Number(value) || 0;
}

export async function getDeal(name: string): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${DEAL_DOCTYPE}/${encodeURIComponent(name)}`);
  const data = unwrapResourceData<unknown>(payload);
  if (!data || typeof data !== "object") {
    throw new FrappeApiError(500, "Unexpected response for deal detail.");
  }
  return data as Record<string, unknown>;
}

export async function createDeal(
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = { ...values };

  // Keep annual_revenue and deal_value synchronized across different CRM Backend versions
  if (payload["annual_revenue"] !== undefined && payload["deal_value"] === undefined) {
    payload["deal_value"] = payload["annual_revenue"];
  } else if (payload["deal_value"] !== undefined && payload["annual_revenue"] === undefined) {
    payload["annual_revenue"] = payload["deal_value"];
  }

  // Ensure Organization exists in CRM Backend so LinkValidationError never occurs
  const rawOrg = payload["organization"];
  if (typeof rawOrg === "string" && rawOrg.trim()) {
    try {
      const orgName = await ensureOrganization(rawOrg.trim());
      if (orgName) {
        payload["organization"] = orgName;
        payload["organization_name"] = rawOrg.trim();
      }
    } catch {
      // proceed
    }
  }

  // Ensure Contact exists in CRM Backend if person details are given without a link
  if (!payload["contact"] && (payload["first_name"] || payload["email"] || payload["mobile_no"])) {
    try {
      const contactName = await ensureContact({
        first_name: String(payload["first_name"] || payload["email"] || "Contact"),
        last_name: payload["last_name"] ? String(payload["last_name"]) : undefined,
        email_id: payload["email"] ? String(payload["email"]) : undefined,
        mobile_no: payload["mobile_no"] ? String(payload["mobile_no"]) : undefined,
        company_name: typeof rawOrg === "string" ? rawOrg.trim() : undefined,
      });
      if (contactName) {
        payload["contact"] = contactName;
      }
    } catch {
      // proceed
    }
  }

  const res = await proxyRequest(`api/resource/${DEAL_DOCTYPE}`, {
    method: "POST",
    body: payload,
  });
  const data = unwrapResourceData<unknown>(res);
  return (data ?? {}) as Record<string, unknown>;
}

export async function updateDeal(
  name: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = { ...values };

  // Keep annual_revenue and deal_value synchronized across different CRM Backend versions
  if (payload["annual_revenue"] !== undefined && payload["deal_value"] === undefined) {
    payload["deal_value"] = payload["annual_revenue"];
  } else if (payload["deal_value"] !== undefined && payload["annual_revenue"] === undefined) {
    payload["annual_revenue"] = payload["deal_value"];
  }

  // Ensure Organization exists in CRM Backend so LinkValidationError never occurs
  const rawOrg = payload["organization"];
  if (typeof rawOrg === "string" && rawOrg.trim()) {
    try {
      const orgName = await ensureOrganization(rawOrg.trim());
      if (orgName) {
        payload["organization"] = orgName;
        payload["organization_name"] = rawOrg.trim();
      }
    } catch {
      // proceed
    }
  }

  const res = await proxyRequest(`api/resource/${DEAL_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "PUT",
    body: payload,
  });
  const data = unwrapResourceData<unknown>(res);
  return (data ?? {}) as Record<string, unknown>;
}

export async function deleteDeal(name: string): Promise<void> {
  await proxyRequest(`api/resource/${DEAL_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export interface LeadStatus {
  name: string;
  lead_status?: string;
  type?: string;
  color?: string;
  position?: number;
}

export async function getLeadStatuses(): Promise<LeadStatus[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify(["name", "lead_status", "type", "color", "position"]),
    limit_page_length: "0",
    order_by: "position asc",
  });
  const payload = await proxyRequest(`api/resource/${LEAD_STATUS_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as LeadStatus[]) : [];
}

export async function deleteLeadStatus(name: string): Promise<void> {
  await proxyRequest(`api/resource/${LEAD_STATUS_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function createLeadStatus(values: {
  lead_status: string;
  type?: string;
  color?: string;
  position?: number;
}): Promise<void> {
  await proxyRequest(`api/resource/${LEAD_STATUS_DOCTYPE}`, {
    method: "POST",
    body: {
      lead_status: values.lead_status,
      type: values.type || "Open",
      color: values.color || "gray",
      position: values.position ?? 99,
    },
  });
}

export async function listLeads(params: ListParams): Promise<Record<string, unknown>[]> {
  const query = buildListQuery(params, "lead_name");
  const payload = await proxyRequest(`api/resource/${LEAD_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}

export async function countLeads(search = "", filters: FrappeFilterTuple[] = []): Promise<number> {
  const query = new URLSearchParams({ doctype: LEAD_DOCTYPE });
  const all = [...filters];
  if (search) all.push(["lead_name", "like", `%${search}%`]);
  if (all.length > 0) query.set("filters", JSON.stringify(all));
  const payload = await proxyRequest(`api/method/frappe.client.get_count?${query.toString()}`);
  const value = message(payload);
  return typeof value === "number" ? value : Number(value) || 0;
}

export async function getLead(name: string): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${LEAD_DOCTYPE}/${encodeURIComponent(name)}`);
  const data = unwrapResourceData<unknown>(payload);
  if (!data || typeof data !== "object") {
    throw new FrappeApiError(500, "Unexpected response for lead detail.");
  }
  return data as Record<string, unknown>;
}

export async function createLead(
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${LEAD_DOCTYPE}`, {
    method: "POST",
    body: values,
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Record<string, unknown>;
}

export async function updateLead(
  name: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${LEAD_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "PUT",
    body: values,
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Record<string, unknown>;
}

export async function deleteLead(name: string): Promise<void> {
  await proxyRequest(`api/resource/${LEAD_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export interface ConvertLeadToDealParams {
  leadName: string;
  dealValues: Record<string, unknown>;
  lead?: Record<string, unknown>;
}

export async function ensureOrganization(orgName: string): Promise<string> {
  const trimmed = orgName.trim();
  if (!trimmed) return "";
  const cached = knownOrganizations.get(trimmed.toLowerCase());
  if (cached) return cached;
  try {
    const matches = await listOrganizations({
      search: trimmed,
      searchField: "organization_name",
      limit: 1,
      start: 0,
    });
    const existing = matches.find(
      (o) =>
        String(o["organization_name"] ?? "")
          .trim()
          .toLowerCase() === trimmed.toLowerCase(),
    );
    if (existing) {
      const resolved = String(existing["name"] ?? trimmed);
      knownOrganizations.set(trimmed.toLowerCase(), resolved);
      return resolved;
    }
  } catch {
    // fall through to create
  }
  try {
    const created = await createOrganization({ organization_name: trimmed });
    const resolved = String(created["name"] ?? trimmed);
    knownOrganizations.set(trimmed.toLowerCase(), resolved);
    return resolved;
  } catch {
    return trimmed;
  }
}

export async function ensureContact(args: {
  first_name: string;
  last_name?: string | undefined;
  email_id?: string | undefined;
  mobile_no?: string | undefined;
  company_name?: string | undefined;
  designation?: string | undefined;
}): Promise<string> {
  const email = (args.email_id || "").trim();
  const phone = (args.mobile_no || "").trim();

  // 1. Search existing contact by email if present
  if (email) {
    try {
      const matching = await listContacts({
        search: "",
        filters: [["email_id", "=", email]],
        limit: 5,
        start: 0,
      });
      const found = matching.find(
        (c) => String(c["email_id"] ?? "").toLowerCase() === email.toLowerCase(),
      );
      if (found && found["name"]) {
        return String(found["name"]);
      }
    } catch {
      // ignore
    }
  }

  // 2. Search existing contact by phone if still not found
  if (phone) {
    try {
      let matching = await listContacts({
        search: "",
        filters: [["mobile_no", "=", phone]],
        limit: 5,
        start: 0,
      });
      if (matching.length === 0) {
        matching = await listContacts({
          search: "",
          filters: [["phone", "=", phone]],
          limit: 5,
          start: 0,
        });
      }
      const found = matching.find(
        (c) =>
          String(c["mobile_no"] ?? "").trim() === phone ||
          String(c["phone"] ?? "").trim() === phone,
      );
      if (found && found["name"]) {
        return String(found["name"]);
      }
    } catch {
      // ignore
    }
  }

  // 3. Create new Contact if not found
  try {
    const newContact = await createContact({
      first_name: args.first_name || email || "Contact",
      last_name: args.last_name || undefined,
      email_id: email || undefined,
      mobile_no: phone || undefined,
      company_name: args.company_name || undefined,
      designation: args.designation || undefined,
    });
    if (newContact && newContact["name"]) {
      return String(newContact["name"]);
    }
  } catch {
    // ignore
  }

  return "";
}

export async function convertLeadToDeal(
  params: ConvertLeadToDealParams,
): Promise<{ deal: Record<string, unknown>; lead: Record<string, unknown> }> {
  const dealValues = { ...params.dealValues };
  const rawOrg = dealValues["organization"];
  if (typeof rawOrg === "string" && rawOrg.trim()) {
    try {
      dealValues["organization"] = await ensureOrganization(rawOrg.trim());
    } catch {
      // Proceed with original string if auto-creation encounters issue
    }
  }

  // Auto-link or auto-create Contact if not explicitly provided
  let contactName = typeof dealValues["contact"] === "string" ? dealValues["contact"].trim() : "";
  if (!contactName) {
    let leadData: Record<string, unknown> | undefined = params.lead;
    if (!leadData) {
      try {
        leadData = await getLead(params.leadName);
      } catch {
        leadData = undefined;
      }
    }

    if (leadData) {
      if (typeof leadData["contact"] === "string" && leadData["contact"].trim()) {
        contactName = (leadData["contact"] as string).trim();
      } else {
        const email = String(leadData["email_id"] ?? leadData["email"] ?? "").trim();
        const phone = String(leadData["mobile_no"] ?? leadData["phone"] ?? "").trim();
        const firstName = String(leadData["first_name"] ?? leadData["lead_name"] ?? "").trim();
        const lastName = String(leadData["last_name"] ?? "").trim();
        const orgName = String(dealValues["organization"] ?? leadData["organization"] ?? "").trim();
        const designation = String(leadData["job_title"] ?? leadData["designation"] ?? "").trim();

        contactName = await ensureContact({
          first_name: firstName || email || "Lead Contact",
          last_name: lastName || undefined,
          email_id: email || undefined,
          mobile_no: phone || undefined,
          company_name: orgName || undefined,
          designation: designation || undefined,
        });
        if (contactName) {
          updateLead(params.leadName, { contact: contactName }).catch(() => {});
        }
      }
    }

    if (contactName) {
      dealValues["contact"] = contactName;
    }
  }

  // 1. Create the deal linked to the lead
  const deal = await createDeal({
    ...dealValues,
    lead: params.leadName,
  });

  // 1b. Copy attachments from the lead to the new deal (best effort)
  try {
    const leadAttachments = await listAttachments(LEAD_DOCTYPE, params.leadName);
    await Promise.all(
      leadAttachments.map((att) =>
        updateAttachment(att.name, DEAL_DOCTYPE, String(deal["name"] ?? "")).catch(() => {}),
      ),
    );
  } catch {
    // ignore; conversion still succeeds
  }

  // 2. Mark the lead as converted
  let updatedLead: Record<string, unknown> = {};
  try {
    updatedLead = await updateLead(params.leadName, {
      status: "Converted",
      converted: 1,
    });
  } catch (err) {
    console.warn("Could not set lead status to Converted, setting converted flag:", err);
    try {
      updatedLead = await updateLead(params.leadName, {
        converted: 1,
      });
    } catch {
      // ignore secondary error if status is locked
    }
  }

  return { deal, lead: updatedLead };
}

export async function listTasks(params: ListParams): Promise<Record<string, unknown>[]> {
  const query = buildListQuery(params, "title");
  const payload = await proxyRequest(`api/resource/${TASK_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}

export async function countTasks(
  search = "",
  filters: Array<[string, string, string]> = [],
): Promise<number> {
  const query = new URLSearchParams({ doctype: TASK_DOCTYPE });
  const all = [...filters];
  if (search) all.push(["title", "like", `%${search}%`]);
  if (all.length > 0) query.set("filters", JSON.stringify(all));
  const payload = await proxyRequest(`api/method/frappe.client.get_count?${query.toString()}`);
  const value = message(payload);
  return typeof value === "number" ? value : Number(value) || 0;
}

export async function getTask(name: string): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${TASK_DOCTYPE}/${encodeURIComponent(name)}`);
  const data = unwrapResourceData<unknown>(payload);
  if (!data || typeof data !== "object") {
    throw new FrappeApiError(500, "Unexpected response for task detail.");
  }
  return data as Record<string, unknown>;
}

export async function createTask(
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${TASK_DOCTYPE}`, {
    method: "POST",
    body: values,
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Record<string, unknown>;
}

export async function updateTask(
  name: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${TASK_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "PUT",
    body: values,
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Record<string, unknown>;
}

export async function deleteTask(name: string): Promise<void> {
  await proxyRequest(`api/resource/${TASK_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export interface ContactStatus {
  name: string;
  label: string;
}

export const CONTACT_STATUSES: ContactStatus[] = [
  { name: "Open", label: "Open" },
  { name: "Passive", label: "Passive" },
  { name: "Replied", label: "Replied" },
];

export async function getContactStatuses(): Promise<ContactStatus[]> {
  try {
    const meta = await getDocTypeMeta(CONTACT_DOCTYPE);
    const field = meta.fields?.find((f) => f.fieldname === "status");
    if (field && typeof field.options === "string" && field.options.trim()) {
      return field.options
        .split("\n")
        .map((opt) => opt.trim())
        .filter(Boolean)
        .map((opt) => ({ name: opt, label: opt }));
    }
  } catch {
    // fallback
  }
  return CONTACT_STATUSES;
}

export async function listContacts(params: ListParams): Promise<Record<string, unknown>[]> {
  const query = buildListQuery(params, "first_name");
  const payload = await proxyRequest(`api/resource/${CONTACT_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}

export async function countContacts(
  search = "",
  filters: Array<[string, string, string]> = [],
): Promise<number> {
  const query = new URLSearchParams({ doctype: CONTACT_DOCTYPE });
  const all = [...filters];
  if (search) all.push(["first_name", "like", `%${search}%`]);
  if (all.length > 0) query.set("filters", JSON.stringify(all));
  const payload = await proxyRequest(`api/method/frappe.client.get_count?${query.toString()}`);
  const value = message(payload);
  return typeof value === "number" ? value : Number(value) || 0;
}

export async function getContact(name: string): Promise<Record<string, unknown>> {
  const payload = await proxyRequest(`api/resource/${CONTACT_DOCTYPE}/${encodeURIComponent(name)}`);
  const data = unwrapResourceData<unknown>(payload);
  if (!data || typeof data !== "object") {
    throw new FrappeApiError(500, "Unexpected response for contact detail.");
  }
  return data as Record<string, unknown>;
}

async function normalizeContactPayload(
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = { ...values };

  const email = typeof payload["email_id"] === "string" ? payload["email_id"].trim() : "";
  if (
    email &&
    (!Array.isArray(payload["email_ids"]) || (payload["email_ids"] as unknown[]).length === 0)
  ) {
    payload["email_ids"] = [{ email_id: email, is_primary: 1 }];
  }

  const phone =
    (typeof payload["mobile_no"] === "string" && payload["mobile_no"].trim()) ||
    (typeof payload["phone"] === "string" && payload["phone"].trim()) ||
    "";
  if (
    phone &&
    (!Array.isArray(payload["phone_nos"]) || (payload["phone_nos"] as unknown[]).length === 0)
  ) {
    payload["phone_nos"] = [{ phone, is_primary_mobile_no: 1 }];
  }

  const company = typeof payload["company_name"] === "string" ? payload["company_name"].trim() : "";
  if (
    company &&
    (!Array.isArray(payload["links"]) || (payload["links"] as unknown[]).length === 0)
  ) {
    let orgDocName = company;
    try {
      orgDocName = await ensureOrganization(company);
    } catch {
      // ignore
    }
    payload["links"] = [{ link_doctype: ORG_DOCTYPE, link_name: orgDocName }];
  }

  return payload;
}

export async function createContact(
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const normalized = await normalizeContactPayload(values);
  const payload = await proxyRequest(`api/resource/${CONTACT_DOCTYPE}`, {
    method: "POST",
    body: normalized,
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Record<string, unknown>;
}

export async function updateContact(
  name: string,
  values: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const normalized = await normalizeContactPayload(values);
  const payload = await proxyRequest(
    `api/resource/${CONTACT_DOCTYPE}/${encodeURIComponent(name)}`,
    {
      method: "PUT",
      body: normalized,
    },
  );
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Record<string, unknown>;
}

export async function deleteContact(name: string): Promise<void> {
  await proxyRequest(`api/resource/${CONTACT_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function getLinkOptions(doctype: string): Promise<{ name: string }[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify(["name"]),
    limit_page_length: "0",
  });
  const payload = await proxyRequest(`api/resource/${encodeURIComponent(doctype)}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  const rows = Array.isArray(data) ? (data as { name: string }[]) : [];
  if (doctype === "Customer") {
    for (const row of rows) {
      if (row?.name) knownCustomers.set(row.name.trim().toLowerCase(), row.name);
    }
  }
  return rows;
}

export async function uploadAttachment(args: {
  doctype: string;
  docname: string;
  fieldname?: string;
  file: File;
}): Promise<string> {
  const formData = new FormData();
  formData.set("doctype", args.doctype);
  formData.set("docname", args.docname);
  if (args.fieldname) {
    formData.set("fieldname", args.fieldname);
  }
  formData.set("is_private", "0");
  formData.set("file", args.file, args.file.name);
  const payload = await proxyRequest("api/method/upload_file", {
    method: "POST",
    formData,
  });
  const value = message(payload) as { file_url?: string } | undefined;
  const fileUrl = value?.file_url;
  if (!fileUrl) throw new FrappeApiError(500, "Upload succeeded but no file URL was returned.");
  return fileUrl;
}

export interface Item {
  name: string;
  item_code?: string;
  item_name?: string;
  item_group?: string;
  stock_uom?: string;
  standard_rate?: number;
  image?: string;
  [key: string]: unknown;
}

export interface QuotationItem {
  name?: string;
  item_code: string;
  item_name?: string;
  description?: string;
  qty: number;
  rate: number;
  amount?: number;
  discount_percentage?: number;
  discount_amount?: number;
  uom?: string;
  stock_uom?: string;
  [key: string]: unknown;
}

export interface Quotation {
  name: string;
  party_name: string;
  customer_name?: string;
  quotation_to: string;
  transaction_date: string;
  valid_till?: string;
  order_type?: string;
  company: string;
  currency: string;
  selling_price_list: string;
  status: string;
  docstatus: number;
  grand_total: number;
  net_total?: number;
  total_qty?: number;
  crm_deal?: string;
  items?: QuotationItem[];
  conversion_rate?: number;
  price_list_currency?: string;
  plc_conversion_rate?: number;
  incoterm?: string;
  named_place?: string;
  creation?: string;
  modified?: string;
  [key: string]: unknown;
}
export interface SalesOrderItem {
  name?: string;
  item_code: string;
  item_name?: string;
  description?: string;
  qty: number;
  delivered_qty?: number;
  uom?: string | undefined;
  stock_uom?: string | undefined;
  warehouse?: string | null | undefined;
  rate: number;
  billed_amt?: number;
  discount_amount?: number;
  amount?: number;
  net_amount?: number;
  delivery_date?: string;
  prevdoc_docname?: string;
  [key: string]: unknown;
}

export interface SalesOrderTax {
  description?: string;
  account_head?: string;
  charge_type?: string;
  rate?: number;
  tax_amount?: number;
  total?: number;
}

export interface SalesOrder {
  name: string;
  customer: string;
  customer_name?: string;
  company: string;
  set_warehouse?: string | null;
  transaction_date: string;
  delivery_date?: string;
  order_type?: string;
  currency: string;
  conversion_rate?: number;
  selling_price_list: string;
  price_list_currency?: string;
  plc_conversion_rate?: number;
  incoterm?: string | null;
  custom_rep?: string | null;
  payment_terms_template?: string | null;
  terms?: string | null;
  status: string;
  workflow_state?: string;
  docstatus: number;
  total?: number;
  total_taxes_and_charges?: number;
  grand_total: number;
  rounded_total?: number;
  in_words?: string;
  net_total?: number;
  total_qty?: number;
  customer_address?: string;
  shipping_address_name?: string;
  contact_mobile?: string;
  contact_email?: string;
  taxes?: SalesOrderTax[];
  payment_schedule?: Array<{
    payment_term?: string;
    due_date?: string;
    credit_days?: number;
    credit_months?: number;
    invoice_portion?: number;
  }>;
  items?: SalesOrderItem[];
  creation?: string;
  modified?: string;
  [key: string]: unknown;
}

export async function listItems(search?: string, limit = 500): Promise<Item[]> {
  const query = new URLSearchParams();
  query.set(
    "fields",
    JSON.stringify(["name", "item_name", "item_group", "stock_uom", "standard_rate", "image"]),
  );
  query.set("limit_page_length", String(limit));
  query.set("order_by", "name asc");
  if (search && search.trim()) {
    const term = search.trim();
    query.set(
      "or_filters",
      JSON.stringify([
        ["item_name", "like", `%${term}%`],
        ["name", "like", `%${term}%`],
      ]),
    );
  }
  const payload = await proxyRequest(`api/resource/${ITEM_DOCTYPE}?${query.toString()}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as Item[]) : [];
}

function buildMultiFieldSearchParams(
  search: string | undefined,
  filters: FrappeFilterTuple[] | undefined,
  searchFields: string[],
): { filters?: string; or_filters?: string } {
  const result: { filters?: string; or_filters?: string } = {};
  if (filters && filters.length > 0) {
    result.filters = JSON.stringify(filters);
  }
  const trimmed = (search ?? "").trim();
  if (trimmed) {
    result.or_filters = JSON.stringify(searchFields.map((f) => [f, "like", `%${trimmed}%`]));
  }
  return result;
}

export async function listQuotations(params: ListParams): Promise<Quotation[]> {
  const query = new URLSearchParams(buildListQuery({ ...params, search: "" }, "party_name"));
  const searchParams = buildMultiFieldSearchParams(params.search, params.filters, [
    "name",
    "party_name",
    "customer_name",
  ]);
  if (searchParams.or_filters) query.set("or_filters", searchParams.or_filters);
  const payload = await proxyRequest(`api/resource/${QUOTATION_DOCTYPE}?${query.toString()}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as Quotation[]) : [];
}

export async function countQuotations(
  search = "",
  filters: FrappeFilterTuple[] = [],
): Promise<number> {
  const query = new URLSearchParams({ doctype: QUOTATION_DOCTYPE });
  const searchParams = buildMultiFieldSearchParams(search, filters, [
    "name",
    "party_name",
    "customer_name",
  ]);
  if (searchParams.filters) query.set("filters", searchParams.filters);
  if (searchParams.or_filters) query.set("or_filters", searchParams.or_filters);
  const payload = await proxyRequest(`api/method/frappe.client.get_count?${query.toString()}`);
  const value = message(payload);
  return typeof value === "number" ? value : Number(value) || 0;
}

export async function getQuotation(name: string): Promise<Quotation> {
  const payload = await proxyRequest(
    `api/resource/${QUOTATION_DOCTYPE}/${encodeURIComponent(name)}`,
  );
  const data = unwrapResourceData<unknown>(payload);
  if (!data || typeof data !== "object") {
    throw new FrappeApiError(500, "Unexpected response for quotation detail.");
  }
  return data as Quotation;
}

export async function syncDealProductsFromQuotation(
  dealName: string,
  items: Array<Record<string, unknown>>,
): Promise<void> {
  if (!dealName || !Array.isArray(items) || items.length === 0) return;
  try {
    const total = items.reduce(
      (sum, it) => sum + (Number(it["amount"]) || Number(it["qty"] || 1) * Number(it["rate"] || 0)),
      0,
    );
    const products = items.map((it) => ({
      product_code: String(it["item_code"] || it["product_code"] || ""),
      product_name: String(it["item_name"] || it["product_name"] || it["item_code"] || ""),
      qty: Number(it["qty"]) || 1,
      rate: Number(it["rate"]) || 0,
      amount: Number(it["amount"]) || Number(it["qty"] || 1) * Number(it["rate"] || 0),
      net_amount: Number(it["amount"]) || Number(it["qty"] || 1) * Number(it["rate"] || 0),
    }));
    await updateDeal(dealName, {
      deal_value: total,
      annual_revenue: total,
      products,
    });
  } catch (err) {
    console.warn("Could not sync deal products:", err);
  }
}

let defaultCompanyCache: { company: string; currency: string } | null = null;

export async function getDefaultCompany(): Promise<{ company: string; currency: string }> {
  if (defaultCompanyCache) return defaultCompanyCache;
  try {
    const payload = await proxyRequest(
      'api/resource/Company?fields=["name","default_currency"]&limit_page_length=1',
    );
    const data = unwrapResourceData<Array<{ name: string; default_currency?: string }>>(payload);
    if (Array.isArray(data) && data[0]?.name) {
      defaultCompanyCache = {
        company: data[0].name,
        currency: data[0].default_currency || "",
      };
      if (!defaultCompanyCache.currency) {
        throw new Error("Default company has no default_currency configured.");
      }
      return defaultCompanyCache;
    }
    throw new Error("No company found in backend.");
  } catch (err) {
    defaultCompanyCache = null;
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function listIncoterms(): Promise<{ name: string; title?: string }[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify(["name", "title"]),
    limit_page_length: "0",
    order_by: "name asc",
  });
  const payload = await proxyRequest(`api/resource/Incoterm?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  const rows = Array.isArray(data) ? (data as { name: string; title?: string }[]) : [];
  return rows.filter((r) => r?.name);
}

export async function listCurrencies(): Promise<{ name: string }[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify(["name"]),
    filters: JSON.stringify([["enabled", "=", 1]]),
    limit_page_length: "0",
    order_by: "name asc",
  });
  const payload = await proxyRequest(`api/resource/Currency?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  const rows = Array.isArray(data) ? (data as { name: string }[]) : [];
  return rows.filter((r) => r?.name);
}

export async function getExchangeRate(
  fromCurrency: string,
  toCurrency: string,
  transactionDate: string,
): Promise<number> {
  if (fromCurrency === toCurrency) return 1;
  const query = new URLSearchParams({
    from_currency: fromCurrency,
    to_currency: toCurrency,
    transaction_date: transactionDate,
    args: JSON.stringify({ for_selling: 1 }),
  });
  const payload = await proxyRequest(`api/method/erpnext.setup.utils.get_exchange_rate?${query}`);
  const value = message(payload) as number | string | null | undefined;
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new FrappeApiError(
      500,
      `Could not fetch exchange rate for ${fromCurrency} → ${toCurrency}. Please enter it manually or add a Currency Exchange record in ERP.`,
    );
  }
  return rate;
}

async function resolveQuotationCurrencyFields(
  values: Record<string, unknown>,
): Promise<{ currency: string; conversion_rate: number }> {
  const { currency: companyCurrency } = await getDefaultCompany();
  const currency = String(values["currency"] || companyCurrency);
  const explicit = Number(values["conversion_rate"]);
  if (currency === companyCurrency) {
    return { currency, conversion_rate: Number.isFinite(explicit) && explicit > 0 ? explicit : 1 };
  }
  if (Number.isFinite(explicit) && explicit > 0) {
    return { currency, conversion_rate: explicit };
  }
  const date = String(values["transaction_date"] || new Date().toISOString().split("T")[0]!);
  const conversion_rate = await getExchangeRate(currency, companyCurrency, date);
  return { currency, conversion_rate };
}

export async function createQuotation(values: Record<string, unknown>): Promise<Quotation> {
  const partyName = typeof values["party_name"] === "string" ? values["party_name"].trim() : "";
  let finalParty = partyName;
  if (partyName && (!values["quotation_to"] || values["quotation_to"] === "Customer")) {
    try {
      finalParty = await ensureCustomer(partyName);
    } catch {
      finalParty = partyName;
    }
  }

  const { company, currency: companyCurrency } = await getDefaultCompany();
  const { currency, conversion_rate } = await resolveQuotationCurrencyFields(values);
  const payload = await proxyRequest(`api/resource/${QUOTATION_DOCTYPE}`, {
    method: "POST",
    body: {
      quotation_to: "Customer",
      company: values["company"] || company,
      order_type: "Sales",
      currency,
      selling_price_list: "Standard Selling",
      conversion_rate,
      plc_conversion_rate: 1.0,
      transaction_date: new Date().toISOString().split("T")[0]!,
      ...values,
      party_name: finalParty || values["party_name"],
    },
  });
  const data = unwrapResourceData<unknown>(payload);
  const quotation = (data ?? {}) as Quotation;

  if (values["crm_deal"] && Array.isArray(values["items"]) && values["items"].length > 0) {
    await syncDealProductsFromQuotation(
      String(values["crm_deal"]),
      values["items"] as Array<Record<string, unknown>>,
    );
  }

  return quotation;
}

export async function updateQuotation(
  name: string,
  values: Record<string, unknown>,
): Promise<Quotation> {
  const partyName = typeof values["party_name"] === "string" ? values["party_name"].trim() : "";
  let finalParty = partyName;
  if (partyName && (!values["quotation_to"] || values["quotation_to"] === "Customer")) {
    try {
      finalParty = await ensureCustomer(partyName);
    } catch {
      finalParty = partyName;
    }
  }

  let currencyFields: Record<string, unknown> = {};
  const valuesCurrency = typeof values["currency"] === "string" ? values["currency"].trim() : "";
  if (valuesCurrency) {
    const { currency, conversion_rate } = await resolveQuotationCurrencyFields(values);
    currencyFields = { currency, conversion_rate, plc_conversion_rate: 1.0 };
    // Let explicit manual conversion_rate win
    const explicit = Number(values["conversion_rate"]);
    if (Number.isFinite(explicit) && explicit > 0) {
      currencyFields["conversion_rate"] = explicit;
    }
  }
  const body = {
    ...values,
    ...currencyFields,
    ...(finalParty ? { party_name: finalParty } : {}),
  };

  try {
    const payload = await proxyRequest(
      `api/resource/${QUOTATION_DOCTYPE}/${encodeURIComponent(name)}`,
      {
        method: "PUT",
        body,
      },
    );
    const data = unwrapResourceData<unknown>(payload);
    const quotation = (data ?? {}) as Quotation;

    if (values["crm_deal"] && Array.isArray(values["items"]) && values["items"].length > 0) {
      await syncDealProductsFromQuotation(
        String(values["crm_deal"]),
        values["items"] as Array<Record<string, unknown>>,
      );
    }

    return quotation;
  } catch (err) {
    // If standard PUT fails (e.g. status change on submitted quotation), use frappe.client.set_value
    if (typeof values["status"] === "string") {
      try {
        await proxyRequest("api/method/frappe.client.set_value", {
          method: "POST",
          body: {
            doctype: QUOTATION_DOCTYPE,
            name,
            fieldname: "status",
            value: values["status"],
          },
        });
        return await getQuotation(name);
      } catch {
        // rethrow original
      }
    }
    throw err;
  }
}

export async function submitQuotation(name: string): Promise<Quotation> {
  const payload = await proxyRequest(
    `api/resource/${QUOTATION_DOCTYPE}/${encodeURIComponent(name)}`,
    {
      method: "PUT",
      body: { docstatus: 1 },
    },
  );
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Quotation;
}

export async function cancelQuotation(name: string): Promise<Quotation> {
  const payload = await proxyRequest("api/method/frappe.client.cancel", {
    method: "POST",
    body: { doctype: QUOTATION_DOCTYPE, name },
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as Quotation;
}

export async function declareQuotationLost(
  name: string,
  lostReasons: string[] = [],
  detailedReason?: string,
): Promise<void> {
  let reasons = lostReasons.length > 0 ? lostReasons : [];
  if (reasons.length === 0) {
    try {
      const opts = await getLinkOptions("Quotation Lost Reason");
      if (opts[0]?.name) {
        reasons = [opts[0].name];
      }
    } catch {
      // fallback below
    }
  }
  if (reasons.length === 0) {
    reasons = ["Other"];
  }
  await proxyRequest("api/method/run_doc_method", {
    method: "POST",
    body: {
      dt: QUOTATION_DOCTYPE,
      dn: name,
      doctype: QUOTATION_DOCTYPE,
      method: "declare_enquiry_lost",
      args: {
        lost_reasons_list: reasons.map((r) => ({ lost_reason: r })),
        competitors: [],
        ...(detailedReason ? { detailed_reason: detailedReason } : {}),
      },
    },
  });
}

export async function deleteQuotation(name: string): Promise<void> {
  await proxyRequest(`api/resource/${QUOTATION_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function listSalesOrders(params: ListParams): Promise<SalesOrder[]> {
  const query = new URLSearchParams(buildListQuery({ ...params, search: "" }, "customer"));
  const searchParams = buildMultiFieldSearchParams(params.search, params.filters, [
    "name",
    "customer",
    "customer_name",
  ]);
  if (searchParams.or_filters) query.set("or_filters", searchParams.or_filters);
  const payload = await proxyRequest(`api/resource/${SALES_ORDER_DOCTYPE}?${query.toString()}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as SalesOrder[]) : [];
}

export async function countSalesOrders(
  search = "",
  filters: FrappeFilterTuple[] = [],
): Promise<number> {
  const query = new URLSearchParams({ doctype: SALES_ORDER_DOCTYPE });
  const searchParams = buildMultiFieldSearchParams(search, filters, [
    "name",
    "customer",
    "customer_name",
  ]);
  if (searchParams.filters) query.set("filters", searchParams.filters);
  if (searchParams.or_filters) query.set("or_filters", searchParams.or_filters);
  const payload = await proxyRequest(`api/method/frappe.client.get_count?${query.toString()}`);
  const value = message(payload);
  return typeof value === "number" ? value : Number(value) || 0;
}

export async function getSalesOrder(name: string): Promise<SalesOrder> {
  const payload = await proxyRequest(
    `api/resource/${SALES_ORDER_DOCTYPE}/${encodeURIComponent(name)}`,
  );
  const data = unwrapResourceData<unknown>(payload);
  if (!data || typeof data !== "object") {
    throw new FrappeApiError(500, "Unexpected response for sales order detail.");
  }
  return data as SalesOrder;
}

export async function ensureCustomer(customerName: string): Promise<string> {
  const trimmed = customerName.trim();
  if (!trimmed) return "";
  const cached = knownCustomers.get(trimmed.toLowerCase());
  if (cached) return cached;

  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "customer_name"]),
      limit_page_length: "500",
    });
    const payload = await proxyRequest(`api/resource/Customer?${query.toString()}`);
    const existing = unwrapResourceData<Array<{ name: string; customer_name?: string }>>(payload);
    if (Array.isArray(existing)) {
      for (const c of existing) {
        if (c.name) knownCustomers.set(c.name.trim().toLowerCase(), c.name);
        if (c.customer_name && c.name)
          knownCustomers.set(c.customer_name.trim().toLowerCase(), c.name);
      }
      const match = existing.find(
        (c) =>
          c.name.trim().toLowerCase() === trimmed.toLowerCase() ||
          (c.customer_name && c.customer_name.trim().toLowerCase() === trimmed.toLowerCase()),
      );
      if (match) {
        return match.name;
      }
    }
  } catch {
    // continue to create
  }

  try {
    const payload = await proxyRequest("api/resource/Customer", {
      method: "POST",
      body: {
        customer_name: trimmed,
        customer_type: "Company",
      },
    });
    const data = unwrapResourceData<Record<string, unknown>>(payload);
    if (data && data["name"]) {
      const createdName = String(data["name"]);
      knownCustomers.set(trimmed.toLowerCase(), createdName);
      knownCustomers.set(createdName.toLowerCase(), createdName);
      return createdName;
    }
  } catch (err) {
    console.warn("Could not auto-create Customer in ERP Backend:", err);
  }

  return trimmed;
}

export async function createSalesOrder(values: Record<string, unknown>): Promise<SalesOrder> {
  const customerName = typeof values["customer"] === "string" ? values["customer"].trim() : "";
  let finalCustomer = customerName;
  if (customerName) {
    try {
      finalCustomer = await ensureCustomer(customerName);
    } catch {
      finalCustomer = customerName;
    }
  }

  const { company, currency } = await getDefaultCompany();
  const today = new Date().toISOString().split("T")[0];
  const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];
  const payload = await proxyRequest(`api/resource/${SALES_ORDER_DOCTYPE}`, {
    method: "POST",
    body: {
      company: values["company"] || company,
      order_type: "Sales",
      currency: values["currency"] || currency,
      selling_price_list: "Standard Selling",
      transaction_date: today,
      delivery_date: nextWeek,
      ...values,
      customer: finalCustomer || values["customer"],
    },
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as SalesOrder;
}

export async function submitSalesOrder(name: string): Promise<SalesOrder> {
  const doc = await getSalesOrder(name);
  const payload = await proxyRequest("api/method/frappe.client.submit", {
    method: "POST",
    body: {
      doc: JSON.stringify({ ...doc, doctype: SALES_ORDER_DOCTYPE }),
    },
  });
  const data = message(payload) ?? unwrapResourceData<unknown>(payload);
  return (data ?? doc ?? {}) as SalesOrder;
}

export async function updateSalesOrder(
  name: string,
  values: Record<string, unknown>,
): Promise<SalesOrder> {
  const customerName = typeof values["customer"] === "string" ? values["customer"].trim() : "";
  let finalCustomer = customerName;
  if (customerName) {
    try {
      finalCustomer = await ensureCustomer(customerName);
    } catch {
      finalCustomer = customerName;
    }
  }

  const payload = await proxyRequest(
    `api/resource/${SALES_ORDER_DOCTYPE}/${encodeURIComponent(name)}`,
    {
      method: "PUT",
      body: {
        ...values,
        ...(finalCustomer ? { customer: finalCustomer } : {}),
      },
    },
  );
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as SalesOrder;
}

export async function cancelSalesOrder(name: string): Promise<SalesOrder> {
  const payload = await proxyRequest("api/method/frappe.client.cancel", {
    method: "POST",
    body: { doctype: SALES_ORDER_DOCTYPE, name },
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as SalesOrder;
}

export async function deleteSalesOrder(name: string): Promise<void> {
  await proxyRequest(`api/resource/${SALES_ORDER_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function createSalesOrderFromQuotation(
  quotation: Quotation,
  deliveryDate?: string,
): Promise<SalesOrder> {
  const fullQuotation =
    quotation.items && quotation.items.length > 0 ? quotation : await getQuotation(quotation.name);

  const { company, currency } = await getDefaultCompany();
  const today = new Date().toISOString().split("T")[0];
  const delDate = deliveryDate || new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0];

  const items = (fullQuotation.items ?? []).map((item) => ({
    item_code: item.item_code,
    item_name: item.item_name,
    qty: item.qty,
    rate: item.rate,
    amount: item.amount || item.qty * item.rate,
    delivery_date: delDate,
    prevdoc_docname: fullQuotation.name,
    prevdoc_doctype: "Quotation",
  }));

  const payload = await createSalesOrder({
    customer: fullQuotation.party_name,
    company: fullQuotation.company || company,
    transaction_date: today,
    delivery_date: delDate,
    order_type: "Sales",
    currency: fullQuotation.currency || currency,
    conversion_rate: fullQuotation.conversion_rate,
    plc_conversion_rate: fullQuotation.plc_conversion_rate,
    selling_price_list: fullQuotation.selling_price_list || "Standard Selling",
    incoterm: fullQuotation.incoterm,
    named_place: fullQuotation.named_place,
    items,
  });

  return payload;
}

// ---------------------------------------------------------------------------
// Extended Sales Order Reference Data, Customer Details, Workflow & Assign
// ---------------------------------------------------------------------------

export interface CompanyOption {
  name: string;
  default_currency: string;
  default_warehouse?: string | null;
  default_cash_account?: string | null;
  default_bank_account?: string | null;
  default_receivable_account?: string | null;
  default_payable_account?: string | null;
}

export interface EmployeeOption {
  name: string;
  employee_name?: string | null;
  user_id?: string | null;
}

export interface SellingPriceListOption {
  name: string;
  currency: string;
  selling: number;
  enabled: number;
}

export interface PartyDetails {
  name: string;
  companyName: string;
  postalAddress: string;
  phoneNo: string;
  faxNo: string;
  email: string;
  ntn: string;
}

export interface AddressOption {
  docName: string;
  label: string;
  addressType?: string;
  isPrimary?: boolean;
  isShipping?: boolean;
  details: PartyDetails;
}

export interface CustomerDetailsOption {
  docName: string;
  displayName: string;
  taxId: string;
  billTo: Partial<PartyDetails>;
  shipTo: Partial<PartyDetails>;
  billToAddresses: AddressOption[];
  shipToAddresses: AddressOption[];
  emails: string[];
}

export interface ItemPriceOption {
  name: string;
  item_code: string;
  price_list: string;
  price_list_rate: number;
  uom?: string | null;
  valid_from?: string | null;
  valid_upto?: string | null;
  selling?: number;
}

export interface WorkflowTransition {
  state: string;
  action: string;
  next_state: string;
  allowed: string;
  condition?: string | null;
}

export interface AssignmentUserOption {
  name: string;
  full_name?: string;
  email?: string | null;
}

export interface AssignmentUserGroupOption {
  name: string;
}

export async function listCompanies(): Promise<CompanyOption[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify([
      "name",
      "default_currency",
      "default_warehouse",
      "default_cash_account",
      "default_bank_account",
      "default_receivable_account",
      "default_payable_account",
    ]),
    limit_page_length: "100",
    order_by: "name asc",
  });
  const payload = await proxyRequest(`api/resource/Company?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as CompanyOption[]) : [];
}

export async function listEmployees(): Promise<EmployeeOption[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify(["name", "employee_name", "user_id"]),
    limit_page_length: "500",
    order_by: "employee_name asc",
  });
  const payload = await proxyRequest(`api/resource/Employee?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as EmployeeOption[]) : [];
}

export async function listPaymentTerms(): Promise<
  Array<{
    name: string;
    payment_term_name: string;
    due_date_based_on: string;
    credit_days: number | null;
    credit_months: number | null;
  }>
> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify([
        "name",
        "payment_term_name",
        "due_date_based_on",
        "credit_days",
        "credit_months",
      ]),
      limit_page_length: "500",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Payment Term?${query}`);
    const data = unwrapResourceData<unknown>(payload);
    return Array.isArray(data)
      ? (data as Array<{
          name: string;
          payment_term_name: string;
          due_date_based_on: string;
          credit_days: number | null;
          credit_months: number | null;
        }>)
      : [];
  } catch {
    return [];
  }
}

export async function listSellingPriceLists(): Promise<SellingPriceListOption[]> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "currency", "selling", "enabled"]),
      filters: JSON.stringify([
        ["selling", "=", 1],
        ["enabled", "=", 1],
      ]),
      limit_page_length: "200",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Price List?${query}`);
    const data = unwrapResourceData<unknown>(payload);
    const rows = Array.isArray(data) ? (data as SellingPriceListOption[]) : [];
    return rows.filter((p) => Number(p.selling) === 1 && Number(p.enabled) === 1);
  } catch {
    return [];
  }
}

export async function getItemUoms(itemCode: string): Promise<string[]> {
  try {
    const payload = await proxyRequest(
      `api/resource/${ITEM_DOCTYPE}/${encodeURIComponent(itemCode)}`,
    );
    const item = unwrapResourceData<{
      stock_uom?: string;
      uoms?: Array<{ uom?: string }>;
    }>(payload);
    if (!item) return [];
    return [
      ...new Set(
        [item.stock_uom, ...(item.uoms ?? []).map((r) => r.uom)].filter(
          (v): v is string => Boolean(v?.trim()),
        ),
      ),
    ];
  } catch {
    return [];
  }
}

export async function getItemPrices(
  itemCode: string,
  priceList: string,
): Promise<ItemPriceOption[]> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify([
        "name",
        "item_code",
        "price_list",
        "price_list_rate",
        "uom",
        "valid_from",
        "valid_upto",
        "selling",
      ]),
      filters: JSON.stringify([
        ["item_code", "=", itemCode],
        ["price_list", "=", priceList],
        ["selling", "=", 1],
      ]),
      limit_page_length: "100",
    });
    const payload = await proxyRequest(`api/resource/Item Price?${query}`);
    const data = unwrapResourceData<unknown>(payload);
    return Array.isArray(data) ? (data as ItemPriceOption[]) : [];
  } catch {
    return [];
  }
}

export async function getCustomerDetails(docName: string): Promise<CustomerDetailsOption> {
  const [customerPayload, partyDetailsPayload] = await Promise.all([
    proxyRequest(`api/resource/Customer/${encodeURIComponent(docName)}`),
    proxyRequest("api/method/erpnext.accounts.party.get_party_details", {
      method: "POST",
      body: {
        party_type: "Customer",
        party: docName,
        doctype: SALES_ORDER_DOCTYPE,
      },
    }).catch(() => null),
  ]);
  const customerDoc = unwrapResourceData<Record<string, unknown>>(customerPayload) ?? {};
  const partyDetails = (partyDetailsPayload ? message(partyDetailsPayload) : null) as
    | Record<string, unknown>
    | null;

  const linkedAddresses = async (): Promise<string[]> => {
    try {
      const query = new URLSearchParams({
        fields: JSON.stringify(["name"]),
        filters: JSON.stringify([
          ["Dynamic Link", "link_doctype", "=", "Customer"],
          ["Dynamic Link", "link_name", "=", docName],
        ]),
        limit_page_length: "50",
      });
      const payload = await proxyRequest(`api/resource/Address?${query}`);
      const rows = unwrapResourceData<Array<{ name: string }>>(payload);
      return Array.isArray(rows) ? rows.map((r) => String(r.name)) : [];
    } catch {
      return [];
    }
  };

  const addressNames = await linkedAddresses();

  const directAddress = [
    customerDoc["customer_primary_address"],
    customerDoc["primary_address"],
    partyDetails?.["customer_address"],
    partyDetails?.["shipping_address_name"],
  ]
    .filter((v): v is string => typeof v === "string" && Boolean(v.trim()))
    .map((v) => v.trim());

  const allAddressNames = [...new Set([...directAddress, ...addressNames])];
  const addresses: AddressOption[] = (
    await Promise.all(
      allAddressNames.map(async (addrName): Promise<AddressOption | null> => {
        try {
          const res = await proxyRequest(`api/resource/Address/${encodeURIComponent(addrName)}`);
          const a = unwrapResourceData<Record<string, unknown>>(res);
          if (!a) return null;
          const details: PartyDetails = {
            name: String(a["address_title"] ?? a["name"] ?? ""),
            companyName: String(a["address_title"] ?? ""),
            postalAddress: [
              a["address_line1"],
              a["address_line2"],
              a["city"],
              a["state"],
              a["pincode"],
              a["country"],
            ]
              .filter(Boolean)
              .join(", "),
            phoneNo: String(a["phone"] ?? partyDetails?.["contact_mobile"] ?? ""),
            faxNo: String(a["fax"] ?? ""),
            email: String(a["email_id"] ?? partyDetails?.["contact_email"] ?? ""),
            ntn: String(customerDoc["tax_id"] ?? ""),
          };
          return {
            docName: addrName,
            label: String(a["address_title"] ?? addrName),
            addressType: String(a["address_type"] ?? ""),
            isPrimary: a["is_primary_address"] === 1 || a["is_primary_address"] === true,
            isShipping: a["is_shipping_address"] === 1 || a["is_shipping_address"] === true,
            details,
          };
        } catch {
          return null;
        }
      }),
    )
  ).filter((x): x is AddressOption => x !== null);

  // Collect emails from ERPNext party details, Customer doc, and linked ERP Addresses
  // (avoiding api/resource/Contact which routes to CRM backend dev03).
  const emails = [
    ...new Set(
      [
        partyDetails?.["contact_email"],
        customerDoc["email_id"],
        ...addresses.map((a) => a.details.email),
      ]
        .filter((e): e is string => typeof e === "string" && Boolean(e.trim()))
        .map((e) => e.trim()),
    ),
  ];

  const billToAddresses = [...addresses].sort(
    (a, b) =>
      Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)) ||
      Number((b.addressType ?? "").toLowerCase() === "billing") -
        Number((a.addressType ?? "").toLowerCase() === "billing"),
  );
  const shipToAddresses = [...addresses].sort(
    (a, b) =>
      Number(Boolean(b.isShipping) || (b.addressType ?? "").toLowerCase() === "shipping") -
        Number(Boolean(a.isShipping) || (a.addressType ?? "").toLowerCase() === "shipping") ||
      Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)),
  );

  return {
    docName,
    displayName: String(customerDoc["customer_name"] ?? customerDoc["name"] ?? docName),
    taxId: String(customerDoc["tax_id"] ?? ""),
    billTo: billToAddresses[0]?.details ?? {},
    shipTo: shipToAddresses[0]?.details ?? {},
    billToAddresses,
    shipToAddresses,
    emails,
  };
}

export async function getSalesOrderLinkedStatuses(
  orderName: string,
): Promise<{ deliveryNotes: string; invoices: string }> {
  const fetchLinked = async (doctype: "Delivery Note" | "Sales Invoice") => {
    try {
      const childField = doctype === "Delivery Note" ? "against_sales_order" : "sales_order";
      const childDt = doctype === "Delivery Note" ? "Delivery Note Item" : "Sales Invoice Item";
      const query = new URLSearchParams({
        fields: JSON.stringify(["name", "status", "docstatus"]),
        filters: JSON.stringify([[childDt, childField, "=", orderName]]),
        limit_page_length: "50",
      });
      const payload = await proxyRequest(`api/resource/${doctype}?${query}`);
      const rows = unwrapResourceData<Array<{ name: string; status?: string; docstatus: number }>>(
        payload,
      );
      if (!Array.isArray(rows) || rows.length === 0) return "—";
      return [
        ...new Set(
          rows.map((r) => r.status || (r.docstatus === 1 ? "Submitted" : r.docstatus === 2 ? "Cancelled" : "Draft")),
        ),
      ].join(", ");
    } catch {
      return "Not available";
    }
  };
  const [deliveryNotes, invoices] = await Promise.all([
    fetchLinked("Delivery Note"),
    fetchLinked("Sales Invoice"),
  ]);
  return { deliveryNotes, invoices };
}

export async function getSalesOrderWorkflowTransitions(
  order: SalesOrder,
): Promise<WorkflowTransition[]> {
  try {
    const payload = await proxyRequest("api/method/frappe.model.workflow.get_transitions", {
      method: "POST",
      body: {
        doctype: SALES_ORDER_DOCTYPE,
        doc: JSON.stringify({ ...order, doctype: SALES_ORDER_DOCTYPE }),
      },
    });
    const res = message(payload);
    return Array.isArray(res) ? (res as WorkflowTransition[]) : [];
  } catch {
    return [];
  }
}

export async function applySalesOrderWorkflow(
  orderName: string,
  action: string,
): Promise<SalesOrder> {
  await proxyRequest("api/method/frappe.model.workflow.apply_workflow", {
    method: "POST",
    body: {
      doctype: SALES_ORDER_DOCTYPE,
      doc: JSON.stringify({ doctype: SALES_ORDER_DOCTYPE, name: orderName }),
      action,
    },
  });
  return getSalesOrder(orderName);
}

export async function getSalesOrderAssignmentOptions(): Promise<{
  users: AssignmentUserOption[];
  userGroups: AssignmentUserGroupOption[];
}> {
  const [usersRes, groupsRes] = await Promise.all([
    proxyRequest("api/method/crm.api.session.get_users", { method: "POST", body: {} }).catch(
      () => null,
    ),
    proxyRequest(
      `api/resource/User Group?${new URLSearchParams({
        fields: JSON.stringify(["name"]),
        limit_page_length: "200",
      })}`,
    ).catch(() => null),
  ]);
  const rawUsersMsg = usersRes ? message(usersRes) : [];
  const rawUsersList: Array<Record<string, unknown>> =
    Array.isArray(rawUsersMsg) && Array.isArray(rawUsersMsg[0])
      ? (rawUsersMsg[0] as Array<Record<string, unknown>>)
      : Array.isArray(rawUsersMsg)
        ? (rawUsersMsg as Array<Record<string, unknown>>)
        : [];
  const users: AssignmentUserOption[] = rawUsersList
    .filter((u) => u && typeof u === "object" && !Array.isArray(u))
    .map((u) => ({
      name: String(u["name"] || u["email"] || ""),
      full_name: String(u["full_name"] || u["name"] || ""),
      email: typeof u["email"] === "string" ? u["email"] : null,
    }))
    .filter((u) => u.name);
  const rawGroups = groupsRes ? unwrapResourceData<AssignmentUserGroupOption[]>(groupsRes) : [];
  const userGroups = Array.isArray(rawGroups) ? rawGroups : [];
  return { users, userGroups };
}

export async function getUserGroupMembers(groupName: string): Promise<string[]> {
  const payload = await proxyRequest(`api/resource/User Group/${encodeURIComponent(groupName)}`);
  const group = unwrapResourceData<{
    user_group_members?: Array<{ user?: string | null }>;
  }>(payload);
  return [
    ...new Set(
      (group?.user_group_members ?? [])
        .map((m) => m.user?.trim())
        .filter((u): u is string => Boolean(u)),
    ),
  ];
}

export async function assignSalesOrder(
  name: string,
  assignment: {
    assignTo: string[];
    date: string;
    priority: "Low" | "Medium" | "High";
    description: string;
  },
): Promise<Record<string, unknown>> {
  const payload = await proxyRequest("api/method/frappe.desk.form.assign_to.add", {
    method: "POST",
    body: {
      doctype: SALES_ORDER_DOCTYPE,
      name,
      assign_to: JSON.stringify(assignment.assignTo),
      date: assignment.date || null,
      priority: assignment.priority,
      description: assignment.description,
      notify: true,
    },
  });
  return (payload as Record<string, unknown>) ?? {};
}

export async function getSalesOrderAttachments(
  name: string,
): Promise<Array<{ name: string; file_name?: string }>> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "file_name"]),
      filters: JSON.stringify([
        ["attached_to_doctype", "=", SALES_ORDER_DOCTYPE],
        ["attached_to_name", "=", name],
      ]),
      limit_page_length: "100",
    });
    const payload = await proxyRequest(`api/resource/File?${query}`);
    const data = unwrapResourceData<Array<{ name: string; file_name?: string }>>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function getDefaultOutgoingEmailSender(): Promise<string> {
  const query = new URLSearchParams({
    fields: JSON.stringify(["name", "email_id", "enable_outgoing", "default_outgoing"]),
    filters: JSON.stringify([
      ["enable_outgoing", "=", 1],
      ["default_outgoing", "=", 1],
    ]),
    limit_page_length: "10",
  });
  const payload = await proxyRequest(`api/resource/Email Account?${query}`);
  const accounts = unwrapResourceData<Array<{ email_id?: string }>>(payload) ?? [];
  const senders = [
    ...new Set(
      accounts
        .map((a) => a.email_id?.trim())
        .filter((e): e is string => Boolean(e)),
    ),
  ];
  if (senders.length !== 1) {
    throw new Error(
      senders.length
        ? "ERPNext has more than one default outgoing email sender."
        : "ERPNext has no enabled default outgoing email sender.",
    );
  }
  return senders[0]!;
}

export async function emailSalesOrderAssignment(args: {
  name: string;
  sender: string;
  recipients: string[];
  attachmentNames: string[];
  description: string;
}): Promise<void> {
  const escapeHtml = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (ch) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[ch] ?? ch,
    );

  await proxyRequest("api/method/frappe.core.doctype.communication.email.make", {
    method: "POST",
    body: {
      doctype: SALES_ORDER_DOCTYPE,
      name: args.name,
      sender: args.sender,
      recipients: args.recipients.join(", "),
      subject: `Sales Order ${args.name} assigned to you`,
      content: args.description
        ? `<p>${escapeHtml(args.description)}</p><p>Sales Order: ${escapeHtml(args.name)}</p>`
        : `<p>Sales Order ${escapeHtml(args.name)} has been assigned to you.</p>`,
      attachments: args.attachmentNames,
    },
  });
}

// ---------------------------------------------------------------------------
// Comments API
// ---------------------------------------------------------------------------
export interface CrmComment {
  name: string;
  comment_by?: string;
  comment_email?: string;
  content: string;
  creation: string;
  reference_doctype?: string;
  reference_name?: string;
}

export async function listComments(
  referenceDoctype: string,
  referenceName: string,
): Promise<CrmComment[]> {
  try {
    const filters = JSON.stringify([
      ["reference_doctype", "=", referenceDoctype],
      ["reference_name", "=", referenceName],
      ["comment_type", "=", "Comment"],
    ]);
    const fields = JSON.stringify(["name", "comment_by", "comment_email", "content", "creation"]);
    const query = new URLSearchParams({
      filters,
      fields,
      order_by: "creation desc",
      limit: "50",
    });
    const payload = await proxyRequest(`api/resource/${COMMENT_DOCTYPE}?${query.toString()}`);
    const data = unwrapResourceData<unknown>(payload);
    return Array.isArray(data) ? (data as CrmComment[]) : [];
  } catch {
    return [];
  }
}

export async function addComment(args: {
  referenceDoctype: string;
  referenceName: string;
  content: string;
  commentBy?: string;
  commentEmail?: string;
}): Promise<CrmComment> {
  const payload = await proxyRequest("api/method/frappe.desk.form.utils.add_comment", {
    method: "POST",
    body: {
      reference_doctype: args.referenceDoctype,
      reference_name: args.referenceName,
      content: args.content,
      ...(args.commentBy ? { comment_by: args.commentBy } : {}),
      ...(args.commentEmail ? { comment_email: args.commentEmail } : {}),
    },
  });
  const data = (message(payload) ?? {}) as CrmComment;
  return data;
}

export async function deleteComment(name: string): Promise<void> {
  await proxyRequest(`api/resource/${COMMENT_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

// ---------------------------------------------------------------------------
// Attachments API
// ---------------------------------------------------------------------------
export interface CrmAttachment {
  name: string;
  file_name: string;
  file_url: string;
  file_size?: number;
  creation?: string;
  attached_to_doctype?: string;
  attached_to_name?: string;
}

export async function listAttachments(
  attachedToDocType: string,
  attachedToName: string,
): Promise<CrmAttachment[]> {
  try {
    const filters = JSON.stringify([
      ["attached_to_doctype", "=", attachedToDocType],
      ["attached_to_name", "=", attachedToName],
    ]);
    const fields = JSON.stringify(["name", "file_name", "file_url", "file_size", "creation"]);
    const query = new URLSearchParams({
      filters,
      fields,
      order_by: "creation desc",
      limit: "50",
    });
    const payload = await proxyRequest(`api/resource/${FILE_DOCTYPE}?${query.toString()}`);
    const data = unwrapResourceData<unknown>(payload);
    return Array.isArray(data) ? (data as CrmAttachment[]) : [];
  } catch {
    return [];
  }
}

/** Normalize a Frappe file URL into an app-origin proxied path. */
export function proxiedFileUrl(fileUrl: string | null | undefined): string {
  if (!fileUrl) return "";
  try {
    if (/^https?:\/\//i.test(fileUrl)) {
      const u = new URL(fileUrl);
      return u.pathname + u.search;
    }
  } catch {
    // fall through
  }
  return fileUrl;
}

export async function deleteAttachment(name: string): Promise<void> {
  await proxyRequest(`api/resource/${FILE_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function updateAttachment(
  name: string,
  attachedToDocType: string,
  attachedToName: string,
): Promise<void> {
  await proxyRequest(`api/resource/${FILE_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "PUT",
    body: { attached_to_doctype: attachedToDocType, attached_to_name: attachedToName },
  });
}

// ---------------------------------------------------------------------------
// CRM Task API
// ---------------------------------------------------------------------------
export interface CrmTask {
  name: string;
  title: string;
  status: "Open" | "In Progress" | "Completed" | "Cancelled" | string;
  priority: "Low" | "Medium" | "High" | "Urgent" | string;
  due_date?: string | undefined;
  assigned_to?: string | undefined;
  reference_doctype?: string | undefined;
  reference_docname?: string | undefined;
  description?: string | undefined;
  creation?: string | undefined;
  modified?: string | undefined;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// CRM Note API
// ---------------------------------------------------------------------------
export interface CrmNote {
  name: string;
  title: string;
  content?: string;
  reference_doctype?: string;
  reference_docname?: string;
  is_pinned?: number | boolean;
  owner?: string;
  creation?: string;
  modified?: string;
}

export async function listNotes(
  params: {
    search?: string | undefined;
    reference_doctype?: string | undefined;
    reference_docname?: string | undefined;
  } = {},
): Promise<CrmNote[]> {
  try {
    const filters: Array<[string, string, string]> = [];
    if (params.search) {
      filters.push(["title", "like", `%${params.search}%`]);
    }
    if (params.reference_doctype && params.reference_docname) {
      filters.push(["reference_doctype", "=", params.reference_doctype]);
      filters.push(["reference_docname", "=", params.reference_docname]);
    }
    const query = new URLSearchParams({
      fields: JSON.stringify([
        "name",
        "title",
        "content",
        "reference_doctype",
        "reference_docname",
        "owner",
        "is_pinned",
        "creation",
        "modified",
      ]),
      order_by: "modified desc",
      limit_page_length: "50",
    });
    if (filters.length > 0) query.set("filters", JSON.stringify(filters));

    const payload = await proxyRequest(`api/resource/${NOTE_DOCTYPE}?${query.toString()}`);
    const data = unwrapResourceData<unknown>(payload);
    return Array.isArray(data) ? (data as CrmNote[]) : [];
  } catch {
    return [];
  }
}

export async function createNote(values: Record<string, unknown>): Promise<CrmNote> {
  const payload = await proxyRequest(`api/resource/${NOTE_DOCTYPE}`, {
    method: "POST",
    body: values,
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as CrmNote;
}

export async function updateNote(name: string, values: Record<string, unknown>): Promise<CrmNote> {
  const payload = await proxyRequest(`api/resource/${NOTE_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "PUT",
    body: values,
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as CrmNote;
}

export async function deleteNote(name: string): Promise<void> {
  await proxyRequest(`api/resource/${NOTE_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

// ---------------------------------------------------------------------------
// CRM Call Log API
// ---------------------------------------------------------------------------
export interface CrmCallLog {
  name: string;
  type?: "Incoming" | "Outgoing" | string | undefined;
  status?:
    | "Initiated"
    | "Ringing"
    | "In Progress"
    | "Completed"
    | "Failed"
    | "Busy"
    | "No Answer"
    | "Queued"
    | "Canceled"
    | string
    | undefined;
  duration?: number | undefined;
  from?: string | undefined;
  to?: string | undefined;
  caller?: string | undefined;
  receiver?: string | undefined;
  note?: string | undefined;
  summary?: string | undefined;
  reference_doctype?: string | undefined;
  reference_docname?: string | undefined;
  creation?: string | undefined;
}

export async function listCallLogs(
  params: {
    search?: string | undefined;
    reference_doctype?: string | undefined;
    reference_docname?: string | undefined;
  } = {},
): Promise<CrmCallLog[]> {
  try {
    const filters: Array<[string, string, string]> = [];
    if (params.reference_doctype && params.reference_docname) {
      filters.push(["reference_doctype", "=", params.reference_doctype]);
      filters.push(["reference_docname", "=", params.reference_docname]);
    }
    const query = new URLSearchParams({
      fields: JSON.stringify([
        "name",
        "type",
        "status",
        "duration",
        "from",
        "to",
        "caller",
        "receiver",
        "note",
        "reference_doctype",
        "reference_docname",
        "creation",
      ]),
      order_by: "creation desc",
      limit_page_length: "50",
    });
    if (filters.length > 0) query.set("filters", JSON.stringify(filters));

    const payload = await proxyRequest(`api/resource/${CALL_LOG_DOCTYPE}?${query.toString()}`);
    const data = unwrapResourceData<unknown>(payload);
    if (!Array.isArray(data)) return [];
    return data.map((r) => {
      const rec = r as Record<string, unknown>;
      return {
        ...rec,
        summary: String(rec["note"] || rec["summary"] || ""),
      } as unknown as CrmCallLog;
    });
  } catch {
    return [];
  }
}

export async function createCallLog(values: Partial<CrmCallLog>): Promise<CrmCallLog> {
  const to = (values.to || "").trim();
  // `from` is a Phone field (mandatory). Fall back to the called number when the
  // caller did not supply one, so creation does not fail validation.
  let from = (values.from || "").trim();
  if (!from && to) from = to;
  if (!to) {
    throw new Error("A To Number is required to log a call.");
  }
  // `caller`/`receiver` are the User links for identity.
  let caller = values.caller || "";
  if (!caller) {
    try {
      const { fetchSession } = await import("./auth-client");
      const session = await fetchSession();
      caller = session?.user ?? session?.name ?? "";
    } catch {
      caller = "";
    }
  }
  const summaryText = (values.summary || values.note || "").trim();
  let noteLink = values.note;
  if (summaryText) {
    try {
      const createdNote = await createNote({
        title: `Call Note (${values.type || "Call"} - ${to || from})`,
        content: summaryText,
        reference_doctype: values.reference_doctype || null,
        reference_docname: values.reference_docname || null,
      });
      if (createdNote && createdNote.name) {
        noteLink = createdNote.name;
      }
    } catch {
      // ignore
    }
  }

  const payload = await proxyRequest(`api/resource/${CALL_LOG_DOCTYPE}`, {
    method: "POST",
    body: {
      type: values.type || "Outgoing",
      status: values.status || "Completed",
      duration: values.duration ?? 0,
      to,
      from,
      caller: caller || undefined,
      receiver: values.receiver || undefined,
      note: noteLink || undefined,
      summary: summaryText || undefined,
      reference_doctype: values.reference_doctype || null,
      reference_docname: values.reference_docname || null,
    },
  });
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as CrmCallLog;
}

export async function updateCallLog(
  name: string,
  values: Partial<CrmCallLog>,
): Promise<CrmCallLog> {
  const summaryText = (values.summary || values.note || "").trim();
  let noteLink = values.note;
  if (summaryText && !noteLink) {
    try {
      const createdNote = await createNote({
        title: `Call Note (${values.type || "Call"})`,
        content: summaryText,
        reference_doctype: values.reference_doctype || null,
        reference_docname: values.reference_docname || null,
      });
      if (createdNote && createdNote.name) {
        noteLink = createdNote.name;
      }
    } catch {
      // ignore
    }
  }

  const payload = await proxyRequest(
    `api/resource/${CALL_LOG_DOCTYPE}/${encodeURIComponent(name)}`,
    {
      method: "PUT",
      body: {
        ...(values.type ? { type: values.type } : {}),
        ...(values.status ? { status: values.status } : {}),
        ...(values.duration !== undefined ? { duration: values.duration } : {}),
        ...(values.to !== undefined ? { to: values.to } : {}),
        ...(values.from !== undefined ? { from: values.from } : {}),
        ...(noteLink ? { note: noteLink } : {}),
        ...(summaryText ? { summary: summaryText } : {}),
        ...(values.reference_doctype !== undefined
          ? { reference_doctype: values.reference_doctype }
          : {}),
        ...(values.reference_docname !== undefined
          ? { reference_docname: values.reference_docname }
          : {}),
      },
    },
  );
  const data = unwrapResourceData<unknown>(payload);
  return (data ?? {}) as CrmCallLog;
}

export async function deleteCallLog(name: string): Promise<void> {
  await proxyRequest(`api/resource/${CALL_LOG_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

// ---------------------------------------------------------------------------
// Email / Communication API
// ---------------------------------------------------------------------------
export interface RecordEmail {
  name: string;
  subject: string;
  content: string;
  sender: string;
  sender_full_name?: string;
  recipients: string;
  communication_date: string;
  sent_or_received: "Sent" | "Received";
  delivery_status?: string;
  creation: string;
}

export async function getRecordEmails(
  referenceDoctype: string,
  referenceName: string,
): Promise<RecordEmail[]> {
  const query = new URLSearchParams();
  query.set(
    "filters",
    JSON.stringify([
      ["reference_doctype", "=", referenceDoctype],
      ["reference_name", "=", referenceName],
      ["communication_medium", "=", "Email"],
    ]),
  );
  query.set(
    "fields",
    JSON.stringify([
      "name",
      "subject",
      "content",
      "sender",
      "sender_full_name",
      "recipients",
      "communication_date",
      "sent_or_received",
      "delivery_status",
      "creation",
    ]),
  );
  query.set("order_by", "creation desc");
  query.set("limit_page_length", "100");

  const payload = await proxyRequest(`api/resource/${COMMUNICATION_DOCTYPE}?${query.toString()}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as RecordEmail[]) : [];
}

import { wrapInProfessionalEmailHtml } from "./email-formatter";

export async function sendEmail(args: {
  recipients: string;
  subject: string;
  content: string;
  doctype?: string;
  docname?: string;
  now?: boolean;
}): Promise<void> {
  const finalContent =
    args.content.startsWith("<!DOCTYPE") || args.content.startsWith("<div style=")
      ? args.content
      : wrapInProfessionalEmailHtml({
          subject: args.subject,
          body: args.content,
          referenceDoctype: args.doctype,
          referenceName: args.docname,
        });

  try {
    await proxyRequest("api/method/frappe.core.doctype.communication.email.make", {
      method: "POST",
      body: {
        recipients: args.recipients,
        subject: args.subject,
        content: finalContent,
        doctype: args.doctype,
        name: args.docname,
        send_email: 1,
        now: 1,
      },
    });
  } catch (err) {
    // If outgoing email is not configured on Frappe bench, fallback to creating Communication entry
    try {
      await proxyRequest(`api/resource/${COMMUNICATION_DOCTYPE}`, {
        method: "POST",
        body: {
          communication_type: "Communication",
          communication_medium: "Email",
          recipients: args.recipients,
          subject: args.subject,
          content: finalContent,
          reference_doctype: args.doctype,
          reference_name: args.docname,
          sent_or_received: "Sent",
        },
      });
    } catch {
      throw err;
    }
  }
}

export async function deleteEmail(name: string): Promise<void> {
  await proxyRequest(`api/resource/${COMMUNICATION_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export interface DashboardFilter {
  from_date: string;
  to_date: string;
  user?: string | null;
}

export interface DashboardWidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  i: string;
}

export interface DashboardNumberChartData {
  title: string;
  tooltip?: string;
  value: number;
  delta?: number;
  deltaSuffix?: string;
  prefix?: string;
  suffix?: string;
  negativeIsBetter?: boolean;
}

export interface DashboardAxisChartData {
  title: string;
  subtitle?: string;
  xAxis?: {
    title?: string;
    key: string;
    type?: string;
    timeGrain?: string;
  };
  yAxis?: {
    title?: string;
  };
  y2Axis?: {
    title?: string;
  };
  swapXY?: boolean;
  series?: Array<{
    name: string;
    type?: string;
    showDataPoints?: boolean;
    axis?: string;
    echartOptions?: Record<string, unknown>;
  }>;
  data: Array<Record<string, unknown>>;
}

export interface DashboardDonutChartData {
  title: string;
  subtitle?: string;
  categoryColumn: string;
  valueColumn: string;
  data: Array<Record<string, unknown>>;
}

export interface DashboardWidget {
  name: string;
  type: "number_chart" | "axis_chart" | "donut_chart" | "spacer";
  tooltip?: string;
  layout: DashboardWidgetLayout;
  data?: DashboardNumberChartData | DashboardAxisChartData | DashboardDonutChartData | null;
}

export interface CrmUser {
  name: string;
  email: string;
  full_name: string;
  first_name?: string;
  last_name?: string | null;
  user_image?: string | null;
  role?: string;
  roles?: string[];
  session_user?: boolean;
}

export async function getCrmDashboard(filter: DashboardFilter): Promise<DashboardWidget[]> {
  const payload = await proxyRequest("api/method/crm.api.dashboard.get_dashboard", {
    method: "POST",
    body: {
      from_date: filter.from_date,
      to_date: filter.to_date,
      user: filter.user ?? null,
    },
  });
  const res = message(payload);
  return Array.isArray(res) ? (res as DashboardWidget[]) : [];
}

export async function getCrmUsers(): Promise<CrmUser[]> {
  try {
    const payload = await proxyRequest("api/method/crm.api.session.get_users", {
      method: "POST",
      body: { include_all: 1 },
    });
    const res = message(payload);
    if (Array.isArray(res) && Array.isArray(res[0])) {
      return res[0] as CrmUser[];
    }
  } catch {
    // handled
  }
  return [];
}

export interface CrmActivityEvent {
  activity_type: string;
  creation: string;
  owner: string;
  data: unknown;
  is_lead?: boolean;
  other_versions?: Array<Record<string, unknown>>;
}

export async function getRecordActivities(
  doctype: string,
  name: string,
): Promise<CrmActivityEvent[]> {
  try {
    const payload = await proxyRequest("api/method/crm.api.activities.get_activities", {
      method: "POST",
      body: { doctype, name },
    });
    const res = message(payload);
    if (Array.isArray(res) && Array.isArray(res[0])) {
      return res[0] as CrmActivityEvent[];
    }
  } catch {
    // handled
  }
  return [];
}

export async function getActivityCounts(
  doctype: "CRM Deal" | "CRM Lead",
): Promise<Record<string, number>> {
  const payload = await proxyRequest("api/method/custom_crm_sync.api.stats.get_activity_counts", {
    method: "POST",
    body: { doctype },
  });
  const res = message(payload) as { counts?: Record<string, number> } | undefined;
  return res?.counts && typeof res.counts === "object" ? res.counts : {};
}

import {
  type UserNotificationSettings,
  type FrappeUserNotificationRow,
  fromFrappeUserRow,
  toFrappeUserRow,
  getLocalUserNotificationSettings,
  saveLocalUserNotificationSettings,
} from "./notification-settings";

export type { UserNotificationSettings, FrappeUserNotificationRow };

// ---------------------------------------------------------------------------
// Hierarchy-based Email Notifications
// ---------------------------------------------------------------------------

export interface HierarchyNode {
  name: string;
  label: string;
  parent: string;
  is_group: number;
  user?: string;
  email?: string;
}

export type NotificationDeliveryMode = "instant" | "scheduled" | "interval";

export interface ServerNotificationSettings {
  enabled: boolean | number;
  mode: "Direct Parent" | "All Ancestors" | "Selected Nodes";
  selected_nodes: string[];
}

export interface GetNotificationSettingsResponse {
  settings: ServerNotificationSettings;
  tree: HierarchyNode[];
}

export interface PreviewRecipientsResponse {
  recipients: string[];
  count: number;
}

export async function getNotificationSettings(): Promise<GetNotificationSettingsResponse> {
  const payload = await proxyRequest(
    "api/method/custom_crm_sync.api.notify.get_notification_settings",
    { method: "POST", body: {} },
  );
  const data = (payload as { message?: GetNotificationSettingsResponse }).message ?? payload;
  const res = (data ?? {}) as GetNotificationSettingsResponse;
  if (!res.settings) {
    res.settings = {
      enabled: 1,
      mode: "All Ancestors",
      selected_nodes: [],
    };
  }
  return res;
}

export async function saveNotificationSettings(
  settings: Partial<ServerNotificationSettings>,
): Promise<{ success: boolean }> {
  const payload = await proxyRequest(
    "api/method/custom_crm_sync.api.notify.save_notification_settings",
    {
      method: "POST",
      body: {
        payload: {
          enabled: settings.enabled,
          mode: settings.mode,
          selected_nodes: settings.selected_nodes,
        },
      },
    },
  );
  const data = (payload as { message?: { success: boolean } }).message ?? payload;
  return (data as { success: boolean }) || { success: true };
}

export async function previewNotificationRecipients(args: {
  mode: "Direct Parent" | "All Ancestors" | "Selected Nodes";
  selected_nodes?: string[];
  user?: string;
}): Promise<PreviewRecipientsResponse> {
  const payload = await proxyRequest("api/method/custom_crm_sync.api.notify.preview_recipients", {
    method: "POST",
    body: args,
  });
  const data = (payload as { message?: PreviewRecipientsResponse }).message ?? payload;
  return data as PreviewRecipientsResponse;
}

export async function sendTestNotification(): Promise<{
  success: boolean;
  recipients: string[];
  count: number;
}> {
  const payload = await proxyRequest(
    "api/method/custom_crm_sync.api.notify.send_test_notification",
    { method: "POST", body: {} },
  );
  const data =
    (payload as { message?: { success: boolean; recipients: string[]; count: number } }).message ??
    payload;
  return data as { success: boolean; recipients: string[]; count: number };
}

/**
 * Load a user's notification settings from the Frappe CRM Notification Settings child table.
 * Falls back to local storage cache if network is unavailable or table is empty.
 */
export async function getUserNotificationSettings(
  userEmail: string,
): Promise<UserNotificationSettings> {
  const local = getLocalUserNotificationSettings(userEmail);
  try {
    const payload = await proxyRequest(
      "api/method/custom_crm_sync.api.notify.get_user_notification_settings",
      {
        method: "POST",
        body: { user: userEmail },
      },
    );
    const data =
      (payload as { message?: FrappeUserNotificationRow }).message ??
      (payload as FrappeUserNotificationRow);

    if (data && typeof data === "object" && (data.user || data.email || data.delivery_mode)) {
      const parsed = fromFrappeUserRow(data, userEmail);
      saveLocalUserNotificationSettings(parsed);
      return parsed;
    }
  } catch (err) {
    console.warn("Could not fetch user notification settings via RPC, falling back to cache:", err);
  }

  return local;
}

/**
 * Persist a user's notification settings to the Frappe CRM Notification Settings child table.
 * Uses dedicated whitelisted backend RPC which securely commits this user's row in the child table.
 */
export async function saveUserNotificationSettings(
  settings: UserNotificationSettings,
): Promise<{ success: boolean }> {
  // Update local cache immediately
  saveLocalUserNotificationSettings(settings);

  const row = toFrappeUserRow(settings);

  await proxyRequest("api/method/custom_crm_sync.api.notify.save_user_notification_settings", {
    method: "POST",
    body: {
      payload: {
        user: settings.userId,
        enabled: row.enabled,
        email: row.email,
        alternate_email: row.alternate_email,
        delivery_mode: row.delivery_mode,
        scheduled_time: row.scheduled_time,
        interval_minutes: row.interval_minutes,
        deal_stage_change: row.deal_stage_change,
        deal_updates: row.deal_updates,
        leads: row.leads,
        tasks: row.tasks,
        quotations: row.quotations,
        sales_orders: row.sales_orders,
        customer_inquiries: row.customer_inquiries,
        delivery_notes: row.delivery_notes,
        payment_entries: row.payment_entries,
        other_records: row.other_records,
        notify_own_actions: row.notify_own_actions,
      },
    },
  });

  return { success: true };
}

/**
 * Dispatch a personal test notification strictly to the user's configured notification email & CC.
 */
export async function sendUserTestNotification(
  email: string,
  alternateEmail?: string,
): Promise<{ success: boolean; recipients: string[] }> {
  const payload = await proxyRequest(
    "api/method/custom_crm_sync.api.notify.send_user_test_notification",
    {
      method: "POST",
      body: {
        email,
        alternate_email: alternateEmail || "",
      },
    },
  );
  const data =
    (payload as { message?: { success: boolean; recipients: string[] } }).message ?? payload;
  return (
    (data as { success: boolean; recipients: string[] }) || { success: true, recipients: [email] }
  );
}

// Local type import to avoid a circular-looking import in editors.
type FrappeMetaResponse = import("./frappe-meta").FrappeDocTypeMeta;
