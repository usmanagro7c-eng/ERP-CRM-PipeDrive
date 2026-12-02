import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import * as api from "@/lib/api";
import { queueOfflineAction } from "@/lib/offline-sync";
import { friendlyFrappeError } from "@/lib/frappe-error";
import type { FrappeDocTypeMeta } from "@/lib/frappe-meta";
import { notifyStageChange, notifyEntityChange } from "@/lib/change-notifications";

export const DEAL_QUERY_ROOT = "deals";
export const DEAL_META_QUERY_ROOT = "deals-meta";
export const DEAL_STATUSES_QUERY_ROOT = "deals-statuses";
export const DEAL_LOST_REASONS_QUERY_ROOT = "deals-lost-reasons";

export function dealMetaOptions() {
  return queryOptions({
    queryKey: [DEAL_META_QUERY_ROOT],
    queryFn: () => api.getDocTypeMeta(api.DEAL_DOCTYPE),
    staleTime: 10 * 60 * 1000,
  });
}

export function dealStatusesOptions() {
  return queryOptions({
    queryKey: [DEAL_STATUSES_QUERY_ROOT],
    queryFn: () => api.getDealStatuses(),
    staleTime: 10 * 60 * 1000,
  });
}

export function findWonStageName(
  stages?: Array<{ name: string; type?: string; deal_status?: string }>,
): string {
  if (!stages || stages.length === 0) return "Won";
  const found = stages.find(
    (s) =>
      s.type?.toLowerCase() === "won" ||
      s.name.toLowerCase() === "won" ||
      s.deal_status?.toLowerCase() === "won" ||
      s.name.toLowerCase().includes("won"),
  );
  return found?.name || "Won";
}

export function lostReasonsOptions() {
  return queryOptions({
    queryKey: [DEAL_LOST_REASONS_QUERY_ROOT],
    queryFn: () => api.getLinkOptions("CRM Lost Reason"),
    staleTime: 10 * 60 * 1000,
  });
}

export interface DealListVariables {
  search: string;
  filters: api.FrappeFilterTuple[];
  limit: number;
  start: number;
  orderBy?: string | undefined;
}

/**
 * CRM Deal stores the organisation as a link field called `organization`.
 * There is no `organization_name` field on the doctype, so filtering on it
 * returns nothing at all — the search must use the link field.
 */
const DEAL_SEARCH_FIELD = "organization";

export function dealListOptions(variables: DealListVariables) {
  return queryOptions({
    queryKey: [DEAL_QUERY_ROOT, "list", variables],
    queryFn: () => api.listDeals({ ...variables, searchField: DEAL_SEARCH_FIELD }),
    placeholderData: keepPreviousData,
  });
}

export function dealCountOptions(search: string, filters: api.FrappeFilterTuple[] = []) {
  return queryOptions({
    queryKey: [DEAL_QUERY_ROOT, "count", search, filters],
    queryFn: () => {
      const searchFilter: api.FrappeFilterTuple = [DEAL_SEARCH_FIELD, "like", `%${search}%`];
      return api.countDeals("", search ? [...filters, searchFilter] : filters);
    },
  });
}

export function dealDetailOptions(name: string) {
  return queryOptions({
    queryKey: [DEAL_QUERY_ROOT, "detail", name],
    queryFn: () => api.getDeal(name),
    retry: (failureCount, error) =>
      !(error instanceof api.FrappeApiError) || ![403, 404].includes(error.status)
        ? failureCount < 2
        : false,
  });
}

function useInvalidateDeals() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: [DEAL_QUERY_ROOT] });
}

export interface SaveDealInput {
  name?: string | undefined; // present => update, absent => create
  values: Record<string, unknown>;
  silent?: boolean;
  fromStage?: string;
  skipNotification?: boolean;
}

