import { format, subDays } from "date-fns";

import type { CrmUser, FrappeFilterTuple } from "@/lib/api";
import type { FilterChip } from "@/components/ui/filter-chips-bar";

export type YearMode = "last_year" | "this_year" | "range";
export type AgingPreset = "0-7" | "8-30" | "31-90" | "90+" | "custom";
export type ActivityPreset = "0" | "1-3" | "4-10" | "10+" | "custom";

export const UNASSIGNED_REP = "__unassigned__";

export interface RecordFilterState {
  yearMode?: YearMode | undefined;
  fromYear?: number | undefined;
  toYear?: number | undefined;
  minPrice?: number | undefined;
  maxPrice?: number | undefined;
  rep?: string | undefined;
  agingPreset?: AgingPreset | undefined;
  minAge?: number | undefined;
  maxAge?: number | undefined;
  activityPreset?: ActivityPreset | undefined;
  minActivities?: number | undefined;
  maxActivities?: number | undefined;
}

export interface RecordFilterCapabilities {
  salesRep?: boolean | undefined;
  activities?: boolean | undefined;
  price?: boolean | undefined;
}

export interface RecordFilterConfig {
  priceField: string;
  ownerField?: string | undefined;
  supportsActivities?: boolean | undefined;
}

export function getAvailableYears(currentYear = new Date().getFullYear(), span = 7): number[] {
  const years: number[] = [];
  for (let y = currentYear; y >= currentYear - span; y -= 1) {
    years.push(y);
  }
  return years;
}

function parseFiniteNum(
  raw: unknown,
  opts?: { integer?: boolean; min?: number },
): number | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  if (opts?.integer && !Number.isInteger(num)) return undefined;
  if (opts?.min !== undefined && num < opts.min) return undefined;
  return num;
}

export function parseRecordFilterSearch(raw: Record<string, unknown>): RecordFilterState {
  const state: RecordFilterState = {};

  if (
    raw["yearMode"] === "last_year" ||
    raw["yearMode"] === "this_year" ||
    raw["yearMode"] === "range"
  ) {
    state.yearMode = raw["yearMode"];
  }
  const fromYear = parseFiniteNum(raw["fromYear"], { integer: true, min: 2000 });
  const toYear = parseFiniteNum(raw["toYear"], { integer: true, min: 2000 });
  if (fromYear !== undefined) state.fromYear = fromYear;
  if (toYear !== undefined) state.toYear = toYear;
  if (!state.yearMode && (fromYear !== undefined || toYear !== undefined)) {
    state.yearMode = "range";
  }

  const minPrice = parseFiniteNum(raw["minPrice"], { min: 0 });
  const maxPrice = parseFiniteNum(raw["maxPrice"], { min: 0 });
  if (minPrice !== undefined) state.minPrice = minPrice;
  if (maxPrice !== undefined) state.maxPrice = maxPrice;

  if (typeof raw["rep"] === "string" && raw["rep"].trim()) {
    state.rep = raw["rep"].trim();
  }

  if (
    raw["aging"] === "0-7" ||
    raw["aging"] === "8-30" ||
    raw["aging"] === "31-90" ||
    raw["aging"] === "90+" ||
    raw["aging"] === "custom"
  ) {
    state.agingPreset = raw["aging"];
  }
  const minAge = parseFiniteNum(raw["minAge"], { integer: true, min: 0 });
  const maxAge = parseFiniteNum(raw["maxAge"], { integer: true, min: 0 });
  if (minAge !== undefined) state.minAge = minAge;
  if (maxAge !== undefined) state.maxAge = maxAge;
  if (!state.agingPreset && (minAge !== undefined || maxAge !== undefined)) {
    state.agingPreset = "custom";
  }

  if (
    raw["activities"] === "0" ||
    raw["activities"] === "1-3" ||
    raw["activities"] === "4-10" ||
    raw["activities"] === "10+" ||
    raw["activities"] === "custom"
  ) {
    state.activityPreset = raw["activities"];
  }
  const minActivities = parseFiniteNum(raw["minAct"], { integer: true, min: 0 });
  const maxActivities = parseFiniteNum(raw["maxAct"], { integer: true, min: 0 });
  if (minActivities !== undefined) state.minActivities = minActivities;
  if (maxActivities !== undefined) state.maxActivities = maxActivities;
  if (!state.activityPreset && (minActivities !== undefined || maxActivities !== undefined)) {
    state.activityPreset = "custom";
  }

  return state;
}

export function serializeRecordFilterSearch(state: RecordFilterState): Record<string, unknown> {
  return {
    yearMode: state.yearMode || undefined,
    fromYear: state.yearMode === "range" ? state.fromYear : undefined,
    toYear: state.yearMode === "range" ? state.toYear : undefined,
    minPrice: state.minPrice,
    maxPrice: state.maxPrice,
    rep: state.rep || undefined,
    aging: state.agingPreset || undefined,
    minAge: state.agingPreset === "custom" ? state.minAge : undefined,
    maxAge: state.agingPreset === "custom" ? state.maxAge : undefined,
    activities: state.activityPreset || undefined,
    minAct: state.activityPreset === "custom" ? state.minActivities : undefined,
    maxAct: state.activityPreset === "custom" ? state.maxActivities : undefined,
  };
}

