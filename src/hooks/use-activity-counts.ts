import { queryOptions, useQuery } from "@tanstack/react-query";
import * as api from "@/lib/api";

export const ACTIVITY_COUNTS_QUERY_ROOT = "activity-counts";

export function activityCountsOptions(doctype: "CRM Deal" | "CRM Lead") {
  return queryOptions({
    queryKey: [ACTIVITY_COUNTS_QUERY_ROOT, doctype],
    queryFn: () => api.getActivityCounts(doctype),
    staleTime: 60 * 1000,
  });
}

export function useActivityCounts(doctype: "CRM Deal" | "CRM Lead", enabled: boolean) {
  return useQuery({
    ...activityCountsOptions(doctype),
    enabled,
  });
}
