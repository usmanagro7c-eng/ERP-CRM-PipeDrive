import { useEffect, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  LayoutGrid,
  LayoutList,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
  X,
} from "lucide-react";

import { ActivityFormModal } from "@/components/activities/activity-form-modal";
import { ActivityGrid } from "@/components/activities/activity-grid";
import { ActivityKanban } from "@/components/activities/activity-kanban";
import { ActivityTable, type SortState } from "@/components/activities/activity-table";
import { Page, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FilterChipsBar, type FilterChip } from "@/components/ui/filter-chips-bar";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  activityCountOptions,
  activityListOptions,
  activityMetaOptions,
  errorMessage,
} from "@/hooks/use-activities";
import { useCrmUsers } from "@/hooks/use-dashboard";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";

type TaskView = "table" | "kanban" | "grid";

interface ActivitySearch {
  q?: string | undefined;
  page?: number | undefined;
  sort?: string | undefined;
  dir?: "asc" | "desc" | undefined;
  priority?: string | undefined;
  status?: string | undefined;
  assigned_to?: string | undefined;
  view?: TaskView | undefined;
}

export const Route = createFileRoute("/_app/activities")({
  head: () => ({ meta: [{ title: "Tasks · AgroCRM" }] }),
  validateSearch: (raw: Record<string, unknown>): ActivitySearch => {
    const search: ActivitySearch = {};
    if (typeof raw["q"] === "string" && raw["q"].trim()) search.q = raw["q"].trim();
    const page = Number(raw["page"]);
    if (Number.isInteger(page) && page > 1) search.page = page;
    if (typeof raw["sort"] === "string" && /^[a-z0-9_]+$/i.test(raw["sort"]))
      search.sort = raw["sort"];
    if (raw["dir"] === "asc" || raw["dir"] === "desc") search.dir = raw["dir"];
    if (typeof raw["priority"] === "string") search.priority = raw["priority"];
    if (typeof raw["status"] === "string") search.status = raw["status"];
    if (typeof raw["assigned_to"] === "string") search.assigned_to = raw["assigned_to"];
    if (raw["view"] === "table" || raw["view"] === "kanban" || raw["view"] === "grid")
      search.view = raw["view"];
    return search;
  },
  component: ActivitiesPage,
});

const PRIORITIES = ["Low", "Medium", "High", "Urgent"];
const STATUSES = ["Backlog", "Todo", "In Progress", "Done", "Canceled"];

