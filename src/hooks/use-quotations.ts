import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as api from "@/lib/api";
import type { Quotation, Item } from "@/lib/api";
import { notifyEntityChange } from "@/lib/change-notifications";
import { friendlyFrappeError } from "@/lib/frappe-error";

export const QUOTATION_QUERY_ROOT = "quotations";

export interface QuotationListVariables {
  search: string;
  filters: api.FrappeFilterTuple[];
  limit: number;
  start: number;
  orderBy?: string | undefined;
}

export function quotationListOptions(variables: QuotationListVariables) {
  return queryOptions({
    queryKey: [QUOTATION_QUERY_ROOT, "list", variables],
    queryFn: () => api.listQuotations(variables),
    placeholderData: keepPreviousData,
  });
}

export function quotationCountOptions(search: string, filters: api.FrappeFilterTuple[] = []) {
  return queryOptions({
    queryKey: [QUOTATION_QUERY_ROOT, "count", search, filters],
    queryFn: () => api.countQuotations(search, filters),
  });
}

export function quotationDetailOptions(name: string) {
  return queryOptions({
    queryKey: [QUOTATION_QUERY_ROOT, "detail", name],
    queryFn: () => api.getQuotation(name),
    retry: (failureCount, error) =>
      !(error instanceof api.FrappeApiError) || ![403, 404].includes(error.status)
        ? failureCount < 2
        : false,
  });
}

export function itemsListOptions(search?: string, limit = 500) {
  return queryOptions({
    queryKey: ["items", "list", search, limit],
    queryFn: () => api.listItems(search, limit),
    staleTime: 5 * 60 * 1000,
  });
}

export function customersListOptions() {
  return queryOptions({
    queryKey: ["customers", "options"],
    queryFn: () => api.getLinkOptions("Customer"),
    staleTime: 5 * 60 * 1000,
  });
}

export function currenciesListOptions() {
  return queryOptions({
    queryKey: ["currencies", "options"],
    queryFn: () => api.listCurrencies(),
    staleTime: 30 * 60 * 1000,
  });
}

export function defaultCompanyOptions() {
  return queryOptions({
    queryKey: ["company", "default"],
    queryFn: () => api.getDefaultCompany(),
    staleTime: 30 * 60 * 1000,
  });
}

export function incotermsListOptions() {
  return queryOptions({
    queryKey: ["incoterms", "options"],
    queryFn: () => api.listIncoterms(),
    staleTime: 30 * 60 * 1000,
  });
}

export function exchangeRateOptions(from: string, to: string, date: string) {
  return queryOptions({
    queryKey: ["exchange-rate", from, to, date],
    queryFn: () => api.getExchangeRate(from, to, date),
    enabled: Boolean(from && to && from !== to),
    retry: 1,
    staleTime: 60 * 1000,
  });
}

function useInvalidateQuotations() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: [QUOTATION_QUERY_ROOT] });
}

export interface SaveQuotationInput {
  name?: string | undefined;
  values: Record<string, unknown>;
}

export function useSaveQuotation() {
  const invalidate = useInvalidateQuotations();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ name, values }: SaveQuotationInput) => {
      if (name) {
        return api.updateQuotation(name, values);
      }
      return api.createQuotation(values);
    },
    onSuccess: (doc, variables) => {
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ["deals"] });
      const qName =
        variables.name ||
        (doc && typeof doc === "object"
          ? String((doc as Record<string, unknown>)["name"] || "")
          : "");
      if (doc && typeof doc === "object" && qName) {
        queryClient.setQueryData([QUOTATION_QUERY_ROOT, "detail", qName], doc);
      }
      const itemsList = Array.isArray(variables.values["items"])
        ? (variables.values["items"] as Array<Record<string, unknown>>)
        : [];
      const currency =
        (variables.values["currency"] as string) ||
        (doc && typeof doc === "object"
          ? (doc as Record<string, unknown>)["currency"]
          : undefined) ||
        "PKR";
      const itemsSummary =
        itemsList.length > 0
          ? `${itemsList.length} line item(s): ${itemsList.map((it) => `${it["item_code"] || it["item_name"] || "Item"} (Qty: ${it["qty"] || 1}, Rate: ${currency} ${Number(it["rate"] || 0).toLocaleString()})`).join("; ")}`
          : "";

      const grandTotalVal =
        variables.values["grand_total"] ||
        (doc && typeof doc === "object"
          ? (doc as Record<string, unknown>)["grand_total"]
          : undefined);
      const partyName = String(
        variables.values["party_name"] ||
          (doc && typeof doc === "object" ? (doc as Record<string, unknown>)["party_name"] : "") ||
          "",
      );

      void notifyEntityChange({
        doctype: api.QUOTATION_DOCTYPE,
        docname: qName,
        action: variables.name ? "Data Updated" : "Created",
        eventCategory: "quotations",
        summary: `Customer: ${partyName || "N/A"}${grandTotalVal ? ` | Total: ${currency} ${Number(grandTotalVal).toLocaleString()}` : ""}${itemsList.length > 0 ? ` | ${itemsList.length} item(s)` : ""}`,
        details: {
          Customer: partyName || undefined,
          "Grand Total": grandTotalVal
            ? `${currency} ${Number(grandTotalVal).toLocaleString()}`
            : undefined,
          "Total Line Items": itemsList.length > 0 ? itemsList.length : undefined,
          "Line Items": itemsSummary || undefined,
          "Valid Till": String(
            variables.values["valid_till"] ||
              (doc && typeof doc === "object"
                ? (doc as Record<string, unknown>)["valid_till"]
                : "") ||
              "",
          ),
          "Source Deal": String(variables.values["crm_deal"] || ""),
        },
      });
      toast.success(variables.name ? "Quotation updated" : "Quotation created as draft");
    },
    onError: (error) => {
      toast.error(friendlyFrappeError(error, "Could not save the quotation"));
    },
  });
}

