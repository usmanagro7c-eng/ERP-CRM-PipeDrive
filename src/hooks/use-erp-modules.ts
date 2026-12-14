import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as erpApi from "@/lib/erp-modules-api";
import type { FrappeFilterTuple } from "@/lib/api";
import { friendlyFrappeError } from "@/lib/frappe-error";

// ---------------------------------------------------------------------------
// Customer Inquiries
// ---------------------------------------------------------------------------

export const CUSTOMER_INQUIRY_ROOT = "customer-inquiries";

export function customerInquiriesListOptions(search = "", filters: FrappeFilterTuple[] = []) {
  return queryOptions({
    queryKey: [CUSTOMER_INQUIRY_ROOT, "list", search, filters],
    queryFn: () => erpApi.listCustomerInquiries(search, filters),
    placeholderData: keepPreviousData,
  });
}

export function customerInquiryDetailOptions(name: string) {
  return queryOptions({
    queryKey: [CUSTOMER_INQUIRY_ROOT, "detail", name],
    queryFn: () => erpApi.getCustomerInquiry(name),
    enabled: Boolean(name),
  });
}

export function useSaveCustomerInquiry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      name,
      values,
    }: {
      name?: string | undefined;
      values: Record<string, unknown>;
    }) => erpApi.saveCustomerInquiry(values, name),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [CUSTOMER_INQUIRY_ROOT] });
      toast.success(vars.name ? "Customer Inquiry updated" : "Customer Inquiry created");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not save Customer Inquiry")),
  });
}

export function useSubmitCustomerInquiry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.submitCustomerInquiry(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [CUSTOMER_INQUIRY_ROOT] });
      toast.success("Customer Inquiry submitted");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not submit Customer Inquiry")),
  });
}

export function useCancelCustomerInquiry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.cancelCustomerInquiry(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [CUSTOMER_INQUIRY_ROOT] });
      toast.success("Customer Inquiry cancelled");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not cancel Customer Inquiry")),
  });
}

export function useDeleteCustomerInquiry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.deleteCustomerInquiry(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [CUSTOMER_INQUIRY_ROOT] });
      toast.success("Customer Inquiry deleted");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not delete Customer Inquiry")),
  });
}

export function customerInquiryMetaOptions() {
  return queryOptions({
    queryKey: [CUSTOMER_INQUIRY_ROOT, "meta"],
    queryFn: () => erpApi.getCustomerInquiryMeta(),
    staleTime: 10 * 60 * 1000,
  });
}

export function inquiryUsersOptions() {
  return queryOptions({
    queryKey: [CUSTOMER_INQUIRY_ROOT, "users"],
    queryFn: () => erpApi.listInquiryUsers(),
    staleTime: 10 * 60 * 1000,
  });
}

export function customerInquiryTransitionsOptions(name: string, enabled = true) {
  return queryOptions({
    queryKey: [CUSTOMER_INQUIRY_ROOT, "transitions", name],
    queryFn: () => erpApi.getCustomerInquiryWorkflowTransitions(name),
    enabled: Boolean(name) && enabled,
    staleTime: 30 * 1000,
  });
}

export function useApplyCustomerInquiryWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, action }: { name: string; action: string }) =>
      erpApi.applyErpWorkflow<erpApi.CustomerInquiryRecord>(
        erpApi.CUSTOMER_INQUIRY_DOCTYPE,
        name,
        action,
      ),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [CUSTOMER_INQUIRY_ROOT] });
      toast.success(`Workflow action applied: ${vars.action}`);
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not apply workflow action")),
  });
}

// ---------------------------------------------------------------------------
// Delivery Notes
// ---------------------------------------------------------------------------

export const DELIVERY_NOTE_ROOT = "delivery-notes";

export function deliveryNotesListOptions(search = "", filters: FrappeFilterTuple[] = []) {
  return queryOptions({
    queryKey: [DELIVERY_NOTE_ROOT, "list", search, filters],
    queryFn: () => erpApi.listDeliveryNotes(search, filters),
    placeholderData: keepPreviousData,
  });
}

export function deliveryNoteDetailOptions(name: string) {
  return queryOptions({
    queryKey: [DELIVERY_NOTE_ROOT, "detail", name],
    queryFn: () => erpApi.getDeliveryNote(name),
    enabled: Boolean(name),
  });
}

export function useSaveDeliveryNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      name,
      values,
    }: {
      name?: string | undefined;
      values: Record<string, unknown>;
    }) => erpApi.saveDeliveryNote(values, name),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [DELIVERY_NOTE_ROOT] });
      toast.success(vars.name ? "Delivery Note updated" : "Delivery Note created");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not save Delivery Note")),
  });
}

export function useSubmitDeliveryNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.submitDeliveryNote(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [DELIVERY_NOTE_ROOT] });
      toast.success("Delivery Note submitted");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not submit Delivery Note")),
  });
}

export function useCancelDeliveryNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.cancelDeliveryNote(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [DELIVERY_NOTE_ROOT] });
      toast.success("Delivery Note cancelled");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not cancel Delivery Note")),
  });
}

export function useDeleteDeliveryNote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.deleteDeliveryNote(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [DELIVERY_NOTE_ROOT] });
      toast.success("Delivery Note deleted");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not delete Delivery Note")),
  });
}

