import {
  message,
  proxyRequest,
  unwrapResourceData,
  type FrappeFilterTuple,
  type WorkflowTransition,
} from "./api";

export const CUSTOMER_INQUIRY_DOCTYPE = "Customer Inquiry";
export const DELIVERY_NOTE_DOCTYPE = "Delivery Note";
export const PAYMENT_ENTRY_DOCTYPE = "Payment Entry";
export const PAYMENT_ROUTING_DOCTYPE = "Payment Routing";

// ---------------------------------------------------------------------------
// Shared Workflow Helpers
// ---------------------------------------------------------------------------

export async function getErpWorkflowTransitions(
  doctype: string,
  doc: Record<string, unknown>,
): Promise<WorkflowTransition[]> {
  try {
    const wfQuery = new URLSearchParams({
      fields: JSON.stringify(["name", "document_type", "workflow_state_field", "is_active"]),
      filters: JSON.stringify([
        ["document_type", "=", doctype],
        ["is_active", "=", 1],
      ]),
      limit_page_length: "5",
    });
    const wfPayload = await proxyRequest(`api/resource/Workflow?${wfQuery}`).catch(() => null);
    const wfs = wfPayload ? unwrapResourceData<Array<{ is_active?: number }>>(wfPayload) : [];
    if (!Array.isArray(wfs) || wfs.length === 0) return [];

    const payload = await proxyRequest("api/method/frappe.model.workflow.get_transitions", {
      method: "POST",
      body: { doc: JSON.stringify({ ...doc, doctype }) },
    });
    const res = message(payload);
    return Array.isArray(res) ? (res as WorkflowTransition[]) : [];
  } catch {
    return [];
  }
}

export async function applyErpWorkflow<T>(
  doctype: string,
  name: string,
  action: string,
): Promise<T> {
  await proxyRequest("api/method/frappe.model.workflow.apply_workflow", {
    method: "POST",
    body: {
      doctype,
      doc: JSON.stringify({ doctype, name }),
      action,
    },
  });
  const res = await proxyRequest(
    `api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`,
  );
  return (unwrapResourceData<T>(res) ?? {}) as T;
}

// ---------------------------------------------------------------------------
// Customer Inquiries
// ---------------------------------------------------------------------------

export interface CustomerInquiryItem {
  name?: string;
  idx?: number;
  item_code: string;
  item_name?: string;
  item_description?: string | null;
  brand?: string; // legacy alias for preferred_brand
  preferred_brand?: string | null;
  qty: number;
  uom?: string | null;
  container_no?: string | null;
  target_price?: number | null;
  shipment_load?: string | null;
  remarks?: string | null;
  rate?: number;
  amount?: number;
  description?: string;
}

export interface CustomerInquiryRecord {
  name: string;
  naming_series?: string | null;
  customer: string;
  customer_name?: string | null;
  company: string;
  currency?: string;
  inquiry_date: string;
  required_date?: string;
  status?: string | null;
  workflow_state?: string | null;
  responsible?: string | null;
  payment_term?: string | null;
  payment_terms?: string; // legacy alias
  incoterms?: string | null;
  incoterm?: string; // legacy alias
  amended_from?: string | null;
  shipment_required?: number | boolean;
  port?: string | null;
  transport_type?: string | null;
  partial_shipment?: string | null;
  transshipment?: string | null;
  group_totals_by?: string | null;
  confirmation_method?: string | null;
  confirmation_log?: string | null;
  remarks?: string | null;
  rfq_emails_sent?: number;
  docstatus: number;
  items?: CustomerInquiryItem[];
  creation?: string;
  modified?: string;
  [key: string]: unknown;
}

export interface DocTypeFieldMeta {
  fieldname: string;
  label?: string;
  fieldtype?: string;
  options?: string | null;
  default?: string | null;
  reqd?: number;
}

export interface DocTypeMeta {
  name: string;
  fields: DocTypeFieldMeta[];
  __workflow_docs?: Array<Record<string, unknown>>;
}

export interface InquiryUserOption {
  name: string;
  full_name?: string;
  email?: string;
}

