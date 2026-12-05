import { useCallback, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Edit,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";

import { Page, PageHeader } from "@/components/page-header";
import { AdvancedFiltersPopover } from "@/components/ui/advanced-filters-popover";
import { FilterChipsBar } from "@/components/ui/filter-chips-bar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CustomerInquiryFormModal } from "@/components/erp/customer-inquiry-form-modal";
import { ErpEmptyState, ErpLoadingState, ErpStatusBadge } from "@/components/erp/erp-list-helpers";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  customerInquiriesListOptions,
  useCancelCustomerInquiry,
  useDeleteCustomerInquiry,
  useSubmitCustomerInquiry,
} from "@/hooks/use-erp-modules";
import type { CustomerInquiryRecord } from "@/lib/erp-modules-api";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { FrappeFilterTuple } from "@/lib/api";
import {
  buildRecordFilterChips,
  buildRecordFrappeFilters,
  clearRecordFilterState,
  parseRecordFilterSearch,
  type RecordFilterState,
  serializeRecordFilterSearch,
} from "@/lib/record-filters";
import { cn } from "@/lib/utils";

interface CustomerInquirySearch extends RecordFilterState {
  q?: string | undefined;
  status?: string | undefined;
}

export const Route = createFileRoute("/_app/customer-inquiries")({
  head: () => ({ meta: [{ title: "Customer Inquiries · AgroCRM" }] }),
  validateSearch: (search: Record<string, unknown>): CustomerInquirySearch => {
    const s: CustomerInquirySearch = { ...parseRecordFilterSearch(search) };
    if (typeof search["q"] === "string" && search["q"].trim()) {
      s.q = search["q"].trim();
    }
    if (typeof search["status"] === "string" && search["status"].trim()) {
      s.status = search["status"].trim();
    }
    return s;
  },
  component: CustomerInquiriesPage,
});