export function useSubmitQuotation() {
  const invalidate = useInvalidateQuotations();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.submitQuotation(name),
    onSuccess: (data, name) => {
      if (data && typeof data === "object") {
        queryClient.setQueryData([QUOTATION_QUERY_ROOT, "detail", name], data);
      }
      void invalidate();
      const party =
        (data && typeof data === "object" ? (data as Record<string, unknown>)["party_name"] : "") ||
        "";
      const grandTotal =
        (data && typeof data === "object" ? (data as Record<string, unknown>)["grand_total"] : 0) ||
        0;
      const currency =
        (data && typeof data === "object"
          ? (data as Record<string, unknown>)["currency"]
          : undefined) || "PKR";
      void notifyEntityChange({
        doctype: api.QUOTATION_DOCTYPE,
        docname: name,
        action: "Submitted to ERP",
        eventCategory: "quotations",
        summary: `Quotation ${name} was officially SUBMITTED to ERP Backend for ${party || "customer"}.`,
        details: {
          Customer: party || undefined,
          "Grand Total": grandTotal
            ? `${currency} ${Number(grandTotal).toLocaleString()}`
            : undefined,
          Status: "Submitted",
        },
      });
      toast.success("Quotation submitted");
    },
    onError: (error) => {
      toast.error(friendlyFrappeError(error, "Could not submit quotation"));
    },
  });
}

export function useCancelQuotation() {
  const invalidate = useInvalidateQuotations();
  return useMutation({
    mutationFn: (name: string) => api.cancelQuotation(name),
    onSuccess: (_data, name) => {
      void invalidate();
      void notifyEntityChange({
        doctype: api.QUOTATION_DOCTYPE,
        docname: name,
        action: "Cancelled",
        eventCategory: "quotations",
        summary: `Quotation ${name} has been cancelled.`,
        details: { Status: "Cancelled" },
      });
      toast.success("Quotation cancelled");
    },
    onError: (error) => {
      toast.error(friendlyFrappeError(error, "Could not cancel quotation"));
    },
  });
}

export function useDeclareQuotationLost() {
  const invalidate = useInvalidateQuotations();
  return useMutation({
    mutationFn: (args: { name: string; lostReasons?: string[]; detailedReason?: string }) =>
      api.declareQuotationLost(args.name, args.lostReasons, args.detailedReason),
    onSuccess: (_data, args) => {
      void invalidate();
      void notifyEntityChange({
        doctype: api.QUOTATION_DOCTYPE,
        docname: args.name,
        action: "Declared Lost",
        eventCategory: "quotations",
        summary: `Quotation ${args.name} was marked as lost.`,
        details: { Status: "Lost" },
      });
      toast.success("Quotation marked as lost");
    },
    onError: (error) => {
      toast.error(friendlyFrappeError(error, "Could not mark quotation as lost"));
    },
  });
}

export function useDeleteQuotation() {
  const invalidate = useInvalidateQuotations();
  return useMutation({
    mutationFn: (name: string) => api.deleteQuotation(name),
    onSuccess: (_data, name) => {
      void invalidate();
      void notifyEntityChange({
        doctype: api.QUOTATION_DOCTYPE,
        docname: name,
        action: "Deleted",
        eventCategory: "quotations",
      });
      toast.success("Quotation deleted");
    },
    onError: (error) => {
      const msg = friendlyFrappeError(error, "Could not delete quotation");
      if (/submitted record cannot be deleted/i.test(msg)) {
        toast.error("Submitted quotation cannot be deleted. Please cancel it first.");
      } else {
        toast.error(msg);
      }
    },
  });
}

export type { Quotation, Item };
