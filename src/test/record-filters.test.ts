import { describe, expect, it, vi } from "vitest";

import {
  buildRecordFilterChips,
  buildRecordFrappeFilters,
  clearRecordFilterState,
  countActiveAdvancedFilters,
  parseRecordFilterSearch,
  serializeRecordFilterSearch,
  UNASSIGNED_REP,
} from "@/lib/record-filters";

const FIXED_NOW = new Date("2026-11-30T12:00:00Z");

describe("record-filters", () => {
  it("parses and serializes URL search parameters cleanly", () => {
    const parsed = parseRecordFilterSearch({
      yearMode: "range",
      fromYear: "2024",
      toYear: "2026",
      minPrice: "5000",
      maxPrice: "25000",
      rep: "usman.agro7c@gmail.com",
      aging: "8-30",
      activities: "1-3",
      invalidNum: "abc",
    });

    expect(parsed).toEqual({
      yearMode: "range",
      fromYear: 2024,
      toYear: 2026,
      minPrice: 5000,
      maxPrice: 25000,
      rep: "usman.agro7c@gmail.com",
      agingPreset: "8-30",
      activityPreset: "1-3",
    });

    const serialized = serializeRecordFilterSearch(parsed);
    expect(serialized).toEqual({
      yearMode: "range",
      fromYear: 2024,
      toYear: 2026,
      minPrice: 5000,
      maxPrice: 25000,
      rep: "usman.agro7c@gmail.com",
      aging: "8-30",
      minAge: undefined,
      maxAge: undefined,
      activities: "1-3",
      minAct: undefined,
      maxAct: undefined,
    });

    expect(clearRecordFilterState()).toEqual({});
  });

  it("builds Last Year and swapped Year Range creation filters", () => {
    const lastYear = buildRecordFrappeFilters(
      { yearMode: "last_year" },
      { priceField: "deal_value" },
      undefined,
      FIXED_NOW,
    );
    expect(lastYear.emptyMatch).toBe(false);
    expect(lastYear.filters).toEqual([
      ["creation", ">=", "2025-01-01 00:00:00"],
      ["creation", "<=", "2025-12-31 23:59:59"],
    ]);

    const swappedRange = buildRecordFrappeFilters(
      { yearMode: "range", fromYear: 2026, toYear: 2024 },
      { priceField: "grand_total" },
      undefined,
      FIXED_NOW,
    );
    expect(swappedRange.filters).toEqual([
      ["creation", ">=", "2024-01-01 00:00:00"],
      ["creation", "<=", "2026-12-31 23:59:59"],
    ]);
  });

  it("maps price filters to entity price fields and normalizes reversed bounds", () => {
    const res = buildRecordFrappeFilters(
      { minPrice: 50000, maxPrice: 10000 },
      { priceField: "annual_revenue" },
      undefined,
      FIXED_NOW,
    );
    expect(res.filters).toEqual([
      ["annual_revenue", ">=", 10000],
      ["annual_revenue", "<=", 50000],
    ]);
  });

  it("supports specific Sales Rep and Unassigned filters", () => {
    const assigned = buildRecordFrappeFilters(
      { rep: "rep@agro.pk" },
      { priceField: "deal_value", ownerField: "deal_owner" },
      undefined,
      FIXED_NOW,
    );
    expect(assigned.filters).toEqual([["deal_owner", "=", "rep@agro.pk"]]);

    const unassigned = buildRecordFrappeFilters(
      { rep: UNASSIGNED_REP },
      { priceField: "annual_revenue", ownerField: "lead_owner" },
      undefined,
      FIXED_NOW,
    );
    expect(unassigned.filters).toEqual([["lead_owner", "is", "not set"]]);
  });

  it("builds Aging Wise creation boundaries accurately", () => {
    const recent = buildRecordFrappeFilters(
      { agingPreset: "0-7" },
      { priceField: "deal_value" },
      undefined,
      FIXED_NOW,
    );
    expect(recent.filters).toEqual([["creation", ">=", "2026-11-23 00:00:00"]]);

    const older = buildRecordFrappeFilters(
      { agingPreset: "8-30" },
      { priceField: "deal_value" },
      undefined,
      FIXED_NOW,
    );
    expect(older.filters).toEqual([
      ["creation", ">=", "2026-10-31 00:00:00"],
      ["creation", "<=", "2026-11-22 23:59:59"],
    ]);

    const veryOld = buildRecordFrappeFilters(
      { agingPreset: "90+" },
      { priceField: "deal_value" },
      undefined,
      FIXED_NOW,
    );
    expect(veryOld.filters).toEqual([["creation", "<=", "2026-09-01 23:59:59"]]);
  });

  it("filters by activity counts including zero and emptyMatch", () => {
    const counts = {
      "CRM-DEAL-1": 0,
      "CRM-DEAL-2": 2,
      "CRM-DEAL-3": 6,
    };

    const untouched = buildRecordFrappeFilters(
      { activityPreset: "0" },
      { priceField: "deal_value", supportsActivities: true },
      counts,
      FIXED_NOW,
    );
    expect(untouched.emptyMatch).toBe(false);
    expect(untouched.filters).toEqual([["name", "in", ["CRM-DEAL-1"]]]);

    const noneHigh = buildRecordFrappeFilters(
      { activityPreset: "10+" },
      { priceField: "deal_value", supportsActivities: true },
      counts,
      FIXED_NOW,
    );
    expect(noneHigh.emptyMatch).toBe(true);
    expect(noneHigh.filters).toEqual([]);
  });

  it("builds removable FilterChips and counts active filters per capability", () => {
    const onUpdate = vi.fn();
    const state = {
      yearMode: "last_year" as const,
      minPrice: 1000,
      rep: "u1",
      agingPreset: "31-90" as const,
      activityPreset: "4-10" as const,
    };

    expect(countActiveAdvancedFilters(state, { salesRep: true, activities: true })).toBe(5);
    expect(countActiveAdvancedFilters(state, { salesRep: false, activities: false })).toBe(3);

    const chips = buildRecordFilterChips(state, {
      onUpdate,
      users: [{ name: "u1", email: "u1@agro.pk", full_name: "Ali Khan" }],
      capabilities: { salesRep: true, activities: true },
      currentYear: 2026,
    });

    expect(chips.map((c) => `${c.label}:${c.value}`)).toEqual([
      "Year:Last Year (2025)",
      "Price:>= PKR 1,000",
      "Sales Rep:Ali Khan",
      "Aging:31-90 days",
      "Activities:4-10",
    ]);

    chips[2]?.onRemove();
    expect(onUpdate).toHaveBeenCalledWith({
      ...state,
      rep: undefined,
    });
  });
});