export function clearRecordFilterState(): RecordFilterState {
  return {};
}

export function countActiveAdvancedFilters(
  state: RecordFilterState,
  capabilities: RecordFilterCapabilities = { salesRep: true, activities: true, price: true },
): number {
  let count = 0;
  if (state.yearMode) count += 1;
  if (
    capabilities.price !== false &&
    (state.minPrice !== undefined || state.maxPrice !== undefined)
  ) {
    count += 1;
  }
  if (capabilities.salesRep && state.rep) count += 1;
  if (state.agingPreset) count += 1;
  if (capabilities.activities && state.activityPreset) count += 1;
  return count;
}

export function hasActivityFilter(state: RecordFilterState): boolean {
  return Boolean(
    state.activityPreset || state.minActivities !== undefined || state.maxActivities !== undefined,
  );
}

export function resolveYearBounds(
  state: RecordFilterState,
  currentYear = new Date().getFullYear(),
): { startYear: number; endYear: number } | null {
  if (state.yearMode === "last_year") {
    return { startYear: currentYear - 1, endYear: currentYear - 1 };
  }
  if (state.yearMode === "this_year") {
    return { startYear: currentYear, endYear: currentYear };
  }
  if (state.yearMode === "range") {
    const start = state.fromYear ?? state.toYear;
    const end = state.toYear ?? state.fromYear;
    if (start === undefined || end === undefined) return null;
    return { startYear: Math.min(start, end), endYear: Math.max(start, end) };
  }
  return null;
}

export function resolveAgingBounds(
  state: RecordFilterState,
): { minDays?: number | undefined; maxDays?: number | undefined } | null {
  switch (state.agingPreset) {
    case "0-7":
      return { minDays: 0, maxDays: 7 };
    case "8-30":
      return { minDays: 8, maxDays: 30 };
    case "31-90":
      return { minDays: 31, maxDays: 90 };
    case "90+":
      return { minDays: 90, maxDays: undefined };
    case "custom": {
      const hasMin = state.minAge !== undefined;
      const hasMax = state.maxAge !== undefined;
      if (!hasMin && !hasMax) return null;
      if (hasMin && hasMax && state.minAge! > state.maxAge!) {
        return { minDays: state.maxAge, maxDays: state.minAge };
      }
      return { minDays: state.minAge, maxDays: state.maxAge };
    }
    default:
      return null;
  }
}

export function resolveActivityBounds(
  state: RecordFilterState,
): { min?: number | undefined; max?: number | undefined } | null {
  switch (state.activityPreset) {
    case "0":
      return { min: 0, max: 0 };
    case "1-3":
      return { min: 1, max: 3 };
    case "4-10":
      return { min: 4, max: 10 };
    case "10+":
      return { min: 10, max: undefined };
    case "custom": {
      const hasMin = state.minActivities !== undefined;
      const hasMax = state.maxActivities !== undefined;
      if (!hasMin && !hasMax) return null;
      if (hasMin && hasMax && state.minActivities! > state.maxActivities!) {
        return { min: state.maxActivities, max: state.minActivities };
      }
      return { min: state.minActivities, max: state.maxActivities };
    }
    default:
      return null;
  }
}

export function buildRecordFrappeFilters(
  state: RecordFilterState,
  config: RecordFilterConfig,
  activityCounts?: Record<string, number>,
  now = new Date(),
): { filters: FrappeFilterTuple[]; emptyMatch: boolean } {
  const filters: FrappeFilterTuple[] = [];

  const yearBounds = resolveYearBounds(state, now.getFullYear());
  if (yearBounds) {
    filters.push(["creation", ">=", `${yearBounds.startYear}-01-01 00:00:00`]);
    filters.push(["creation", "<=", `${yearBounds.endYear}-12-31 23:59:59`]);
  }

  let minPrice = state.minPrice;
  let maxPrice = state.maxPrice;
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  if (minPrice !== undefined) {
    filters.push([config.priceField, ">=", minPrice]);
  }
  if (maxPrice !== undefined) {
    filters.push([config.priceField, "<=", maxPrice]);
  }

  if (config.ownerField && state.rep) {
    if (state.rep === UNASSIGNED_REP) {
      filters.push([config.ownerField, "is", "not set"]);
    } else {
      filters.push([config.ownerField, "=", state.rep]);
    }
  }

  const aging = resolveAgingBounds(state);
  if (aging) {
    // Max age N days => created on or after (today - N days) 00:00:00
    if (aging.maxDays !== undefined) {
      const fromDate = format(subDays(now, aging.maxDays), "yyyy-MM-dd");
      filters.push(["creation", ">=", `${fromDate} 00:00:00`]);
    }
    // Min age M days (>0) => created on or before (today - M days) 23:59:59
    if (aging.minDays !== undefined && aging.minDays > 0) {
      const toDate = format(subDays(now, aging.minDays), "yyyy-MM-dd");
      filters.push(["creation", "<=", `${toDate} 23:59:59`]);
    }
  }

  const activityBounds = config.supportsActivities ? resolveActivityBounds(state) : null;
  if (activityBounds && activityCounts !== undefined) {
    const matchingNames = Object.entries(activityCounts)
      .filter(([, count]) => {
        if (activityBounds.min !== undefined && count < activityBounds.min) return false;
        if (activityBounds.max !== undefined && count > activityBounds.max) return false;
        return true;
      })
      .map(([name]) => name);

    if (matchingNames.length === 0) {
      return { filters, emptyMatch: true };
    }
    filters.push(["name", "in", matchingNames]);
  }

  return { filters, emptyMatch: false };
}

