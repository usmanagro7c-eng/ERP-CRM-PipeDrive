import { describe, expect, it } from "vitest";

import {
  BLOCKED_LINK_TARGETS,
  DEFAULT_LINK_TARGETS,
  ERPNEXT_DOCTYPES,
  MAIN_DOCTYPES,
  MAX_MAIN_ROWS,
  MAX_REFERENCE_ROWS,
  UPLOAD_DOCTYPES,
  bodyContradictsDocType,
  buildLinkQuery,
  capPageLength,
  classifyRequest,
  doctypeFromResourcePath,
  fileExtension,
  hasUnsafeSegments,
  isAllowedUploadType,
  isErpNextRequest,
  isPlausibleDocName,
  linkTargetsFromMeta,
  parseFilters,
  referenceScopeFor,
  sanitizeReadOnlyQuery,
  validateMethodBody,
  validateUploadForm,
} from "@/lib/frappe-proxy";

const none = new URLSearchParams();
const orgParams = new URLSearchParams({ doctype: "CRM Organization" });

describe("classifyRequest", () => {
  it("allows organization and deal list, detail and writes", () => {
    expect(classifyRequest("GET", "api/resource/CRM Organization", none)?.kind).toBe("org-read");
    expect(classifyRequest("GET", "api/resource/CRM Organization/Acme", none)?.kind).toBe(
      "org-read",
    );
    expect(classifyRequest("POST", "api/resource/CRM Organization", none)?.kind).toBe("org-write");
    expect(classifyRequest("PUT", "api/resource/CRM Organization/Acme", none)?.kind).toBe(
      "org-write",
    );
    expect(classifyRequest("DELETE", "api/resource/CRM Organization/Acme", none)?.kind).toBe(
      "org-write",
    );
    // CRM Deal
    expect(classifyRequest("GET", "api/resource/CRM Deal", none)?.kind).toBe("org-read");
    expect(classifyRequest("GET", "api/resource/CRM Deal/CRM-DEAL-001", none)?.kind).toBe(
      "org-read",
    );
    expect(classifyRequest("POST", "api/resource/CRM Deal", none)?.kind).toBe("org-write");
    expect(classifyRequest("PUT", "api/resource/CRM Deal/CRM-DEAL-001", none)?.kind).toBe(
      "org-write",
    );
    expect(classifyRequest("DELETE", "api/resource/CRM Deal/CRM-DEAL-001", none)?.kind).toBe(
      "org-write",
    );
    // CRM Lead
    expect(classifyRequest("GET", "api/resource/CRM Lead", none)?.kind).toBe("org-read");
    expect(classifyRequest("GET", "api/resource/CRM Lead/CRM-LEAD-001", none)?.kind).toBe(
      "org-read",
    );
    expect(classifyRequest("POST", "api/resource/CRM Lead", none)?.kind).toBe("org-write");
    expect(classifyRequest("PUT", "api/resource/CRM Lead/CRM-LEAD-001", none)?.kind).toBe(
      "org-write",
    );
    expect(classifyRequest("DELETE", "api/resource/CRM Lead/CRM-LEAD-001", none)?.kind).toBe(
      "org-write",
    );
    // CRM Task
    expect(classifyRequest("GET", "api/resource/CRM Task", none)?.kind).toBe("org-read");
    expect(classifyRequest("GET", "api/resource/CRM Task/1", none)?.kind).toBe("org-read");
    expect(classifyRequest("POST", "api/resource/CRM Task", none)?.kind).toBe("org-write");
    expect(classifyRequest("PUT", "api/resource/CRM Task/1", none)?.kind).toBe("org-write");
    expect(classifyRequest("DELETE", "api/resource/CRM Task/1", none)?.kind).toBe("org-write");
    // Contact
    expect(classifyRequest("GET", "api/resource/Contact", none)?.kind).toBe("org-read");
    expect(classifyRequest("GET", "api/resource/Contact/Usman", none)?.kind).toBe("org-read");
    expect(classifyRequest("POST", "api/resource/Contact", none)?.kind).toBe("org-write");
    expect(classifyRequest("PUT", "api/resource/Contact/Usman", none)?.kind).toBe("org-write");
    expect(classifyRequest("DELETE", "api/resource/Contact/Usman", none)?.kind).toBe("org-write");
    // Quotation
    expect(classifyRequest("GET", "api/resource/Quotation", none)?.kind).toBe("org-read");
    expect(classifyRequest("GET", "api/resource/Quotation/SAL-QTN-2026-00001", none)?.kind).toBe(
      "org-read",
    );
    expect(classifyRequest("POST", "api/resource/Quotation", none)?.kind).toBe("org-write");
    expect(classifyRequest("PUT", "api/resource/Quotation/SAL-QTN-2026-00001", none)?.kind).toBe(
      "org-write",
    );
    expect(classifyRequest("DELETE", "api/resource/Quotation/SAL-QTN-2026-00001", none)?.kind).toBe(
      "org-write",
    );
    // Sales Order
    expect(classifyRequest("GET", "api/resource/Sales Order", none)?.kind).toBe("org-read");
    expect(classifyRequest("GET", "api/resource/Sales Order/SAL-ORD-2026-00001", none)?.kind).toBe(
      "org-read",
    );
    expect(classifyRequest("POST", "api/resource/Sales Order", none)?.kind).toBe("org-write");
    expect(classifyRequest("PUT", "api/resource/Sales Order/SAL-ORD-2026-00001", none)?.kind).toBe(
      "org-write",
    );
    expect(
      classifyRequest("DELETE", "api/resource/Sales Order/SAL-ORD-2026-00001", none)?.kind,
    ).toBe("org-write");
    // Item
    expect(classifyRequest("GET", "api/resource/Item", none)?.kind).toBe("org-read");
    expect(classifyRequest("GET", "api/resource/Item/SKU001", none)?.kind).toBe("org-read");
    expect(classifyRequest("POST", "api/resource/Item", none)?.kind).toBe("org-write");
    // CRM Territory (create-only; used by the app's territory picker)
    expect(classifyRequest("POST", "api/resource/CRM Territory", none)?.kind).toBe("org-write");
    expect(classifyRequest("PUT", "api/resource/CRM Territory/All Territories", none)).toBeNull();
    expect(
      classifyRequest("DELETE", "api/resource/CRM Territory/All Territories", none),
    ).toBeNull();
    // Customer (create-only via ensureCustomer on ERP Backend)
    expect(classifyRequest("POST", "api/resource/Customer", none)?.kind).toBe("org-write");
  });

  it("only allows metadata and count for the allowed CRM doctypes", () => {
    expect(
      classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", orgParams)?.kind,
    ).toBe("meta");
    expect(classifyRequest("GET", "api/method/frappe.client.get_count", orgParams)?.kind).toBe(
      "count",
    );
    const dealParams = new URLSearchParams({ doctype: "CRM Deal" });
    expect(
      classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", dealParams)?.kind,
    ).toBe("meta");
    expect(classifyRequest("GET", "api/method/frappe.client.get_count", dealParams)?.kind).toBe(
      "count",
    );
    const leadParams = new URLSearchParams({ doctype: "CRM Lead" });
    expect(
      classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", leadParams)?.kind,
    ).toBe("meta");
    expect(classifyRequest("GET", "api/method/frappe.client.get_count", leadParams)?.kind).toBe(
      "count",
    );
    const taskParams = new URLSearchParams({ doctype: "CRM Task" });
    expect(
      classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", taskParams)?.kind,
    ).toBe("meta");
    expect(classifyRequest("GET", "api/method/frappe.client.get_count", taskParams)?.kind).toBe(
      "count",
    );
    const contactParams = new URLSearchParams({ doctype: "Contact" });
    expect(
      classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", contactParams)?.kind,
    ).toBe("meta");
    expect(classifyRequest("GET", "api/method/frappe.client.get_count", contactParams)?.kind).toBe(
      "count",
    );
    const quotationParams = new URLSearchParams({ doctype: "Quotation" });
    expect(
      classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", quotationParams)?.kind,
    ).toBe("meta");
    expect(
      classifyRequest("GET", "api/method/frappe.client.get_count", quotationParams)?.kind,
    ).toBe("count");
    const salesOrderParams = new URLSearchParams({ doctype: "Sales Order" });
    expect(
      classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", salesOrderParams)?.kind,
    ).toBe("meta");
    expect(
      classifyRequest("GET", "api/method/frappe.client.get_count", salesOrderParams)?.kind,
    ).toBe("count");
    const itemParams = new URLSearchParams({ doctype: "Item" });
    expect(
      classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", itemParams)?.kind,
    ).toBe("meta");
    expect(classifyRequest("GET", "api/method/frappe.client.get_count", itemParams)?.kind).toBe(
      "count",
    );
    const user = new URLSearchParams({ doctype: "User" });
    expect(classifyRequest("GET", "api/method/frappe.desk.form.load.getdoctype", user)).toBeNull();
    expect(classifyRequest("GET", "api/method/frappe.client.get_count", user)).toBeNull();
  });

  it("treats other doctype lists as link lookups (checked later against metadata)", () => {
    expect(classifyRequest("GET", "api/resource/CRM Industry", none)).toEqual({
      kind: "link-read",
      doctype: "CRM Industry",
    });
  });

  it("blocks reading single documents of other doctypes and writing to them", () => {
    expect(classifyRequest("GET", "api/resource/User/admin@example.com", none)).toBeNull();
    expect(classifyRequest("POST", "api/resource/User", none)).toBeNull();
    expect(classifyRequest("PUT", "api/resource/Customer/Acme", none)).toBeNull();
    expect(classifyRequest("DELETE", "api/resource/Customer/Acme", none)).toBeNull();
    expect(classifyRequest("PUT", "api/resource/CRM Organization", none)).toBeNull();
  });

  it("blocks arbitrary methods and unknown verbs", () => {
    expect(classifyRequest("GET", "api/method/frappe.client.get_list", orgParams)).toBeNull();
    expect(classifyRequest("POST", "api/method/frappe.client.insert", none)).toBeNull();
    expect(classifyRequest("PATCH", "api/resource/CRM Organization/Acme", none)).toBeNull();
  });

  it("allows uploads and whitelisted methods (further validated by the proxy)", () => {
    expect(classifyRequest("POST", "api/method/upload_file", none)?.kind).toBe("upload");
    expect(classifyRequest("POST", "api/method/uploadfile", none)?.kind).toBe("upload");
    expect(
      classifyRequest("POST", "api/method/frappe.desk.form.utils.add_comment", none)?.kind,
    ).toBe("org-write");
    expect(classifyRequest("POST", "api/method/crm.api.dashboard.get_dashboard", none)?.kind).toBe(
      "org-write",
    );
    expect(classifyRequest("POST", "api/method/crm.api.session.get_users", none)?.kind).toBe(
      "org-write",
    );
    expect(
      classifyRequest("POST", "api/method/crm.api.activities.get_activities", none)?.kind,
    ).toBe("org-write");
  });

  it("rejects path traversal", () => {
    expect(
      classifyRequest("GET", "api/resource/../method/frappe.client.get_list", none),
    ).toBeNull();
    expect(classifyRequest("GET", "api/resource/CRM Organization/../../User", none)).toBeNull();
    expect(hasUnsafeSegments("api/resource/CRM Organization/..")).toBe(true);
    expect(hasUnsafeSegments("api\\resource")).toBe(true);
    expect(hasUnsafeSegments("api/resource/CRM Organization/Acme")).toBe(false);
  });
});