function ActivitiesPage() {
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();
  const { data: users = [] } = useCrmUsers();

  const [createOpen, setCreateOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Record<string, unknown> | null>(null);

  // Search input state
  const [searchTitle, setSearchTitle] = useState(search.q ?? "");
  const [pageSize, setPageSize] = useState<number>(20);
  const [dueFilter, setDueFilter] = useState<"all" | "overdue" | "today" | "upcoming">("all");
  const [groupBy, setGroupBy] = useState("status");
  const activeView: TaskView = search.view ?? "table";
  const debouncedSearch = useDebouncedValue(searchTitle, 350);

  useEffect(() => {
    setSearchTitle(search.q ?? "");
  }, [search.q]);

  useEffect(() => {
    const next = debouncedSearch.trim() || undefined;
    if (next !== search.q) {
      void navigate({ search: (prev) => ({ ...prev, q: next, page: undefined }) });
    }
  }, [debouncedSearch, search.q, navigate]);

  const metaQuery = useQuery(activityMetaOptions());
  const meta = metaQuery.data;

  const sort: SortState | null = useMemo(() => {
    if (!search.sort) return { field: "modified", direction: "desc" };
    return { field: search.sort, direction: search.dir ?? "desc" };
  }, [search.sort, search.dir]);

  const page = search.page ?? 1;
  const q = search.q ?? "";
  const hasActiveFilters = Boolean(
    q ||
      (search.priority && search.priority !== "all") ||
      (search.status && search.status !== "all") ||
      (search.assigned_to && search.assigned_to !== "all") ||
      dueFilter !== "all",
  );

  const activeChips: FilterChip[] = [];
  if (q) {
    activeChips.push({ id: "q", label: "Search", value: q, onRemove: () => {
      setSearchTitle("");
      void navigate({ search: (prev) => ({ ...prev, q: undefined, page: undefined }) });
    } });
  }
  if (search.priority && search.priority !== "all") {
    activeChips.push({ id: "priority", label: "Priority", value: search.priority, onRemove: () => handleFilterChange("priority", "all") });
  }
  if (search.status && search.status !== "all") {
    activeChips.push({ id: "status", label: "Status", value: search.status, onRemove: () => handleFilterChange("status", "all") });
  }
  if (search.assigned_to && search.assigned_to !== "all") {
    activeChips.push({
      id: "assignee",
      label: "Assignee",
      value: users.find((user) => user.name === search.assigned_to)?.full_name || search.assigned_to,
      onRemove: () => handleFilterChange("assigned_to", "all"),
    });
  }
  if (dueFilter !== "all") {
    const labels = { overdue: "Overdue", today: "Due today", upcoming: "Upcoming" } as const;
    activeChips.push({ id: "due", label: "Due", value: labels[dueFilter], onRemove: () => setDueFilter("all") });
  }

  // Build filters matching CRM Backend
  const filters: Array<[string, string, string]> = useMemo(() => {
    const list: Array<[string, string, string]> = [];
    if (search.priority && search.priority !== "all") {
      list.push(["priority", "=", search.priority]);
    }
    if (search.status && search.status !== "all") {
      list.push(["status", "=", search.status]);
    }
    if (search.assigned_to && search.assigned_to !== "all") {
      list.push(["assigned_to", "=", search.assigned_to]);
    }
    return list;
  }, [search.priority, search.status, search.assigned_to]);

  const fetchLimit = activeView === "table" ? pageSize : 100;
  const fetchStart = activeView === "table" ? (page - 1) * pageSize : 0;

  const listQuery = useQuery({
    ...activityListOptions({
      search: q,
      filters,
      limit: fetchLimit,
      start: fetchStart,
      orderBy: sort ? `${sort.field} ${sort.direction}` : "modified desc",
    }),
    enabled: Boolean(meta),
  });

  const countQuery = useQuery({
    ...activityCountOptions(q, filters),
    enabled: Boolean(meta),
  });

  const total = countQuery.data ?? listQuery.data?.length ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  const error = metaQuery.error ?? listQuery.error;
  const loading = metaQuery.isPending || (listQuery.isPending && Boolean(meta));

  const visibleRows = useMemo(() => {
    const rows = listQuery.data ?? [];
    if (dueFilter === "all") return rows;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return rows.filter((row) => {
      const status = String(row["status"] ?? "").toLowerCase();
      if (status === "done" || status === "completed" || status === "canceled" || status === "cancelled") return false;
      const raw = row["due_date"];
      if (typeof raw !== "string" || !raw) return false;
      const d = new Date(raw);
      if (Number.isNaN(d.getTime())) return false;
      if (dueFilter === "overdue") return d < todayStart;
      if (dueFilter === "today") return d >= todayStart && d < todayEnd;
      if (dueFilter === "upcoming") return d >= todayEnd;
      return true;
    });
  }, [listQuery.data, dueFilter]);

  const viewOptions = [
    { mode: "table" as const, label: "Table view", icon: LayoutList },
    { mode: "kanban" as const, label: "Kanban board", icon: Columns3 },
    { mode: "grid" as const, label: "Cards view", icon: LayoutGrid },
  ];
  const CurrentViewIcon = viewOptions.find((v) => v.mode === activeView)?.icon ?? LayoutList;

  function handleFilterChange(key: "priority" | "status" | "assigned_to", value: string) {
    void navigate({
      search: (prev) => ({
        ...prev,
        [key]: value === "all" ? undefined : value,
        page: undefined,
      }),
    });
  }

  function handleViewChange(view: TaskView) {
    void navigate({ search: (prev) => ({ ...prev, view: view === "table" ? undefined : view, page: undefined }) });
  }

  function handleClearFilters() {
    void navigate({
      search: (prev) => ({
        ...prev,
        q: undefined,
        priority: undefined,
        status: undefined,
        assigned_to: undefined,
        page: undefined,
      }),
    }).then(() => {
      setSearchTitle("");
      setDueFilter("all");
    });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    void navigate({
      search: (prev) => ({
        ...prev,
        q: searchTitle.trim() || undefined,
        page: undefined,
      }),
    });
  }

  const handleEdit = (activity: Record<string, unknown>) => {
    setEditingActivity(activity);
    setCreateOpen(true);
  };

  const handleOpenCreateModal = () => {
    setEditingActivity(null);
    setCreateOpen(true);
  };

  return (
    <Page>
      <PageHeader
        title="Tasks"
        badge={
          <span className="text-xs font-medium tabular-nums text-muted-foreground">{total}</span>
        }
        actions={
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden items-center rounded-md border border-border/70 bg-muted/30 p-0.5 sm:flex">
              {viewOptions.map((option) => {
                const Icon = option.icon;
                const active = activeView === option.mode;
                return (
                  <Button
                    key={option.mode}
                    variant="ghost"
                    size="sm"
                    onClick={() => handleViewChange(option.mode)}
                    aria-pressed={active}
                    className={cn(
                      "h-7 gap-1.5 rounded-sm px-2.5 text-xs",
                      active
                        ? "bg-background font-semibold text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon className="size-3.5" />
                    <span>{option.mode === "table" ? "Table" : option.mode === "kanban" ? "Kanban" : "Cards"}</span>
                  </Button>
                );
              })}
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="size-9 sm:hidden" aria-label="Change task view">
                  <CurrentViewIcon className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40 text-xs">
                {viewOptions.map((option) => {
                  const Icon = option.icon;
                  return (
                    <DropdownMenuItem
                      key={option.mode}
                      onClick={() => handleViewChange(option.mode)}
                      className="flex cursor-pointer items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        <Icon className="size-4 text-muted-foreground" />
                        <span>{option.label}</span>
                      </div>
                      {activeView === option.mode && <Check className="size-3.5 text-primary" />}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>

            <Button size="sm" onClick={handleOpenCreateModal} className="h-9 gap-1.5 px-3 text-xs font-semibold sm:h-8 sm:px-3.5">
              <Plus className="size-3.5" />
              <span>New</span>
            </Button>
          </div>
        }
        filters={
          <div className="flex w-full flex-col gap-2">
          <form onSubmit={handleSearchSubmit} className="relative w-full sm:max-w-[280px]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchTitle}
                onChange={(e) => setSearchTitle(e.target.value)}
                placeholder="Search tasks"
                aria-label="Search tasks by title"
                className="h-9 sm:h-8 pl-8 text-sm sm:text-xs bg-background/70 border-border/70"
              />
            </div>
          </form>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <Select value={search.priority ?? "all"} onValueChange={(val) => handleFilterChange("priority", val)}>
              <SelectTrigger aria-label="Filter by priority" className="h-9 sm:h-8 text-xs flex-1 sm:flex-none sm:w-[130px] bg-background/70 border-border/70">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All priorities</SelectItem>
                {PRIORITIES.map((p) => <SelectItem key={p} value={p} className="text-xs">{p}</SelectItem>)}
              </SelectContent>
            </Select>

            <Select value={search.assigned_to ?? "all"} onValueChange={(val) => handleFilterChange("assigned_to", val)}>
              <SelectTrigger aria-label="Filter by assigned to" className="h-9 sm:h-8 text-xs flex-1 sm:flex-none sm:w-[150px] bg-background/70 border-border/70">
                <SelectValue placeholder="Assigned" />
              </SelectTrigger>
              <SelectContent className="max-h-56">
                <SelectItem value="all" className="text-xs">All assignees</SelectItem>
                {users.map((u) => <SelectItem key={u.name} value={u.name} className="text-xs">{u.full_name || u.name}</SelectItem>)}
              </SelectContent>
            </Select>

            <Select value={search.status ?? "all"} onValueChange={(val) => handleFilterChange("status", val)}>
              <SelectTrigger aria-label="Filter by status" className="h-9 sm:h-8 text-xs flex-1 sm:flex-none sm:w-[130px] bg-background/70 border-border/70">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All statuses</SelectItem>
                {STATUSES.map((s) => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
              </SelectContent>
            </Select>

            <Select value={dueFilter} onValueChange={(val) => setDueFilter(val as "all" | "overdue" | "today" | "upcoming")}>
              <SelectTrigger aria-label="Filter by due date" className="h-9 sm:h-8 text-xs flex-1 sm:flex-none sm:w-[130px] bg-background/70 border-border/70">
                <SelectValue placeholder="Due date" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All due dates</SelectItem>
                <SelectItem value="overdue" className="text-xs">Overdue</SelectItem>
                <SelectItem value="today" className="text-xs">Due today</SelectItem>
                <SelectItem value="upcoming" className="text-xs">Upcoming</SelectItem>
              </SelectContent>
            </Select>

            <div className="flex items-center gap-1 ml-auto">
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleClearFilters}
                  className="h-9 sm:h-8 px-2.5 text-xs text-muted-foreground"
                  aria-label="Clear all task filters"
                >
                  <X className="size-3.5 sm:mr-1" />
                  <span className="hidden sm:inline">Clear</span>
                </Button>
              )}
              <Button variant="ghost" size="icon" onClick={() => void listQuery.refetch()} className="size-9 sm:size-8 text-muted-foreground" title="Refresh" aria-label="Refresh tasks">
                <RefreshCw className="size-4 sm:size-3.5" />
              </Button>
            </div>
          </div>
          </div>
        }
      />

      <FilterChipsBar chips={activeChips} onClearAll={handleClearFilters} />

      {/* Main Content Area */}
      <div className="flex min-h-0 flex-1 flex-col">
        {error && (
          <Alert variant="destructive" className="mb-6">
            <TriangleAlert className="size-4" />
            <AlertTitle>Could not load tasks</AlertTitle>
            <AlertDescription className="flex items-center justify-between gap-2">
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
        )}

        <div className={cn("flex-1", activeView === "table" ? "overflow-y-auto" : "overflow-auto p-3 sm:p-6")}>
          {activeView === "table" ? (
            <ActivityTable
              meta={meta}
              rows={visibleRows}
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
                const item = (listQuery.data ?? []).find((a) => String(a["name"]) === name);
                if (item) handleEdit(item);
              }}
              onEdit={handleEdit}
              loading={loading}
              emptyAction={
                <Button
                  size="sm"
                  variant="contrast"
                  onClick={handleOpenCreateModal}
                  className="mt-2 h-7 gap-1.5 px-3 text-xs font-medium"
                >
                  <Plus className="size-3.5" />
                  <span>Create Task</span>
                </Button>
              }
            />
          ) : meta ? (
            activeView === "kanban" ? (
              <ActivityKanban
                meta={meta}
                rows={visibleRows}
                onRowClick={(name) => {
                  const item = visibleRows.find((a) => String(a["name"]) === name);
                  if (item) handleEdit(item);
                }}
                onEdit={handleEdit}
                onAddInStatus={handleOpenCreateModal}
                loading={loading}
                groupBy={groupBy}
                onGroupByChange={setGroupBy}
              />
            ) : (
              <ActivityGrid
                meta={meta}
                rows={visibleRows}
                onRowClick={(name) => {
                  const item = visibleRows.find((a) => String(a["name"]) === name);
                  if (item) handleEdit(item);
                }}
                onEdit={handleEdit}
                loading={loading}
                emptyAction={
                  <Button
                    size="sm"
                    variant="contrast"
                    onClick={handleOpenCreateModal}
                    className="mt-2 h-7 gap-1.5 px-3 text-xs font-medium"
                  >
                    <Plus className="size-3.5" />
                    <span>Create Task</span>
                  </Button>
                }
              />
            )
          ) : null}
        </div>

        {/* Footer pagination */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-2 text-xs text-muted-foreground">
          {activeView === "table" ? (
            <div className="flex items-center gap-1 rounded-md border border-border/60 bg-muted/40 p-0.5">
              {[20, 50, 100].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setPageSize(size);
                    void navigate({ search: (prev) => ({ ...prev, page: undefined }) });
                  }}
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
          ) : (
            <span className="font-medium">{visibleRows.length} shown</span>
          )}

          <div className="flex items-center gap-3">
            <span className="font-medium tabular-nums">
              {total === 0
                ? "0 of 0"
                : `${(page - 1) * pageSize + 1} - ${Math.min(page * pageSize, total)} of ${total}`}
            </span>
            {activeView === "table" && (
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6 text-muted-foreground hover:text-foreground"
                  disabled={page <= 1}
                  aria-label="Previous page"
                  onClick={() => void navigate({ search: (prev) => ({ ...prev, page: Math.max(1, page - 1) }) })}
                >
                  <ChevronLeft className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6 text-muted-foreground hover:text-foreground"
                  disabled={page >= pageCount}
                  aria-label="Next page"
                  onClick={() => void navigate({ search: (prev) => ({ ...prev, page: page + 1 }) })}
                >
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Activity / Task Form Modal */}
      <ActivityFormModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        activity={editingActivity}
        onSuccess={() => void listQuery.refetch()}
      />
    </Page>
  );
}