/** Add actionable guidance for the known CRM → ERP sync failure. */
function dealSaveErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (/Error while creating customer in ERP/i.test(raw)) {
    return (
      "Customer creation in ERP Backend failed. Open the ERP Backend Error Log " +
      '(search "Error while creating customer against CRM Deal") — most often the ' +
      "CRM sync is not enabled in ERP Backend CRM Settings, or Territory/Currency/Customer " +
      "Group is missing there."
    );
  }
  return friendlyFrappeError(error, "Could not save the deal");
}

export function useSaveDeal() {
  const queryClient = useQueryClient();
  const invalidate = useInvalidateDeals();
  return useMutation({
    mutationFn: async ({ name, values }: SaveDealInput) => {
      // Offline Field Mode: Save to local outbox when disconnected
      if (typeof window !== "undefined" && !navigator.onLine) {
        const desc = String(values["deal_name"] || values["organization"] || name || "Deal");
        queueOfflineAction({
          doctype: api.DEAL_DOCTYPE,
          action: name ? "update" : "create",
          ...(name !== undefined ? { name } : {}),
          payload: values,
          description: name ? `Update Deal: ${desc}` : `New Deal: ${desc}`,
        });
        return { name: name || `offline_deal_${Date.now()}`, ...values };
      }

      if (name) {
        return api.updateDeal(name, values);
      }
      return api.createDeal(values);
    },
    onMutate: async ({ name, values }) => {
      if (!name) return undefined;
      await queryClient.cancelQueries({ queryKey: [DEAL_QUERY_ROOT] });

      const previousLists = queryClient.getQueriesData<Record<string, unknown>[]>({
        queryKey: [DEAL_QUERY_ROOT, "list"],
      });
      const previousDetail = queryClient.getQueryData<Record<string, unknown>>([
        DEAL_QUERY_ROOT,
        "detail",
        name,
      ]);

      const patch: Record<string, unknown> = { ...values };
      if (typeof values["status"] === "string" && values["probability"] === undefined) {
        const statuses = queryClient.getQueryData<api.DealStatus[]>([DEAL_STATUSES_QUERY_ROOT]);
        const matched = statuses?.find((s) => s.name === values["status"]);
        if (matched?.probability !== undefined) {
          patch["probability"] = matched.probability;
        }
      }

      queryClient.setQueriesData<Record<string, unknown>[]>(
        { queryKey: [DEAL_QUERY_ROOT, "list"] },
        (old) =>
          Array.isArray(old)
            ? old.map((row) => (row["name"] === name ? { ...row, ...patch } : row))
            : old,
      );

      if (previousDetail) {
        queryClient.setQueryData<Record<string, unknown>>(
          [DEAL_QUERY_ROOT, "detail", name],
          { ...previousDetail, ...patch },
        );
      }

      return { name, previousLists, previousDetail };
    },
    onSuccess: (doc, variables) => {
      const dealName =
        variables.name ||
        (doc && typeof doc === "object" ? String((doc as Record<string, unknown>)["name"] || "") : "");

      if (doc && typeof doc === "object" && dealName) {
        queryClient.setQueriesData<Record<string, unknown>[]>(
          { queryKey: [DEAL_QUERY_ROOT, "list"] },
          (old) => {
            if (!Array.isArray(old)) return old;
            const exists = old.some((row) => row["name"] === dealName);
            if (exists) {
              return old.map((row) => (row["name"] === dealName ? { ...row, ...doc } : row));
            }
            return variables.name ? old : [doc as Record<string, unknown>, ...old];
          },
        );
        queryClient.setQueryData<Record<string, unknown>>(
          [DEAL_QUERY_ROOT, "detail", dealName],
          (old) => (old ? { ...old, ...doc } : (doc as Record<string, unknown>)),
        );
      }

      void invalidate();
      
      if (!variables.skipNotification) {
        if (variables.values["status"]) {
          void notifyStageChange({
            dealId: dealName,
            dealTitle: String((doc as Record<string, unknown>)?.["deal_name"] || dealName),
            ...(variables.fromStage !== undefined ? { fromStage: variables.fromStage } : {}),
            toStage: String(variables.values["status"]),
            dealValue: (doc as Record<string, unknown>)?.["deal_value"] as number,
            currency: String((doc as Record<string, unknown>)?.["currency"] || "PKR"),
            organization: String(
              (doc as Record<string, unknown>)?.["organization_name"] ||
                (doc as Record<string, unknown>)?.["organization"] ||
                "",
            ),
          });
        } else {
          // Collect all modified fields to include in the notification email
          const changedDetails: Record<string, unknown> = {};
          const fieldSummaries: string[] = [];

          for (const [k, v] of Object.entries(variables.values)) {
            if (v === undefined || v === null) continue;
            if (k === "products" && Array.isArray(v)) {
              fieldSummaries.push(`Products (${v.length} line item${v.length === 1 ? "" : "s"})`);
              changedDetails["Products"] = v.length > 0
                ? v.map((p: Record<string, unknown>) => `${p["product_code"] || p["item"] || p["product_name"] || "Item"} (Qty: ${p["qty"] || 1}, Rate: ${p["rate"] || 0})`).join("; ")
                : "None";
            } else if (k === "deal_value" || k === "annual_revenue") {
              const label = k === "deal_value" ? "Deal Value" : "Annual Revenue";
              const formattedVal = `PKR ${Number(v).toLocaleString()}`;
              fieldSummaries.push(`${label} (${formattedVal})`);
              changedDetails[label] = formattedVal;
            } else if (k === "probability") {
              fieldSummaries.push(`Probability (${v}%)`);
              changedDetails["Probability"] = `${v}%`;
            } else {
              const label = k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
              const strVal = String(v).trim();
              if (strVal) {
                fieldSummaries.push(`${label}: ${strVal}`);
                changedDetails[label] = strVal;
              }
            }
          }

          const summaryText = fieldSummaries.length > 0
            ? `${variables.name ? "Updated" : "Set"}: ${fieldSummaries.join(" | ")}`
            : variables.name ? "Deal details updated" : "New deal created";

          void notifyEntityChange({
            doctype: api.DEAL_DOCTYPE,
            docname: dealName,
            action: variables.name ? "Data Updated" : "Created",
            eventCategory: "dealUpdates",
            title: String((doc as Record<string, unknown>)?.["deal_name"] || dealName),
            summary: summaryText,
            details: changedDetails,
          });
        }
      }
      if (!variables.silent) {
        toast.success(variables.name ? "Deal updated" : "Deal created");
      }
    },
    onError: (error, _variables, context) => {
      if (context?.previousLists) {
        for (const [key, data] of context.previousLists) {
          queryClient.setQueryData(key, data);
        }
      }
      if (context?.name && context.previousDetail) {
        queryClient.setQueryData([DEAL_QUERY_ROOT, "detail", context.name], context.previousDetail);
      }
      toast.error(dealSaveErrorMessage(error));
    },
  });
}

export function useDeleteDeal() {
  const invalidate = useInvalidateDeals();
  return useMutation({
    mutationFn: (name: string) => api.deleteDeal(name),
    onSuccess: (_data, name) => {
      void invalidate();
      void notifyEntityChange({
        doctype: api.DEAL_DOCTYPE,
        docname: name,
        action: "Deleted",
        eventCategory: "dealUpdates",
      });
      toast.success("Deal deleted");
    },
    onError: (error) => {
      toast.error(friendlyFrappeError(error, "Could not delete the deal"));
    },
  });
}

export async function uploadDealFile(docname: string, fieldname: string, file: File) {
  return api.uploadAttachment({ doctype: api.DEAL_DOCTYPE, docname, fieldname, file });
}

export function errorMessage(error: unknown): string {
  if (error instanceof api.FrappeApiError) return error.message;
  return error instanceof Error ? error.message : "Something went wrong";
}

export type { FrappeDocTypeMeta };