export function buildRecordFilterChips(
  state: RecordFilterState,
  options: {
    onUpdate: (next: RecordFilterState) => void;
    users?: CrmUser[] | undefined;
    capabilities?: RecordFilterCapabilities | undefined;
    currencyLabel?: string | undefined;
    currentYear?: number | undefined;
  },
): FilterChip[] {
  const chips: FilterChip[] = [];
  const currentYear = options.currentYear ?? new Date().getFullYear();
  const caps = options.capabilities ?? { salesRep: true, activities: true };
  const currency = options.currencyLabel ?? "PKR";

  const yearBounds = resolveYearBounds(state, currentYear);
  if (yearBounds) {
    const value =
      state.yearMode === "last_year"
        ? `Last Year (${yearBounds.startYear})`
        : state.yearMode === "this_year"
          ? `This Year (${yearBounds.startYear})`
          : yearBounds.startYear === yearBounds.endYear
            ? String(yearBounds.startYear)
            : `${yearBounds.startYear} – ${yearBounds.endYear}`;
    chips.push({
      id: "year",
      label: "Year",
      value,
      onRemove: () =>
        options.onUpdate({
          ...state,
          yearMode: undefined,
          fromYear: undefined,
          toYear: undefined,
        }),
    });
  }

  if (caps.price !== false && (state.minPrice !== undefined || state.maxPrice !== undefined)) {
    let min = state.minPrice;
    let max = state.maxPrice;
    if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
    const fmt = (n: number) => n.toLocaleString();
    const value =
      min !== undefined && max !== undefined
        ? `${currency} ${fmt(min)} – ${fmt(max)}`
        : min !== undefined
          ? `>= ${currency} ${fmt(min)}`
          : `<= ${currency} ${fmt(max!)}`;
    chips.push({
      id: "price",
      label: "Price",
      value,
      onRemove: () =>
        options.onUpdate({
          ...state,
          minPrice: undefined,
          maxPrice: undefined,
        }),
    });
  }

  if (caps.salesRep && state.rep) {
    let repLabel = state.rep;
    if (state.rep === UNASSIGNED_REP) {
      repLabel = "Unassigned";
    } else if (options.users) {
      const found = options.users.find((u) => u.name === state.rep || u.email === state.rep);
      if (found) repLabel = found.full_name || found.first_name || found.name;
    }
    chips.push({
      id: "rep",
      label: "Sales Rep",
      value: repLabel,
      onRemove: () => options.onUpdate({ ...state, rep: undefined }),
    });
  }

  const aging = resolveAgingBounds(state);
  if (aging) {
    const value =
      state.agingPreset === "custom"
        ? aging.minDays !== undefined && aging.maxDays !== undefined
          ? `${aging.minDays}–${aging.maxDays} days`
          : aging.minDays !== undefined
            ? `${aging.minDays}+ days`
            : `<= ${aging.maxDays} days`
        : state.agingPreset === "90+"
          ? "90+ days"
          : `${state.agingPreset} days`;
    chips.push({
      id: "aging",
      label: "Aging",
      value,
      onRemove: () =>
        options.onUpdate({
          ...state,
          agingPreset: undefined,
          minAge: undefined,
          maxAge: undefined,
        }),
    });
  }

  const activity = caps.activities ? resolveActivityBounds(state) : null;
  if (activity) {
    const value =
      state.activityPreset === "0"
        ? "0 (Untouched)"
        : state.activityPreset === "custom"
          ? activity.min !== undefined && activity.max !== undefined
            ? `${activity.min}–${activity.max}`
            : activity.min !== undefined
              ? `${activity.min}+`
              : `<= ${activity.max}`
          : String(state.activityPreset);
    chips.push({
      id: "activities",
      label: "Activities",
      value,
      onRemove: () =>
        options.onUpdate({
          ...state,
          activityPreset: undefined,
          minActivities: undefined,
          maxActivities: undefined,
        }),
    });
  }

  return chips;
}
