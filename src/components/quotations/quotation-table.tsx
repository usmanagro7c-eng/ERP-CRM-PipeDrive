import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  MoreVertical,
  CheckCircle2,
  ShoppingCart,
  Trash2,
  FileText,
  Calendar,
  Building2,
  Loader2,
  Eye,
  MessageCircle,
  Ban,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import {
  useSubmitQuotation,
  useDeleteQuotation,
  useCancelQuotation,
  useDeclareQuotationLost,
  type Quotation,
} from "@/hooks/use-quotations";
import { useCreateSalesOrderFromQuotation } from "@/hooks/use-sales-orders";
import { QuotationWhatsAppModal } from "@/components/quotations/quotation-whatsapp-modal";
import { cn } from "@/lib/utils";

interface QuotationTableProps {
  rows: Quotation[];
  loading?: boolean;
  onEdit?: (quotation: Quotation) => void;
  onViewOrder?: (orderName: string) => void;
  onConvertToSalesOrder?: (quotation: Quotation) => void;
  emptyAction?: React.ReactNode;
}

function QuotationStatusBadge({ status }: { status?: string }) {
  const s = (status || "Draft").trim().toLowerCase();
  let color = "bg-muted text-muted-foreground border-border/40";
  if (s === "ordered") {
    color =
      "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800";
  } else if (s === "open") {
    color =
      "bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-400 border-sky-200 dark:border-sky-800";
  } else if (s === "lost" || s === "cancelled") {
    color =
      "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 border-rose-200 dark:border-rose-800";
  }

  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border",
        color,
      )}
    >
      {status || "Draft"}
    </span>
  );
}

