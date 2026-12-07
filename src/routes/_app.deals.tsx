import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  LayoutGrid,
  LayoutList,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
} from "lucide-react";

import { Page, PageHeader } from "@/components/page-header";
import { DealFormModal } from "@/components/deals/deal-form-modal";
import { QuotationFormModal } from "@/components/quotations/quotation-form-modal";
import {
  SalesOrderFormModal,
  type SalesOrderInitialValues,
} from "@/components/sales-orders/sales-order-form-modal";
import * as api from "@/lib/api";
import { DealTable, type SortState } from "@/components/deals/deal-table";
import { DealKanban } from "@/components/deals/deal-kanban";
import { DealGrid } from "@/components/deals/deal-grid";
import { ColumnChooser } from "@/components/organizations/column-chooser";
import { AdvancedFiltersPopover } from "@/components/ui/advanced-filters-popover";
import { FilterChipsBar } from "@/components/ui/filter-chips-bar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LoadingState } from "@/components/ui/loading";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useActivityCounts } from "@/hooks/use-activity-counts";
import { crmUsersQueryOptions } from "@/hooks/use-dashboard";
import {
  dealCountOptions,
  dealListOptions,
  dealMetaOptions,
  dealStatusesOptions,
  errorMessage,
} from "@/hooks/use-deals";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { defaultListColumns, isDisplayField } from "@/lib/frappe-meta";
import type { QuotationItem } from "@/lib/api";
import {
  buildRecordFilterChips,
  buildRecordFrappeFilters,
  clearRecordFilterState,
  hasActivityFilter,
  parseRecordFilterSearch,
  type RecordFilterState,
  serializeRecordFilterSearch,
} from "@/lib/record-filters";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/components/deals/deal-stage-badge";

const PAGE_SIZE = 20;
const KANBAN_PAGE_SIZE = 100;
const COLUMNS_STORAGE_KEY = "agrocrm.deals.columns";
const VIEW_STORAGE_KEY = "agrocrm.deals.view";
const GROUP_BY_STORAGE_KEY = "agrocrm.deals.groupBy";

export type ViewMode = "kanban" | "table" | "grid";

interface DealSearch extends RecordFilterState {
  q?: string | undefined;
  page?: number | undefined;
  sort?: string | undefined;
  dir?: "asc" | "desc" | undefined;
  view?: ViewMode | undefined;
  groupBy?: string | undefined;
}

export const Route = createFileRoute("/_app/deals")({
  head: () => ({ meta: [{ title: "Deals · AgroCRM" }] }),
  validateSearch: (raw: Record<string, unknown>): DealSearch => {
    const search: DealSearch = { ...parseRecordFilterSearch(raw) };
    if (typeof raw["q"] === "string" && raw["q"].trim()) search.q = raw["q"].trim();
    const page = Number(raw["page"]);
    if (Number.isInteger(page) && page > 1) search.page = page;
    if (typeof raw["sort"] === "string" && /^[a-z0-9_]+$/i.test(raw["sort"]))
      search.sort = raw["sort"];
    if (raw["dir"] === "asc" || raw["dir"] === "desc") search.dir = raw["dir"];
    if (raw["view"] === "table" || raw["view"] === "kanban" || raw["view"] === "grid")
      search.view = raw["view"];
    if (typeof raw["groupBy"] === "string" && /^[a-z0-9_]+$/i.test(raw["groupBy"]))
      search.groupBy = raw["groupBy"];
    return search;
  },
  component: DealsPage,
});

function loadSavedColumns(): string[] | null {
  try {
    const raw = window.localStorage.getItem(COLUMNS_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) && parsed.every((item) => typeof item === "string")
      ? parsed
      : null;
  } catch {
    return null;
  }
}

function saveColumns(columns: string[]) {
  try {
    window.localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(columns));
  } catch {
    // storage unavailable
  }
}

function loadSavedView(): ViewMode {
  try {
    const raw = window.localStorage.getItem(VIEW_STORAGE_KEY);
    return raw === "table" || raw === "grid" ? raw : "kanban";
  } catch {
    return "kanban";
  }
}

