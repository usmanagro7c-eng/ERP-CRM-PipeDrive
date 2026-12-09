import { useCallback, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Building2,
  Calendar,
  CheckCircle2,
  CreditCard,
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
import { PaymentEntryFormModal } from "@/components/erp/payment-entry-form-modal";
import { ErpEmptyState, ErpLoadingState, ErpStatusBadge } from "@/components/erp/erp-list-helpers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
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
  paymentEntriesListOptions,
  useCancelPaymentEntry,
  useDeletePaymentEntry,
  useSubmitPaymentEntry,
} from "@/hooks/use-erp-modules";
import { companiesListOptions } from "@/hooks/use-sales-orders";
import type { PaymentEntryRecord } from "@/lib/erp-modules-api";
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

interface PaymentEntrySearch extends RecordFilterState {
  q?: string | undefined;
  status?: string | undefined;
  paymentType?: string | undefined;
  company?: string | undefined;
}

export const Route = createFileRoute("/_app/payment-entries")({
  head: () => ({ meta: [{ title: "Payment Entries · AgroCRM" }] }),
  validateSearch: (search: Record<string, unknown>): PaymentEntrySearch => {
    const s: PaymentEntrySearch = { ...parseRecordFilterSearch(search) };
    if (typeof search["q"] === "string" && search["q"].trim()) {
      s.q = search["q"].trim();
    }
    if (typeof search["status"] === "string" && search["status"].trim()) {
      s.status = search["status"].trim();
    }
    if (typeof search["paymentType"] === "string" && search["paymentType"].trim()) {
      s.paymentType = search["paymentType"].trim();
    }
    if (typeof search["company"] === "string" && search["company"].trim()) {
      s.company = search["company"].trim();
    }
    return s;
  },
  component: PaymentEntriesPage,
});

