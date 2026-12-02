import { Check, Clock, Loader2, Plus, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function ErpStatusBadge({
  status,
  docstatus,
}: {
  status?: string | undefined;
  docstatus: number;
}) {
  const label =
    status || (docstatus === 1 ? "Submitted" : docstatus === 2 ? "Cancelled" : "Draft");
  const s = label.toLowerCase();

  if (s.includes("completed") || s === "submitted" || s === "paid") {
    return (
      <Badge
        variant="outline"
        className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[11px] font-medium gap-1"
      >
        <Check className="size-3" />
        <span>{label}</span>
      </Badge>
    );
  }
  if (s.includes("deliver") || s.includes("bill") || s.includes("pending") || s.includes("partly")) {
    return (
      <Badge
        variant="outline"
        className="bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30 text-[11px] font-medium gap-1"
      >
        <Clock className="size-3" />
        <span>{label}</span>
      </Badge>
    );
  }
  if (s === "cancelled" || s === "closed" || docstatus === 2) {
    return (
      <Badge
        variant="outline"
        className="bg-destructive/10 text-destructive border-destructive/30 text-[11px] font-medium"
      >
        {label}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="text-[11px] font-medium">
      {label}
    </Badge>
  );
}

export function ErpLoadingState() {
  return (
    <div className="flex h-64 items-center justify-center">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  );
}

export function ErpEmptyState({
  icon: Icon,
  title,
  description,
  ctaLabel,
  onCreate,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  ctaLabel: string;
  onCreate: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 p-12 text-center bg-card/30">
      <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground mb-3">
        <Icon className="size-6" />
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="text-xs text-muted-foreground mt-1 max-w-sm">{description}</p>
      <Button
        size="sm"
        variant="contrast"
        onClick={onCreate}
        className="mt-4 h-8 text-xs font-medium px-4 rounded-md gap-1.5 cursor-pointer"
      >
        <Plus className="size-3.5" />
        <span>{ctaLabel}</span>
      </Button>
    </div>
  );
}