function CustomerInquiriesPage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const q = search.q ?? "";
  const statusFilter = search.status ?? "all";

  const [searchInput, setSearchInput] = useState(q);
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CustomerInquiryRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CustomerInquiryRecord | null>(null);

  const filterState: RecordFilterState = useMemo(
    () => ({
      yearMode: search.yearMode,
      fromYear: search.fromYear,
      toYear: search.toYear,
      minPrice: search.minPrice,
      maxPrice: search.maxPrice,
      agingPreset: search.agingPreset,
      minAge: search.minAge,
      maxAge: search.maxAge,
    }),
    [
      search.yearMode,
      search.fromYear,
      search.toYear,
      search.minPrice,
      search.maxPrice,
      search.agingPreset,
      search.minAge,
      search.maxAge,
    ],
  );

  const filters: FrappeFilterTuple[] = useMemo(() => {
    const built = buildRecordFrappeFilters(filterState, { priceField: "grand_total" });
    const list: FrappeFilterTuple[] = [...built.filters];
    if (statusFilter !== "all") {
      const isDocStatus = ["Draft", "Submitted", "Cancelled"].includes(statusFilter);
      if (isDocStatus) {
        const docstatus = statusFilter === "Draft" ? 0 : statusFilter === "Submitted" ? 1 : 2;
        list.push(["docstatus", "=", docstatus]);
      } else {
        list.push(["status", "=", statusFilter]);
      }
    }
    return list;
  }, [filterState, statusFilter]);

  const {
    data: rows = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery(customerInquiriesListOptions(debouncedSearch, filters));
  const submitMutation = useSubmitCustomerInquiry();
  const cancelMutation = useCancelCustomerInquiry();
  const deleteMutation = useDeleteCustomerInquiry();

  const handleAdvancedFilterChange = useCallback(
    (next: RecordFilterState) => {
      void navigate({
        search: (prev) => ({
          ...prev,
          ...serializeRecordFilterSearch(next),
        }),
      });
    },
    [navigate],
  );

  const activeChips = useMemo(() => {
    const chips = [];
    if (q) {
      chips.push({
        id: "search",
        label: "Search",
        value: q,
        onRemove: () => {
          setSearchInput("");
          void navigate({ search: (prev) => ({ ...prev, q: undefined }) });
        },
      });
    }
    if (statusFilter !== "all") {
      chips.push({
        id: "status",
        label: "Status",
        value: statusFilter,
        onRemove: () => void navigate({ search: (prev) => ({ ...prev, status: undefined }) }),
      });
    }
    chips.push(
      ...buildRecordFilterChips(filterState, {
        onUpdate: handleAdvancedFilterChange,
        capabilities: { salesRep: false, activities: false, price: false },
      }),
    );
    return chips;
  }, [q, statusFilter, filterState, navigate, handleAdvancedFilterChange]);

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    void navigate({
      search: (prev) => ({ ...prev, q: searchInput.trim() || undefined }),
    });
  }

  return (
    <Page>
      <PageHeader
        title="Customer Inquiries"
        badge={
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {rows.length}
          </span>
        }
        actions={
          <Button
            size="sm"
            onClick={openCreate}
            className="h-9 sm:h-8 px-3 sm:px-3.5 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="size-3.5" />
            <span>New</span>
          </Button>
        }
        filters={
          <div className="flex flex-wrap items-center gap-2 w-full">
            <form
              onSubmit={handleSearchSubmit}
              className="relative w-full basis-full sm:basis-auto sm:flex-1 sm:min-w-[160px] sm:max-w-[260px]"
            >
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search"
                aria-label="Search customer inquiries"
                className="h-9 sm:h-8 pl-8 pr-3 text-sm sm:text-xs bg-background/70 border-border/70 w-full"
              />
            </form>

            <Select
              value={statusFilter}
              onValueChange={(val) =>
                void navigate({
                  search: (prev) => ({ ...prev, status: val === "all" ? undefined : val }),
                })
              }
            >
              <SelectTrigger
                aria-label="Filter by status"
                className="h-9 sm:h-8 text-xs px-2.5 bg-background/70 border-border/70 min-w-0 flex-1 sm:flex-none sm:w-[150px]"
              >
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">
                  All statuses
                </SelectItem>
                <SelectItem value="Draft" className="text-xs">
                  Draft
                </SelectItem>
                <SelectItem value="Submitted" className="text-xs">
                  Submitted
                </SelectItem>
                <SelectItem value="Cancelled" className="text-xs">
                  Cancelled
                </SelectItem>
              </SelectContent>
            </Select>

            <AdvancedFiltersPopover
              value={filterState}
              onChange={handleAdvancedFilterChange}
              capabilities={{ salesRep: false, activities: false, price: false }}
            />

            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0 text-muted-foreground cursor-pointer"
              disabled={isFetching}
              onClick={() => void refetch()}
              aria-label="Refresh customer inquiries"
            >
              <RefreshCw className={cn("size-3.5", isFetching && "animate-spin")} />
            </Button>
          </div>
        }
      />

      {activeChips.length > 0 && (
        <FilterChipsBar
          chips={activeChips}
          onClearAll={() => {
            setSearchInput("");
            void navigate({
              search: (prev) => ({
                ...prev,
                ...serializeRecordFilterSearch(clearRecordFilterState()),
                q: undefined,
                status: undefined,
              }),
            });
          }}
        />
      )}

      <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-6">
        {isError ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
            {error instanceof Error
              ? error.message
              : "Could not load Customer Inquiries from ERPNext."}
          </div>
        ) : isLoading ? (
          <ErpLoadingState />
        ) : rows.length === 0 ? (
          <ErpEmptyState
            icon={ClipboardList}
            title="No customer inquiries found"
            description="Capture customer product inquiries with brand, quantity, UOM, and incoterm requirements."
            ctaLabel="Create Customer Inquiry"
            onCreate={openCreate}
          />
        ) : (
          <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="min-w-[780px]">
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="w-[200px] min-w-[180px] text-xs font-semibold">
                      Inquiry ID
                    </TableHead>
                    <TableHead className="text-xs font-semibold min-w-[180px]">Customer</TableHead>
                    <TableHead className="w-[120px] text-xs font-semibold whitespace-nowrap">
                      Status
                    </TableHead>
                    <TableHead className="hidden md:table-cell w-[130px] text-xs font-semibold whitespace-nowrap">
                      Required Date
                    </TableHead>
                    <TableHead className="hidden sm:table-cell w-[130px] text-xs font-semibold whitespace-nowrap">
                      Inquiry Date
                    </TableHead>
                    <TableHead className="w-[70px] text-right text-xs font-semibold">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow
                      key={r.name}
                      className="hover:bg-muted/40 transition-colors cursor-pointer"
                      onClick={() => {
                        setEditing(r);
                        setModalOpen(true);
                      }}
                    >
                      <TableCell className="font-mono text-xs font-semibold text-primary hover:underline whitespace-nowrap">
                        {r.name}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1.5 font-medium">
                          <Building2 className="size-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate max-w-[200px]">
                            {r.customer_name || r.customer}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <ErpStatusBadge status={r.status ?? undefined} docstatus={r.docstatus} />
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-muted-foreground whitespace-nowrap">
                        {r.required_date || "—"}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell text-xs text-muted-foreground whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Calendar className="size-3 text-muted-foreground" />
                          <span>{r.inquiry_date}</span>
                        </div>
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()} className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
                            >
                              <MoreVertical className="size-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44 text-xs">
                            <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                              Actions ({r.name})
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="cursor-pointer gap-2"
                              onClick={() => {
                                setEditing(r);
                                setModalOpen(true);
                              }}
                            >
                              <Edit className="size-3.5" />
                              <span>View / Edit Details</span>
                            </DropdownMenuItem>
                            {r.docstatus === 0 && (
                              <DropdownMenuItem
                                className="cursor-pointer gap-2 text-emerald-700 dark:text-emerald-400 font-medium"
                                onClick={() => void submitMutation.mutateAsync(r.name)}
                              >
                                <CheckCircle2 className="size-3.5 text-emerald-700 dark:text-emerald-400" />
                                <span>Submit Inquiry</span>
                              </DropdownMenuItem>
                            )}
                            {r.docstatus === 1 && (
                              <DropdownMenuItem
                                className="cursor-pointer gap-2 text-amber-700 dark:text-amber-400"
                                onClick={() => void cancelMutation.mutateAsync(r.name)}
                              >
                                <XCircle className="size-3.5" />
                                <span>Cancel</span>
                              </DropdownMenuItem>
                            )}
                            {r.docstatus === 0 && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className="cursor-pointer gap-2 text-destructive focus:text-destructive"
                                  onClick={() => setDeleteTarget(r)}
                                >
                                  <Trash2 className="size-3.5" />
                                  <span>Delete</span>
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </div>

      <CustomerInquiryFormModal open={modalOpen} onOpenChange={setModalOpen} inquiry={editing} />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o && !deleteMutation.isPending) setDeleteTarget(null);
        }}
        title={`Delete Customer Inquiry ${deleteTarget?.name || ""}?`}
        description="This action cannot be undone."
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          void deleteMutation.mutateAsync(deleteTarget.name).then(() => setDeleteTarget(null));
        }}
      />
    </Page>
  );
}