export async function listCustomerInquiries(
  search = "",
  filters: FrappeFilterTuple[] = [],
): Promise<CustomerInquiryRecord[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify([
      "name",
      "customer",
      "customer_name",
      "inquiry_date",
      "required_date",
      "status",
      "company",
      "currency",
      "responsible",
      "docstatus",
    ]),
    limit_page_length: "200",
    order_by: "modified desc",
  });
  if (filters.length > 0) {
    query.set("filters", JSON.stringify(filters));
  }
  if (search.trim()) {
    query.set(
      "or_filters",
      JSON.stringify([
        ["name", "like", `%${search.trim()}%`],
        ["customer_name", "like", `%${search.trim()}%`],
        ["customer", "like", `%${search.trim()}%`],
      ]),
    );
  }
  const payload = await proxyRequest(`api/resource/${CUSTOMER_INQUIRY_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as CustomerInquiryRecord[]) : [];
}

export async function getCustomerInquiry(name: string): Promise<CustomerInquiryRecord> {
  const payload = await proxyRequest(
    `api/resource/${CUSTOMER_INQUIRY_DOCTYPE}/${encodeURIComponent(name)}`,
  );
  const record = (unwrapResourceData<CustomerInquiryRecord>(payload) ??
    {}) as CustomerInquiryRecord;
  return normalizeCustomerInquiryRecord(record) ?? record;
}

export async function saveCustomerInquiry(
  values: Record<string, unknown>,
  name?: string,
): Promise<CustomerInquiryRecord> {
  const path = name
    ? `api/resource/${CUSTOMER_INQUIRY_DOCTYPE}/${encodeURIComponent(name)}`
    : `api/resource/${CUSTOMER_INQUIRY_DOCTYPE}`;
  const payload = await proxyRequest(path, {
    method: name ? "PUT" : "POST",
    body: values,
  });
  const record = (unwrapResourceData<CustomerInquiryRecord>(payload) ??
    {}) as CustomerInquiryRecord;
  return normalizeCustomerInquiryRecord(record) ?? record;
}

export async function submitCustomerInquiry(name: string): Promise<CustomerInquiryRecord> {
  const doc = await getCustomerInquiry(name);
  await proxyRequest("api/method/frappe.client.submit", {
    method: "POST",
    body: { doc: JSON.stringify({ ...doc, doctype: CUSTOMER_INQUIRY_DOCTYPE }) },
  });
  return getCustomerInquiry(name);
}

export async function cancelCustomerInquiry(name: string): Promise<CustomerInquiryRecord> {
  await proxyRequest("api/method/frappe.client.cancel", {
    method: "POST",
    body: { doctype: CUSTOMER_INQUIRY_DOCTYPE, name },
  });
  return getCustomerInquiry(name);
}

export async function deleteCustomerInquiry(name: string): Promise<void> {
  await proxyRequest(`api/resource/${CUSTOMER_INQUIRY_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function getDocTypeMeta(doctype: string): Promise<DocTypeMeta> {
  const payload = await proxyRequest("api/method/frappe.desk.form.load.getdoctype", {
    method: "POST",
    body: { doctype },
  });
  const res = message(payload) as { docs?: Array<Record<string, unknown>> } | undefined;
  const docs = Array.isArray(res?.docs) ? res.docs : [];
  const meta = docs.find(
    (d) => d["name"] === doctype && (d["doctype"] === "DocType" || !d["doctype"]),
  );
  if (!meta) {
    // Some Frappe responses put meta directly
    const direct = docs.find((d) => d["name"] === doctype);
    if (direct) return direct as unknown as DocTypeMeta;
    return { name: doctype, fields: [] };
  }
  return meta as unknown as DocTypeMeta;
}

export async function getCustomerInquiryMeta(): Promise<{
  parent: DocTypeMeta;
  child: DocTypeMeta;
  workflow: Record<string, unknown> | null;
}> {
  const [parent, child] = await Promise.all([
    getDocTypeMeta(CUSTOMER_INQUIRY_DOCTYPE),
    getDocTypeMeta("Customer Inquiry Item"),
  ]);
  const workflowDocs = Array.isArray(parent.__workflow_docs) ? parent.__workflow_docs : [];
  const workflow =
    workflowDocs.find(
      (w) =>
        (w["doctype"] ?? "Workflow") === "Workflow" &&
        w["document_type"] === CUSTOMER_INQUIRY_DOCTYPE &&
        Number(w["is_active"]) === 1,
    ) ?? null;
  return { parent, child, workflow: (workflow as Record<string, unknown> | null) ?? null };
}

export async function getCustomerInquiryWorkflowTransitions(
  name: string,
): Promise<WorkflowTransition[]> {
  const doc = await getCustomerInquiry(name);
  return getErpWorkflowTransitions(
    CUSTOMER_INQUIRY_DOCTYPE,
    doc as unknown as Record<string, unknown>,
  );
}

export async function listInquiryUsers(): Promise<InquiryUserOption[]> {
  try {
    const payload = await proxyRequest("api/method/crm.api.session.get_users", {
      method: "POST",
      body: { include_all: 1 },
    });
    const res = message(payload);
    if (Array.isArray(res) && Array.isArray(res[0])) {
      const users = res[0] as Array<{
        name?: string;
        email?: string;
        full_name?: string;
        enabled?: number;
      }>;
      const seen = new Set<string>();
      return users
        .filter((u) => u.enabled !== 0 && (u.email || u.name))
        .map((u) => ({
          name: String(u.email || u.name),
          full_name: u.full_name || String(u.email || u.name),
          email: u.email || String(u.name),
        }))
        .filter((u) => {
          if (seen.has(u.name)) return false;
          seen.add(u.name);
          return true;
        });
    }
    return [];
  } catch {
    return [];
  }
}

export function normalizeCustomerInquiryRecord(
  record: CustomerInquiryRecord | null | undefined,
): CustomerInquiryRecord | null {
  if (!record) return null;
  const items = Array.isArray(record.items)
    ? record.items.map((item) => ({
        ...item,
        item_description: item.item_description ?? item.item_name ?? item.description ?? "",
        preferred_brand: item.preferred_brand ?? item.brand ?? "",
        target_price:
          item.target_price === undefined || item.target_price === null
            ? (item.rate ?? null)
            : item.target_price,
        container_no: item.container_no ?? "",
        shipment_load: item.shipment_load ?? "",
        remarks: item.remarks ?? "",
      }))
    : [];
  return {
    ...record,
    payment_term: record.payment_term ?? record.payment_terms ?? "",
    incoterms: record.incoterms ?? record.incoterm ?? "",
    shipment_required: record.shipment_required === 1 || record.shipment_required === true ? 1 : 0,
    group_totals_by: record.group_totals_by ?? "Container No",
    items,
  };
}

export async function listInquiryCustomers(): Promise<
  Array<{ name: string; customer_name?: string }>
> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "customer_name"]),
      filters: JSON.stringify([["disabled", "=", 0]]),
      limit_page_length: "500",
      order_by: "customer_name asc",
    });
    const payload = await proxyRequest(`api/resource/Customer?${query}`);
    const data = unwrapResourceData<Array<{ name: string; customer_name?: string }>>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function listBrands(): Promise<string[]> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name"]),
      limit_page_length: "500",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Brand?${query}`);
    const data = unwrapResourceData<Array<{ name: string }>>(payload);
    return Array.isArray(data) ? data.map((r) => r.name).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function listUoms(): Promise<string[]> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name"]),
      limit_page_length: "500",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/UOM?${query}`);
    const data = unwrapResourceData<Array<{ name: string }>>(payload);
    return Array.isArray(data) ? data.map((r) => r.name).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function listIndentPaymentTerms(): Promise<string[]> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name"]),
      limit_page_length: "200",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Indent Payment Term?${query}`);
    const data = unwrapResourceData<Array<{ name: string }>>(payload);
    return Array.isArray(data) ? data.map((r) => r.name).filter(Boolean) : [];
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Delivery Notes
// ---------------------------------------------------------------------------

export interface DeliveryNoteItem {
  name?: string;
  item_code: string;
  item_name?: string;
  description?: string;
  qty: number;
  uom?: string;
  stock_uom?: string;
  conversion_factor?: number;
  total_qty?: number;
  warehouse?: string | null;
  rate: number;
  amount?: number;
  custom_package_count?: number | string | null;
  custom_package_type?: string | null;
  against_sales_order?: string;
  so_detail?: string;
  [key: string]: unknown;
}

export interface DeliveryNoteTax {
  charge_type?: string;
  account_head?: string;
  description?: string;
  rate?: number;
  tax_amount?: number;
  total?: number;
  [key: string]: unknown;
}

export interface DeliveryNoteAddress {
  name: string;
  address_title?: string;
  address_type?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  pincode?: string;
  country?: string;
  is_primary_address?: number;
  is_shipping_address?: number;
  [key: string]: unknown;
}

export interface DeliveryNoteRecord {
  name: string;
  customer: string;
  customer_name?: string;
  company: string;
  posting_date: string;
  posting_time?: string;
  set_warehouse?: string | null;
  selling_price_list?: string | null;
  price_list_currency?: string;
  plc_conversion_rate?: number;
  currency?: string;
  conversion_rate?: number;
  customer_address?: string | null;
  shipping_address_name?: string | null;
  address_display?: string | null;
  shipping_address?: string | null;
  transporter?: string | null;
  driver?: string | null;
  driver_name?: string | null;
  vehicle_no?: string | null;
  lr_no?: string | null;
  lr_date?: string | null;
  po_no?: string | null;
  po_date?: string | null;
  terms?: string | null;
  remarks?: string | null;
  custom_reference_no?: string | null;
  custom_adda_name?: string | null;
  custom_for_transporter?: string | null;
  custom_party_name?: string | null;
  custom_contact_number?: string | null;
  custom_rent_amount?: number | string | null;
  custom_rent_status?: string | null;
  taxes_and_charges?: string | null;
  taxes?: DeliveryNoteTax[];
  status?: string;
  docstatus: number;
  total_qty?: number;
  grand_total?: number;
  total_taxes_and_charges?: number;
  items?: DeliveryNoteItem[];
  creation?: string;
  modified?: string;
  [key: string]: unknown;
}

export async function listDeliveryNotes(
  search = "",
  filters: FrappeFilterTuple[] = [],
): Promise<DeliveryNoteRecord[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify([
      "name",
      "customer",
      "customer_name",
      "posting_date",
      "status",
      "docstatus",
      "company",
      "grand_total",
      "currency",
      "total_qty",
    ]),
    limit_page_length: "200",
    order_by: "modified desc",
  });
  if (filters.length > 0) query.set("filters", JSON.stringify(filters));
  if (search.trim()) {
    query.set(
      "or_filters",
      JSON.stringify([
        ["name", "like", `%${search.trim()}%`],
        ["customer_name", "like", `%${search.trim()}%`],
        ["customer", "like", `%${search.trim()}%`],
      ]),
    );
  }
  const payload = await proxyRequest(`api/resource/${DELIVERY_NOTE_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as DeliveryNoteRecord[]) : [];
}