describe("link targets", () => {
  it("collects Link doctypes from metadata", () => {
    const targets = linkTargetsFromMeta({
      fields: [
        { fieldtype: "Data", fieldname: "organization_name" },
        { fieldtype: "Link", fieldname: "industry", options: "CRM Industry" },
        { fieldtype: "Link", fieldname: "territory", options: "CRM Territory" },
        { fieldtype: "Select", fieldname: "x", options: "A\nB" },
      ],
    });
    expect([...targets].sort()).toEqual(["CRM Industry", "CRM Territory"]);
    expect(linkTargetsFromMeta(null).size).toBe(0);
  });

  it("forces name-only, capped queries", () => {
    const query = new URLSearchParams(
      buildLinkQuery(new URLSearchParams({ fields: '["*"]', limit_page_length: "999999" })),
    );
    expect(query.get("fields")).toBe('["name"]');
    expect(query.get("limit_page_length")).toBe("1000");
    expect(query.get("filters")).toBeNull();

    // Company and Customer allow their explicit safe fields and drop unsafe ones
    const companyQuery = new URLSearchParams(
      buildLinkQuery(
        new URLSearchParams({
          fields: '["name","default_currency","api_secret"]',
          limit_page_length: "1",
        }),
        "Company",
      ),
    );
    expect(companyQuery.get("fields")).toBe('["name","default_currency"]');
    expect(companyQuery.get("limit_page_length")).toBe("1");

    const customerQuery = new URLSearchParams(
      buildLinkQuery(
        new URLSearchParams({ fields: '["name","customer_name","*"]', limit_page_length: "500" }),
        "Customer",
      ),
    );
    expect(customerQuery.get("fields")).toBe('["name","customer_name"]');
    expect(customerQuery.get("limit_page_length")).toBe("500");
  });
});

