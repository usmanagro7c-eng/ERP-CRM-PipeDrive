import { ShoppingCart, Plus, ExternalLink, Truck, CreditCard } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import * as api from "@/lib/api";

interface RecordSalesOrdersTabProps {
  dealId: string;
  customerName?: string;
  onNewSalesOrder?: () => void;
}

export function RecordSalesOrdersTab({ dealId, customerName, onNewSalesOrder }: RecordSalesOrdersTabProps) {
  const { data: orders = [] } = useQuery({
    queryKey: ["sales-orders", "deal", dealId, customerName ?? ""],
    queryFn: () => api.listSalesOrders({ search: "", filters: [], limit: 100, start: 0 }),
    staleTime: 30_000,
  });

  const linked = (orders as api.SalesOrder[]).filter((o) => {
    const raw = o as Record<string, unknown>;
    const refs = [raw["crm_deal"], raw["custom_deal_id"], raw["deal_id"], raw["deal"]].map((v) => String(v ?? "").trim()).filter(Boolean);
    if (dealId && refs.includes(dealId)) return true;
    if (customerName && String(o.customer_name || o.customer || "").trim().toLowerCase() === customerName.trim().toLowerCase()) return true;
    return false;
  });

  const statusBadge = (status?: string) => {
    const s = (status || "").toLowerCase();
    if (s.includes("complete") || s.includes("closed")) return <Badge variant="outline" className="text-[10px] h-4 bg-emerald-500/10 text-emerald-500 border-emerald-500/20">{status}</Badge>;
    if (s.includes("cancel")) return <Badge variant="outline" className="text-[10px] h-4 bg-red-500/10 text-red-500 border-red-500/20">{status}</Badge>;
    if (s.includes("draft")) return <Badge variant="outline" className="text-[10px] h-4 bg-secondary text-muted-foreground border-border/60">{status}</Badge>;
    return <Badge variant="outline" className="text-[10px] h-4 bg-blue-500/10 text-blue-500 border-blue-500/20">{status || "Submitted"}</Badge>;
  };

  return (
    <div className="flex flex-col min-h-full max-w-4xl px-1 sm:px-4">
      <div className="flex shrink-0 items-center justify-between pb-4 pt-2">
        <h2 className="text-2xl font-semibold text-foreground">Sales Orders</h2>
        {onNewSalesOrder && (
          <Button size="sm" variant="contrast" onClick={onNewSalesOrder} className="h-7 text-xs font-medium px-2.5 rounded-md gap-1 cursor-pointer shadow-xs">
            <Plus className="size-3.5" /><span>New Sales Order</span>
          </Button>
        )}
      </div>

      {linked.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-24 select-none">
          <div className="flex items-center justify-center size-14 rounded-full mb-2">
            <ShoppingCart className="size-10 stroke-[1.2] text-muted-foreground/45" />
          </div>
          <p className="text-sm font-medium text-foreground">No Sales Orders Found</p>
          <p className="text-xs text-muted-foreground mt-1">No sales orders linked to this deal yet.</p>
        </div>
      ) : (
        <div className="space-y-2 pb-8">
          {linked.map((o) => (
            <div key={o.name} className="group flex items-center justify-between rounded-lg border bg-card p-3 text-xs shadow-2xs hover:border-primary/40 transition-colors">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground"><ShoppingCart className="size-4" /></div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Link to="/sales-orders" className="font-semibold text-foreground truncate hover:underline hover:text-primary cursor-pointer">{o.name}</Link>
                    {statusBadge(o.status)}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    <span>{o.currency || "PKR"} {Number(o.grand_total || 0).toLocaleString("en-PK", { minimumFractionDigits: 2 })}</span>
                    {o.transaction_date && <span className="ml-2">· {o.transaction_date}</span>}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link to="/delivery-notes" className="p-1 text-muted-foreground hover:text-foreground cursor-pointer rounded hover:bg-secondary/50" title="Delivery Notes"><Truck className="size-3.5" /></Link>
                <Link to="/payment-entries" className="p-1 text-muted-foreground hover:text-foreground cursor-pointer rounded hover:bg-secondary/50" title="Payment Entries"><CreditCard className="size-3.5" /></Link>
                <Link to="/sales-orders" className="p-1 text-muted-foreground hover:text-foreground cursor-pointer rounded hover:bg-secondary/50" title="Open Sales Orders"><ExternalLink className="size-3.5" /></Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}