export async function getDeliveryNote(name: string): Promise<DeliveryNoteRecord> {
  const payload = await proxyRequest(
    `api/resource/${DELIVERY_NOTE_DOCTYPE}/${encodeURIComponent(name)}`,
  );
  return (unwrapResourceData<DeliveryNoteRecord>(payload) ?? {}) as DeliveryNoteRecord;
}

export async function saveDeliveryNote(
  values: Record<string, unknown>,
  name?: string,
): Promise<DeliveryNoteRecord> {
  const path = name
    ? `api/resource/${DELIVERY_NOTE_DOCTYPE}/${encodeURIComponent(name)}`
    : `api/resource/${DELIVERY_NOTE_DOCTYPE}`;
  const payload = await proxyRequest(path, {
    method: name ? "PUT" : "POST",
    body: values,
  });
  return (unwrapResourceData<DeliveryNoteRecord>(payload) ?? {}) as DeliveryNoteRecord;
}

export async function submitDeliveryNote(name: string): Promise<DeliveryNoteRecord> {
  const doc = await getDeliveryNote(name);
  const payload = await proxyRequest("api/method/frappe.client.submit", {
    method: "POST",
    body: { doc: JSON.stringify({ ...doc, doctype: DELIVERY_NOTE_DOCTYPE }) },
  });
  return (message(payload) ?? doc) as DeliveryNoteRecord;
}

export async function cancelDeliveryNote(name: string): Promise<DeliveryNoteRecord> {
  await proxyRequest("api/method/frappe.client.cancel", {
    method: "POST",
    body: { doctype: DELIVERY_NOTE_DOCTYPE, name },
  });
  return getDeliveryNote(name);
}

