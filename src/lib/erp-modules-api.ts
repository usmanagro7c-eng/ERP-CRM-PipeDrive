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
  item_code: string;
  item_name?: string;
  brand?: string;
  qty: number;
  uom?: string;
  rate?: number;
  amount?: number;
  description?: string;
}

export interface CustomerInquiryRecord {
  name: string;
  customer: string;
  customer_name?: string;
  company: string;
  currency?: string;
  inquiry_date: string;
  required_date?: string;
  payment_terms?: string;
  incoterm?: string;
  responsible?: string;
  remarks?: string;
  status?: string;
  workflow_state?: string;
  docstatus: number;
  items?: CustomerInquiryItem[];
  creation?: string;
  modified?: string;
  [key: string]: unknown;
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
  return (unwrapResourceData<CustomerInquiryRecord>(payload) ?? {}) as CustomerInquiryRecord;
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
  return (unwrapResourceData<CustomerInquiryRecord>(payload) ?? {}) as CustomerInquiryRecord;
}

export async function submitCustomerInquiry(name: string): Promise<CustomerInquiryRecord> {
  const doc = await getCustomerInquiry(name);
  const payload = await proxyRequest("api/method/frappe.client.submit", {
    method: "POST",
    body: { doc: JSON.stringify({ ...doc, doctype: CUSTOMER_INQUIRY_DOCTYPE }) },
  });
  return (message(payload) ?? doc) as CustomerInquiryRecord;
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
  qty: number;
  uom?: string;
  stock_uom?: string;
  warehouse?: string;
  rate: number;
  amount?: number;
  against_sales_order?: string;
  so_detail?: string;
}

export interface DeliveryNoteTax {
  charge_type?: string;
  account_head?: string;
  description?: string;
  rate?: number;
  tax_amount?: number;
  total?: number;
}

export interface DeliveryNoteRecord {
  name: string;
  customer: string;
  customer_name?: string;
  company: string;
  posting_date: string;
  set_warehouse?: string;
  selling_price_list?: string;
  currency?: string;
  conversion_rate?: number;
  customer_address?: string;
  shipping_address_name?: string;
  transporter?: string;
  driver?: string;
  vehicle_no?: string;
  lr_no?: string;
  taxes_and_charges?: string;
  taxes?: DeliveryNoteTax[];
  status?: string;
  docstatus: number;
  total_qty?: number;
  grand_total?: number;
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
      fields: JSON.stringify(["name"]),
      limit_page_length: "200",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Driver?${query}`);
    const data = unwrapResourceData<Array<{ name: string }>>(payload);
    return Array.isArray(data) ? data.map((r) => r.name).filter(Boolean) : [];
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

// ---------------------------------------------------------------------------
// Payment Entries & Payment Routing
// ---------------------------------------------------------------------------

export type PaymentDoctype = "Payment Entry" | "Payment Routing";

export interface BankAccountMatch {
  name: string;
  account_name?: string;
  bank_account_no?: string;
  iban?: string;
  party_type?: string;
  party?: string;
  is_company_account?: number;
  company?: string;
  account?: string;
}

export interface PaymentEntryReference {
  reference_doctype: "Sales Invoice" | "Sales Order";
  reference_name: string;
  total_amount?: number;
  outstanding_amount?: number;
  allocated_amount: number;
}

export interface PaymentEntryRecord {
  name: string;
  payment_type: "Receive" | "Pay" | "Internal Transfer";
  posting_date: string;
  company: string;
  mode_of_payment?: string;
  party_type?: string;
  party?: string;
  party_name?: string;
  paid_from?: string;
  paid_to?: string;
  paid_amount: number;
  received_amount?: number;
  reference_no?: string;
  reference_date?: string;
  bank_account?: string;
  remarks?: string;
  status?: string;
  workflow_state?: string;
  docstatus: number;
  references?: PaymentEntryReference[];
  creation?: string;
  modified?: string;
  [key: string]: unknown;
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
  if (filters.length > 0) {
    query.set("filters", JSON.stringify(filters));
  }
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

export async function getPaymentEntry(name: string): Promise<PaymentEntryRecord> {
  const payload = await proxyRequest(
    `api/resource/${PAYMENT_ENTRY_DOCTYPE}/${encodeURIComponent(name)}`,
  );
  return (unwrapResourceData<PaymentEntryRecord>(payload) ?? {}) as PaymentEntryRecord;
}

export async function savePaymentEntry(
  values: Record<string, unknown>,
  name?: string,
): Promise<PaymentEntryRecord> {
  const path = name
    ? `api/resource/${PAYMENT_ENTRY_DOCTYPE}/${encodeURIComponent(name)}`
    : `api/resource/${PAYMENT_ENTRY_DOCTYPE}`;
  const payload = await proxyRequest(path, {
    method: name ? "PUT" : "POST",
    body: values,
  });
  return (unwrapResourceData<PaymentEntryRecord>(payload) ?? {}) as PaymentEntryRecord;
}

export async function submitPaymentEntry(name: string): Promise<PaymentEntryRecord> {
  const doc = await getPaymentEntry(name);
  const payload = await proxyRequest("api/method/frappe.client.submit", {
    method: "POST",
    body: { doc: JSON.stringify({ ...doc, doctype: PAYMENT_ENTRY_DOCTYPE }) },
  });
  return (message(payload) ?? doc) as PaymentEntryRecord;
}

export async function cancelPaymentEntry(name: string): Promise<PaymentEntryRecord> {
  await proxyRequest("api/method/frappe.client.cancel", {
    method: "POST",
    body: { doctype: PAYMENT_ENTRY_DOCTYPE, name },
  });
  return getPaymentEntry(name);
}

export async function deletePaymentEntry(name: string): Promise<void> {
  await proxyRequest(`api/resource/${PAYMENT_ENTRY_DOCTYPE}/${encodeURIComponent(name)}`, {
    method: "DELETE",
  });
}

export async function listBankModesOfPayment(): Promise<string[]> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name"]),
      filters: JSON.stringify([["enabled", "=", 1]]),
      limit_page_length: "200",
      order_by: "name asc",
    });
    const payload = await proxyRequest(`api/resource/Mode of Payment?${query}`);
    const data = unwrapResourceData<Array<{ name: string }>>(payload);
    return Array.isArray(data) ? data.map((r) => r.name).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function listCompanyBankAccounts(company: string): Promise<BankAccountMatch[]> {
  try {
    const filters: unknown[][] = [["disabled", "=", 0]];
    if (company) filters.push(["company", "=", company]);
    const query = new URLSearchParams({
      fields: JSON.stringify([
        "name",
        "account_name",
        "bank_account_no",
        "iban",
        "is_company_account",
        "company",
        "account",
      ]),
      filters: JSON.stringify(filters),
      limit_page_length: "200",
    });
    const payload = await proxyRequest(`api/resource/Bank Account?${query}`);
    const data = unwrapResourceData<BankAccountMatch[]>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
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

export async function getPaymentAttachments(
  name: string,
): Promise<Array<{ name: string; file_name?: string; file_url?: string }>> {
  try {
    const query = new URLSearchParams({
      fields: JSON.stringify(["name", "file_name", "file_url"]),
      filters: JSON.stringify([
        ["attached_to_doctype", "=", PAYMENT_ENTRY_DOCTYPE],
        ["attached_to_name", "=", name],
      ]),
      limit_page_length: "100",
    });
    const payload = await proxyRequest(`api/resource/File?${query}`);
    const data =
      unwrapResourceData<Array<{ name: string; file_name?: string; file_url?: string }>>(payload);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}
