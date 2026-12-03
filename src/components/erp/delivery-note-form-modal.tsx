import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Maximize2, Minimize2, Plus, Trash2, Truck, X } from "lucide-react";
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
import { customersListOptions, itemsListOptions } from "@/hooks/use-quotations";
import { companiesListOptions, sellingPriceListsOptions } from "@/hooks/use-sales-orders";
import {
  deliveryNoteDetailOptions,
  useSaveDeliveryNote,
  useSubmitDeliveryNote,
} from "@/hooks/use-erp-modules";
import * as api from "@/lib/api";
import * as erpApi from "@/lib/erp-modules-api";
import type { DeliveryNoteItem, DeliveryNoteRecord } from "@/lib/erp-modules-api";
import { cn } from "@/lib/utils";

interface DeliveryNoteFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deliveryNote?: DeliveryNoteRecord | null;
}

export function DeliveryNoteFormModal({
  open,
  onOpenChange,
  deliveryNote,
}: DeliveryNoteFormModalProps) {
  const { data: customers = [] } = useQuery(customersListOptions());
  const { data: companies = [] } = useQuery(companiesListOptions());
  const { data: priceLists = [] } = useQuery(sellingPriceListsOptions());
  const { data: catalogItems = [] } = useQuery(itemsListOptions());

  const { data: warehouses = [] } = useQuery({
    queryKey: ["erp", "warehouses"],
    queryFn: erpApi.listWarehouses,
    staleTime: 30 * 60 * 1000,
    enabled: open,
  });
  const { data: suppliers = [] } = useQuery({
    queryKey: ["erp", "suppliers"],
    queryFn: erpApi.listSuppliers,
    staleTime: 30 * 60 * 1000,
    enabled: open,
  });
  const { data: drivers = [] } = useQuery({
    queryKey: ["erp", "drivers"],
    queryFn: erpApi.listDrivers,
    staleTime: 30 * 60 * 1000,
    enabled: open,
  });
  const { data: taxTemplates = [] } = useQuery({
    queryKey: ["erp", "tax-templates"],
    queryFn: erpApi.listSalesTaxTemplates,
    staleTime: 30 * 60 * 1000,
    enabled: open,
  });

  const dnName = deliveryNote?.name || "";
  const { data: fullDn, isLoading } = useQuery({
    ...deliveryNoteDetailOptions(dnName),
    enabled: Boolean(open && dnName),
  });
  const activeDoc = fullDn || deliveryNote;
  const readOnly = Boolean(activeDoc && activeDoc.docstatus !== 0);

  const saveMutation = useSaveDeliveryNote();
  const submitMutation = useSubmitDeliveryNote();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [customer, setCustomer] = useState("");
  const [company, setCompany] = useState("");
  const [postingDate, setPostingDate] = useState("");
  const [setWarehouse, setSetWarehouse] = useState("");
  const [priceList, setPriceList] = useState("");
  const [transporter, setTransporter] = useState("");
  const [driver, setDriver] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [lrNo, setLrNo] = useState("");
  const [taxTemplate, setTaxTemplate] = useState("");
  const [items, setItems] = useState<DeliveryNoteItem[]>([]);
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

    const docKey = fullDn ? `full:${fullDn.name}` : activeDoc ? `base:${activeDoc.name}` : "new";
    if (wasOpenRef.current && hydratedKeyRef.current === docKey) {
      return;
    }
    wasOpenRef.current = true;
    hydratedKeyRef.current = docKey;
    if (deliveryNote?.name) savedDraftNameRef.current = deliveryNote.name;

    const today = new Date().toISOString().split("T")[0]!;
    if (activeDoc) {
      setCustomer(activeDoc.customer || "");
      setCompany(activeDoc.company || companies[0]?.name || "");
      setPostingDate(activeDoc.posting_date || today);
      setSetWarehouse(activeDoc.set_warehouse || companies[0]?.default_warehouse || "");
      setPriceList(activeDoc.selling_price_list || "Standard Selling");
      setTransporter(activeDoc.transporter || "");
      setDriver(activeDoc.driver || "");
      setVehicleNo(activeDoc.vehicle_no || "");
      setLrNo(activeDoc.lr_no || "");
      setTaxTemplate(activeDoc.taxes_and_charges || "");
      setItems(
        activeDoc.items?.length
          ? activeDoc.items
          : [{ item_code: "", item_name: "", qty: 1, uom: "Nos", rate: 0 }],
      );
    } else {
      setCustomer("");
      setCompany(companies[0]?.name || "");
      setPostingDate(today);
      setSetWarehouse(companies[0]?.default_warehouse || "");
      setPriceList(priceLists[0]?.name || "Standard Selling");
      setTransporter("");
      setDriver("");
      setVehicleNo("");
      setLrNo("");
      setTaxTemplate("");
      setItems([{ item_code: "", item_name: "", qty: 1, uom: "Nos", rate: 0 }]);
    }
  }, [open, activeDoc, fullDn, deliveryNote?.name, companies, priceLists]);

  useEffect(() => {
    if (open && !activeDoc && !company && companies[0]?.name) {
      setCompany(companies[0].name);
      if (!setWarehouse && companies[0].default_warehouse) {
        setSetWarehouse(companies[0].default_warehouse);
      }
    }
  }, [open, activeDoc, company, setWarehouse, companies]);

  const companyWarehouses = useMemo(
    () => (company ? warehouses.filter((w) => !w.company || w.company === company) : warehouses),
    [warehouses, company],
  );

  const subtotal = useMemo(
    () => items.reduce((sum, i) => sum + (Number(i.qty) || 0) * (Number(i.rate) || 0), 0),
    [items],
  );

  async function handleItemSelect(idx: number, itemCode: string) {
    const found = catalogItems.find((c) => (c.item_code || c.name) === itemCode);
    const defaultUom = found?.stock_uom || "Nos";
    const defaultRate = Number(found?.standard_rate || 0);
    setItems((curr) =>
      curr.map((it, i) =>
        i === idx
          ? {
              ...it,
              item_code: itemCode,
              item_name: found?.item_name || itemCode,
              uom: defaultUom,
              stock_uom: defaultUom,
              rate: defaultRate,
            }
          : it,
      ),
    );
    if (priceList) {
      const prices = await api.getItemPrices(itemCode, priceList);
      if (prices[0]?.price_list_rate != null) {
        setItems((curr) =>
          curr.map((it, i) =>
            i === idx && it.item_code === itemCode
              ? { ...it, rate: Number(prices[0]!.price_list_rate) }
              : it,
          ),
        );
      }
    }
  }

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
      posting_date: postingDate,
      set_warehouse: setWarehouse || undefined,
      selling_price_list: priceList || undefined,
      transporter: transporter || undefined,
      driver: driver || undefined,
      vehicle_no: vehicleNo || undefined,
      lr_no: lrNo || undefined,
      taxes_and_charges: taxTemplate || undefined,
      items: validItems.map((i) => ({
        item_code: i.item_code,
        item_name: i.item_name || i.item_code,
        qty: Number(i.qty) || 1,
        uom: i.uom || i.stock_uom || "Nos",
        stock_uom: i.stock_uom || i.uom || "Nos",
        warehouse: i.warehouse || setWarehouse || undefined,
        rate: Number(i.rate) || 0,
      })),
    };

    if (shouldSubmit) setIsSubmitting(true);
    try {
      const saved = await saveMutation.mutateAsync({
        name: deliveryNote?.name || savedDraftNameRef.current || undefined,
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
            : "w-[96vw] sm:max-w-4xl lg:max-w-5xl max-h-[92vh] rounded-xl",
        )}
      >
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 border-b border-border/60 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-7 items-center justify-center rounded-md bg-muted/60 text-foreground shrink-0">
              <Truck className="size-4 text-muted-foreground" />
            </div>
            <DialogTitle className="text-base font-semibold truncate">
              {activeDoc ? `Delivery Note: ${activeDoc.name}` : "New Delivery Note"}
            </DialogTitle>
            {activeDoc && (
              <ErpStatusBadge status={activeDoc.status} docstatus={activeDoc.docstatus} />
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
              <Label className="text-xs text-muted-foreground">Source Warehouse</Label>
              <Select
                value={setWarehouse || "__none__"}
                disabled={readOnly}
                onValueChange={(v) => setSetWarehouse(v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select warehouse..." />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">
                    — None —
                  </SelectItem>
                  {companyWarehouses.map((w) => (
                    <SelectItem key={w.name} value={w.name} className="text-xs">
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Price List</Label>
              <Select value={priceList} onValueChange={setPriceList} disabled={readOnly}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {priceLists.map((p) => (
                    <SelectItem key={p.name} value={p.name} className="text-xs">
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Transporter (Supplier)</Label>
              <Select
                value={transporter || "__none__"}
                disabled={readOnly}
                onValueChange={(v) => setTransporter(v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select transporter..." />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">
                    — None —
                  </SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.name} value={s.name} className="text-xs">
                      {s.supplier_name || s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Driver</Label>
              <Select
                value={driver || "__none__"}
                disabled={readOnly}
                onValueChange={(v) => setDriver(v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select driver..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">
                    — None —
                  </SelectItem>
                  {drivers.map((d) => (
                    <SelectItem key={d} value={d} className="text-xs">
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Vehicle No</Label>
              <Input
                value={vehicleNo}
                disabled={readOnly}
                onChange={(e) => setVehicleNo(e.target.value)}
                placeholder="e.g. LEA-1234"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Transport Receipt (LR No)</Label>
              <Input
                value={lrNo}
                disabled={readOnly}
                onChange={(e) => setLrNo(e.target.value)}
                placeholder="Bilty / LR No"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label className="text-xs text-muted-foreground">
                Sales Taxes &amp; Charges Template
              </Label>
              <Select
                value={taxTemplate || "__none__"}
                disabled={readOnly}
                onValueChange={(v) => setTaxTemplate(v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder="Select tax template..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__" className="text-xs text-muted-foreground">
                    — None —
                  </SelectItem>
                  {taxTemplates.map((t) => (
                    <SelectItem key={t.name} value={t.name} className="text-xs">
                      {t.title || t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Items Table */}
          <div className="space-y-2 rounded-lg border border-border/60 p-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Delivered Items</Label>
              {!readOnly && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() =>
                    setItems((curr) => [
                      ...curr,
                      { item_code: "", item_name: "", qty: 1, uom: "Nos", rate: 0 },
                    ])
                  }
                >
                  <Plus className="size-3.5" /> Add Row
                </Button>
              )}
            </div>

            <div className="overflow-x-auto">
              <Table className="min-w-[620px]">
                <TableHeader>
                  <TableRow className="text-[11px]">
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[90px]">Qty</TableHead>
                    <TableHead className="w-[100px]">UOM</TableHead>
                    <TableHead className="w-[110px]">Rate</TableHead>
                    <TableHead className="w-[110px] text-right">Amount</TableHead>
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
                          onValueChange={(val) => void handleItemSelect(idx, val)}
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
                        <Input
                          value={row.uom || "Nos"}
                          disabled={readOnly}
                          onChange={(e) =>
                            setItems((curr) =>
                              curr.map((it, i) =>
                                i === idx ? { ...it, uom: e.target.value } : it,
                              ),
                            )
                          }
                          className="h-8 text-xs"
                        />
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          disabled={readOnly}
                          value={row.rate}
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
                      <TableCell className="py-1.5 text-right text-xs font-semibold tabular-nums">
                        {((Number(row.qty) || 0) * (Number(row.rate) || 0)).toLocaleString()}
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

            <div className="flex justify-end pt-2 border-t border-border/40 text-xs font-semibold">
              Subtotal: {activeDoc?.currency || "PKR"} {subtotal.toLocaleString()}
              {activeDoc?.grand_total != null && readOnly && (
                <span className="ml-4">
                  Grand Total: {activeDoc.currency || "PKR"}{" "}
                  {Number(activeDoc.grand_total).toLocaleString()}
                </span>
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
                {deliveryNote ? "Update Draft" : "Save Draft"}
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
                {deliveryNote ? "Submit" : "Create & Submit"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