export async function deleteDeliveryNote(name: string): Promise<void> {
  await proxyRequest(`api/resource/${DELIVERY_NOTE_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function listWarehouses(): Promise<Array<{ name: string; company?: string }>> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "company", "is_group", "disabled"]),
      filters: JSON.stringify([
        ["is_group", "=", 0],
        ["disabled", "=", 0],
      ]),
      limit_page_length: "500",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Warehouse?${query}`);
    const data = unwrapResourceData<Array<{ name: string; company?: string }>>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function listSuppliers(): Promise<Array<{ name: string; supplier_name?: string }>> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "supplier_name"]),
      filters: JSON.stringify([["disabled", "=", 0]]),
      limit_page_length: "500",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Supplier?${query}`);
    const data = unwrapResourceData<Array<{ name: string; supplier_name?: string }>>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function listDrivers(): Promise<string[]> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "full_name"]),
      limit_page_length: "200",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Driver?${query}`);
    const data = unwrapResourceData<Array<{ name: string; full_name?: string }>>(payload);
    return Array.isArray(data) ? data.map((r) => r.full_name || r.name).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function listSalesTaxTemplates(): Promise<Array<{ name: string; title?: string }>> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "title"]),
      filters: JSON.stringify([["disabled", "=", 0]]),
      limit_page_length: "200",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Sales Taxes and Charges Template?${query}`);
    const data = unwrapResourceData<Array<{ name: string; title?: string }>>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function listTransporters(): Promise<
  Array<{ name: string; transporter_name?: string; from_location?: string }>
> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "transporter_name", "from_location"]),
      limit_page_length: "500",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Transporter List?${query}`);
    const data =
      unwrapResourceData<
        Array<{ name: string; transporter_name?: string; from_location?: string }>
      >(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function getCustomerAddresses(customerName: string): Promise<DeliveryNoteAddress[]> {
  if (!customerName) return [];
  try {
    const linksQuery = new URLSearchParams({
      fields: JSON.stringify(["parent"]),
      filters: JSON.stringify([
        ["link_doctype", "=", "Customer"],
        ["link_name", "=", customerName],
        ["parenttype", "=", "Address"],
      ]),
      limit_page_length: "100",
    });
    const linksPayload = await proxyRequest(`api/resource/Dynamic Link?${linksQuery}`);
    const links = unwrapResourceData<Array<{ parent?: string }>>(linksPayload);
    const names = Array.from(
      new Set((Array.isArray(links) ? links : []).map((l) => l.parent).filter(Boolean)),
    ) as string[];
    if (names.length === 0) return [];
    const addresses = await Promise.all(
      names.map(async (name) => {
        try {
          const p = await proxyRequest(`api/resource/Address/${encodeURIComponent(name)}`);
          return unwrapResourceData<DeliveryNoteAddress>(p);
        } catch {
          return null;
        }
      }),
    );
    return addresses.filter((a): a is DeliveryNoteAddress => Boolean(a));
  } catch {
    return [];
  }
}

export async function getSalesTaxTemplate(
  name: string,
): Promise<{ name: string; taxes?: DeliveryNoteTax[] } | null> {
  if (!name) return null;
  try {
    const payload = await proxyRequest(
      `api/resource/Sales Taxes and Charges Template/${encodeURIComponent(name)}`,
    );
    return unwrapResourceData<{ name: string; taxes?: DeliveryNoteTax[] }>(payload);
  } catch {
    return null;
  }
}

export function deliveryNoteAddressText(address: DeliveryNoteAddress | undefined): string {
  if (!address) return "";
  return [
    address.address_title,
    address.address_line1,
    address.address_line2,
    address.city,
    address.state,
    address.pincode,
    address.country,
  ]
    .filter(Boolean)
    .join("\n");
}

export function deliveryNoteAddressLabel(address: DeliveryNoteAddress): string {
  return [
    address.address_title || address.name,
    address.address_type ? `(${address.address_type})` : "",
    address.address_line1,
    address.city,
  ]
    .filter(Boolean)
    .join(", ");
}

// ---------------------------------------------------------------------------
// Payment Entries & Payment Routing
// ---------------------------------------------------------------------------

export type PaymentDoctype = "Payment Entry" | "Payment Routing";
export type PaymentDestination = "" | "company" | "third-party";

export const paymentDestinations: Array<{
  value: Exclude<PaymentDestination, "">;
  label: string;
  doctype: PaymentDoctype;
}> = [
  { value: "company", label: "Payment to Company", doctype: PAYMENT_ENTRY_DOCTYPE },
  { value: "third-party", label: "Payment to 3rd Party", doctype: PAYMENT_ENTRY_DOCTYPE },
];

export interface PaymentCustomerOption {
  name: string;
  customer_name?: string | null;
}

export interface PaymentCompanyOption {
  name: string;
  default_currency?: string | null;
  default_bank_account?: string | null;
  default_cash_account?: string | null;
  default_receivable_account?: string | null;
  default_payable_account?: string | null;
}

export interface PaymentModeOption {
  name: string;
  defaultAccounts: Record<string, string>;
}

export interface BankAccountMatch {
  name: string;
  account_name?: string | null;
  bank_account_no?: string | null;
  iban?: string | null;
  party_type?: string | null;
  party?: string | null;
  is_company_account?: number;
  company?: string | null;
  account?: string | null;
}

export interface PaymentAttachment {
  name: string;
  file_name: string;
  file_url: string;
}

export interface PaymentWorkflowConfiguration {
  workflow_name: string;
  workflow_state_field: string;
  is_active: number;
}

export interface PaymentWorkflowTransition {
  state: string;
  action: string;
  next_state: string;
  allowed: string;
  condition?: string | null;
}

export interface PaymentEntryReference {
  reference_doctype: "Sales Invoice" | "Sales Order";
  reference_name: string;
  total_amount?: number;
  outstanding_amount?: number;
  allocated_amount: number;
}

export interface PaymentEntryRecord {
  doctype?: "Payment Entry";
  name: string;
  payment_type: "Receive" | "Pay" | "Internal Transfer";
  posting_date: string;
  company: string;
  mode_of_payment?: string;
  party_type?: string;
  party?: string;
  party_name?: string;
  paid_from?: string | null;
  paid_to?: string | null;
  paid_amount: number;
  received_amount?: number | null;
  reference_no?: string;
  reference_date?: string;
  bank_account?: string | null;
  party_bank_account?: string | null;
  remarks?: string;
  status?: string;
  workflow_state?: string;
  docstatus: number;
  references?: PaymentEntryReference[];
  creation?: string;
  modified?: string;
  [key: string]: unknown;
}

export interface PaymentRoutingRecord {
  doctype?: "Payment Routing";
  name: string;
  company: string;
  posting_date?: string;
  mode_of_payment?: string;
  workflow_state?: string;
  docstatus: number;
  payment_type_1?: string;
  party_type_1?: string;
  party_1?: string | null;
  party_name?: string;
  payment_type_2?: string;
  party_type_2?: string | null;
  party_2?: string | null;
  paid_amount_1?: number | null;
  paid_amount_2?: number | null;
  reference_no_1?: string | null;
  reference_date_1?: string | null;
  reference_no_2?: string | null;
  reference_date_2?: string | null;
  payment_entry_1?: string | null;
  payment_entry_2?: string | null;
  pe_1_ref_field?: string | null;
  pe_2_ref_field?: string | null;
  account_no?: string | null;
  [key: string]: unknown;
}

export type PaymentRecord = PaymentEntryRecord | PaymentRoutingRecord;

export interface PaymentListRecord {
  doctype: PaymentDoctype;
  name: string;
  destination: string;
  customer: string;
  customerName: string;
  paidTo: string;
  amount: number;
  modeOfPayment: string;
  postingDate: string;
  referenceNo: string;
  status: string;
  docstatus: number;
  workflow_state?: string | undefined;
  /** Original record for quick actions */
  raw?: PaymentEntryRecord | PaymentRoutingRecord | undefined;
}

export interface PaymentFormValues {
  destination: PaymentDestination;
  company: string;
  customer: string;
  customerName: string;
  modeOfPayment: string;
  accountNo: string;
  amount: string;
  referenceNo: string;
  referenceDate: string;
}

export interface PaymentOptions {
  companies: PaymentCompanyOption[];
  customers: PaymentCustomerOption[];
  modesOfPayment: PaymentModeOption[];
  workflows: Partial<Record<PaymentDoctype, PaymentWorkflowConfiguration | null>>;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function emptyPaymentForm(): PaymentFormValues {
  return {
    destination: "",
    company: "",
    customer: "",
    customerName: "",
    modeOfPayment: "",
    accountNo: "",
    amount: "",
    referenceNo: "",
    referenceDate: todayIso(),
  };
}

export function paymentDoctypeFor(_destination: Exclude<PaymentDestination, "">): PaymentDoctype {
  return PAYMENT_ENTRY_DOCTYPE;
}

function bankAccountFields(): string[] {
  return [
    "name",
    "account_name",
    "bank_account_no",
    "iban",
    "party_type",
    "party",
    "is_company_account",
    "company",
    "account",
  ];
}

async function getAllResourcePages<T>(
  doctype: string,
  fields: string[],
  filters: unknown[][] = [],
): Promise<T[]> {
  const pageSize = 500;
  const results: T[] = [];
  for (let start = 0; ; start += pageSize) {
    const query = new URLSearchParams({
      fields: JSON.stringify(fields),
      filters: JSON.stringify(filters),
      limit_page_length: String(pageSize),
      limit_start: String(start),
    });
    const payload = await proxyRequest(`api/resource/${encodeURIComponent(doctype)}?${query}`);
    const data = unwrapResourceData<T[]>(payload);
    const page = Array.isArray(data) ? data : [];
    results.push(...page);
    if (page.length < pageSize) return results;
  }
}

export function paymentAccountNumber(match: BankAccountMatch | null): string {
  return match?.bank_account_no || match?.iban || "";
}

export function paymentBankAccountHolder(match: BankAccountMatch | null): string {
  if (!match) return "";
  if (match.is_company_account) return match.account_name || match.company || match.name;
  return match.account_name || match.party || match.name;
}

export function paymentBankAccountProblem(
  match: BankAccountMatch | null,
  destination: Exclude<PaymentDestination, "">,
  company: string,
): string {
  if (!match) return "Account number was not found in Frappe Bank Accounts.";
  if (destination === "company") {
    if (!match.is_company_account) {
      return `This account belongs to ${paymentBankAccountHolder(match)}. Select an account that belongs to your company.`;
    }
    if (company && match.company && match.company !== company) {
      return `This account belongs to ${match.company}, not ${company}.`;
    }
    return "";
  }
  if (match.is_company_account) {
    return "This is a company account. Enter the 3rd party account number that received the payment.";
  }
  if (!match.party_type || !match.party) {
    return "This 3rd party account does not have a party in Frappe. Add the party to the Bank Account before saving a Payment Routing.";
  }
  return "";
}

export async function lookupBankAccount(accountNo: string): Promise<BankAccountMatch> {
  const filters = [
    ["bank_account_no", "=", accountNo],
    ["iban", "=", accountNo],
    ["name", "=", accountNo],
  ];
  for (const filter of filters) {
    const query = new URLSearchParams({
      fields: JSON.stringify(bankAccountFields()),
      filters: JSON.stringify([filter]),
      limit_page_length: "1",
    });
    const payload = await proxyRequest(`api/resource/Bank Account?${query}`);
    const data = unwrapResourceData<BankAccountMatch[]>(payload);
    const match = Array.isArray(data) ? data[0] : undefined;
    if (match) return match;
  }
  throw new Error("Account number was not found in Frappe Bank Accounts.");
}

async function findBankAccount(filters: unknown[][]): Promise<BankAccountMatch | null> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(bankAccountFields()),
      filters: JSON.stringify(filters),
      limit_page_length: "1",
    });
    const payload = await proxyRequest(`api/resource/Bank Account?${query}`);
    const data = unwrapResourceData<BankAccountMatch[]>(payload);
    return Array.isArray(data) ? (data[0] ?? null) : null;
  } catch {
    return null;
  }
}