function PaymentEntriesPage() {
  const navigate = Route.useNavigate();
  const search = Route.useSearch();
  const q = search.q ?? "";
  const statusFilter = search.status ?? "all";
  const paymentTypeFilter = search.paymentType ?? "all";
  const companyFilter = search.company ?? "all";

  const [searchInput, setSearchInput] = useState(q);
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentEntryRecord | null>(null);
  const [summaryEntry, setSummaryEntry] = useState<PaymentEntryRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PaymentEntryRecord | null>(null);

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
    const built = buildRecordFrappeFilters(filterState, { priceField: "paid_amount" });
    const list: FrappeFilterTuple[] = [...built.filters];
    if (companyFilter !== "all") {
      list.push(["company", "=", companyFilter]);
    }
    if (statusFilter !== "all") {
      const isDocStatus = ["Draft", "Submitted", "Cancelled"].includes(statusFilter);
      if (isDocStatus) {
        const docstatus = statusFilter === "Draft" ? 0 : statusFilter === "Submitted" ? 1 : 2;
        list.push(["docstatus", "=", docstatus]);
      } else {
        list.push(["status", "=", statusFilter]);
      }
    }
    if (paymentTypeFilter !== "all") {
      list.push(["payment_type", "=", paymentTypeFilter]);
    }
    return list;
  }, [filterState, companyFilter, statusFilter, paymentTypeFilter]);

  const { data: companies = [] } = useQuery(companiesListOptions());

  const {
    data: rows = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery(paymentEntriesListOptions(debouncedSearch, filters));
  const submitMutation = useSubmitPaymentEntry();
  const cancelMutation = useCancelPaymentEntry();
  const deleteMutation = useDeletePaymentEntry();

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
    if (paymentTypeFilter !== "all") {
      chips.push({
        id: "paymentType",
        label: "Type",
        value: paymentTypeFilter,
        onRemove: () => void navigate({ search: (prev) => ({ ...prev, paymentType: undefined }) }),
      });
    }
    if (companyFilter !== "all") {
      chips.push({
        id: "company",
        label: "Company",
        value: companyFilter,
        onRemove: () => void navigate({ search: (prev) => ({ ...prev, company: undefined }) }),
      });
    }
    chips.push(
      ...buildRecordFilterChips(filterState, {
        onUpdate: handleAdvancedFilterChange,
        capabilities: { salesRep: false, activities: false, price: true },
      }),
    );
    return chips;
  }, [
    q,
    statusFilter,
    paymentTypeFilter,
    companyFilter,
    filterState,
    navigate,
    handleAdvancedFilterChange,
  ]);

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  function handlePaymentEntrySaved(entry: PaymentEntryRecord) {
    setModalOpen(false);
    setSummaryEntry(entry);
  }

  function handleSummarySubmit() {
    if (!summaryEntry || submitMutation.isPending || summaryEntry.docstatus !== 0) return;
    void submitMutation
      .mutateAsync(summaryEntry.name)
      .then(() => {
        setSummaryEntry((current) =>
          current ? { ...current, docstatus: 1, status: "Submitted" } : current,
        );
      })
      .catch(() => undefined);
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
        title="Payment Entries"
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
                aria-label="Search payment entries"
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

            <Select
              value={paymentTypeFilter}
              onValueChange={(val) =>
                void navigate({
                  search: (prev) => ({ ...prev, paymentType: val === "all" ? undefined : val }),
                })
              }
            >
              <SelectTrigger
                aria-label="Filter by payment type"
                className="h-9 sm:h-8 text-xs px-2.5 bg-background/70 border-border/70 min-w-0 flex-1 sm:flex-none sm:w-[140px]"
              >
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">
                  All types
                </SelectItem>
                <SelectItem value="Receive" className="text-xs">
                  Receive
                </SelectItem>
                <SelectItem value="Pay" className="text-xs">
                  Pay
                </SelectItem>
                <SelectItem value="Internal Transfer" className="text-xs">
                  Internal Transfer
                </SelectItem>
              </SelectContent>
            </Select>

            {companies.length > 1 && (
              <Select
                value={companyFilter}
                onValueChange={(val) =>
                  void navigate({
                    search: (prev) => ({ ...prev, company: val === "all" ? undefined : val }),
                  })
                }
              >
                <SelectTrigger
                  aria-label="Filter by company"
                  className="h-9 sm:h-8 text-xs px-2.5 bg-background/70 border-border/70 min-w-0 flex-1 sm:flex-none sm:w-[180px]"
                >
                  <SelectValue placeholder="Company" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">
                    All companies
                  </SelectItem>
                  {companies.map((company) => (
                    <SelectItem key={company.name} value={company.name} className="text-xs">
                      {company.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <AdvancedFiltersPopover
              value={filterState}
              onChange={handleAdvancedFilterChange}
              capabilities={{ salesRep: false, activities: false, price: true }}
            />

            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 sm:h-8 sm:w-8 shrink-0 text-muted-foreground cursor-pointer"
              disabled={isFetching}
              onClick={() => void refetch()}
              aria-label="Refresh payment entries"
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
                paymentType: undefined,
                company: undefined,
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
              : "Could not load Payment Entries from ERPNext."}
          </div>
        ) : isLoading ? (
          <ErpLoadingState />
        ) : rows.length === 0 ? (
          <ErpEmptyState
            icon={CreditCard}
            title="No payment entries found"
            description="Record customer receipts and supplier payments, allocate invoices, and attach bank slips."
            ctaLabel="Create Payment Entry"
            onCreate={openCreate}
          />
        ) : (
          <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="min-w-[850px]">
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="w-[200px] min-w-[190px] text-xs font-semibold">
                      Payment ID
                    </TableHead>
                    <TableHead className="w-[100px] text-xs font-semibold whitespace-nowrap">
                      Type
                    </TableHead>
                    <TableHead className="text-xs font-semibold min-w-[180px]">Party</TableHead>
                    <TableHead className="hidden md:table-cell w-[130px] text-xs font-semibold whitespace-nowrap">
                      Mode
                    </TableHead>
                    <TableHead className="w-[110px] text-xs font-semibold whitespace-nowrap">
                      Status
                    </TableHead>
                    <TableHead className="w-[140px] min-w-[130px] text-xs font-semibold whitespace-nowrap">
                      Amount
                    </TableHead>
                    <TableHead className="hidden sm:table-cell w-[130px] text-xs font-semibold whitespace-nowrap">
                      Posting Date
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
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                        {r.payment_type}
                      </TableCell>
                      <TableCell className="text-xs">
                        <div className="flex items-center gap-1.5 font-medium">
                          <Building2 className="size-3.5 text-muted-foreground shrink-0" />
                          <span className="truncate max-w-[200px]">
                            {r.party_name || r.party || "—"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell text-xs text-muted-foreground whitespace-nowrap">
                        {r.mode_of_payment || "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <ErpStatusBadge status={r.status} docstatus={r.docstatus} />
                      </TableCell>
                      <TableCell className="font-semibold text-xs whitespace-nowrap">
                        PKR {Number(r.paid_amount || 0).toLocaleString()}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell text-xs text-muted-foreground whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Calendar className="size-3 text-muted-foreground" />
                          <span>{r.posting_date}</span>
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
                                <span>Submit Payment</span>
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

      <PaymentEntryFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        onSaved={handlePaymentEntrySaved}
        paymentEntry={editing}
      />

      <Dialog
        open={summaryEntry !== null}
        onOpenChange={(open) => {
          if (!open) setSummaryEntry(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <div className="space-y-1">
            <DialogTitle>Payment Entry saved</DialogTitle>
            <p className="text-sm text-muted-foreground">Review the details before submitting.</p>
          </div>
          {summaryEntry && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-md border p-3 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Payment Entry</dt>
                <dd className="truncate font-medium">{summaryEntry.name}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Status</dt>
                <dd className="font-medium">
                  {summaryEntry.workflow_state || summaryEntry.status || "Draft"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Company</dt>
                <dd className="truncate font-medium">{summaryEntry.company}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Customer</dt>
                <dd className="truncate font-medium">
                  {summaryEntry.party_name || summaryEntry.party || "—"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Amount</dt>
                <dd className="font-medium tabular-nums">
                  {Number(summaryEntry.paid_amount || 0).toLocaleString()}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Mode of Payment</dt>
                <dd className="truncate font-medium">{summaryEntry.mode_of_payment || "—"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Reference No.</dt>
                <dd className="truncate font-medium">{summaryEntry.reference_no || "—"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Posting Date</dt>
                <dd className="font-medium">{summaryEntry.posting_date || "—"}</dd>
              </div>
            </dl>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={!summaryEntry}
              onClick={() => {
                if (!summaryEntry) return;
                setEditing(summaryEntry);
                setSummaryEntry(null);
                setModalOpen(true);
              }}
            >
              Edit
            </Button>
            {summaryEntry?.docstatus === 0 && (
              <Button onClick={handleSummarySubmit} disabled={submitMutation.isPending}>
                {submitMutation.isPending ? "Submitting..." : "Submit"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(o) => {
          if (!o && !deleteMutation.isPending) setDeleteTarget(null);
        }}
        title={`Delete Payment Entry ${deleteTarget?.name || ""}?`}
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