describe("currency & exchange rate routing", () => {
  it("allows the ERP exchange-rate method (GET only)", () => {
    expect(
      classifyRequest("GET", "api/method/erpnext.setup.utils.get_exchange_rate", none)?.kind,
    ).toBe("org-read");
    expect(
      classifyRequest("POST", "api/method/erpnext.setup.utils.get_exchange_rate", none),
    ).toBeNull();
    expect(isErpNextRequest("api/method/erpnext.setup.utils.get_exchange_rate")).toBe(true);
  });
});

describe("isErpNextRequest", () => {
  it("routes Quotation, Sales Order, Item and Customer to ERP Backend", () => {
    expect(isErpNextRequest("api/resource/Quotation")).toBe(true);
    expect(isErpNextRequest("api/resource/Quotation/SAL-QTN-2026-00001")).toBe(true);
    expect(isErpNextRequest("api/resource/Sales Order")).toBe(true);
    expect(isErpNextRequest("api/resource/Item")).toBe(true);
    expect(isErpNextRequest("api/resource/Customer")).toBe(true);
    expect(isErpNextRequest("api/resource/Company")).toBe(true);
    expect(isErpNextRequest("api/resource/Currency")).toBe(true);
    expect(isErpNextRequest("api/resource/Incoterm")).toBe(true);
    expect(isErpNextRequest("api/resource/Employee")).toBe(true);
    expect(isErpNextRequest("api/resource/Payment Term")).toBe(true);
    expect(isErpNextRequest("api/resource/Item Price")).toBe(true);
    expect(isErpNextRequest("api/resource/Delivery Note")).toBe(true);
    expect(isErpNextRequest("api/resource/Sales Invoice")).toBe(true);
    expect(isErpNextRequest("api/resource/Address")).toBe(true);
  });

  it("allows read-only GET on Sales Order supporting DocTypes and blocks writes", () => {
    for (const dt of [
      "Employee",
      "Payment Term",
      "Item Price",
      "Sales Invoice",
      "Address",
      "Warehouse",
      "Bank Account",
      "Mode of Payment",
    ]) {
      expect(classifyRequest("GET", `api/resource/${dt}`, none)?.kind).toBe("org-read");
      expect(classifyRequest("POST", `api/resource/${dt}`, none)).toBeNull();
      expect(classifyRequest("PUT", `api/resource/${dt}/TEST-1`, none)).toBeNull();
      expect(classifyRequest("DELETE", `api/resource/${dt}/TEST-1`, none)).toBeNull();
    }
    for (const dt of ["Customer Inquiry", "Delivery Note", "Payment Entry", "Payment Routing"]) {
      expect(classifyRequest("GET", `api/resource/${dt}`, none)?.kind).toBe("org-read");
      expect(classifyRequest("POST", `api/resource/${dt}`, none)?.kind).toBe("org-write");
      expect(isErpNextRequest(`api/resource/${dt}`)).toBe(true);
    }
    expect(classifyRequest("GET", "api/resource/Customer/Acme", none)?.kind).toBe("org-read");
    expect(classifyRequest("POST", "api/method/frappe.client.submit", none)?.kind).toBe(
      "org-write",
    );
    expect(
      classifyRequest("POST", "api/method/frappe.model.workflow.get_transitions", none)?.kind,
    ).toBe("org-write");
    expect(
      classifyRequest("POST", "api/method/frappe.model.workflow.apply_workflow", none)?.kind,
    ).toBe("org-write");
    expect(classifyRequest("POST", "api/method/frappe.desk.form.assign_to.add", none)?.kind).toBe(
      "org-write",
    );
    expect(
      classifyRequest("POST", "api/method/erpnext.accounts.party.get_party_details", none)?.kind,
    ).toBe("org-write");
    expect(isErpNextRequest("api/method/erpnext.accounts.party.get_party_details")).toBe(true);
    expect(
      classifyRequest("GET", "api/method/erpnext.accounts.party.get_party_details", none),
    ).toBeNull();
  });

  it("routes CRM entities to CRM Backend (not ERP Backend)", () => {
    expect(isErpNextRequest("api/resource/CRM Deal")).toBe(false);
    expect(isErpNextRequest("api/resource/CRM Lead")).toBe(false);
    expect(isErpNextRequest("api/resource/CRM Organization")).toBe(false);
    expect(isErpNextRequest("api/resource/CRM Task")).toBe(false);
    expect(isErpNextRequest("api/resource/Contact")).toBe(false);
    expect(isErpNextRequest("api/resource/Note")).toBe(false);
  });

  it("handles get_count and getdoctype query parameters", () => {
    expect(
      isErpNextRequest(
        "api/method/frappe.client.get_count",
        new URLSearchParams({ doctype: "Quotation" }),
      ),
    ).toBe(true);
    expect(
      isErpNextRequest(
        "api/method/frappe.client.get_count",
        new URLSearchParams({ doctype: "CRM Deal" }),
      ),
    ).toBe(false);
  });

  it("handles doctype in JSON body for methods like frappe.client.set_value", () => {
    expect(isErpNextRequest("api/method/frappe.client.set_value", undefined, "Quotation")).toBe(
      true,
    );
    expect(isErpNextRequest("api/method/frappe.client.set_value", undefined, "CRM Deal")).toBe(
      false,
    );
  });

  it("routes erpnext.* method calls to ERP Backend", () => {
    expect(
      isErpNextRequest("api/method/erpnext.selling.doctype.quotation.quotation.declare_order_lost"),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Task 3: scoped reads (File / Comment / Communication)
// ---------------------------------------------------------------------------

describe("scoped reads", () => {
  it("treats File, Comment and Communication lists as scoped reads", () => {
    expect(classifyRequest("GET", "api/resource/File", none)).toEqual({
      kind: "scoped-read",
      doctype: "File",
    });
    expect(classifyRequest("GET", "api/resource/Comment", none)).toEqual({
      kind: "scoped-read",
      doctype: "Comment",
    });
    expect(classifyRequest("GET", "api/resource/Communication", none)).toEqual({
      kind: "scoped-read",
      doctype: "Communication",
    });
  });

  it("blocks single document reads of File, Comment and Communication", () => {
    expect(classifyRequest("GET", "api/resource/File/FILE-0001", none)).toBeNull();
    expect(classifyRequest("GET", "api/resource/Comment/COM-0001", none)).toBeNull();
    expect(classifyRequest("GET", "api/resource/Communication/COMM-0001", none)).toBeNull();
  });

  it("still allows deleting an attachment, a comment and an email", () => {
    expect(classifyRequest("DELETE", "api/resource/File/FILE-0001", none)?.kind).toBe("org-write");
    expect(classifyRequest("DELETE", "api/resource/Comment/COM-0001", none)?.kind).toBe(
      "org-write",
    );
    expect(classifyRequest("DELETE", "api/resource/Communication/COMM-0001", none)?.kind).toBe(
      "org-write",
    );
  });

  it("parses the filters of a list request", () => {
    const params = new URLSearchParams({
      filters: JSON.stringify([
        ["reference_doctype", "=", "CRM Deal"],
        ["reference_name", "=", "CRM-DEAL-001"],
      ]),
    });
    expect(parseFilters(params)).toEqual([
      ["reference_doctype", "=", "CRM Deal"],
      ["reference_name", "=", "CRM-DEAL-001"],
    ]);
    expect(parseFilters(new URLSearchParams({ filters: "not json" }))).toEqual([]);
  });

  it("allows a list read that is scoped to an allowed parent document", () => {
    const params = new URLSearchParams({
      filters: JSON.stringify([
        ["attached_to_doctype", "=", "CRM Lead"],
        ["attached_to_name", "=", "CRM-LEAD-001"],
      ]),
    });
    expect(referenceScopeFor("File", params)).toEqual({
      doctype: "CRM Lead",
      name: "CRM-LEAD-001",
    });
  });

  it("rejects an unfiltered list read", () => {
    expect(referenceScopeFor("File", none)).toBeNull();
    expect(referenceScopeFor("Comment", none)).toBeNull();
    expect(referenceScopeFor("Communication", none)).toBeNull();
  });

  it("rejects a list read that is only filtered by name", () => {
    const params = new URLSearchParams({
      filters: JSON.stringify([["attached_to_name", "=", "CRM-LEAD-001"]]),
    });
    expect(referenceScopeFor("File", params)).toBeNull();
  });

  it("rejects a list read of a parent document that is not allowed", () => {
    const params = new URLSearchParams({
      filters: JSON.stringify([
        ["attached_to_doctype", "=", "User"],
        ["attached_to_name", "=", "admin@example.com"],
      ]),
    });
    expect(referenceScopeFor("File", params)).toBeNull();
  });

  it("rejects a list read with a nonsensical document name", () => {
    const params = new URLSearchParams({
      filters: JSON.stringify([
        ["attached_to_doctype", "=", "CRM Lead"],
        ["attached_to_name", "=", "../../etc/passwd"],
      ]),
    });
    expect(referenceScopeFor("File", params)).toBeNull();
  });

  it("caps the page size of a list read", () => {
    const capped = new URLSearchParams(
      capPageLength(new URLSearchParams({ limit_page_length: "9999" }), MAX_REFERENCE_ROWS),
    );
    expect(capped.get("limit_page_length")).toBe(String(MAX_REFERENCE_ROWS));

    const unlimited = new URLSearchParams(
      capPageLength(new URLSearchParams({ limit_page_length: "0" }), MAX_REFERENCE_ROWS),
    );
    expect(unlimited.get("limit_page_length")).toBe(String(MAX_REFERENCE_ROWS));

    const legacy = new URLSearchParams(
      capPageLength(new URLSearchParams({ limit: "50" }), MAX_REFERENCE_ROWS),
    );
    expect(legacy.get("limit")).toBeNull();
    expect(legacy.get("limit_page_length")).toBe("50");

    const legacyTooBig = new URLSearchParams(
      capPageLength(new URLSearchParams({ limit: "5000" }), MAX_REFERENCE_ROWS),
    );
    expect(legacyTooBig.get("limit_page_length")).toBe(String(MAX_REFERENCE_ROWS));

    const main = new URLSearchParams(
      capPageLength(new URLSearchParams({ limit_page_length: "5000" }), MAX_MAIN_ROWS),
    );
    expect(main.get("limit_page_length")).toBe(String(MAX_MAIN_ROWS));
  });

  it("keeps the other query parameters of a list read", () => {
    const query = new URLSearchParams(
      capPageLength(
        new URLSearchParams({
          fields: '["name"]',
          order_by: "creation desc",
          filters: "[]",
        }),
        MAX_REFERENCE_ROWS,
      ),
    );
    expect(query.get("fields")).toBe('["name"]');
    expect(query.get("order_by")).toBe("creation desc");
    expect(query.get("filters")).toBe("[]");
  });
});

// ---------------------------------------------------------------------------
// Task 3: link targets
// ---------------------------------------------------------------------------

describe("link targets", () => {
  it("never exposes User (or other sensitive doctypes) as a link target", () => {
    expect(DEFAULT_LINK_TARGETS.has("User")).toBe(false);
    expect(BLOCKED_LINK_TARGETS.has("User")).toBe(true);
    expect(BLOCKED_LINK_TARGETS.has("Role")).toBe(true);
    expect(BLOCKED_LINK_TARGETS.has("DocType")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Task 1: method body validation
// ---------------------------------------------------------------------------

describe("validateMethodBody", () => {
  it("accepts and sanitizes frappe.client.set_value", () => {
    const result = validateMethodBody("api/method/frappe.client.set_value", {
      doctype: "Quotation",
      name: "SAL-QTN-2026-00001",
      fieldname: "status",
      value: "Open",
      flags: { sneaky: true },
    });
    expect(result).toEqual({
      ok: true,
      body: {
        doctype: "Quotation",
        name: "SAL-QTN-2026-00001",
        fieldname: "status",
        value: "Open",
      },
    });
  });

  it("only allows set_value for the status of a Quotation", () => {
    const result = validateMethodBody("api/method/frappe.client.set_value", {
      doctype: "CRM Deal",
      name: "CRM-DEAL-001",
      fieldname: "status",
      value: "Won",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("set_value is only allowed for the status of a Quotation");
    }
  });

  it("rejects set_value for a doctype that is not allowed", () => {
    const result = validateMethodBody("api/method/frappe.client.set_value", {
      doctype: "User",
      name: "admin@example.com",
      fieldname: "role_profile_name",
      value: "x",
    });
    expect(result.ok).toBe(false);
  });

  it("rejects set_value without a usable name, fieldname or value", () => {
    expect(
      validateMethodBody("api/method/frappe.client.set_value", {
        doctype: "CRM Deal",
        name: "a/b",
        fieldname: "status",
        value: "x",
      }).ok,
    ).toBe(false);
    expect(
      validateMethodBody("api/method/frappe.client.set_value", {
        doctype: "CRM Deal",
        name: "CRM-DEAL-001",
        fieldname: "",
        value: "x",
      }).ok,
    ).toBe(false);
    expect(
      validateMethodBody("api/method/frappe.client.set_value", {
        doctype: "CRM Deal",
        name: "CRM-DEAL-001",
        fieldname: "status",
        value: { nested: true },
      }).ok,
    ).toBe(false);
  });

  it("accepts frappe.client.cancel for an allowed doctype", () => {
    const result = validateMethodBody("api/method/frappe.client.cancel", {
      doctype: "Quotation",
      name: "SAL-QTN-2026-00001",
    });
    expect(result).toEqual({
      ok: true,
      body: { doctype: "Quotation", name: "SAL-QTN-2026-00001" },
    });
  });

  it("rejects frappe.client.cancel for a doctype that is not allowed", () => {
    expect(
      validateMethodBody("api/method/frappe.client.cancel", {
        doctype: "User",
        name: "admin@example.com",
      }).ok,
    ).toBe(false);
  });

  it("accepts add_comment and drops the claimed author", () => {
    const result = validateMethodBody("api/method/frappe.desk.form.utils.add_comment", {
      reference_doctype: "CRM Deal",
      reference_name: "CRM-DEAL-001",
      content: "hello",
      comment_by: "Administrator",
      comment_email: "admin@example.com",
    });
    expect(result).toEqual({
      ok: true,
      body: {
        reference_doctype: "CRM Deal",
        reference_name: "CRM-DEAL-001",
        content: "hello",
      },
    });
  });

  it("rejects add_comment for a parent document that is not allowed", () => {
    expect(
      validateMethodBody("api/method/frappe.desk.form.utils.add_comment", {
        reference_doctype: "User",
        reference_name: "admin@example.com",
        content: "hello",
      }).ok,
    ).toBe(false);
    expect(
      validateMethodBody("api/method/frappe.desk.form.utils.add_comment", {
        reference_doctype: "CRM Deal",
        reference_name: "CRM-DEAL-001",
        content: "",
      }).ok,
    ).toBe(false);
  });

  it("accepts communication.email.make and forces the delivery flags", () => {
    const result = validateMethodBody("api/method/frappe.core.doctype.communication.email.make", {
      doctype: "CRM Lead",
      name: "CRM-LEAD-001",
      recipients: "a@example.com",
      subject: "Hi",
      content: "There",
      sender_email: "attacker@example.com",
    });
    expect(result).toEqual({
      ok: true,
      body: {
        doctype: "CRM Lead",
        name: "CRM-LEAD-001",
        recipients: "a@example.com",
        subject: "Hi",
        content: "There",
        send_email: 1,
        now: 1,
      },
    });
  });

  it("rejects communication.email.make with a missing recipient or subject", () => {
    expect(
      validateMethodBody("api/method/frappe.core.doctype.communication.email.make", {
        doctype: "CRM Lead",
        name: "CRM-LEAD-001",
        recipients: "",
        subject: "Hi",
        content: "There",
      }).ok,
    ).toBe(false);
    expect(
      validateMethodBody("api/method/frappe.core.doctype.communication.email.make", {
        doctype: "CRM Lead",
        name: "CRM-LEAD-001",
        recipients: "a@example.com",
        subject: "",
        content: "There",
      }).ok,
    ).toBe(false);
  });

  it("rejects a body that is not an object and unknown methods", () => {
    expect(validateMethodBody("api/method/frappe.client.set_value", "nope").ok).toBe(false);
    expect(validateMethodBody("api/method/frappe.client.get_list", {}).ok).toBe(false);
  });

  it("allows exactly the calls the app makes", () => {
    // The quotation status fallback (src/lib/api.ts -> updateQuotation).
    expect(
      validateMethodBody("api/method/frappe.client.set_value", {
        doctype: "Quotation",
        name: "QTN-1",
        fieldname: "status",
        value: "Lost",
      }).ok,
    ).toBe(true);
    // The quotation cancellation (src/lib/api.ts -> cancelQuotation).
    expect(
      validateMethodBody("api/method/frappe.client.cancel", {
        doctype: "Quotation",
        name: "QTN-1",
      }).ok,
    ).toBe(true);
    expect(
      validateMethodBody("api/method/frappe.client.cancel", {
        doctype: "Sales Order",
        name: "SO-1",
      }).ok,
    ).toBe(true);
    // A comment on a CRM record.
    expect(
      validateMethodBody("api/method/frappe.desk.form.utils.add_comment", {
        reference_doctype: "CRM Deal",
        reference_name: "D-1",
        content: "hi",
      }).ok,
    ).toBe(true);
    // An email from a CRM record.
    expect(
      validateMethodBody("api/method/frappe.core.doctype.communication.email.make", {
        doctype: "CRM Lead",
        name: "L-1",
        recipients: "a@b.com",
        subject: "Hi",
        content: "There",
      }).ok,
    ).toBe(true);
  });

  it("blocks abusing the generic methods on other doctypes or fields", () => {
    // set_value may only touch the status of a Quotation.
    expect(
      validateMethodBody("api/method/frappe.client.set_value", {
        doctype: "User",
        name: "Administrator",
        fieldname: "new_password",
        value: "x",
      }).ok,
    ).toBe(false);
    expect(
      validateMethodBody("api/method/frappe.client.set_value", {
        doctype: "Quotation",
        name: "Q",
        fieldname: "grand_total",
        value: "1",
      }).ok,
    ).toBe(false);
    // cancel may only touch sales documents.
    expect(
      validateMethodBody("api/method/frappe.client.cancel", {
        doctype: "Journal Entry",
        name: "J",
      }).ok,
    ).toBe(false);
    expect(validateMethodBody("api/method/frappe.client.cancel", null).ok).toBe(false);
    // comments and emails are bound to CRM / sales records.
    expect(
      validateMethodBody("api/method/frappe.desk.form.utils.add_comment", {
        reference_doctype: "User",
      }).ok,
    ).toBe(false);
    expect(
      validateMethodBody("api/method/frappe.core.doctype.communication.email.make", {
        recipients: "a@b.com",
      }).ok,
    ).toBe(false);
  });

  describe("hierarchy notification methods validation", () => {
    it("validates get_notification_settings and send_test_notification", () => {
      expect(
        validateMethodBody("api/method/custom_crm_sync.api.notify.get_notification_settings", {}),
      ).toEqual({ ok: true, body: {} });

      expect(
        validateMethodBody("api/method/custom_crm_sync.api.notify.send_test_notification", {
          extra: "ignored",
        }),
      ).toEqual({ ok: true, body: {} });
    });

    it("validates preview_recipients parameters", () => {
      const valid = validateMethodBody("api/method/custom_crm_sync.api.notify.preview_recipients", {
        mode: "All Ancestors",
        user: "qa@example.com",
        selected_nodes: ["node1", "node2"],
      });
      expect(valid).toEqual({
        ok: true,
        body: {
          mode: "All Ancestors",
          user: "qa@example.com",
          selected_nodes: ["node1", "node2"],
        },
      });

      // Rejects invalid mode
      expect(
        validateMethodBody("api/method/custom_crm_sync.api.notify.preview_recipients", {
          mode: "InvalidMode",
        }).ok,
      ).toBe(false);

      // Rejects non-array selected_nodes
      expect(
        validateMethodBody("api/method/custom_crm_sync.api.notify.preview_recipients", {
          mode: "Selected Nodes",
          selected_nodes: "not-an-array",
        }).ok,
      ).toBe(false);
    });

    it("validates and sanitizes save_notification_settings hierarchy-only payload", () => {
      const valid = validateMethodBody(
        "api/method/custom_crm_sync.api.notify.save_notification_settings",
        {
          payload: {
            mode: "Direct Parent",
            enabled: true,
            selected_nodes: ["nodeA"],
            include_actor: false,
            extra_emails: "audit@example.com",
            deal_stage_change: true,
            delivery_mode: "scheduled",
            injected_danger: "drop-me",
          },
        },
      );
      expect(valid).toEqual({
        ok: true,
        body: {
          payload: {
            mode: "Direct Parent",
            enabled: 1,
            selected_nodes: ["nodeA"],
          },
        },
      });

      // Rejects invalid mode
      expect(
        validateMethodBody("api/method/custom_crm_sync.api.notify.save_notification_settings", {
          payload: { mode: "HackerMode" },
        }).ok,
      ).toBe(false);
    });

    it("validates and sanitizes send_user_test_notification payload", () => {
      const valid = validateMethodBody(
        "api/method/custom_crm_sync.api.notify.send_user_test_notification",
        {
          user: "test2@gmail.com",
          email: "test2@gmail.com",
          alternate_email: "cc@agro.pk",
          dropped_field: "danger",
        },
      );
      expect(valid).toEqual({
        ok: true,
        body: {
          user: "test2@gmail.com",
          email: "test2@gmail.com",
          alternate_email: "cc@agro.pk",
        },
      });
    });

    it("validates and sanitizes get_user_notification_settings and save_user_notification_settings", () => {
      // get_user_notification_settings
      const getValid = validateMethodBody(
        "api/method/custom_crm_sync.api.notify.get_user_notification_settings",
        { user: "test2@gmail.com", dropped_field: "danger" },
      );
      expect(getValid).toEqual({
        ok: true,
        body: { user: "test2@gmail.com" },
      });

      // save_user_notification_settings
      const saveValid = validateMethodBody(
        "api/method/custom_crm_sync.api.notify.save_user_notification_settings",
        {
          payload: {
            user: "test2@gmail.com",
            enabled: true,
            email: "test2@gmail.com",
            alternate_email: "cc@agro.pk",
            delivery_mode: "Daily Scheduled",
            scheduled_time: "08:30:00",
            interval_minutes: 60,
            deal_stage_change: true,
            deal_updates: false,
            quotations: true,
            sales_orders: true,
            leads: true,
            tasks: false,
            other_records: true,
            notify_own_actions: true,
            extra_unvetted: "malicious",
          },
        },
      );
      expect(saveValid).toEqual({
        ok: true,
        body: {
          payload: {
            user: "test2@gmail.com",
            enabled: 1,
            email: "test2@gmail.com",
            alternate_email: "cc@agro.pk",
            delivery_mode: "Daily Scheduled",
            scheduled_time: "08:30:00",
            interval_minutes: 60,
            deal_stage_change: 1,
            deal_updates: 0,
            quotations: 1,
            sales_orders: 1,
            leads: 1,
            tasks: 0,
            other_records: 1,
            notify_own_actions: 1,
          },
        },
      });

      // Rejects invalid interval_minutes
      expect(
        validateMethodBody(
          "api/method/custom_crm_sync.api.notify.save_user_notification_settings",
          {
            payload: { interval_minutes: 0 },
          },
        ).ok,
      ).toBe(false);
    });

    it("validates submit, run_doc_method, workflow, assign_to.add, and get_party_details", () => {
      // submit: allows Sales Order, blocks User
      expect(
        validateMethodBody("api/method/frappe.client.submit", {
          doc: JSON.stringify({ doctype: "Sales Order", name: "SO-0001" }),
        }).ok,
      ).toBe(true);
      expect(
        validateMethodBody("api/method/frappe.client.submit", {
          doc: JSON.stringify({ doctype: "User", name: "Administrator" }),
        }).ok,
      ).toBe(false);

      // run_doc_method: allows Quotation declare_enquiry_lost, blocks arbitrary methods/doctypes
      expect(
        validateMethodBody("api/method/run_doc_method", {
          dt: "Quotation",
          dn: "QTN-0001",
          method: "declare_enquiry_lost",
          args: { lost_reasons_list: [{ lost_reason: "Price" }] },
        }).ok,
      ).toBe(true);
      expect(
        validateMethodBody("api/method/run_doc_method", {
          dt: "Quotation",
          dn: "QTN-0001",
          method: "delete_all",
        }).ok,
      ).toBe(false);

      // workflow: allows Sales Order, blocks User
      expect(
        validateMethodBody("api/method/frappe.model.workflow.apply_workflow", {
          doc: JSON.stringify({ doctype: "Sales Order", name: "SO-0001" }),
          action: "Approve",
        }).ok,
      ).toBe(true);
      expect(
        validateMethodBody("api/method/frappe.model.workflow.apply_workflow", {
          doc: JSON.stringify({ doctype: "User", name: "Admin" }),
          action: "Approve",
        }).ok,
      ).toBe(false);

      // assign_to.add: allows RECORD_DOCTYPES, blocks arbitrary doctypes
      expect(
        validateMethodBody("api/method/frappe.desk.form.assign_to.add", {
          doctype: "Sales Order",
          name: "SO-0001",
          assign_to: JSON.stringify(["user@example.com"]),
          priority: "High",
        }).ok,
      ).toBe(true);
      expect(
        validateMethodBody("api/method/frappe.desk.form.assign_to.add", {
          doctype: "User",
          name: "Admin",
          assign_to: ["user@example.com"],
        }).ok,
      ).toBe(false);

      // get_party_details: only Customer + Sales Order/Quotation
      expect(
        validateMethodBody("api/method/erpnext.accounts.party.get_party_details", {
          party_type: "Customer",
          party: "Acme Corp",
          doctype: "Sales Order",
        }).ok,
      ).toBe(true);
      expect(
        validateMethodBody("api/method/erpnext.accounts.party.get_party_details", {
          party_type: "Supplier",
          party: "Acme",
          doctype: "Purchase Order",
        }).ok,
      ).toBe(false);

      // email.make: forwards sanitized attachments and sender
      const emailRes = validateMethodBody(
        "api/method/frappe.core.doctype.communication.email.make",
        {
          doctype: "Sales Order",
          name: "SO-0001",
          recipients: "a@example.com, b@example.com",
          sender: "noreply@example.com",
          subject: "Sales Order SO-0001 assigned to you",
          content: "<p>Assigned</p>",
          attachments: ["FILE-001", "../bad"],
        },
      );
      expect(emailRes.ok).toBe(true);
      if (emailRes.ok) {
        expect(emailRes.body["sender"]).toBe("noreply@example.com");
        expect(emailRes.body["attachments"]).toEqual(["FILE-001"]);
      }

      const dashboardResult = validateMethodBody("api/method/crm.api.dashboard.get_dashboard", {
        from_date: "2026-12-01",
        to_date: "2026-12-16",
        user: null,
        ignored: "must not pass",
      });
      expect(dashboardResult.ok).toBe(true);
      if (dashboardResult.ok) {
        expect(dashboardResult.body).toEqual({
          from_date: "2026-12-01",
          to_date: "2026-12-16",
          user: null,
        });
      }
      expect(
        validateMethodBody("api/method/crm.api.dashboard.get_dashboard", {
          from_date: "2026-02-31",
          to_date: "2026-12-16",
        }).ok,
      ).toBe(false);
      const usersResult = validateMethodBody("api/method/crm.api.session.get_users", {
        include_all: 1,
        ignored: "must not pass",
      });
      expect(usersResult.ok).toBe(true);
      if (usersResult.ok) expect(usersResult.body).toEqual({ include_all: 1 });
      expect(
        validateMethodBody("api/method/crm.api.activities.get_activities", {
          doctype: "CRM Deal",
          name: "CRM-DEAL-001",
        }).ok,
      ).toBe(true);
      expect(
        validateMethodBody("api/method/crm.api.activities.get_activities", {
          doctype: "User",
          name: "Administrator",
        }).ok,
      ).toBe(false);
    });
  });

  describe("sanitizeReadOnlyQuery", () => {
    it("strips wildcard and sensitive fields from read-only ERPNext queries", () => {
      const q1 = new URLSearchParams(
        sanitizeReadOnlyQuery(
          new URLSearchParams({ fields: '["*","password","email_id"]' }),
          "Email Account",
        ),
      );
      expect(q1.get("fields")).toBe('["email_id"]');

      const q2 = new URLSearchParams(
        sanitizeReadOnlyQuery(
          new URLSearchParams({ fields: '["name","employee_name","ctc","bank_ac_no"]' }),
          "Employee",
        ),
      );
      expect(q2.get("fields")).toBe('["name","employee_name"]');
    });
  });
});

// ---------------------------------------------------------------------------
// Task 3: body doctype must match the doctype in the url
// ---------------------------------------------------------------------------

describe("bodyContradictsDocType", () => {
  it("allows a body without a doctype", () => {
    expect(bodyContradictsDocType("CRM Deal", { status: "Open" })).toBe(false);
    expect(bodyContradictsDocType("CRM Deal", undefined)).toBe(false);
  });

  it("allows a body with the same doctype", () => {
    expect(bodyContradictsDocType("CRM Deal", { doctype: "CRM Deal" })).toBe(false);
  });

  it("rejects a body with a different doctype", () => {
    expect(bodyContradictsDocType("CRM Deal", { doctype: "CRM Organization" })).toBe(true);
    expect(bodyContradictsDocType("CRM Deal", { doctype: 42 })).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Task 4: uploads
// ---------------------------------------------------------------------------

describe("uploads", () => {
  it("knows the doctypes a file may be attached to", () => {
    expect(UPLOAD_DOCTYPES.has("Quotation")).toBe(true);
    expect(UPLOAD_DOCTYPES.has("Sales Order")).toBe(true);
    expect(UPLOAD_DOCTYPES.has("Item")).toBe(true);
    expect(UPLOAD_DOCTYPES.has("Customer")).toBe(true);
    expect(UPLOAD_DOCTYPES.has("CRM Deal")).toBe(true);
    expect(UPLOAD_DOCTYPES.has("CRM Lead")).toBe(true);
    expect(UPLOAD_DOCTYPES.has("CRM Organization")).toBe(true);
    expect(UPLOAD_DOCTYPES.has("User")).toBe(false);
    // Not a valid parent for an attachment.
    expect(UPLOAD_DOCTYPES.has("File")).toBe(false);
    expect(UPLOAD_DOCTYPES.has("Comment")).toBe(false);
    expect(UPLOAD_DOCTYPES.has("Communication")).toBe(false);
  });

  it("routes the ERP Backend doctypes to ERP Backend", () => {
    for (const doctype of ["Quotation", "Sales Order", "Item", "Customer"]) {
      expect(ERPNEXT_DOCTYPES.has(doctype)).toBe(true);
    }
    for (const doctype of ["CRM Deal", "CRM Lead", "CRM Organization", "Contact", "CRM Task"]) {
      expect(ERPNEXT_DOCTYPES.has(doctype)).toBe(false);
    }
  });

  it("accepts the allowed file types", () => {
    expect(isAllowedUploadType("photo.png", "image/png")).toBe(true);
    expect(isAllowedUploadType("photo.JPG", "image/jpeg")).toBe(true);
    expect(isAllowedUploadType("doc.pdf", "application/pdf")).toBe(true);
    expect(
      isAllowedUploadType(
        "doc.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).toBe(true);
    expect(
      isAllowedUploadType(
        "sheet.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ),
    ).toBe(true);
    expect(isAllowedUploadType("rows.csv", "text/csv")).toBe(true);
    expect(isAllowedUploadType("notes.txt", "text/plain")).toBe(true);
  });

  it("rejects file types that are not on the allow-list", () => {
    expect(isAllowedUploadType("virus.exe", "application/octet-stream")).toBe(false);
    expect(isAllowedUploadType("page.html", "text/html")).toBe(false);
    expect(isAllowedUploadType("script.svg", "image/svg+xml")).toBe(false);
    expect(isAllowedUploadType("noextension", "application/pdf")).toBe(false);
    expect(isAllowedUploadType("doc.pdf", "application/x-msdownload")).toBe(false);
  });

  it("reads the extension of a file name", () => {
    expect(fileExtension("a/b/report.PDF")).toBe("pdf");
    expect(fileExtension("archive.tar.gz")).toBe("gz");
    expect(fileExtension("noext")).toBe("");
  });

  it("accepts a plausible document name and rejects the rest", () => {
    expect(isPlausibleDocName("SAL-QTN-2026-00001")).toBe(true);
    expect(isPlausibleDocName("CRM-DEAL-001")).toBe(true);
    expect(isPlausibleDocName("Acme Inc.")).toBe(true);
    expect(isPlausibleDocName("a/b")).toBe(false);
    expect(isPlausibleDocName("a\\b")).toBe(false);
    expect(isPlausibleDocName("../etc/passwd")).toBe(false);
    expect(isPlausibleDocName("")).toBe(false);
    expect(isPlausibleDocName("x".repeat(141))).toBe(false);
    expect(isPlausibleDocName("x".repeat(140))).toBe(true);
    expect(isPlausibleDocName(undefined)).toBe(false);
  });

  it("accepts an upload for a CRM document", () => {
    const form = new FormData();
    form.set("doctype", "CRM Deal");
    form.set("docname", "CRM-DEAL-001");
    form.set("file", new File(["hello"], "note.txt", { type: "text/plain" }));
    const result = validateUploadForm(form);
    expect(result).toEqual({
      ok: true,
      info: { doctype: "CRM Deal", docname: "CRM-DEAL-001", isErpNext: false },
    });
  });

  it("routes an upload for a sales document to ERP Backend", () => {
    for (const doctype of ["Quotation", "Sales Order", "Item", "Customer"]) {
      const form = new FormData();
      form.set("doctype", doctype);
      form.set("docname", "DOC-0001");
      form.set("file", new File(["hello"], "note.txt", { type: "text/plain" }));
      const result = validateUploadForm(form);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.info.isErpNext).toBe(true);
    }
  });

  it("rejects an upload for a doctype that is not allowed", () => {
    const form = new FormData();
    form.set("doctype", "User");
    form.set("docname", "admin@example.com");
    form.set("file", new File(["hello"], "note.txt", { type: "text/plain" }));
    const result = validateUploadForm(form);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(403);
  });

  it("rejects an upload with an invalid docname", () => {
    const form = new FormData();
    form.set("doctype", "Quotation");
    form.set("docname", "../../etc/passwd");
    form.set("file", new File(["hello"], "note.txt", { type: "text/plain" }));
    const result = validateUploadForm(form);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });

  it("rejects an upload with a file type that is not allowed", () => {
    const form = new FormData();
    form.set("doctype", "CRM Deal");
    form.set("docname", "CRM-DEAL-001");
    form.set("file", new File(["MZ"], "payload.exe", { type: "application/octet-stream" }));
    const result = validateUploadForm(form);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(403);
  });

  it("rejects an upload without a file", () => {
    const form = new FormData();
    form.set("doctype", "CRM Deal");
    form.set("docname", "CRM-DEAL-001");
    const result = validateUploadForm(form);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

describe("doctypeFromResourcePath", () => {
  it("reads the doctype of a resource path", () => {
    expect(doctypeFromResourcePath("api/resource/CRM Deal")).toBe("CRM Deal");
    expect(doctypeFromResourcePath("api/resource/CRM Deal/CRM-DEAL-001")).toBe("CRM Deal");
    expect(doctypeFromResourcePath("api/method/upload_file")).toBeUndefined();
  });
});

describe("main doctypes", () => {
  it("still contains every doctype the UI writes", () => {
    for (const doctype of [
      "CRM Organization",
      "CRM Deal",
      "CRM Lead",
      "CRM Task",
      "Contact",
      "Quotation",
      "Sales Order",
      "Item",
      "Note",
      "CRM Call Log",
      "CRM Notification Settings",
    ]) {
      expect(MAIN_DOCTYPES.has(doctype)).toBe(true);
    }
  });

  it("classifies CRM Notification Settings as org-read and org-write", () => {
    expect(
      classifyRequest(
        "GET",
        "api/resource/CRM Notification Settings/CRM Notification Settings",
        none,
      )?.kind,
    ).toBe("org-read");
    expect(
      classifyRequest(
        "PUT",
        "api/resource/CRM Notification Settings/CRM Notification Settings",
        none,
      )?.kind,
    ).toBe("org-write");
  });

  it("allows get_activity_counts only for CRM Deal and CRM Lead", () => {
    expect(
      classifyRequest("POST", "api/method/custom_crm_sync.api.stats.get_activity_counts", none)
        ?.kind,
    ).toBe("org-write");

    expect(
      validateMethodBody("api/method/custom_crm_sync.api.stats.get_activity_counts", {
        doctype: "CRM Deal",
        extra: "ignored",
      }),
    ).toEqual({ ok: true, body: { doctype: "CRM Deal" } });

    expect(
      validateMethodBody("api/method/custom_crm_sync.api.stats.get_activity_counts", {
        doctype: "CRM Lead",
      }),
    ).toEqual({ ok: true, body: { doctype: "CRM Lead" } });

    expect(
      validateMethodBody("api/method/custom_crm_sync.api.stats.get_activity_counts", {
        doctype: "User",
      }).ok,
    ).toBe(false);
    expect(
      validateMethodBody("api/method/custom_crm_sync.api.stats.get_activity_counts", {
        doctype: "Sales Order",
      }).ok,
    ).toBe(false);
  });
});