export async function getEntryBankAccount(
  record: PaymentEntryRecord,
): Promise<BankAccountMatch | null> {
  if (record.party_bank_account) {
    const match = await findBankAccount([['name', '=', record.party_bank_account]]);
    if (match) return match;
  }
  if (record.bank_account) {
    const match = await findBankAccount([["name", "=", record.bank_account]]);
    if (match) return match;
  }
  return record.paid_to
    ? findBankAccount([
        ["account", "=", record.paid_to],
        ["is_company_account", "=", 1],
      ])
    : null;
}

export async function getRoutingBankAccount(
  record: PaymentRoutingRecord,
): Promise<BankAccountMatch | null> {
  if (!record.party_type_2 || !record.party_2) return null;
  return findBankAccount([
    ["party_type", "=", record.party_type_2],
    ["party", "=", record.party_2],
    ["is_company_account", "=", 0],
  ]);
}

async function getPaymentWorkflow(
  doctype: PaymentDoctype,
): Promise<PaymentWorkflowConfiguration | null> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "workflow_state_field", "is_active"]),
      filters: JSON.stringify([
        ["document_type", "=", doctype],
        ["is_active", "=", 1],
      ]),
      limit_page_length: "1",
    });
    const payload = await proxyRequest(`api/resource/Workflow?${query}`);
    const data =
      unwrapResourceData<
        Array<{ name: string; workflow_state_field?: string; is_active?: number }>
      >(payload);
    const workflow = Array.isArray(data) ? data[0] : undefined;
    if (!workflow?.name) return null;
    return {
      workflow_name: workflow.name,
      workflow_state_field: workflow.workflow_state_field || "workflow_state",
      is_active: Number(workflow.is_active ?? 0),
    };
  } catch {
    return null;
  }
}

