import { useState, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  MoreVertical,
  PhoneCall,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";

import { Page, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FilterChipsBar, type FilterChip } from "@/components/ui/filter-chips-bar";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/loading";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { errorMessage } from "@/hooks/use-activities";
import { callLogsListOptions, useDeleteCallLog, type CrmCallLog } from "@/hooks/use-call-logs";
import { CallFormModal } from "@/components/calls/call-form-modal";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/calls")({
  head: () => ({ meta: [{ title: "Call Logs · AgroCRM" }] }),
  component: CallLogsPage,
});

const CALL_TYPES = ["Outbound", "Inbound"];
const CALL_STATUSES = ["Connected", "Completed", "No Answer", "Missed", "Busy", "Failed"];

function formatRelativeTime(dateStr: unknown): string {
  if (!dateStr || typeof dateStr !== "string") return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return String(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHours = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays === 0) {
      if (diffHours === 0) {
        if (diffMin <= 1) return "just now";
        return `${diffMin}m ago`;
      }
      return `${diffHours}h ago`;
    }
    if (diffDays === 1) return "yesterday";
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 30) {
      const weeks = Math.floor(diffDays / 7);
      return `${weeks} ${weeks === 1 ? "week" : "weeks"} ago`;
    }
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  } catch {
    return String(dateStr);
  }
}