function saveView(view: ViewMode) {
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, view);
  } catch {
    // storage unavailable
  }
}

function loadSavedGroupBy(): string {
  try {
    return window.localStorage.getItem(GROUP_BY_STORAGE_KEY) || "status";
  } catch {
    return "status";
  }
}

function saveGroupBy(groupBy: string) {
  try {
    window.localStorage.setItem(GROUP_BY_STORAGE_KEY, groupBy);
  } catch {
    // storage unavailable
  }
}

function DealsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  const [createOpen, setCreateOpen] = useState(false);
  const [editingDeal, setEditingDeal] = useState<Record<string, unknown> | null>(null);
  const [modalInitialDoc, setModalInitialDoc] = useState<Record<string, unknown> | null>(null);

  const [quotationModalOpen, setQuotationModalOpen] = useState(false);
  const [quotationInitialValues, setQuotationInitialValues] = useState<{
    party_name?: string;
    crm_deal?: string;
    items?: QuotationItem[];
  } | null>(null);

  function handleCreateQuotation(deal: Record<string, unknown>) {
    const dealName = String(deal["name"] ?? "");
    const party = String(deal["organization_name"] ?? deal["organization"] ?? "");
    const rawProducts = Array.isArray(deal["products"])
      ? (deal["products"] as Array<Record<string, unknown>>)
      : Array.isArray(deal["items"])
        ? (deal["items"] as Array<Record<string, unknown>>)
        : [];
    const items: QuotationItem[] = rawProducts
      .map((p) => {
        const code = String(p["product_code"] || p["item_code"] || p["item"] || "");
        const name = String(p["product_name"] || p["item_name"] || p["product_code"] || code);
        const qty = Number(p["qty"]) || 1;
        const rate = Number(p["rate"] || p["price_list_rate"]) || 0;
        const amount = Number(p["amount"]) || qty * rate;
        return {
          item_code: code,
          item_name: name,
          qty,
          rate,
          amount,
        };
      })
      .filter((it) => it.item_code.trim().length > 0);

    setQuotationInitialValues({
      crm_deal: dealName,
      party_name: party,
      ...(items.length > 0 ? { items } : {}),
    });
    setQuotationModalOpen(true);
  }

  const [salesOrderModalOpen, setSalesOrderModalOpen] = useState(false);
  const [salesOrderInitialValues, setSalesOrderInitialValues] =
    useState<SalesOrderInitialValues | null>(null);

  async function handleOpenSalesOrderForDeal(dealOrName: string | Record<string, unknown>) {
    let dealObj: Record<string, unknown> | null = null;
    let dealName = "";

    if (typeof dealOrName === "string") {
      dealName = dealOrName;
      try {
        const fullDeal = await api.getDeal(dealName);
        dealObj = fullDeal as unknown as Record<string, unknown>;
      } catch (err) {
        console.warn("Could not fetch deal details for sales order:", err);
      }
    } else {
      dealObj = dealOrName;
      dealName = String(dealOrName["name"] || "");
    }

    const customerName = String(
      dealObj?.["organization_name"] ||
        dealObj?.["organization"] ||
        dealObj?.["lead_name"] ||
        "",
    );

    // Check if deal has existing quotation
    let qItems: QuotationItem[] | undefined;
    let quotationRef: string | undefined;

    try {
      const qList = await api.listQuotations({
        search: "",
        filters: [["crm_deal", "=", dealName]],
        limit: 1,
        start: 0,
      });
      if (qList.length > 0 && qList[0]) {
        const fullQ = await api.getQuotation(qList[0].name);
        qItems = fullQ.items;
        quotationRef = fullQ.name;
      }
    } catch (err) {
      console.warn("Could not search quotations for deal:", err);
    }

    if (!qItems || qItems.length === 0) {
      const rawProducts = Array.isArray(dealObj?.["products"])
        ? (dealObj["products"] as Array<Record<string, unknown>>)
        : Array.isArray(dealObj?.["items"])
          ? (dealObj["items"] as Array<Record<string, unknown>>)
          : [];
      if (rawProducts.length > 0) {
        qItems = rawProducts
          .map((p) => ({
            item_code: String(p["product_code"] || p["item_code"] || p["item"] || ""),
            item_name: String(p["product_name"] || p["item_name"] || p["product_code"] || ""),
            qty: Number(p["qty"]) || 1,
            rate: Number(p["rate"] || p["price_list_rate"]) || 0,
            amount: Number(p["amount"]) || (Number(p["qty"]) || 1) * (Number(p["rate"]) || 0),
          }))
          .filter((it) => it.item_code.trim().length > 0);
      }
    }

    setSalesOrderInitialValues({
      customer: customerName || undefined,
      items: qItems && qItems.length > 0 ? qItems : undefined,
      quotation_ref: quotationRef,
      deal_id: dealName,
    });
    setSalesOrderModalOpen(true);
  }

  const [savedColumns, setSavedColumns] = useState<string[] | null>(null);
  const [searchText, setSearchText] = useState(search.q ?? "");
  const [viewMode, setLocalViewMode] = useState<ViewMode>(search.view ?? "kanban");
  const [groupByField, setLocalGroupByField] = useState<string>(search.groupBy ?? "status");

  useEffect(() => setSavedColumns(loadSavedColumns()), []);
  useEffect(() => setSearchText(search.q ?? ""), [search.q]);

  // Synchronize view mode with localStorage on initial mount
  useEffect(() => {
    if (!search.view) {
      const saved = loadSavedView();
      if (saved !== "kanban") {
        setLocalViewMode(saved);
        void navigate({ search: (prev) => ({ ...prev, view: saved }) });
      }
    } else {
      setLocalViewMode(search.view);
    }
  }, [search.view, navigate]);

  // Synchronize groupBy field
  useEffect(() => {
    if (!search.groupBy) {
      const saved = loadSavedGroupBy();
      setLocalGroupByField(saved);
    } else {
      setLocalGroupByField(search.groupBy);
    }
  }, [search.groupBy]);

  const activeView: ViewMode = search.view ?? viewMode;
  const activeGroupBy: string = search.groupBy ?? groupByField;

  const handleViewChange = (nextView: ViewMode) => {
    setLocalViewMode(nextView);
    saveView(nextView);
    void navigate({
      search: (prev) => ({ ...prev, view: nextView, page: undefined }),
    });
  };

  const handleGroupByChange = (nextGroupBy: string) => {
    setLocalGroupByField(nextGroupBy);
    saveGroupBy(nextGroupBy);
    void navigate({
      search: (prev) => ({ ...prev, groupBy: nextGroupBy }),
    });
  };

  const metaQuery = useQuery(dealMetaOptions());
  const meta = metaQuery.data;

  const statusesQuery = useQuery(dealStatusesOptions());
  const stages = useMemo(() => statusesQuery.data ?? [], [statusesQuery.data]);

  const columns = useMemo(() => {
    if (!meta) return [];
    const valid = new Set(
      (meta.fields ?? []).filter(isDisplayField).map((field) => field.fieldname),
    );
    const chosen = (savedColumns ?? []).filter((name) => valid.has(name));
    return chosen.length > 0 ? chosen : defaultListColumns(meta);
  }, [meta, savedColumns]);

  const sort: SortState | null = useMemo(() => {
    if (!meta || !search.sort) return null;
    const known = (meta.fields ?? []).some((field) => field.fieldname === search.sort);
    return known ? { field: search.sort, direction: search.dir ?? "asc" } : null;
  }, [meta, search.sort, search.dir]);

  const [pageSize, setPageSize] = useState<number>(PAGE_SIZE);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);

  const filterState: RecordFilterState = useMemo(
    () => ({
      yearMode: search.yearMode,
      fromYear: search.fromYear,
      toYear: search.toYear,
      minPrice: search.minPrice,
      maxPrice: search.maxPrice,
      rep: search.rep,
      agingPreset: search.agingPreset,
      minAge: search.minAge,
      maxAge: search.maxAge,
      activityPreset: search.activityPreset,
      minActivities: search.minActivities,
      maxActivities: search.maxActivities,
    }),
    [
      search.yearMode,
      search.fromYear,
      search.toYear,
      search.minPrice,
      search.maxPrice,
      search.rep,
      search.agingPreset,
      search.minAge,
      search.maxAge,
      search.activityPreset,
      search.minActivities,
      search.maxActivities,
    ],
  );

  const activityFilterActive = hasActivityFilter(filterState);
  const activityCountsQuery = useActivityCounts(
    "CRM Deal",
    filterPopoverOpen || activityFilterActive,
  );
  const usersQuery = useQuery({
    ...crmUsersQueryOptions(),
    enabled: filterPopoverOpen || Boolean(filterState.rep),
  });

  function handleAdvancedFilterChange(next: RecordFilterState) {
    void navigate({
      search: (prev) => ({
        ...prev,
        ...serializeRecordFilterSearch(next),
        page: undefined,
      }),
    });
  }

  const { filters, emptyMatch } = useMemo(() => {
    const built = buildRecordFrappeFilters(
      filterState,
      { priceField: "deal_value", ownerField: "deal_owner", supportsActivities: true },
      activityCountsQuery.data,
    );
    const list: api.FrappeFilterTuple[] = [...built.filters];
    if (statusFilter) {
      list.push(["status", "=", statusFilter]);
    }
    return { filters: list, emptyMatch: built.emptyMatch };
  }, [filterState, activityCountsQuery.data, statusFilter]);

  const activeChips = useMemo(() => {
    const list: Array<{ id: string; label: string; value: string; onRemove: () => void }> = [];
    if (searchText.trim()) {
      list.push({
        id: "search",
        label: "Search",
        value: searchText.trim(),
        onRemove: () => {
          setSearchText("");
          void navigate({ search: (prev) => ({ ...prev, q: undefined, page: undefined }) });
        },
      });
    }
    if (statusFilter) {
      list.push({
        id: "status",
        label: "Status",
        value: statusFilter,
        onRemove: () => setStatusFilter(""),
      });
    }
    list.push(
      ...buildRecordFilterChips(filterState, {
        onUpdate: handleAdvancedFilterChange,
        users: usersQuery.data,
        capabilities: { salesRep: true, activities: true },
      }),
    );
    return list;
  }, [searchText, statusFilter, filterState, usersQuery.data, navigate]);

  const page = search.page ?? 1;
  const q = search.q ?? "";
  const waitingForActivityCounts = activityFilterActive && activityCountsQuery.isPending;

  // Kanban and Grid views load more items to populate columns properly
  const fetchLimit = activeView === "table" ? pageSize : KANBAN_PAGE_SIZE;
  const fetchStart = activeView === "table" ? (page - 1) * pageSize : 0;

  const listQuery = useQuery({
    ...dealListOptions({
      search: q,
      filters,
      limit: fetchLimit,
      start: fetchStart,
      orderBy: sort ? `${sort.field} ${sort.direction}` : undefined,
    }),
    enabled: Boolean(meta) && !emptyMatch && !waitingForActivityCounts,
  });

  const countQuery = useQuery({
    ...dealCountOptions(q, filters),
    enabled: Boolean(meta) && !emptyMatch && !waitingForActivityCounts,
  });

  const visibleRows = emptyMatch ? [] : (listQuery.data ?? []);

  const pipelineSummary = useMemo(() => {
    const stageByName = new Map(stages.map((s) => [s.name, s]));
    let openCount = 0;
    let wonCount = 0;
    let lostCount = 0;
    let openValue = 0;
    let wonValue = 0;
    let weightedValue = 0;

    for (const row of visibleRows) {
      const status = String(row["status"] ?? "").trim();
      const stage = stageByName.get(status);
      const value = Number(row["deal_value"]) || 0;
      const probability = Number(row["probability"] ?? stage?.probability ?? 0) || 0;
      const type = (stage?.type || "").toLowerCase();
      const isWon = type === "won" || status.toLowerCase() === "won";
      const isLost = type === "lost" || status.toLowerCase() === "lost";

      if (isWon) {
        wonCount += 1;
        wonValue += value;
      } else if (isLost) {
        lostCount += 1;
      } else {
        openCount += 1;
        openValue += value;
        weightedValue += value * (probability / 100);
      }
    }

    return { openCount, wonCount, lostCount, openValue, wonValue, weightedValue, total: visibleRows.length };
  }, [visibleRows, stages]);
  const total = emptyMatch ? 0 : (countQuery.data ?? 0);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstRow = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const lastRow = Math.min(page * pageSize, total);

  const error = metaQuery.error ?? listQuery.error;
  const loading =
    metaQuery.isPending ||
    waitingForActivityCounts ||
    (!emptyMatch && listQuery.isPending && Boolean(meta));

  function submitSearch(event: React.FormEvent) {
    event.preventDefault();
    void navigate({
      search: (prev) => ({ ...prev, q: searchText.trim() || undefined, page: undefined }),
    });
  }

  // Search while typing; pressing Enter still works (submitSearch above).
  const debouncedSearchText = useDebouncedValue(searchText, 350);
  useEffect(() => {
    const next = debouncedSearchText.trim();
    if (next === (search.q ?? "")) return;
    void navigate({
      search: (prev) => ({ ...prev, q: next || undefined, page: undefined }),
    });
  }, [debouncedSearchText, search.q, navigate]);

  const handleEditDeal = (deal: Record<string, unknown>) => {
    setEditingDeal(deal);
    setModalInitialDoc(null);
    setCreateOpen(true);
  };

  const handleAddInStage = (stageName: string) => {
    setEditingDeal(null);
    setModalInitialDoc({ status: stageName });
    setCreateOpen(true);
  };

  const handleOpenCreateModal = () => {
    setEditingDeal(null);
    setModalInitialDoc(null);
    setCreateOpen(true);
  };

  const viewOptions = [
    { mode: "kanban" as const, label: "Kanban Pipeline", icon: Columns3 },
    { mode: "table" as const, label: "Table View", icon: LayoutList },
    { mode: "grid" as const, label: "Cards View", icon: LayoutGrid },
  ] as const;

  const currentViewObj = viewOptions.find((v) => v.mode === activeView) ?? viewOptions[0];
  const CurrentIcon = currentViewObj.icon;

  return (
    <Page>
      <PageHeader
        title="Deals"
        badge={
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {total}
          </span>
        }
        actions={
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden sm:flex items-center rounded-md border border-border/70 bg-muted/30 p-0.5">
              {viewOptions.map((opt) => {
                const Icon = opt.icon;
                const active = activeView === opt.mode;
                return (
                  <Button
                    key={opt.mode}
                    variant="ghost"
                    size="sm"
                    onClick={() => handleViewChange(opt.mode)}
                    className={cn(
                      "h-7 px-2.5 text-xs gap-1.5 rounded-sm",
                      active ? "bg-background shadow-xs text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                    aria-pressed={active}
                  >
                    <Icon className="size-3.5" />
                    <span>{opt.mode === "kanban" ? "Kanban" : opt.mode === "table" ? "Table" : "Cards"}</span>
                  </Button>
                );
              })}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="sm:hidden h-9 w-9" aria-label="Change view">
                  <CurrentIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40 text-xs">
                {viewOptions.map((opt) => {
                  const Icon = opt.icon;
                  const isSelected = activeView === opt.mode;
                  return (
                    <DropdownMenuItem
                      key={opt.mode}
                      onClick={() => handleViewChange(opt.mode)}
                      className="flex items-center justify-between cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <Icon className="size-4 text-muted-foreground" />
                        <span>{opt.label}</span>
                      </div>
                      {isSelected && <Check className="size-3.5 text-primary" />}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              size="sm"
              onClick={handleOpenCreateModal}
              disabled={!meta}
              aria-label="Create new deal"
              className="h-9 sm:h-8 px-3 sm:px-3.5 gap-1.5 text-xs font-semibold"
            >
              <Plus className="size-3.5" />
              <span>New</span>
            </Button>
          </div>
        }
        filters={
          <div className="flex flex-col gap-2 w-full sm:flex-row sm:items-center">
            <form onSubmit={submitSearch} className="relative w-full sm:flex-1 sm:min-w-0 sm:max-w-[260px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search deals"
                aria-label="Search deals"
                className="h-9 sm:h-8 pl-8 pr-3 text-sm sm:text-xs bg-background/70 border-border/70 w-full"
              />
            </form>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Select
                value={statusFilter}
                onValueChange={(val) => setStatusFilter(val === "all" ? "" : val)}
              >
                <SelectTrigger aria-label="Filter by status" className="h-9 sm:h-8 text-xs px-2.5 bg-background/70 border-border/70 flex-1 min-w-0 sm:w-[140px] sm:flex-none">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All statuses</SelectItem>
                {stages.map((s) => (
                  <SelectItem key={s.name} value={s.name} className="text-xs">
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <AdvancedFiltersPopover
              value={filterState}
              onChange={handleAdvancedFilterChange}
              capabilities={{ salesRep: true, activities: true }}
              users={usersQuery.data ?? []}
              activityCountsLoading={activityCountsQuery.isPending}
              onOpenChange={setFilterPopoverOpen}
            />

            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                void metaQuery.refetch();
                void listQuery.refetch();
                void countQuery.refetch();
                if (activityFilterActive) void activityCountsQuery.refetch();
              }}
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0 text-muted-foreground"
              title="Refresh"
              aria-label="Refresh deals"
            >
              <RefreshCw className="size-4 sm:size-3.5" />
            </Button>
            </div>

            {activeView === "table" && meta && (
              <ColumnChooser
                meta={meta}
                selected={columns}
                onChange={(next) => {
                  setSavedColumns(next);
                  saveColumns(next);
                }}
              />
            )}
          </div>
        }
      />

      {/* Active Filter Chips Bar */}
      {activeChips.length > 0 && (
        <FilterChipsBar
          chips={activeChips}
          onClearAll={() => {
            setSearchText("");
            setStatusFilter("");
            void navigate({
              search: (prev) => ({
                ...prev,
                ...serializeRecordFilterSearch(clearRecordFilterState()),
                q: undefined,
                page: undefined,
              }),
            });
          }}
        />
      )}

      {/* Main Content Area */}
      <div
        className={cn(
          "flex-1 min-h-0 flex flex-col",
          activeView === "kanban" ? "overflow-auto sm:overflow-hidden p-3 sm:p-6" : "overflow-auto p-3 sm:p-6",
        )}
      >
        {error ? (
          <Alert variant="destructive" className="mb-6">
            <TriangleAlert className="size-4" />
            <AlertTitle>Could not load deals</AlertTitle>
            <AlertDescription className="flex items-center justify-between">
              <span>{errorMessage(error)}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void metaQuery.refetch();
                  void listQuery.refetch();
                  void countQuery.refetch();
                }}
                className="gap-1 text-xs"
              >
                <RefreshCw className="size-3" />
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}

        {meta && !error ? (
          <div className="mb-3 sm:mb-4 -mx-3 px-3 sm:mx-0 sm:px-0 shrink-0">
            <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-3 xl:grid-cols-6 sm:overflow-visible sm:pb-0">
              {[
                { label: "Open deals", value: String(pipelineSummary.openCount), tone: "" },
                { label: "Pipeline value", value: formatCurrency(pipelineSummary.openValue, "PKR"), tone: "", title: formatCurrency(pipelineSummary.openValue, "PKR") },
                { label: "Weighted", value: formatCurrency(pipelineSummary.weightedValue, "PKR"), tone: "", title: formatCurrency(pipelineSummary.weightedValue, "PKR") },
                { label: "Won deals", value: String(pipelineSummary.wonCount), tone: "text-emerald-600 dark:text-emerald-400" },
                { label: "Won value", value: formatCurrency(pipelineSummary.wonValue, "PKR"), tone: "text-emerald-600 dark:text-emerald-400", title: formatCurrency(pipelineSummary.wonValue, "PKR") },
                { label: "Lost", value: String(pipelineSummary.lostCount), tone: "text-muted-foreground" },
              ].map((item) => (
                <div key={item.label} className="min-w-[128px] sm:min-w-0 rounded-xl border border-border/70 bg-card px-3 py-2 sm:py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted-foreground whitespace-nowrap">{item.label}</p>
                  <p className={cn("mt-1 text-base sm:text-lg font-semibold tabular-nums truncate text-foreground", item.tone)} title={item.title ?? item.value}>
                    {item.value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* View Switcher Output */}
        {meta ? (
          activeView === "kanban" ? (
            <DealKanban
              meta={meta}
              rows={visibleRows}
              stages={stages}
              loading={loading}
              groupBy={activeGroupBy}
              onGroupByChange={handleGroupByChange}
              onRowClick={(name) => {
                void navigate({ to: "/deals/$dealId", params: { dealId: name } });
              }}
              onEdit={handleEditDeal}
              onCreateQuotation={handleCreateQuotation}
              onDealWon={handleOpenSalesOrderForDeal}
              onAddInStage={handleAddInStage}
            />
          ) : activeView === "grid" ? (
            <DealGrid
              meta={meta}
              rows={visibleRows}
              stages={stages}
              loading={loading}
              onRowClick={(name) => {
                void navigate({ to: "/deals/$dealId", params: { dealId: name } });
              }}
              onEdit={handleEditDeal}
              onDealWon={handleOpenSalesOrderForDeal}
              emptyAction={
                <Button size="sm" onClick={handleOpenCreateModal} className="gap-1.5">
                  <Plus className="size-4" />
                  Create Deal
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border bg-card shadow-sm">
                <DealTable
                  meta={meta}
                  rows={visibleRows}
                  columns={columns}
                  stages={stages}
                  sort={sort}
                  onSortChange={(nextSort) =>
                    void navigate({
                      search: (prev) => ({
                        ...prev,
                        sort: nextSort.field,
                        dir: nextSort.direction,
                      }),
                    })
                  }
                  onRowClick={(name) => {
                    void navigate({ to: "/deals/$dealId", params: { dealId: name } });
                  }}
                  onEdit={handleEditDeal}
                  onCreateQuotation={handleCreateQuotation}
                  onDealWon={handleOpenSalesOrderForDeal}
                  loading={loading}
                  emptyAction={
                    <Button size="sm" onClick={handleOpenCreateModal} className="gap-1.5">
                      <Plus className="size-4" />
                      Create Deal
                    </Button>
                  }
                />
              </div>

              {/* Pagination for Table view */}
              {total > 0 && (
                <div className="flex flex-col gap-3 text-xs text-muted-foreground px-1 sm:px-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-lg border border-border">
                    {[20, 50, 100].map((size) => (
                      <button
                        key={size}
                        type="button"
                        className={cn(
                          "px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer",
                          pageSize === size
                            ? "bg-background text-foreground shadow-sm font-semibold"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => setPageSize(size)}
                      >
                        {size}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-medium">
                      {total === 0 ? "0 of 0" : `${firstRow} - ${lastRow} of ${total}`}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-foreground"
                        disabled={page <= 1}
                        onClick={() =>
                          void navigate({
                            search: (prev) => ({ ...prev, page: Math.max(1, page - 1) }),
                          })
                        }
                      >
                        <ChevronLeft className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7 text-muted-foreground hover:text-foreground"
                        disabled={page >= pageCount}
                        onClick={() =>
                          void navigate({
                            search: (prev) => ({ ...prev, page: page + 1 }),
                          })
                        }
                      >
                        <ChevronRight className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        ) : (
          <LoadingState
            title="Loading Deals..."
            description="Fetching sales deals and pipeline data..."
          />
        )}
      </div>

      {/* Create / Edit Deal Modal */}
      {meta && (
        <DealFormModal
          open={createOpen}
          onOpenChange={setCreateOpen}
          meta={meta}
          deal={editingDeal}
          initialValues={modalInitialDoc}
        />
      )}

      {/* Convert Deal to Quotation Modal */}
      <QuotationFormModal
        open={quotationModalOpen}
        onOpenChange={setQuotationModalOpen}
        initialValues={quotationInitialValues}
      />

      {/* Convert / Create Sales Order for Won Deal */}
      <SalesOrderFormModal
        open={salesOrderModalOpen}
        onOpenChange={setSalesOrderModalOpen}
        order={null}
        initialValues={salesOrderInitialValues}
      />
    </Page>
  );
}
