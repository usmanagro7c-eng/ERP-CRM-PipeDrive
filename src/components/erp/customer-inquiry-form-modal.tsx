import { useEffect, useRef, useState } from "react";
import { ClipboardList, Loader2, Maximize2, Minimize2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";

import { ErpStatusBadge } from "@/components/erp/erp-list-helpers";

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
import {
  currenciesListOptions,
  customersListOptions,
  incotermsListOptions,
  itemsListOptions,
} from "@/hooks/use-quotations";
import { companiesListOptions } from "@/hooks/use-sales-orders";
import {
  customerInquiryDetailOptions,
  useSaveCustomerInquiry,
  useSubmitCustomerInquiry,
} from "@/hooks/use-erp-modules";
import * as erpApi from "@/lib/erp-modules-api";
import type { CustomerInquiryItem, CustomerInquiryRecord } from "@/lib/erp-modules-api";
import { cn } from "@/lib/utils";

interface CustomerInquiryFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inquiry?: CustomerInquiryRecord | null;
}

export function CustomerInquiryFormModal({
  open,
  onOpenChange,
  inquiry,
}: CustomerInquiryFormModalProps) {
  const { data: customers = [] } = useQuery(customersListOptions());
  const { data: companies = [] } = useQuery(companiesListOptions());
  const { data: currencies = [] } = useQuery(currenciesListOptions());
  const { data: incoterms = [] } = useQuery(incotermsListOptions());
  const { data: catalogItems = [] } = useQuery(itemsListOptions());

  const { data: brands = [] } = useQuery({
    queryKey: ["erp", "brands"],
    queryFn: erpApi.listBrands,
    staleTime: 30 * 60 * 1000,
    enabled: open,
  });
  const { data: uoms = [] } = useQuery({
    queryKey: ["erp", "uoms"],
    queryFn: erpApi.listUoms,
    staleTime: 30 * 60 * 1000,
    enabled: open,
  });
  const { data: indentTerms = [] } = useQuery({
    queryKey: ["erp", "indent-payment-terms"],
    queryFn: erpApi.listIndentPaymentTerms,
    staleTime: 30 * 60 * 1000,
    enabled: open,
  });

  const inquiryName = inquiry?.name || "";
  const { data: fullInquiry, isLoading } = useQuery({
    ...customerInquiryDetailOptions(inquiryName),
    enabled: Boolean(open && inquiryName),
  });
  const activeDoc = fullInquiry || inquiry;
  const readOnly = Boolean(activeDoc && activeDoc.docstatus !== 0);

  const saveMutation = useSaveCustomerInquiry();
  const submitMutation = useSubmitCustomerInquiry();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [customer, setCustomer] = useState("");
  const [company, setCompany] = useState("");
  const [currency, setCurrency] = useState("PKR");
  const [inquiryDate, setInquiryDate] = useState("");
  const [requiredDate, setRequiredDate] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [incoterm, setIncoterm] = useState("");
  const [remarks, setRemarks] = useState("");
  const [items, setItems] = useState<CustomerInquiryItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const wasOpenRef = useRef(false);
  const hydratedKeyRef = useRef<string | null>(null);
  const savedDraftNameRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      hydratedKeyRef.current = null;
      savedDraftNameRef.current = null;
      return;
    }

    const docKey = fullInquiry
      ? `full:${fullInquiry.name}`
      : activeDoc
        ? `base:${activeDoc.name}`
        : "new";

    if (wasOpenRef.current && hydratedKeyRef.current === docKey) {
      return;
    }
    wasOpenRef.current = true;
    hydratedKeyRef.current = docKey;
    if (inquiry?.name) savedDraftNameRef.current = inquiry.name;

    const today = new Date().toISOString().split("T")[0]!;
    if (activeDoc) {
      setCustomer(activeDoc.customer || "");
      setCompany(activeDoc.company || companies[0]?.name || "");
      setCurrency(activeDoc.currency || "PKR");
      setInquiryDate(activeDoc.inquiry_date || today);
      setRequiredDate(activeDoc.required_date || "");
      setPaymentTerms(activeDoc.payment_terms || "");
      setIncoterm(activeDoc.incoterm || "");
      setRemarks(activeDoc.remarks || "");
      setItems(
        activeDoc.items?.length
          ? activeDoc.items
          : [{ item_code: "", item_name: "", brand: "", qty: 1, uom: "Nos", rate: 0 }],
      );
    } else {
      setCustomer("");
      setCompany(companies[0]?.name || "");
      setCurrency(companies[0]?.default_currency || "PKR");
      setInquiryDate(today);
      setRequiredDate("");
      setPaymentTerms("");
      setIncoterm("");
      setRemarks("");
      setItems([{ item_code: "", item_name: "", brand: "", qty: 1, uom: "Nos", rate: 0 }]);
    }
  }, [open, activeDoc, fullInquiry, inquiry?.name, companies]);

  useEffect(() => {
    if (open && !activeDoc && !company && companies[0]?.name) {
      setCompany(companies[0].name);
      if (companies[0].default_currency) setCurrency(companies[0].default_currency);
    }
  }, [open, activeDoc, company, companies]);

  async function handleSave(shouldSubmit = false) {
    if (!customer) {
      toast.error("Please select a customer");
      return;
    }
    const validItems = items.filter((i) => i.item_code);
    if (validItems.length === 0) {
      toast.error("Please add at least one item");
      return;
    }

    const payload: Record<string, unknown> = {
      customer,
      company,
      currency,
      inquiry_date: inquiryDate,
      required_date: requiredDate || undefined,
      payment_terms: paymentTerms || undefined,
      incoterm: incoterm || undefined,
      remarks: remarks || undefined,
      items: validItems.map((i) => ({
        item_code: i.item_code,
        item_name: i.item_name || i.item_code,
        brand: i.brand || undefined,
        qty: Number(i.qty) || 1,
        uom: i.uom || "Nos",
        rate: Number(i.rate) || 0,
      })),
    };

    if (shouldSubmit) setIsSubmitting(true);
    try {
      const saved = await saveMutation.mutateAsync({
        name: inquiry?.name || savedDraftNameRef.current || undefined,
        values: payload,
      });
      if (saved?.name) savedDraftNameRef.current = saved.name;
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
              <ClipboardList className="size-4 text-muted-foreground" />
            </div>
            <DialogTitle className="text-base font-semibold truncate">
              {activeDoc ? `Customer Inquiry: ${activeDoc.name}` : "New Customer Inquiry"}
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
              <Label className="text-xs text-muted-foreground">Company</Label>
              <Select value={company} onValueChange={setCompany} disabled={readOnly}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select company..." />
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
              <Label className="text-xs text-muted-foreground">Currency</Label>
              <Select value={currency} onValueChange={setCurrency} disabled={readOnly}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {currencies.map((c) => (
                    <SelectItem key={c.name} value={c.name} className="text-xs">
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Inquiry Date</Label>
              <Input
                type="date"
                value={inquiryDate}
                disabled={readOnly}
                onChange={(e) => setInquiryDate(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Required Date</Label>
              <Input
                type="date"
                value={requiredDate}
                disabled={readOnly}
                onChange={(e) => setRequiredDate(e.target.value)}
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Payment Terms</Label>
              <Select
                value={paymentTerms || "__none__"}
                disabled={readOnly}
                onValueChange={(v) => setPaymentTerms(v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">
                    — None —
                  </SelectItem>
                  {indentTerms.map((t) => (
                    <SelectItem key={t} value={t} className="text-xs">
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Incoterm</Label>
              <Select
                value={incoterm || "__none__"}
                disabled={readOnly}
                onValueChange={(v) => setIncoterm(v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">
                    — None —
                  </SelectItem>
                  {incoterms.map((i) => (
                    <SelectItem key={i.name} value={i.name} className="text-xs">
                      {i.title || i.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Items */}
          <div className="space-y-2 rounded-lg border border-border/60 p-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Inquiry Items</Label>
              {!readOnly && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() =>
                    setItems((curr) => [
                      ...curr,
                      { item_code: "", item_name: "", brand: "", qty: 1, uom: "Nos", rate: 0 },
                    ])
                  }
                >
                  <Plus className="size-3.5" /> Add Item
                </Button>
              )}
            </div>

            <div className="overflow-x-auto">
              <Table className="min-w-[680px]">
                <TableHeader>
                  <TableRow className="text-[11px]">
                    <TableHead>Item</TableHead>
                    <TableHead>Brand</TableHead>
                    <TableHead className="w-[90px]">Qty</TableHead>
                    <TableHead className="w-[110px]">UOM</TableHead>
                    <TableHead className="w-[110px]">Rate</TableHead>
                    {!readOnly && <TableHead className="w-[40px]" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((row, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="py-1.5">
                        <Select
                          value={row.item_code}
                          disabled={readOnly}
                          onValueChange={(val) => {
                            const found = catalogItems.find((c) => (c.item_code || c.name) === val);
                            setItems((curr) =>
                              curr.map((it, i) =>
                                i === idx
                                  ? {
                                      ...it,
                                      item_code: val,
                                      item_name: found?.item_name || val,
                                      uom: found?.stock_uom || it.uom || "Nos",
                                      rate: Number(found?.standard_rate || it.rate || 0),
                                    }
                                  : it,
                              ),
                            );
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Select item..." />
                          </SelectTrigger>
                          <SelectContent className="max-h-56">
                            {catalogItems.map((it) => (
                              <SelectItem
                                key={it.item_code || it.name}
                                value={it.item_code || it.name}
                                className="text-xs"
                              >
                                {it.item_name || it.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Select
                          value={row.brand || "__none__"}
                          disabled={readOnly}
                          onValueChange={(v) =>
                            setItems((curr) =>
                              curr.map((it, i) =>
                                i === idx ? { ...it, brand: v === "__none__" ? "" : v } : it,
                              ),
                            )
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Brand" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__" className="text-xs text-muted-foreground">
                              —
                            </SelectItem>
                            {brands.map((b) => (
                              <SelectItem key={b} value={b} className="text-xs">
                                {b}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          disabled={readOnly}
                          value={row.qty}
                          onChange={(e) =>
                            setItems((curr) =>
                              curr.map((it, i) =>
                                i === idx ? { ...it, qty: Number(e.target.value) } : it,
                              ),
                            )
                          }
                          className="h-8 text-xs"
                        />
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Select
                          value={row.uom || "Nos"}
                          disabled={readOnly}
                          onValueChange={(v) =>
                            setItems((curr) =>
                              curr.map((it, i) => (i === idx ? { ...it, uom: v } : it)),
                            )
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {[...new Set([row.uom || "Nos", ...uoms])].map((u) => (
                              <SelectItem key={u} value={u} className="text-xs">
                                {u}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          disabled={readOnly}
                          value={row.rate ?? 0}
                          onChange={(e) =>
                            setItems((curr) =>
                              curr.map((it, i) =>
                                i === idx ? { ...it, rate: Number(e.target.value) } : it,
                              ),
                            )
                          }
                          className="h-8 text-xs"
                        />
                      </TableCell>
                      {!readOnly && (
                        <TableCell className="py-1.5 text-right">
                          {items.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => setItems((curr) => curr.filter((_, i) => i !== idx))}
                              className="size-7 text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Remarks</Label>
            <Textarea
              rows={3}
              disabled={readOnly}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Enter inquiry remarks..."
              className="text-xs"
            />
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
                {inquiry ? "Update Draft" : "Save Draft"}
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
                {inquiry ? "Submit" : "Create & Submit"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