export async function getPaymentWorkflowTransitions(
  doctype: PaymentDoctype,
  name: string,
): Promise<PaymentWorkflowTransition[]> {
  const workflow = await getPaymentWorkflow(doctype);
  const stateField = workflow?.workflow_state_field?.trim();
  if (!name || !workflow || !stateField) return [];
  const doc = await getPaymentDocument(doctype, name);
  if (
    typeof (doc as Record<string, unknown>)[stateField] !== "string" ||
    !String((doc as Record<string, unknown>)[stateField]).trim()
  )
    return [];
  try {
    const payload = await proxyRequest("api/method/frappe.model.workflow.get_transitions", {
      method: "POST",
      body: { doc: JSON.stringify(doc) },
    });
    const data = message(payload);
    return Array.isArray(data) ? (data as PaymentWorkflowTransition[]) : [];
  } catch {
    return [];
  }
}

export async function applyPaymentWorkflow<T extends PaymentRecord>(
  doctype: PaymentDoctype,
  name: string,
  action: string,
): Promise<T> {
  const transitions = await getPaymentWorkflowTransitions(doctype, name);
  if (!transitions.some((t) => t.action === action)) {
    throw new Error(
      `This workflow action is no longer available for your account. Refresh the ${doctype} and try again.`,
    );
  }
  await proxyRequest("api/method/frappe.model.workflow.apply_workflow", {
    method: "POST",
    body: { doc: JSON.stringify({ doctype, name }), action },
  });
  return getPaymentDocument<T>(doctype, name);
}

export function paymentDocumentStatus(
  record: Record<string, unknown> & { docstatus: number },
  workflow: PaymentWorkflowConfiguration | null | undefined,
): string {
  const stateField = workflow?.workflow_state_field?.trim();
  const state = stateField ? record[stateField] : undefined;
  if (typeof state === "string" && state.trim()) return state;
  return record.docstatus === 1 ? "Submitted" : record.docstatus === 2 ? "Cancelled" : "Draft";
}

export async function loadPaymentOptions(): Promise<PaymentOptions> {
  const [companies, customers, modes, paymentEntryWorkflow, paymentRoutingWorkflow] =
    await Promise.all([
      getAllResourcePages<PaymentCompanyOption>("Company", [
        "name",
        "default_currency",
        "default_bank_account",
        "default_cash_account",
        "default_receivable_account",
        "default_payable_account",
      ]).catch(() => []),
      getAllResourcePages<PaymentCustomerOption>("Customer", ["name", "customer_name"]).catch(
        () => [],
      ),
      getAllResourcePages<{ name: string; type?: string; enabled?: number }>("Mode of Payment", [
        "name",
        "type",
        "enabled",
      ]).catch(() => []),
      getPaymentWorkflow(PAYMENT_ENTRY_DOCTYPE),
      getPaymentWorkflow(PAYMENT_ROUTING_DOCTYPE),
    ]);

  // Fetch full Mode of Payment docs for default accounts table (child table not in list fields reliably)
  const paymentModes: PaymentModeOption[] = [];
  for (const m of modes) {
    if (Number(m?.enabled) === 0) continue;
    try {
      const docPayload = await proxyRequest(
        `api/resource/Mode of Payment/${encodeURIComponent(m.name)}`,
      );
      const doc = unwrapResourceData<{
        name?: string;
        type?: string;
        accounts?: Array<{ company?: string; default_account?: string }>;
      }>(docPayload);
      const defaultAccounts: Record<string, string> = {};
      for (const row of doc?.accounts ?? []) {
        if (row?.company && row?.default_account)
          defaultAccounts[row.company] = row.default_account;
      }
      paymentModes.push({ name: doc.name || m.name, defaultAccounts });
    } catch {
      // ignore individual mode failures
    }
  }

  return {
    companies,
    customers,
    modesOfPayment: paymentModes,
    workflows: {
      [PAYMENT_ENTRY_DOCTYPE]: paymentEntryWorkflow,
      [PAYMENT_ROUTING_DOCTYPE]: paymentRoutingWorkflow,
    },
  };
}

