import { useEffect, useRef, useState } from "react";
import { CreditCard, Loader2, Maximize2, Minimize2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";

import { ErpStatusBadge } from "@/components/erp/erp-list-helpers";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Textarea } from "@/components/ui/textarea";
import { customersListOptions } from "@/hooks/use-quotations";
import { companiesListOptions } from "@/hooks/use-sales-orders";
import {
  paymentEntryDetailOptions,
  useSavePaymentEntry,
  useSubmitPaymentEntry,
} from "@/hooks/use-erp-modules";
import * as api from "@/lib/api";
import * as erpApi from "@/lib/erp-modules-api";
import type { PaymentEntryRecord, PaymentEntryReference } from "@/lib/erp-modules-api";
import { cn } from "@/lib/utils";

interface PaymentEntryFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  paymentEntry?: PaymentEntryRecord | null;
}

export function PaymentEntryFormModal({
  open,
  onOpenChange,
  paymentEntry,
}: PaymentEntryFormModalProps) {
  const { data: customers = [] } = useQuery(customersListOptions());
  const { data: companies = [] } = useQuery(companiesListOptions());
  const { data: modesOfPayment = [] } = useQuery({
    queryKey: ["erp", "modes-of-payment"],
    queryFn: erpApi.listBankModesOfPayment,
    staleTime: 30 * 60 * 1000,
    enabled: open,
  });

  const peName = paymentEntry?.name || "";
  const { data: fullPe, isLoading } = useQuery({
    ...paymentEntryDetailOptions(peName),
    enabled: Boolean(open && peName),
  });
  const activeDoc = fullPe || paymentEntry;
  const readOnly = Boolean(activeDoc && activeDoc.docstatus !== 0);

  const saveMutation = useSavePaymentEntry();
  const submitMutation = useSubmitPaymentEntry();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [paymentType, setPaymentType] = useState<"Receive" | "Pay">("Receive");
  const [company, setCompany] = useState("");
  const [postingDate, setPostingDate] = useState("");
  const [modeOfPayment, setModeOfPayment] = useState("");
  const [customer, setCustomer] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [paidAmount, setPaidAmount] = useState("0");
  const [referenceNo, setReferenceNo] = useState("");
  const [referenceDate, setReferenceDate] = useState("");
  const [remarks, setRemarks] = useState("");
  const [references, setReferences] = useState<PaymentEntryReference[]>([]);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const wasOpenRef = useRef(false);
  const hydratedKeyRef = useRef<string | null>(null);
  const savedDraftNameRef = useRef<string | null>(null);

  const { data: bankAccounts = [] } = useQuery({
    queryKey: ["erp", "bank-accounts", company],
    queryFn: () => erpApi.listCompanyBankAccounts(company),
    enabled: Boolean(open && company),
  });

  const { data: outstandingInvoices = [] } = useQuery({
    queryKey: ["erp", "outstanding-invoices", customer],
    queryFn: () => erpApi.listOutstandingSalesInvoices(customer),
    enabled: Boolean(open && customer && !readOnly),
  });

  const { data: existingAttachments = [] } = useQuery({
    queryKey: ["erp", "payment-attachments", peName],
    queryFn: () => erpApi.getPaymentAttachments(peName),
    enabled: Boolean(open && peName),
  });

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      hydratedKeyRef.current = null;
      savedDraftNameRef.current = null;
      return;
    }

    const docKey = fullPe ? `full:${fullPe.name}` : activeDoc ? `base:${activeDoc.name}` : "new";
    if (wasOpenRef.current && hydratedKeyRef.current === docKey) {
      return;
    }
    wasOpenRef.current = true;
    hydratedKeyRef.current = docKey;
    if (paymentEntry?.name) savedDraftNameRef.current = paymentEntry.name;

    const today = new Date().toISOString().split("T")[0]!;
    setUploadFiles([]);
    if (activeDoc) {
      setPaymentType((activeDoc.payment_type as "Receive" | "Pay") || "Receive");
      setCompany(activeDoc.company || companies[0]?.name || "");
      setPostingDate(activeDoc.posting_date || today);
      setModeOfPayment(activeDoc.mode_of_payment || "");
      setCustomer(activeDoc.party || "");
      setBankAccount(activeDoc.bank_account || "");
      setPaidAmount(String(activeDoc.paid_amount ?? 0));
      setReferenceNo(activeDoc.reference_no || "");
      setReferenceDate(activeDoc.reference_date || today);
      setRemarks(activeDoc.remarks || "");
      setReferences(activeDoc.references || []);
    } else {
      setPaymentType("Receive");
      setCompany(companies[0]?.name || "");
      setPostingDate(today);
      setModeOfPayment(modesOfPayment[0] || "");
      setCustomer("");
      setBankAccount("");
      setPaidAmount("0");
      setReferenceNo("");
      setReferenceDate(today);
      setRemarks("");
      setReferences([]);
    }
  }, [open, activeDoc, fullPe, paymentEntry?.name, companies, modesOfPayment]);

  useEffect(() => {
    if (!open || activeDoc) return;
    if (!company && companies[0]?.name) setCompany(companies[0].name);
    if (!modeOfPayment && modesOfPayment[0]) setModeOfPayment(modesOfPayment[0]);
  }, [open, activeDoc, company, modeOfPayment, companies, modesOfPayment]);

  function toggleInvoiceAllocation(inv: {
    name: string;
    outstanding_amount?: number;
    grand_total?: number;
  }) {
    const exists = references.some((r) => r.reference_name === inv.name);
    if (exists) {
      setReferences((curr) => curr.filter((r) => r.reference_name !== inv.name));
    } else {
      const alloc = Number(inv.outstanding_amount ?? inv.grand_total ?? 0);
      setReferences((curr) => [
        ...curr,
        {
          reference_doctype: "Sales Invoice",
          reference_name: inv.name,
          total_amount: Number(inv.grand_total ?? alloc),
          outstanding_amount: alloc,
          allocated_amount: alloc,
        },
      ]);
      if (Number(paidAmount) === 0) {
        setPaidAmount(String(alloc));
      }
    }
  }

  async function handleSave(shouldSubmit = false) {
    if (!customer) {
      toast.error("Please select a customer");
      return;
    }
    const amt = Number(paidAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("Please enter a valid paid amount");
      return;
    }

    const selectedBank = bankAccounts.find((b) => b.name === bankAccount);
    const selectedCompany = companies.find((c) => c.name === company);
    const companyCurrency = selectedCompany?.default_currency || "PKR";
    const defaultCashOrBank =
      selectedBank?.account ||
      selectedCompany?.default_bank_account ||
      selectedCompany?.default_cash_account ||
      undefined;

    const payload: Record<string, unknown> = {
      payment_type: paymentType,
      posting_date: postingDate,
      company,
      mode_of_payment: modeOfPayment || undefined,
      party_type: "Customer",
      party: customer,
      bank_account: bankAccount || undefined,
      ...(paymentType === "Receive"
        ? {
            ...(selectedCompany?.default_receivable_account
              ? {
                  paid_from: selectedCompany.default_receivable_account,
                  paid_from_account_currency: companyCurrency,
                }
              : {}),
            ...(defaultCashOrBank
              ? {
                  paid_to: defaultCashOrBank,
                  paid_to_account_currency: companyCurrency,
                }
              : {}),
          }
        : {
            ...(defaultCashOrBank
              ? {
                  paid_from: defaultCashOrBank,
                  paid_from_account_currency: companyCurrency,
                }
              : {}),
            ...(selectedCompany?.default_payable_account
              ? {
                  paid_to: selectedCompany.default_payable_account,
                  paid_to_account_currency: companyCurrency,
                }
              : {}),
          }),
      paid_amount: amt,
      received_amount: amt,
      source_exchange_rate: 1,
      target_exchange_rate: 1,
      reference_no: referenceNo || undefined,
      reference_date: referenceDate || undefined,
      remarks: remarks || undefined,
      references: references.length > 0 ? references : undefined,
    };

    if (shouldSubmit) setIsSubmitting(true);
    try {
      const saved = await saveMutation.mutateAsync({
        name: paymentEntry?.name || savedDraftNameRef.current || undefined,
        values: payload,
      });
      if (saved?.name) savedDraftNameRef.current = saved.name;
      if (saved?.name && uploadFiles.length > 0) {
        try {
          for (const f of uploadFiles) {
            await api.uploadAttachment({
              file: f,
              doctype: erpApi.PAYMENT_ENTRY_DOCTYPE,
              docname: saved.name,
            });
          }
          setUploadFiles([]);
        } catch (err) {
          toast.error(
            err instanceof Error
              ? `Attachment upload failed: ${err.message}`
              : "Attachment upload failed",
          );
          return;
        }
      }
      if (shouldSubmit && saved?.name) {
        await submitMutation.mutateAsync(saved.name);
      }
      onOpenChange(false);
    } catch {
      // handled in hooks
    } finally {
      setIsSubmitting(false);
    }
  }

  const isBusy = saveMutation.isPending || submitMutation.isPending || isSubmitting || isLoading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "p-0 overflow-hidden flex flex-col border border-border bg-card shadow-2xl",
          isFullscreen
            ? "w-screen h-screen max-w-none max-h-none rounded-none"
            : "w-[96vw] sm:max-w-4xl max-h-[92vh] rounded-xl",
        )}
      >
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 border-b border-border/60 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-7 items-center justify-center rounded-md bg-muted/60 text-foreground shrink-0">
              <CreditCard className="size-4 text-muted-foreground" />
            </div>
            <DialogTitle className="text-base font-semibold truncate">
              {activeDoc ? `Payment Entry: ${activeDoc.name}` : "New Payment Entry"}
            </DialogTitle>
            {activeDoc && (
              <ErpStatusBadge
                status={activeDoc.workflow_state || activeDoc.status}
                docstatus={activeDoc.docstatus}
              />
            )}
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setIsFullscreen((p) => !p)}
              className="size-7"
            >
              {isFullscreen ? (
                <Minimize2 className="size-3.5" />
              ) : (
                <Maximize2 className="size-3.5" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              className="size-7"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Payment Type</Label>
              <Select
                value={paymentType}
                disabled={readOnly}
                onValueChange={(v) => setPaymentType(v as "Receive" | "Pay")}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Receive" className="text-xs">
                    Receive
                  </SelectItem>
                  <SelectItem value="Pay" className="text-xs">
                    Pay
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs text-muted-foreground">
                Customer <span className="text-destructive">*</span>
              </Label>
              <Select value={customer} onValueChange={setCustomer} disabled={readOnly}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select customer..." />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {customers.map((c) => (
                    <SelectItem key={c.name} value={c.name} className="text-xs">
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Posting Date</Label>
              <Input
                type="date"
                value={postingDate}
                disabled={readOnly}
                onChange={(e) => setPostingDate(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Company</Label>
              <Select value={company} onValueChange={setCompany} disabled={readOnly}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {companies.map((c) => (
                    <SelectItem key={c.name} value={c.name} className="text-xs">
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Mode of Payment</Label>
              <Select
                value={modeOfPayment || "__none__"}
                disabled={readOnly}
                onValueChange={(v) => setModeOfPayment(v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select mode..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">
                    — None —
                  </SelectItem>
                  {modesOfPayment.map((m) => (
                    <SelectItem key={m} value={m} className="text-xs">
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Bank Account</Label>
              <Select
                value={bankAccount || "__none__"}
                disabled={readOnly}
                onValueChange={(v) => setBankAccount(v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select bank account..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">
                    — None —
                  </SelectItem>
                  {bankAccounts.map((b) => (
                    <SelectItem key={b.name} value={b.name} className="text-xs">
                      {b.account_name || b.name} {b.bank_account_no ? `(${b.bank_account_no})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">
                Amount <span className="text-destructive">*</span>
              </Label>
              <Input
                type="number"
                min="0"
                step="any"
                disabled={readOnly}
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Cheque / Reference No</Label>
              <Input
                value={referenceNo}
                disabled={readOnly}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="Transaction / Cheque #"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Reference Date</Label>
              <Input
                type="date"
                value={referenceDate}
                disabled={readOnly}
                onChange={(e) => setReferenceDate(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          {/* Outstanding Invoices */}
          {!readOnly && outstandingInvoices.length > 0 && (
            <div className="space-y-2 rounded-lg border border-border/60 p-3">
              <Label className="text-xs font-semibold">Outstanding Sales Invoices</Label>
              <div className="overflow-x-auto">
                <Table className="min-w-[520px]">
                  <TableHeader>
                    <TableRow className="text-[11px]">
                      <TableHead className="w-[40px]" />
                      <TableHead>Invoice</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Outstanding</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {outstandingInvoices.map((inv) => {
                      const checked = references.some((r) => r.reference_name === inv.name);
                      return (
                        <TableRow key={inv.name} className="text-xs">
                          <TableCell>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleInvoiceAllocation(inv)}
                            />
                          </TableCell>
                          <TableCell className="font-medium">{inv.name}</TableCell>
                          <TableCell>{inv.posting_date || "—"}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {inv.currency || "PKR"}{" "}
                            {Number(inv.outstanding_amount || 0).toLocaleString()}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          {/* Attachments & Remarks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Remarks</Label>
              <Textarea
                rows={3}
                disabled={readOnly}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Payment notes..."
                className="text-xs"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground flex items-center gap-1.5">
                <Paperclip className="size-3.5" /> Attachments
              </Label>
              {!readOnly && (
                <Input
                  type="file"
                  multiple
                  onChange={(e) => setUploadFiles(Array.from(e.target.files ?? []))}
                  className="h-8 text-xs cursor-pointer"
                />
              )}
              {existingAttachments.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {existingAttachments.map((att) => (
                    <Badge key={att.name} variant="secondary" className="text-[11px]">
                      {att.file_name || att.name}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 px-4 sm:px-5 py-3 border-t border-border/40">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full sm:w-auto"
            onClick={() => onOpenChange(false)}
          >
            {readOnly ? "Close" : "Cancel"}
          </Button>
          {!readOnly && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                disabled={isBusy}
                onClick={() => void handleSave(false)}
              >
                {saveMutation.isPending && !isSubmitting && (
                  <Loader2 className="size-3.5 animate-spin mr-1.5" />
                )}
                {paymentEntry ? "Update Draft" : "Save Draft"}
              </Button>
              <Button
                type="button"
                variant="contrast"
                size="sm"
                className="w-full sm:w-auto"
                disabled={isBusy}
                onClick={() => void handleSave(true)}
              >
                {isSubmitting && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
                {paymentEntry ? "Submit" : "Create & Submit"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