function formatDuration(sec?: number) {
  if (!sec) return "0s";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function normalizeCallStatus(status?: string): string {
  const raw = (status || "Connected").trim();
  const labels: Record<string, string> = {
    connected: "Connected",
    completed: "Completed",
    "no answer": "No answer",
    missed: "Missed",
    busy: "Busy",
    failed: "Failed",
  };
  return labels[raw.toLowerCase()] ?? raw;
}

function isOutboundCall(type?: string): boolean {
  return ["outbound", "outgoing"].includes(String(type ?? "").trim().toLowerCase());
}

function StatusBadge({ status }: { status?: string | undefined }) {
  const s = (status || "Connected").trim().toLowerCase();
  let color = "border-border/40 bg-muted text-muted-foreground";
  if (s === "connected" || s === "completed") {
    color =
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400";
  } else if (s === "no answer" || s === "missed") {
    color =
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-400";
  } else if (s === "busy" || s === "failed") {
    color =
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-400";
  }

  return (
    <span className={cn("inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium", color)}>
      {normalizeCallStatus(status)}
    </span>
  );
}

function CallLogsPage() {
  const [filterType, setFilterType] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [fromFilter, setFromFilter] = useState<string>("");
  const [toFilter, setToFilter] = useState<string>("");
  const [pageSize, setPageSize] = useState<number>(20);
  const [page, setPage] = useState(1);

  const { data: calls = [], isLoading, isFetching, error, refetch } = useQuery(callLogsListOptions());
  const deleteMutation = useDeleteCallLog();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCall, setEditingCall] = useState<CrmCallLog | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CrmCallLog | null>(null);

  // Filter call logs locally, normalising the two status/type vocabularies
  const filteredCalls = useMemo(() => {
    return calls.filter((c) => {
      if (filterType !== "all") {
        const type = isOutboundCall(c.type) ? "Outbound" : "Inbound";
        if (type !== filterType) return false;
      }
      if (filterStatus !== "all") {
        const status = normalizeCallStatus(c.status).toLowerCase();
        if (status !== filterStatus.toLowerCase()) return false;
      }
      if (
        fromFilter.trim() &&
        !(c.from || "").toLowerCase().includes(fromFilter.trim().toLowerCase())
      ) {
        return false;
      }
      if (toFilter.trim() && !(c.to || "").toLowerCase().includes(toFilter.trim().toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [calls, filterType, filterStatus, fromFilter, toFilter]);

  const pageCount = Math.max(1, Math.ceil(filteredCalls.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pagedCalls = filteredCalls.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const hasActiveFilters = Boolean(
    filterType !== "all" || filterStatus !== "all" || fromFilter.trim() || toFilter.trim(),
  );

  const activeChips: FilterChip[] = [];
  if (filterType !== "all") {
    activeChips.push({ id: "type", label: "Type", value: filterType, onRemove: () => { setFilterType("all"); setPage(1); } });
  }
  if (filterStatus !== "all") {
    activeChips.push({ id: "status", label: "Status", value: normalizeCallStatus(filterStatus), onRemove: () => { setFilterStatus("all"); setPage(1); } });
  }
  if (fromFilter.trim()) {
    activeChips.push({ id: "from", label: "From", value: fromFilter.trim(), onRemove: () => { setFromFilter(""); setPage(1); } });
  }
  if (toFilter.trim()) {
    activeChips.push({ id: "to", label: "To", value: toFilter.trim(), onRemove: () => { setToFilter(""); setPage(1); } });
  }

  function clearFilters() {
    setFilterType("all");
    setFilterStatus("all");
    setFromFilter("");
    setToFilter("");
    setPage(1);
  }

  function handleOpenCreate() {
    setEditingCall(null);
    setModalOpen(true);
  }

  function handleOpenEdit(call: CrmCallLog) {
    setEditingCall(call);
    setModalOpen(true);
  }

  return (
    <Page>
      <PageHeader
        title="Call Logs"
        badge={
          <span className="text-xs font-medium tabular-nums text-muted-foreground">{filteredCalls.length}</span>
        }
        actions={
          <Button size="sm" onClick={handleOpenCreate} className="h-9 gap-1.5 px-3 text-xs font-semibold sm:h-8 sm:px-3.5" aria-label="Create call log">
            <Plus className="size-3.5" />
            <span>New</span>
          </Button>
        }
        filters={
          <div className="flex w-full flex-col gap-2">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Select value={filterType} onValueChange={(value) => { setFilterType(value); setPage(1); }}>
              <SelectTrigger aria-label="Filter by type" className="h-9 sm:h-8 text-xs sm:w-[120px] bg-background/70 border-border/70">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All types</SelectItem>
                {CALL_TYPES.map((t) => <SelectItem key={t} value={t} className="text-xs">{t}</SelectItem>)}
              </SelectContent>
            </Select>

            <Select value={filterStatus} onValueChange={(value) => { setFilterStatus(value); setPage(1); }}>
              <SelectTrigger aria-label="Filter by status" className="h-9 sm:h-8 text-xs sm:w-[130px] bg-background/70 border-border/70">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All statuses</SelectItem>
                {CALL_STATUSES.map((s) => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
              </SelectContent>
            </Select>

            <Input value={fromFilter} onChange={(e) => { setFromFilter(e.target.value); setPage(1); }} placeholder="From number" className="h-9 sm:h-8 text-sm sm:text-xs sm:w-[150px] bg-background/70 border-border/70" />
            <Input value={toFilter} onChange={(e) => { setToFilter(e.target.value); setPage(1); }} placeholder="To number" className="h-9 sm:h-8 text-sm sm:text-xs sm:w-[150px] bg-background/70 border-border/70" />
          </div>

          <div className="flex items-center gap-1 ml-auto">
            {hasActiveFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 sm:h-8 px-2.5 text-xs text-muted-foreground" aria-label="Clear all call log filters">
                <X className="size-3.5 sm:mr-1" />
                <span className="hidden sm:inline">Clear</span>
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={() => void refetch()} className="size-9 sm:size-8 text-muted-foreground" title="Refresh" aria-label="Refresh call logs">
              <RefreshCw className="size-4 sm:size-3.5" />
            </Button>
          </div>
          </div>
        }
      />

      <FilterChipsBar chips={activeChips} onClearAll={clearFilters} />

      {/* Main Content Area */}
      <div className="flex min-h-0 flex-1 flex-col overflow-auto p-3 sm:p-6">
        {error ? (
          <Alert variant="destructive" className="mb-6">
            <TriangleAlert className="size-4" />
            <AlertTitle>Could not load call logs</AlertTitle>
            <AlertDescription className="flex items-center justify-between gap-2">
              <span>{errorMessage(error)}</span>
              <Button variant="outline" size="sm" onClick={() => void refetch()} className="gap-1 text-xs">
                <RefreshCw className="size-3" />
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {isLoading ? (
          <LoadingState title="Loading call logs..." description="Fetching call history and summaries..." />
        ) : filteredCalls.length === 0 ? (
          <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-16 text-center">
            <div className="mb-3 flex size-12 items-center justify-center rounded-2xl border border-border/60 bg-muted/60 text-muted-foreground">
              <PhoneCall className="size-5" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {calls.length === 0 ? "No call logs yet" : "No calls match these filters"}
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
              {calls.length === 0
                ? "Log calls manually or sync them from your telephony provider."
                : "Try a different type, status, or number to find the calls you need."}
            </p>
            {calls.length === 0 ? (
              <Button size="sm" onClick={handleOpenCreate} className="mt-4 h-9 gap-1.5 px-4 text-xs font-semibold sm:h-8">
                <Plus className="size-3.5" />
                <span>Create call log</span>
              </Button>
            ) : (
              <Button size="sm" variant="outline" onClick={clearFilters} className="mt-4 h-9 px-4 text-xs sm:h-8">
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <div className="w-full">
            <Table className="min-w-[640px] md:min-w-[750px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent border-b border-border/70 text-muted-foreground text-xs">
                  <TableHead className="w-[12%]">ID</TableHead>
                  <TableHead className="w-[12%]">Type</TableHead>
                  <TableHead className="w-[14%]">Status</TableHead>
                  <TableHead className="w-[12%]">Duration</TableHead>
                  <TableHead className="hidden md:table-cell w-[18%]">From</TableHead>
                  <TableHead className="w-[18%]">To</TableHead>
                  <TableHead className="hidden md:table-cell w-[14%] text-right pr-4">
                    Last Modified
                  </TableHead>
                  <TableHead className="w-[40px] text-right pr-2" />
                </TableRow>
              </TableHeader>

              <TableBody>
                {pagedCalls.map((c) => {
                  const isOutbound = isOutboundCall(c.type);
                  return (
                    <TableRow
                      key={c.name}
                      onClick={() => handleOpenEdit(c)}
                      onKeyDown={(event) => {
                        if (event.target !== event.currentTarget) return;
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          handleOpenEdit(c);
                        }
                      }}
                      tabIndex={0}
                      aria-label={`Edit call log ${c.name}`}
                      className="group h-10 cursor-pointer border-b border-border/50 outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {/* ID */}
                      <TableCell className="text-xs font-mono font-medium text-foreground py-2 truncate">
                        <span className="hover:underline">{c.name}</span>
                      </TableCell>

                      {/* Type */}
                      <TableCell className="text-xs py-2">
                        <div className="flex items-center gap-1.5">
                          {isOutbound ? (
                            <ArrowUpRight className="size-3.5 text-blue-500" />
                          ) : (
                            <ArrowDownLeft className="size-3.5 text-emerald-500" />
                          )}
                          <span className="font-medium text-foreground">
                            {isOutbound ? "Outbound" : "Inbound"}
                          </span>
                        </div>
                      </TableCell>

                      {/* Status */}
                      <TableCell className="py-2">
                        <StatusBadge status={c.status} />
                      </TableCell>

                      {/* Duration */}
                      <TableCell className="text-xs text-muted-foreground py-2">
                        <div className="flex items-center gap-1">
                          <Clock className="size-3" />
                          <span>{formatDuration(c.duration)}</span>
                        </div>
                      </TableCell>

                      {/* From */}
                      <TableCell className="hidden md:table-cell text-xs font-mono text-muted-foreground py-2 truncate">
                        {c.from || "-"}
                      </TableCell>

                      {/* To */}
                      <TableCell className="text-xs font-mono text-foreground font-medium py-2 truncate">
                        {c.to || "-"}
                      </TableCell>

                      {/* Last Modified */}
                      <TableCell className="hidden md:table-cell text-xs text-muted-foreground text-right pr-4 py-2">
                        {formatRelativeTime(c.creation)}
                      </TableCell>

                      {/* Dropdown Menu Actions */}
                      <TableCell
                        className="text-right pr-2 py-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="size-7 opacity-0 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                              aria-label="More actions"
                            >
                              <MoreVertical className="size-3.5" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-40 text-xs">
                            <DropdownMenuLabel>Actions</DropdownMenuLabel>
                            <DropdownMenuItem onClick={() => handleOpenEdit(c)}>
                              Edit Call Log
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => setDeleteTarget(c)}
                            >
                              <Trash2 className="size-3.5 mr-1.5" />
                              <span>Delete</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Pagination */}
        {filteredCalls.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
          <div className="flex items-center gap-1 rounded-md border border-border/60 bg-muted/40 p-0.5">
            {[20, 50, 100].map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => { setPageSize(size); setPage(1); }}
                className={cn(
                  "cursor-pointer rounded px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                  pageSize === size
                    ? "bg-background font-semibold text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {size}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <span className="font-medium tabular-nums">
              {filteredCalls.length === 0
                ? "0 of 0"
                : `${(currentPage - 1) * pageSize + 1} - ${Math.min(currentPage * pageSize, filteredCalls.length)} of ${filteredCalls.length}`}
            </span>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon"
                className="size-6 text-muted-foreground hover:text-foreground"
                disabled={currentPage <= 1}
                aria-label="Previous page"
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                <ChevronLeft className="size-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="size-6 text-muted-foreground hover:text-foreground"
                disabled={currentPage >= pageCount}
                aria-label="Next page"
                onClick={() => setPage((value) => value + 1)}
              >
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Call Log Form Modal */}
      <CallFormModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        callLog={editingCall}
        onSuccess={() => void refetch()}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleteTarget(null);
        }}
        title={`Delete call log ${deleteTarget?.name || ""}?`}
        description="This call log will be permanently removed. This action cannot be undone."
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleteTarget) return;
          const name = deleteTarget.name;
          void deleteMutation.mutateAsync(name).finally(() => setDeleteTarget(null));
        }}
      />
    </Page>
  );
}