export async function getCompanyBankAccounts(
  company: string,
  linkedAccount?: string,
): Promise<BankAccountMatch[]> {
  try {
    const filters: unknown[][] = [
      ["is_company_account", "=", 1],
      ["company", "=", company],
      ["disabled", "=", 0],
    ];
    if (linkedAccount) filters.push(["account", "=", linkedAccount]);
    const query = new URLSearchParams({
      fields: JSON.stringify(bankAccountFields()),
      filters: JSON.stringify(filters),
      limit_page_length: "500",
      order_by: "bank_account_no asc, account_name asc",
    });
    const payload = await proxyRequest(`api/resource/Bank Account?${query}`);
    const data = unwrapResourceData<BankAccountMatch[]>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export async function getThirdPartyBankAccounts(customer: string): Promise<BankAccountMatch[]> {
  if (!customer) return [];
  try {
    return await getAllResourcePages<BankAccountMatch>("Bank Account", bankAccountFields(), [
      ["is_company_account", "=", 0],
      ["disabled", "=", 0],
      ["party_type", "=", "Customer"],
      ["party", "=", customer],
    ]);
  } catch {
    return [];
  }
}

export async function listPaymentEntries(
  search = "",
  filters: FrappeFilterTuple[] = [],
): Promise<PaymentEntryRecord[]> {
  const query = new URLSearchParams({
    fields: JSON.stringify([
      "name",
      "payment_type",
      "posting_date",
      "company",
      "mode_of_payment",
      "party_type",
      "party",
      "party_name",
      "paid_amount",
      "status",
      "docstatus",
    ]),
    limit_page_length: "200",
    order_by: "modified desc",
  });
  if (filters.length > 0) query.set("filters", JSON.stringify(filters));
  if (search.trim()) {
    query.set(
      "or_filters",
      JSON.stringify([
        ["name", "like", `%${search.trim()}%`],
        ["party_name", "like", `%${search.trim()}%`],
        ["party", "like", `%${search.trim()}%`],
      ]),
    );
  }
  const payload = await proxyRequest(`api/resource/${PAYMENT_ENTRY_DOCTYPE}?${query}`);
  const data = unwrapResourceData<unknown>(payload);
  return Array.isArray(data) ? (data as PaymentEntryRecord[]) : [];
}

export async function getPaymentDocument<T extends PaymentRecord>(
  doctype: PaymentDoctype,
  name: string,
): Promise<T> {
  const payload = await proxyRequest(`api/resource/${doctype}/${encodeURIComponent(name)}`);
  return (unwrapResourceData<T>(payload) ?? ({} as T)) as T;
}

export async function getPaymentEntry(name: string): Promise<PaymentEntryRecord> {
  return getPaymentDocument<PaymentEntryRecord>(PAYMENT_ENTRY_DOCTYPE, name);
}

export async function savePaymentDocument<T extends PaymentRecord>(
  doctype: PaymentDoctype,
  values: Record<string, unknown>,
  name?: string,
): Promise<T> {
  const path = name
    ? `api/resource/${doctype}/${encodeURIComponent(name)}`
    : `api/resource/${doctype}`;
  const payload = await proxyRequest(path, {
    method: name ? "PUT" : "POST",
    body: values,
  });
  return (unwrapResourceData<T>(payload) ?? ({} as T)) as T;
}

export async function savePaymentEntry(
  values: Record<string, unknown>,
  name?: string,
): Promise<PaymentEntryRecord> {
  return savePaymentDocument<PaymentEntryRecord>(PAYMENT_ENTRY_DOCTYPE, values, name);
}

export async function submitPaymentDocument<T extends PaymentRecord>(doc: T): Promise<T> {
  const payload = await proxyRequest("api/method/frappe.client.submit", {
    method: "POST",
    body: { doc: JSON.stringify(doc) },
  });
  return (message(payload) ?? doc) as T;
}

export async function submitPaymentEntry(name: string): Promise<PaymentEntryRecord> {
  const doc = await getPaymentEntry(name);
  return submitPaymentDocument(doc);
}

export async function cancelPaymentEntry(name: string): Promise<PaymentEntryRecord> {
  await proxyRequest("api/method/frappe.client.cancel", {
    method: "POST",
    body: { doctype: PAYMENT_ENTRY_DOCTYPE, name },
  });
  return getPaymentEntry(name);
}

export async function cancelPaymentDocument(
  doctype: PaymentDoctype,
  name: string,
): Promise<PaymentRecord> {
  await proxyRequest("api/method/frappe.client.cancel", {
    method: "POST",
    body: { doctype, name },
  });
  return getPaymentDocument(doctype, name);
}

export async function deletePaymentEntry(name: string): Promise<void> {
  await proxyRequest(`api/resource/${PAYMENT_ENTRY_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function deletePaymentDocument(doctype: PaymentDoctype, name: string): Promise<void> {
  await proxyRequest(`api/resource/${doctype}/${encodeURIComponent(name)}`, { method: "DELETE" });
}

export async function getPaymentAttachments(
  doctype: PaymentDoctype,
  name: string,
): Promise<PaymentAttachment[]> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "file_name", "file_url"]),
      filters: JSON.stringify([
        ["attached_to_doctype", "=", doctype],
        ["attached_to_name", "=", name],
      ]),
      limit_page_length: "100",
    });
    const payload = await proxyRequest(`api/resource/File?${query}`);
    const data = unwrapResourceData<PaymentAttachment[]>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function paymentAttachmentDownloadUrl(attachment: PaymentAttachment): string {
  const url = attachment.file_url || "";
  if (!url) return "#";
  if (/^https?:\/\//i.test(url)) return url;
  return `/api/frappe/${url.replace(/^\/+/, "")}`;
}

export async function getPaymentsList(
  options?: PaymentOptions,
): Promise<{ records: PaymentListRecord[]; warnings: string[] }> {
  const opts = options ?? (await loadPaymentOptions());
  const routingWorkflow = opts.workflows[PAYMENT_ROUTING_DOCTYPE];
  const entryWorkflow = opts.workflows[PAYMENT_ENTRY_DOCTYPE];
  const routingStateField = routingWorkflow?.workflow_state_field?.trim();
  const entryStateField = entryWorkflow?.workflow_state_field?.trim();
  const bankModes = opts.modesOfPayment.map((m) => m.name);
  const customerNames = new Map(opts.customers.map((c) => [c.name, c.customer_name || c.name]));

  let routingWarning = "";
  const [routings, entries] = await Promise.all([
    getAllResourcePages<PaymentRoutingRecord>(
      PAYMENT_ROUTING_DOCTYPE,
      [
        "name",
        "docstatus",
        "posting_date",
        "mode_of_payment",
        "party_1",
        "party_2",
        "paid_amount_1",
        "reference_no_1",
        "payment_entry_1",
        "payment_entry_2",
        "pe_1_ref_field",
        "pe_2_ref_field",
      ],
      [
        ["party_type_1", "=", "Customer"],
        ["payment_type_1", "=", "Receive"],
      ],
    ).catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("404") || msg.toLowerCase().includes("does not exist")) {
        routingWarning =
          "Payment Routing records are unavailable because the Payment Routing DocType was not found in Frappe. Payment Entries to the company are still shown.";
        return [] as PaymentRoutingRecord[];
      }
      throw err;
    }),
    bankModes.length
      ? getAllResourcePages<PaymentEntryRecord>(
          PAYMENT_ENTRY_DOCTYPE,
          [
            "name",
            "docstatus",
            "posting_date",
            "mode_of_payment",
            "party",
            "party_name",
            "paid_amount",
            "paid_to",
            "reference_no",
            "status",
          ],
          [
            ["payment_type", "=", "Receive"],
            ["party_type", "=", "Customer"],
            ["mode_of_payment", "in", bankModes],
          ],
        )
      : Promise.resolve([] as PaymentEntryRecord[]),
  ]);

  const routedEntries = new Set(
    routings.flatMap((r) =>
      ["payment_entry_1", "payment_entry_2", "pe_1_ref_field", "pe_2_ref_field"]
        .map((f) => (r as Record<string, unknown>)[f])
        .filter((v): v is string => typeof v === "string" && Boolean(v)),
    ),
  );

  const records: PaymentListRecord[] = [
    ...routings.map((routing): PaymentListRecord => ({
      doctype: PAYMENT_ROUTING_DOCTYPE,
      name: routing.name,
      destination: "Payment to 3rd Party",
      customer: routing.party_1 ?? "",
      customerName: customerNames.get(routing.party_1 ?? "") ?? routing.party_1 ?? "",
      paidTo: routing.party_2 ?? "",
      amount: Number(routing.paid_amount_1 ?? 0),
      modeOfPayment: routing.mode_of_payment ?? "",
      postingDate: routing.posting_date ?? "",
      referenceNo: routing.reference_no_1 ?? "",
      status: paymentDocumentStatus(routing, routingWorkflow),
      docstatus: routing.docstatus,
      workflow_state: routing.workflow_state,
      raw: routing,
    })),
    ...entries
      .filter((entry) => !routedEntries.has(entry.name))
      .map((entry): PaymentListRecord => ({
        doctype: PAYMENT_ENTRY_DOCTYPE,
        name: entry.name,
        destination: "Payment to Company",
        customer: entry.party || "",
        customerName: entry.party_name || customerNames.get(entry.party || "") || entry.party || "",
        paidTo: entry.paid_to ?? "",
        amount: Number(entry.paid_amount ?? 0),
        modeOfPayment: entry.mode_of_payment ?? "",
        postingDate: entry.posting_date ?? "",
        referenceNo: entry.reference_no ?? "",
        status: paymentDocumentStatus(entry, entryWorkflow),
        docstatus: entry.docstatus,
        workflow_state: entry.workflow_state,
        raw: entry,
      })),
  ].sort((a, b) => b.postingDate.localeCompare(a.postingDate) || b.name.localeCompare(a.name));

  return { records, warnings: routingWarning ? [routingWarning] : [] };
}

// Keep legacy helpers used by existing UI where possible
export async function listBankModesOfPayment(): Promise<string[]> {
  const opts = await loadPaymentOptions().catch(() => null);
  return opts?.modesOfPayment.map((m) => m.name) ?? [];
}

export async function listCompanyBankAccounts(company: string): Promise<BankAccountMatch[]> {
  return getCompanyBankAccounts(company);
}

export async function listOutstandingSalesInvoices(customer: string): Promise<
  Array<{
    name: string;
    posting_date?: string;
    outstanding_amount?: number;
    grand_total?: number;
    currency?: string;
  }>
> {
  if (!customer) return [];
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify([
        "name",
        "posting_date",
        "outstanding_amount",
        "grand_total",
        "currency",
      ]),
      filters: JSON.stringify([
        ["customer", "=", customer],
        ["docstatus", "=", 1],
        ["outstanding_amount", ">", 0],
      ]),
      limit_page_length: "100",
      order_by: "posting_date desc",
    });
    const payload = await proxyRequest(`api/resource/Sales Invoice?${query}`);
    const data = unwrapResourceData<
      Array<{
        name: string;
        posting_date?: string;
        outstanding_amount?: number;
        grand_total?: number;
        currency?: string;
      }>
    >(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
