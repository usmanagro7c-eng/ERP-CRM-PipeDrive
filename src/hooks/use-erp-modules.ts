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
// Payment Entries
// ---------------------------------------------------------------------------

export const PAYMENT_ENTRY_ROOT = "payment-entries";

export function paymentEntriesListOptions(search = "", filters: FrappeFilterTuple[] = []) {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "list", search, filters],
    queryFn: () => erpApi.listPaymentEntries(search, filters),
    placeholderData: keepPreviousData,
  });
}

export function paymentEntryDetailOptions(name: string) {
  return queryOptions({
    queryKey: [PAYMENT_ENTRY_ROOT, "detail", name],
    queryFn: () => erpApi.getPaymentEntry(name),
    enabled: Boolean(name),
  });
}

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