export function QuotationTable({
  rows,
  loading,
  onEdit,
  onConvertToSalesOrder,
  emptyAction,
}: QuotationTableProps) {
  const navigate = useNavigate();
  const submitMutation = useSubmitQuotation();
  const deleteMutation = useDeleteQuotation();
  const cancelMutation = useCancelQuotation();
  const declareLostMutation = useDeclareQuotationLost();
  const createOrderMutation = useCreateSalesOrderFromQuotation();

  const [activeActionId, setActiveActionId] = useState<string | null>(null);
  const [whatsAppQuotation, setWhatsAppQuotation] = useState<Quotation | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Quotation | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Quotation | null>(null);
  const [lostTarget, setLostTarget] = useState<Quotation | null>(null);

  async function handleSubmit(q: Quotation) {
    setActiveActionId(q.name);
    try {
      await submitMutation.mutateAsync(q.name);
    } finally {
      setActiveActionId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const name = deleteTarget.name;
    setActiveActionId(name);
    try {
      await deleteMutation.mutateAsync(name);
      setDeleteTarget(null);
    } finally {
      setActiveActionId(null);
    }
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    const name = cancelTarget.name;
    setActiveActionId(name);
    try {
      await cancelMutation.mutateAsync(name);
      setCancelTarget(null);
    } finally {
      setActiveActionId(null);
    }
  }

  async function confirmLost() {
    if (!lostTarget) return;
    const name = lostTarget.name;
    setActiveActionId(name);
    try {
      await declareLostMutation.mutateAsync({ name });
      setLostTarget(null);
    } finally {
      setActiveActionId(null);
    }
  }

  async function handleCreateSalesOrder(q: Quotation) {
    if (onConvertToSalesOrder) {
      onConvertToSalesOrder(q);
      return;
    }
    setActiveActionId(q.name);
    try {
      await createOrderMutation.mutateAsync({ quotation: q });
    } finally {
      setActiveActionId(null);
    }
  }

  if (loading && rows.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!loading && rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center py-20 max-w-md mx-auto">
        <div className="size-12 rounded-xl bg-muted flex items-center justify-center text-muted-foreground mb-3">
          <FileText className="size-6" />
        </div>
        <h3 className="text-base font-semibold text-foreground">No quotations found</h3>
        <p className="text-xs text-muted-foreground mt-1 max-w-sm leading-relaxed">
          Prepare a formal quotation with pricing, line items, and terms.
        </p>
        {emptyAction}
      </div>
    );
  }

  return (
    <div className="relative overflow-x-auto">
      <Table className="min-w-[640px] md:min-w-[850px]">
        <TableHeader>
          <TableRow className="hover:bg-transparent border-b border-border/70 text-muted-foreground text-xs">
            <TableHead className="w-[190px] min-w-[180px]">Quotation ID</TableHead>
            <TableHead className="min-w-[180px]">Customer / Party</TableHead>
            <TableHead className="w-[110px] min-w-[100px] whitespace-nowrap">Status</TableHead>
            <TableHead className="w-[140px] min-w-[130px] whitespace-nowrap">Grand Total</TableHead>
            <TableHead className="hidden md:table-cell w-[130px] min-w-[120px] whitespace-nowrap">
              Valid Till
            </TableHead>
            <TableHead className="w-[120px] min-w-[110px] whitespace-nowrap">Date</TableHead>
            <TableHead className="hidden lg:table-cell w-[130px] min-w-[120px]">CRM Deal</TableHead>
            <TableHead className="w-[40px] text-right pr-2" />
          </TableRow>
        </TableHeader>

        <TableBody>
          {rows.map((row) => {
            const isRowBusy = activeActionId === row.name;
            const isDraft = row.docstatus === 0;
            const isLostOrCancelled =
              row.status?.toLowerCase() === "lost" ||
              row.status?.toLowerCase() === "cancelled" ||
              row.docstatus === 2;

            return (
              <TableRow
                key={row.name}
                onClick={() =>
                  void navigate({
                    to: "/quotations/$quotationId",
                    params: { quotationId: row.name },
                  })
                }
                className="group cursor-pointer hover:bg-muted/40 transition-colors border-b border-border/50 h-10"
              >
                {/* Quotation ID */}
                <TableCell className="text-xs font-mono font-medium text-foreground py-2 whitespace-nowrap min-w-[180px]">
                  <Link
                    to="/quotations/$quotationId"
                    params={{ quotationId: row.name }}
                    className="hover:underline text-foreground font-semibold hover:text-primary"
                  >
                    {row.name}
                  </Link>
                </TableCell>

                {/* Customer */}
                <TableCell className="text-xs font-medium text-foreground py-2 truncate max-w-[220px]">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="size-3.5 text-muted-foreground shrink-0" />
                    <span className="truncate">{row.party_name}</span>
                  </div>
                </TableCell>

                {/* Status */}
                <TableCell className="py-2 whitespace-nowrap">
                  <QuotationStatusBadge status={row.status} />
                </TableCell>

                {/* Grand Total */}
                <TableCell className="text-xs font-semibold text-foreground py-2 whitespace-nowrap">
                  {(row.currency as string) || "PKR"} {Number(row.grand_total || 0).toLocaleString()}
                </TableCell>

                {/* Valid Till */}
                <TableCell className="hidden md:table-cell text-xs text-muted-foreground py-2 whitespace-nowrap">
                  {row.valid_till || "-"}
                </TableCell>

                {/* Date */}
                <TableCell className="text-xs text-muted-foreground py-2 whitespace-nowrap">
                  {row.transaction_date || "-"}
                </TableCell>

                {/* CRM Deal */}
                <TableCell className="hidden lg:table-cell text-xs text-muted-foreground py-2 truncate max-w-[120px]">
                  {row.crm_deal ? (
                    <span className="font-mono text-[10px] bg-muted/60 px-1.5 py-0.5 rounded border border-border/40">
                      {row.crm_deal}
                    </span>
                  ) : (
                    "-"
                  )}
                </TableCell>

                {/* Actions Menu & Quick Convert */}
                <TableCell className="text-right pr-3 py-1.5" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end gap-1.5">
                    <Button
                      size="sm"
                      variant="contrast"
                      onClick={() => handleCreateSalesOrder(row)}
                      disabled={isRowBusy || isLostOrCancelled}
                      className="h-6.5 text-[11px] font-semibold gap-1 px-2.5 shadow-2xs"
                      title={
                        isLostOrCancelled
                          ? "Lost or cancelled quotations cannot be converted"
                          : "Convert this quotation to a Sales Order"
                      }
                    >
                      <ShoppingCart className="size-3" />
                      <span className="hidden sm:inline">Convert to Order</span>
                    </Button>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-7 opacity-70 group-hover:opacity-100 focus:opacity-100 cursor-pointer"
                          disabled={isRowBusy}
                          aria-label={`Actions for quotation ${row.name}`}
                        >
                          {isRowBusy ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <MoreVertical className="size-3.5 text-muted-foreground" />
                          )}
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-48 text-xs">
                        <DropdownMenuLabel>Actions</DropdownMenuLabel>
                        <DropdownMenuItem
                          onClick={() =>
                            void navigate({
                              to: "/quotations/$quotationId",
                              params: { quotationId: row.name },
                            })
                          }
                          className="font-medium cursor-pointer"
                        >
                          <Eye className="size-3.5 mr-1.5 text-muted-foreground" />
                          View Quotation Detail
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setWhatsAppQuotation(row)}
                          className="font-medium cursor-pointer text-emerald-600 dark:text-emerald-400"
                        >
                          <MessageCircle className="size-3.5 mr-1.5" />
                          Share on WhatsApp
                        </DropdownMenuItem>
                        {onEdit && (
                          <DropdownMenuItem onClick={() => onEdit(row)}>
                            Edit Quotation
                          </DropdownMenuItem>
                        )}
                        {isDraft && (
                          <DropdownMenuItem
                            onClick={() => handleSubmit(row)}
                            className="text-primary font-medium"
                          >
                            <CheckCircle2 className="size-3.5 mr-1.5" />
                            Submit Quotation
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          onClick={() => handleCreateSalesOrder(row)}
                          disabled={isLostOrCancelled}
                        >
                          <ShoppingCart className="size-3.5 mr-1.5 text-emerald-700 dark:text-emerald-400" />
                          Convert to Sales Order
                        </DropdownMenuItem>
                        {!isDraft && !isLostOrCancelled && row.status?.toLowerCase() !== "ordered" && (
                          <DropdownMenuItem
                            onClick={() => setLostTarget(row)}
                            className="text-amber-700 dark:text-amber-400"
                          >
                            <Ban className="size-3.5 mr-1.5" />
                            Mark as Lost
                          </DropdownMenuItem>
                        )}
                        {!isDraft && row.docstatus !== 2 && (
                          <DropdownMenuItem
                            onClick={() => setCancelTarget(row)}
                            className="text-rose-700 dark:text-rose-400"
                          >
                            <XCircle className="size-3.5 mr-1.5" />
                            Cancel Quotation
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={() => setDeleteTarget(row)}
                        >
                          <Trash2 className="size-3.5 mr-1.5" />
                          Delete Quotation
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {/* Share Quotation on WhatsApp Modal */}
      <QuotationWhatsAppModal
        open={whatsAppQuotation !== null}
        onOpenChange={(open) => !open && setWhatsAppQuotation(null)}
        quotation={whatsAppQuotation}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) setDeleteTarget(null);
        }}
        title={`Delete quotation ${deleteTarget?.name || ""}?`}
        description="This quotation will be permanently removed. This action cannot be undone."
        pending={deleteMutation.isPending || (deleteTarget !== null && activeActionId === deleteTarget.name)}
        onConfirm={() => void confirmDelete()}
      />

      <ConfirmDialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open && !cancelMutation.isPending) setCancelTarget(null);
        }}
        title={`Cancel quotation ${cancelTarget?.name || ""}?`}
        description="This will cancel the submitted quotation in ERPNext."
        pending={cancelMutation.isPending || (cancelTarget !== null && activeActionId === cancelTarget.name)}
        onConfirm={() => void confirmCancel()}
      />

      <ConfirmDialog
        open={lostTarget !== null}
        onOpenChange={(open) => {
          if (!open && !declareLostMutation.isPending) setLostTarget(null);
        }}
        title={`Mark quotation ${lostTarget?.name || ""} as lost?`}
        description="This will mark the quotation as Lost. It will no longer be convertible to a Sales Order."
        pending={declareLostMutation.isPending || (lostTarget !== null && activeActionId === lostTarget.name)}
        onConfirm={() => void confirmLost()}
      />
    </div>
  );
}
