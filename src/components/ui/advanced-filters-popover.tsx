import { useEffect, useState } from "react";
import { Loader2, RotateCcw, SlidersHorizontal } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { CrmUser } from "@/lib/api";
import {
  type ActivityPreset,
  type AgingPreset,
  clearRecordFilterState,
  countActiveAdvancedFilters,
  getAvailableYears,
  type RecordFilterCapabilities,
  type RecordFilterState,
  UNASSIGNED_REP,
} from "@/lib/record-filters";
import { cn } from "@/lib/utils";

interface AdvancedFiltersPopoverProps {
  value: RecordFilterState;
  onChange: (next: RecordFilterState) => void;
  capabilities?: RecordFilterCapabilities | undefined;
  users?: CrmUser[] | undefined;
  currencyLabel?: string | undefined;
  activityCountsLoading?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}

const AGING_PRESETS: Array<{ key: AgingPreset; label: string }> = [
  { key: "0-7", label: "0–7d" },
  { key: "8-30", label: "8–30d" },
  { key: "31-90", label: "31–90d" },
  { key: "90+", label: "90+d" },
  { key: "custom", label: "Custom" },
];

const ACTIVITY_PRESETS: Array<{ key: ActivityPreset; label: string }> = [
  { key: "0", label: "0 (Untouched)" },
  { key: "1-3", label: "1–3" },
  { key: "4-10", label: "4–10" },
  { key: "10+", label: "10+" },
  { key: "custom", label: "Custom" },
];

const PRICE_PRESETS: Array<{ label: string; min?: number; max?: number }> = [
  { label: "< 10k", min: 0, max: 10000 },
  { label: "10k – 50k", min: 10000, max: 50000 },
  { label: "50k – 250k", min: 50000, max: 250000 },
  { label: "250k+", min: 250000 },
];

function parseOptionalNumber(raw: string, integer = false): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return integer ? Math.floor(num) : num;
}