// ---------------------------------------------------------------------------
// Payment Entries / Payment Routing
// ---------------------------------------------------------------------------

export const PAYMENT_ENTRY_ROOT = "payment-entries";

export function paymentEntriesListOptions(search = "", filters: FrappeFilterTuple[] = []) {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "list", search, filters],
    queryFn: () => erpApi.listPaymentEntries(search, filters),
    placeholderData: keepPreviousData,
  });
}

export function paymentListOptions() {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "combined-list"],
    queryFn: () => erpApi.getPaymentsList(),
    placeholderData: keepPreviousData,
  });
}

export function paymentOptionsQueryOptions() {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "options"],
    queryFn: () => erpApi.loadPaymentOptions(),
    staleTime: 10 * 60 * 1000,
  });
}

export function paymentEntryDetailOptions(
  name: string,
  doctype: erpApi.PaymentDoctype = "Payment Entry",
) {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "detail", doctype, name],
    queryFn: () => erpApi.getPaymentDocument(doctype, name),
    enabled: Boolean(name),
  });
}

export function paymentWorkflowTransitionsOptions(
  doctype: erpApi.PaymentDoctype,
  name: string,
  enabled = true,
) {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "transitions", doctype, name],
    queryFn: () => erpApi.getPaymentWorkflowTransitions(doctype, name),
    enabled: Boolean(name) && enabled,
    staleTime: 30 * 1000,
  });
}

export function paymentAttachmentsOptions(
  doctype: erpApi.PaymentDoctype,
  name: string,
  enabled = true,
) {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "attachments", doctype, name],
    queryFn: () => erpApi.getPaymentAttachments(doctype, name),
    enabled: Boolean(name) && enabled,
  });
}

export function companyBankAccountsOptions(company: string, linkedAccount?: string) {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "company-bank-accounts", company, linkedAccount],
    queryFn: () => erpApi.getCompanyBankAccounts(company, linkedAccount),
    enabled: Boolean(company),
  });
}

export function thirdPartyBankAccountsOptions(customer: string) {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "third-party-bank-accounts", customer],
    queryFn: () => erpApi.getThirdPartyBankAccounts(customer),
    staleTime: 5 * 60 * 1000,
    enabled: Boolean(customer),
  });
}

export function useSavePaymentDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      doctype,
      name,
      values,
    }: {
      doctype: erpApi.PaymentDoctype;
      name?: string | undefined;
      values: Record<string, unknown>;
    }) => erpApi.savePaymentDocument(doctype, values, name),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success(vars.name ? `${vars.doctype} updated` : `${vars.doctype} created`);
    },
    onError: (err, vars) => toast.error(friendlyFrappeError(err, `Could not save ${vars.doctype}`)),
  });
}

export function useSubmitPaymentDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ doctype, doc }: { doctype: erpApi.PaymentDoctype; doc: erpApi.PaymentRecord }) =>
      erpApi.submitPaymentDocument({ ...doc, doctype } as erpApi.PaymentRecord),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success(`${vars.doctype} submitted`);
    },
    onError: (err, vars) =>
      toast.error(friendlyFrappeError(err, `Could not submit ${vars.doctype}`)),
  });
}

export function useApplyPaymentWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      doctype,
      name,
      action,
    }: {
      doctype: erpApi.PaymentDoctype;
      name: string;
      action: string;
    }) => erpApi.applyPaymentWorkflow(doctype, name, action),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success(`Workflow action applied: ${vars.action}`);
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not apply workflow action")),
  });
}

export function useCancelPaymentDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ doctype, name }: { doctype: erpApi.PaymentDoctype; name: string }) =>
      erpApi.cancelPaymentDocument(doctype, name),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success(`${vars.doctype} cancelled`);
    },
    onError: (err, vars) =>
      toast.error(friendlyFrappeError(err, `Could not cancel ${vars.doctype}`)),
  });
}

export function useDeletePaymentDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ doctype, name }: { doctype: erpApi.PaymentDoctype; name: string }) =>
      erpApi.deletePaymentDocument(doctype, name),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success(`${vars.doctype} deleted`);
    },
    onError: (err, vars) =>
      toast.error(friendlyFrappeError(err, `Could not delete ${vars.doctype}`)),
  });
}

// Legacy wrappers
export function useSavePaymentEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      name,
      values,
    }: {
      name?: string | undefined;
      values: Record<string, unknown>;
    }) => erpApi.savePaymentEntry(values, name),
    onSuccess: (_doc, vars) => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success(vars.name ? "Payment Entry updated" : "Payment Entry created");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not save Payment Entry")),
  });
}
export function useSubmitPaymentEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.submitPaymentEntry(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success("Payment Entry submitted");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not submit Payment Entry")),
  });
}
export function useCancelPaymentEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.cancelPaymentEntry(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success("Payment Entry cancelled");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not cancel Payment Entry")),
  });
}
export function useDeletePaymentEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => erpApi.deletePaymentEntry(name),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [PAYMENT_ENTRY_ROOT] });
      toast.success("Payment Entry deleted");
    },
    onError: (err) => toast.error(friendlyFrappeError(err, "Could not delete Payment Entry")),
  });
}
