import { useMemo, useState } from "react";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PaymentEntryFormModal } from "@/components/erp/payment-entry-form-modal";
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
  paymentEntriesListOptions,
  useCancelPaymentEntry,
  useDeletePaymentEntry,
  useSubmitPaymentEntry,
} from "@/hooks/use-erp-modules";
import type { PaymentEntryRecord } from "@/lib/erp-modules-api";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/payment-entries")({
  head: () => ({ meta: [{ title: "Payment Entries · AgroCRM" }] }),
  component: PaymentEntriesPage,
});

function PaymentEntriesPage() {
  const [searchInput, setSearchInput] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PaymentEntryRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PaymentEntryRecord | null>(null);

  const {
    data: rows = [],
    isLoading,
    isFetching,
    isError,
    error,
    refetch,
  } = useQuery(paymentEntriesListOptions(debouncedSearch));
  const submitMutation = useSubmitPaymentEntry();
  const cancelMutation = useCancelPaymentEntry();
  const deleteMutation = useDeletePaymentEntry();

  const filteredRows = useMemo(() => {
    if (statusFilter === "all") return rows;
    return rows.filter((r) => {
      const label =
        r.status || (r.docstatus === 1 ? "Submitted" : r.docstatus === 2 ? "Cancelled" : "Draft");
      return label.toLowerCase() === statusFilter.toLowerCase();
    });
  }, [rows, statusFilter]);

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  return (
    <Page>
      <PageHeader
        title="Payment Entries"
        badge={
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            {filteredRows.length}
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
            <div className="relative flex-1 min-w-[160px] sm:max-w-[260px]">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search"
                aria-label="Search payment entries"
                className="h-9 sm:h-8 pl-8 pr-3 text-sm sm:text-xs bg-background/70 border-border/70 w-full"
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                aria-label="Filter by status"
                className="h-9 sm:h-8 text-xs px-2.5 bg-background/70 border-border/70 w-[126px] sm:w-[150px] shrink-0"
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

      <div className="flex-1 min-h-0 overflow-auto p-3 sm:p-6">
        {isError ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
            {error instanceof Error
              ? error.message
              : "Could not load Payment Entries from ERPNext."}
          </div>
        ) : isLoading ? (
          <ErpLoadingState />
        ) : filteredRows.length === 0 ? (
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
                  {filteredRows.map((r) => (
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

      <PaymentEntryFormModal open={modalOpen} onOpenChange={setModalOpen} paymentEntry={editing} />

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