export function AdvancedFiltersPopover({
  value,
  onChange,
  capabilities = { salesRep: true, activities: true, price: true },
  users = [],
  currencyLabel = "PKR",
  activityCountsLoading = false,
  onOpenChange,
}: AdvancedFiltersPopoverProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RecordFilterState>(value);

  useEffect(() => {
    if (open) {
      setDraft(value);
    }
  }, [open, value]);

  const activeCount = countActiveAdvancedFilters(value, capabilities);
  const currentYear = new Date().getFullYear();
  const years = getAvailableYears(currentYear, 8);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    onOpenChange?.(nextOpen);
  }

  function handleApply() {
    onChange(draft);
    handleOpenChange(false);
  }

  function handleReset() {
    const empty = clearRecordFilterState();
    setDraft(empty);
    onChange(empty);
    handleOpenChange(false);
  }

  function pillClass(active: boolean) {
    return cn(
      "px-2 py-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer",
      active
        ? "bg-primary text-primary-foreground border-primary shadow-2xs"
        : "bg-background hover:bg-muted/70 text-foreground border-border/70",
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant={activeCount > 0 ? "secondary" : "outline"}
          size="sm"
          aria-label="Open advanced filters"
          className={cn(
            "h-9 sm:h-8 px-2.5 gap-1.5 text-xs shrink-0",
            activeCount > 0 && "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15",
          )}
        >
          <SlidersHorizontal className="size-3.5" />
          <span className="hidden sm:inline">Filters</span>
          {activeCount > 0 && (
            <Badge
              variant="default"
              className="h-4 min-w-4 px-1 text-[10px] leading-none rounded-full flex items-center justify-center"
            >
              {activeCount}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        className="w-[340px] sm:w-[390px] p-0 overflow-hidden"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
            e.preventDefault();
            handleApply();
          }
        }}
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-border bg-muted/30">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="size-3.5 text-muted-foreground" />
            <span className="text-xs font-semibold">Filters</span>
          </div>
          {countActiveAdvancedFilters(draft, capabilities) > 0 && (
            <button
              type="button"
              onClick={() => setDraft(clearRecordFilterState())}
              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <RotateCcw className="size-3" />
              Reset draft
            </button>
          )}
        </div>

        <div className="p-4 space-y-4 max-h-[68vh] overflow-y-auto">
          {/* Year & Last Year */}
          <div className="space-y-2">
            <Label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Year / Period (Created Date)
            </Label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    yearMode: undefined,
                    fromYear: undefined,
                    toYear: undefined,
                  }))
                }
                className={pillClass(!draft.yearMode)}
              >
                All Time
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    yearMode: "last_year",
                    fromYear: undefined,
                    toYear: undefined,
                  }))
                }
                className={pillClass(draft.yearMode === "last_year")}
              >
                Last Year ({currentYear - 1})
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    yearMode: "this_year",
                    fromYear: undefined,
                    toYear: undefined,
                  }))
                }
                className={pillClass(draft.yearMode === "this_year")}
              >
                This Year ({currentYear})
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    yearMode: "range",
                    fromYear: d.fromYear ?? currentYear - 1,
                    toYear: d.toYear ?? currentYear,
                  }))
                }
                className={pillClass(draft.yearMode === "range")}
              >
                From – To Year
              </button>
            </div>

            {draft.yearMode === "range" && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">From Year</span>
                  <Select
                    value={String(draft.fromYear ?? currentYear - 1)}
                    onValueChange={(val) =>
                      setDraft((d) => ({ ...d, yearMode: "range", fromYear: Number(val) }))
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {years.map((yr) => (
                        <SelectItem key={yr} value={String(yr)} className="text-xs">
                          {yr}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">To Year</span>
                  <Select
                    value={String(draft.toYear ?? currentYear)}
                    onValueChange={(val) =>
                      setDraft((d) => ({ ...d, yearMode: "range", toYear: Number(val) }))
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {years.map((yr) => (
                        <SelectItem key={yr} value={String(yr)} className="text-xs">
                          {yr}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </div>

          {/* Price Filter */}
          {capabilities.price !== false && (
            <div className="space-y-2 border-t border-border/60 pt-3">
              <Label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Price Range ({currencyLabel})
              </Label>
              <div className="flex flex-wrap gap-1.5">
                {PRICE_PRESETS.map((preset) => {
                  const isActive = draft.minPrice === preset.min && draft.maxPrice === preset.max;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setDraft((d) =>
                          isActive
                            ? { ...d, minPrice: undefined, maxPrice: undefined }
                            : { ...d, minPrice: preset.min, maxPrice: preset.max },
                        )
                      }
                      className={pillClass(isActive)}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">Min ({currencyLabel})</span>
                  <Input
                    type="number"
                    min={0}
                    placeholder="0"
                    aria-label="Minimum price"
                    value={draft.minPrice ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, minPrice: parseOptionalNumber(e.target.value) }))
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">Max ({currencyLabel})</span>
                  <Input
                    type="number"
                    min={0}
                    placeholder="Any"
                    aria-label="Maximum price"
                    value={draft.maxPrice ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, maxPrice: parseOptionalNumber(e.target.value) }))
                    }
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Sales Representative */}
          {capabilities.salesRep && (
            <div className="space-y-2 border-t border-border/60 pt-3">
              <Label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Sales Representative
              </Label>
              <Select
                value={draft.rep || "all"}
                onValueChange={(val) =>
                  setDraft((d) => ({ ...d, rep: val === "all" ? undefined : val }))
                }
              >
                <SelectTrigger aria-label="Filter by sales representative" className="h-8 text-xs">
                  <SelectValue placeholder="All Representatives" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">
                    All Representatives
                  </SelectItem>
                  <SelectItem value={UNASSIGNED_REP} className="text-xs">
                    Unassigned
                  </SelectItem>
                  {users.map((user) => {
                    const id = user.name || user.email;
                    const label = user.full_name || user.first_name || user.email || id;
                    return (
                      <SelectItem key={id} value={id} className="text-xs">
                        {label}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Aging Wise */}
          <div className="space-y-2 border-t border-border/60 pt-3">
            <Label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Aging Wise (Days Since Created)
            </Label>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setDraft((d) => ({
                    ...d,
                    agingPreset: undefined,
                    minAge: undefined,
                    maxAge: undefined,
                  }))
                }
                className={pillClass(!draft.agingPreset)}
              >
                Any Age
              </button>
              {AGING_PRESETS.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      agingPreset: preset.key,
                      minAge: preset.key === "custom" ? d.minAge : undefined,
                      maxAge: preset.key === "custom" ? d.maxAge : undefined,
                    }))
                  }
                  className={pillClass(draft.agingPreset === preset.key)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {draft.agingPreset === "custom" && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">Min Days</span>
                  <Input
                    type="number"
                    min={0}
                    placeholder="0"
                    aria-label="Minimum age in days"
                    value={draft.minAge ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, minAge: parseOptionalNumber(e.target.value, true) }))
                    }
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <span className="text-[11px] text-muted-foreground">Max Days</span>
                  <Input
                    type="number"
                    min={0}
                    placeholder="Any"
                    aria-label="Maximum age in days"
                    value={draft.maxAge ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, maxAge: parseOptionalNumber(e.target.value, true) }))
                    }
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* By No. of Activities */}
          {capabilities.activities && (
            <div className="space-y-2 border-t border-border/60 pt-3">
              <div className="flex items-center justify-between">
                <Label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  No. of Activities
                </Label>
                {activityCountsLoading && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Loader2 className="size-3 animate-spin" />
                    Loading counts...
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setDraft((d) => ({
                      ...d,
                      activityPreset: undefined,
                      minActivities: undefined,
                      maxActivities: undefined,
                    }))
                  }
                  className={pillClass(!draft.activityPreset)}
                >
                  Any
                </button>
                {ACTIVITY_PRESETS.map((preset) => (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() =>
                      setDraft((d) => ({
                        ...d,
                        activityPreset: preset.key,
                        minActivities: preset.key === "custom" ? d.minActivities : undefined,
                        maxActivities: preset.key === "custom" ? d.maxActivities : undefined,
                      }))
                    }
                    className={pillClass(draft.activityPreset === preset.key)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {draft.activityPreset === "custom" && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">Min Activities</span>
                    <Input
                      type="number"
                      min={0}
                      placeholder="0"
                      aria-label="Minimum activities"
                      value={draft.minActivities ?? ""}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          minActivities: parseOptionalNumber(e.target.value, true),
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <span className="text-[11px] text-muted-foreground">Max Activities</span>
                    <Input
                      type="number"
                      min={0}
                      placeholder="Any"
                      aria-label="Maximum activities"
                      value={draft.maxActivities ?? ""}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          maxActivities: parseOptionalNumber(e.target.value, true),
                        }))
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-border bg-muted/20">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="h-8 text-xs"
          >
            Clear All
          </Button>
          <Button type="button" size="sm" onClick={handleApply} className="h-8 text-xs px-4">
            Apply Filters
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
