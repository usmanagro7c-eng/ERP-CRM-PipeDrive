import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Maximize2, Minimize2, Plus, Printer, Trash2, Truck, X } from "lucide-react";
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
import { customersListOptions, itemsListOptions } from "@/hooks/use-quotations";
import { companiesListOptions, sellingPriceListsOptions } from "@/hooks/use-sales-orders";
import {
  deliveryNoteDetailOptions,
  useSaveDeliveryNote,
  useSubmitDeliveryNote,
} from "@/hooks/use-erp-modules";
import * as api from "@/lib/api";
import * as erpApi from "@/lib/erp-modules-api";
import type {
  DeliveryNoteAddress,
  DeliveryNoteItem,
  DeliveryNoteRecord,
  DeliveryNoteTax,
} from "@/lib/erp-modules-api";
import { cn } from "@/lib/utils";

interface DeliveryNoteInitialValues {
  customer?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deliveryNote?: DeliveryNoteRecord | null;
  initialValues?: DeliveryNoteInitialValues | null;
}

interface ItemRow {
  id: number;
  item_code: string;
  item_name: string;
  qty: string;
  uom: string;
  stock_uom: string;
  conversion_factor: number;
  totalQty: string;
  warehouse: string;
  packageCount: string;
  packageType: string;
  rate: string;
  amount: string;
}

function newRow(id: number, warehouse = ""): ItemRow {
  return {
    id,
    item_code: "",
    item_name: "",
    qty: "1",
    uom: "Nos",
    stock_uom: "Nos",
    conversion_factor: 1,
    totalQty: "1",
    warehouse,
    packageCount: "",
    packageType: "",
    rate: "0",
    amount: "0",
  };
}

function toNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function amountText(value: number, currency = ""): string {
  const amount = Number.isFinite(value) ? value : 0;
  return `${currency ? `${currency} ` : ""}${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

export function DeliveryNoteFormModal({ open, onOpenChange, deliveryNote, initialValues }: Props) {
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
  const { data: transporters = [] } = useQuery({
    queryKey: ["erp", "transporters"],
    queryFn: erpApi.listTransporters,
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
  const [customerAddress, setCustomerAddress] = useState("");
  const [shippingAddress, setShippingAddress] = useState("");
  const [addresses, setAddresses] = useState<DeliveryNoteAddress[]>([]);
  const [contact, setContact] = useState("");
  const [adda, setAdda] = useState("");
  const [forTransporter, setForTransporter] = useState("");
  const [transporter, setTransporter] = useState("");
  const [driver, setDriver] = useState("");
  const [driverName, setDriverName] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [lrNo, setLrNo] = useState("");
  const [lrDate, setLrDate] = useState("");
  const [poNo, setPoNo] = useState("");
  const [poDate, setPoDate] = useState("");
  const [rentAmount, setRentAmount] = useState("");
  const [rentStatus, setRentStatus] = useState("");
  const [terms, setTerms] = useState("");
  const [remarks, setRemarks] = useState("");
  const [taxTemplate, setTaxTemplate] = useState("");
  const [taxRows, setTaxRows] = useState<DeliveryNoteTax[]>([]);
  const [rows, setRows] = useState<ItemRow[]>([newRow(1)]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const wasOpenRef = useRef(false);
  const hydratedKeyRef = useRef<string | null>(null);
  const savedDraftNameRef = useRef<string | null>(null);
  const nextId = useRef(2);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      hydratedKeyRef.current = null;
      savedDraftNameRef.current = null;
      return;
    }
    const docKey = fullDn ? `full:${fullDn.name}` : activeDoc ? `base:${activeDoc.name}` : "new";
    if (wasOpenRef.current && hydratedKeyRef.current === docKey) return;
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
      setCustomerAddress(activeDoc.customer_address || "");
      setShippingAddress(activeDoc.shipping_address_name || "");
      setContact(activeDoc.custom_contact_number || "");
      setAdda(activeDoc.custom_adda_name || "");
      setForTransporter(activeDoc.custom_for_transporter || "");
      setTransporter(activeDoc.transporter || "");
      setDriver(activeDoc.driver || "");
      setDriverName(activeDoc.driver_name || "");
      setVehicleNo(activeDoc.vehicle_no || "");
      setLrNo(activeDoc.lr_no || "");
      setLrDate(activeDoc.lr_date || "");
      setPoNo(activeDoc.po_no || "");
      setPoDate(activeDoc.po_date || "");
      setRentAmount(
        activeDoc.custom_rent_amount == null ? "" : String(activeDoc.custom_rent_amount),
      );
      const rs = String(activeDoc.custom_rent_status || "").toLowerCase();
      setRentStatus(rs.includes("paid") ? "paid" : rs.includes("pending") ? "pending" : "");
      setTerms(activeDoc.terms || "");
      setRemarks(activeDoc.remarks || "");
      setTaxTemplate(activeDoc.taxes_and_charges || "");
      setTaxRows(activeDoc.taxes ?? []);
      const mapped = (
        activeDoc.items?.length
          ? activeDoc.items
          : [{ item_code: "", item_name: "", qty: 1, uom: "Nos", rate: 0 }]
      ).map((it, i) => {
        const qty = toNum(it.qty) || 1;
        const conv = toNum(it.conversion_factor) || 1;
        return {
          id: i + 1,
          item_code: it.item_code || "",
          item_name: it.item_name || it.item_code || "",
          qty: String(qty),
          uom: it.uom || it.stock_uom || "Nos",
          stock_uom: it.stock_uom || it.uom || "Nos",
          conversion_factor: conv,
          totalQty: String(toNum(it.total_qty) || qty * conv),
          warehouse: it.warehouse || "",
          packageCount: it.custom_package_count == null ? "" : String(it.custom_package_count),
          packageType: it.custom_package_type || "",
          rate: String(toNum(it.rate)),
          amount: String(toNum(it.amount) || qty * toNum(it.rate)),
        } as ItemRow;
      });
      nextId.current = mapped.length + 1;
      setRows(mapped);
    } else {
      setCustomer("");
      setCompany(companies[0]?.name || "");
      setPostingDate(today);
      setSetWarehouse(companies[0]?.default_warehouse || "");
      setPriceList(priceLists[0]?.name || "Standard Selling");
      setCustomerAddress("");
      setShippingAddress("");
      setContact("");
      setAdda("");
      setForTransporter("");
      setTransporter("");
      setDriver("");
      setDriverName("");
      setVehicleNo("");
      setLrNo("");
      setLrDate("");
      setPoNo("");
      setPoDate("");
      setRentAmount("");
      setRentStatus("");
      setTerms("");
      setRemarks("");
      setTaxTemplate("");
      setTaxRows([]);
      nextId.current = 2;
      setRows([newRow(1, companies[0]?.default_warehouse || "")]);
    }
  }, [open, activeDoc, fullDn, deliveryNote?.name, companies, priceLists]);

  useEffect(() => {
    if (open && !activeDoc && !company && companies[0]?.name) {
      setCompany(companies[0].name);
      if (!setWarehouse && companies[0].default_warehouse)
        setSetWarehouse(companies[0].default_warehouse);
    }
  }, [open, activeDoc, company, setWarehouse, companies]);

  useEffect(() => {
    if (!open || !customer) {
      setAddresses([]);
      return;
    }
    let active = true;
    void erpApi
      .getCustomerAddresses(customer)
      .then((list) => {
        if (!active) return;
        setAddresses(list);
        if (!customerAddress && list.length) {
          const billing =
            list.find((a) => a.address_type?.toLowerCase().includes("billing")) ??
            list.find((a) => Number(a.is_primary_address) === 1) ??
            list[0];
          const shipping =
            list.find((a) => a.address_type?.toLowerCase().includes("shipping")) ??
            list.find((a) => Number(a.is_shipping_address) === 1) ??
            billing;
          if (billing) setCustomerAddress((v) => v || billing.name);
          if (shipping) setShippingAddress((v) => v || shipping.name);
        }
      })
      .catch(() => {
        if (active) setAddresses([]);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, customer]);

  useEffect(() => {
    if (!open || !taxTemplate) {
      if (!taxTemplate) setTaxRows([]);
      return;
    }
    let active = true;
    void erpApi
      .getSalesTaxTemplate(taxTemplate)
      .then((tpl) => {
        if (active) setTaxRows(tpl?.taxes ?? []);
      })
      .catch(() => {
        if (active) setTaxRows([]);
      });
    return () => {
      active = false;
    };
  }, [open, taxTemplate]);

  const companyWarehouses = useMemo(
    () => (company ? warehouses.filter((w) => !w.company || w.company === company) : warehouses),
    [warehouses, company],
  );
  const subtotal = useMemo(
    () => rows.reduce((sum, r) => sum + toNum(r.qty) * toNum(r.rate), 0),
    [rows],
  );
  const totalQty = useMemo(() => rows.reduce((sum, r) => sum + toNum(r.qty), 0), [rows]);
  const displayedTaxes = useMemo(() => {
    let running = subtotal;
    let previousTax = 0;
    return taxRows.map((row) => {
      const type = row.charge_type ?? "On Net Total";
      const rate = toNum(row.rate);
      const tax =
        type === "Actual"
          ? toNum(row.tax_amount)
          : type === "On Previous Row Amount"
            ? (previousTax * rate) / 100
            : type === "On Previous Row Total"
              ? (running * rate) / 100
              : type === "On Item Quantity"
                ? totalQty * rate
                : (subtotal * rate) / 100;
      running += tax;
      previousTax = tax;
      return { ...row, tax_amount: tax, total: running };
    });
  }, [taxRows, subtotal, totalQty]);
  const taxesTotal = displayedTaxes.reduce((s, r) => s + toNum(r.tax_amount), 0);
  const total = subtotal + taxesTotal;
  const selectedBilling = addresses.find((a) => a.name === customerAddress);
  const selectedShipping = addresses.find((a) => a.name === shippingAddress);
  const currency =
    companies.find((c) => c.name === company)?.default_currency || activeDoc?.currency || "PKR";

  function updateRow(id: number, patch: Partial<ItemRow>) {
    setRows((curr) =>
      curr.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        const qty = toNum(next.qty);
        const rate = toNum(next.rate);
        const conv = toNum(next.conversion_factor) || 1;
        next.amount = String(qty * rate);
        next.totalQty = String(qty * conv);
        return next;
      }),
    );
  }

  async function handleItemSelect(id: number, itemCode: string) {
    const found = catalogItems.find((c) => (c.item_code || c.name) === itemCode);
    const uom = found?.stock_uom || "Nos";
    updateRow(id, {
      item_code: itemCode,
      item_name: found?.item_name || itemCode,
      uom,
      stock_uom: uom,
      conversion_factor: 1,
      rate: String(toNum(found?.standard_rate)),
      packageType: "",
    });
    if (priceList) {
      try {
        const prices = await api.getItemPrices(itemCode, priceList);
        if (prices[0]?.price_list_rate != null)
          updateRow(id, { rate: String(toNum(prices[0].price_list_rate)) });
      } catch {
        /* ignore */
      }
    }
  }

  function printAdaParchi() {
    const win = window.open("", "_blank", "width=900,height=1000");
    if (!win) {
      toast.error("Print window blocked. Allow pop-ups and try again.");
      return;
    }
    const esc = (v: unknown) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const num = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) ? n.toLocaleString() : "";
    };
    const printRows = rows.filter((r) => r.item_code || r.qty || r.packageCount);
    const body = printRows
      .map(
        (r) =>
          `<tr><td class="n">${esc(num(r.packageCount))}</td><td>${esc(r.packageType)}</td><td>${esc(r.item_name || r.item_code)}</td><td class="n">${esc(num(r.totalQty))}</td></tr>`,
      )
      .join("");
    const totalPkg = printRows.reduce((s, r) => s + toNum(r.packageCount), 0);
    const totalW = printRows.reduce((s, r) => s + toNum(r.totalQty), 0);
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Ada Parchi ${esc(activeDoc?.name || "Draft")}</title><style>@page{size:A4;margin:12mm}body{font-family:Arial,sans-serif;color:#111}h1{text-align:center}table{width:100%;border-collapse:collapse}th,td{border:1px solid #111;padding:6px;text-align:center}.n{text-align:right} .meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}</style></head><body><h1>Ada Parchi</h1><div class="meta"><div><b>No:</b> ${esc(activeDoc?.name || "—")}</div><div><b>Date:</b> ${esc(postingDate)}</div><div><b>Customer:</b> ${esc(customer)}</div><div><b>Contact:</b> ${esc(contact)}</div><div><b>Ada:</b> ${esc(adda)}</div><div><b>For:</b> ${esc(forTransporter)}</div></div><table><thead><tr><th>Nag</th><th>Bharati</th><th>Item</th><th>Total Weight</th></tr></thead><tbody>${body}</tbody><tfoot><tr><td colspan="4"><b>Total Nag:</b> ${esc(num(totalPkg))} &nbsp; <b>Total Weight:</b> ${esc(num(totalW))}</td></tr></tfoot></table><p><b>Rickshaw Fare:</b> ${esc(rentAmount)} &nbsp; <b>Status:</b> ${esc(rentStatus)}</p><p><b>Remarks:</b> ${esc(remarks)}</p></body></html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.onload = () => {
      win.focus();
      win.print();
    };
  }

  async function handleSave(shouldSubmit = false) {
    if (!customer) {
      toast.error("Please select a customer");
      return;
    }
    const valid = rows.filter((r) => r.item_code);
    if (!valid.length) {
      toast.error("Please add at least one item");
      return;
    }
    const companyDoc = companies.find((c) => c.name === company);
    const priceListDoc = priceLists.find((p) => p.name === priceList);

    const items = valid.map((r) => ({
      item_code: r.item_code,
      item_name: r.item_name || r.item_code,
      qty: toNum(r.qty) || 1,
      uom: r.uom || r.stock_uom || "Nos",
      stock_uom: r.stock_uom || r.uom || "Nos",
      conversion_factor: toNum(r.conversion_factor) || 1,
      total_qty: toNum(r.totalQty) || (toNum(r.qty) || 1) * (toNum(r.conversion_factor) || 1),
      custom_package_count: r.packageCount === "" ? 0 : toNum(r.packageCount),
      custom_package_type: r.packageType || null,
      warehouse: r.warehouse || setWarehouse || null,
      rate: toNum(r.rate),
      amount: (toNum(r.qty) || 1) * toNum(r.rate),
    }));

    const payload: Record<string, unknown> = {
      customer,
      company,
      posting_date: postingDate,
      set_warehouse: setWarehouse || null,
      selling_price_list: priceList || null,
      price_list_currency: priceListDoc?.currency || undefined,
      currency: companyDoc?.default_currency || undefined,
      customer_address: customerAddress || null,
      shipping_address_name: shippingAddress || null,
      address_display: erpApi.deliveryNoteAddressText(selectedBilling),
      shipping_address: erpApi.deliveryNoteAddressText(selectedShipping),
      custom_contact_number: contact || "",
      custom_adda_name: adda || "",
      custom_for_transporter: forTransporter || "",
      custom_party_name: customer || "",
      custom_rent_amount: rentAmount === "" ? 0 : toNum(rentAmount),
      custom_rent_status:
        rentStatus === "paid" ? "Paid" : rentStatus === "pending" ? "Pending" : "",
      transporter: transporter || null,
      driver: driver || null,
      driver_name: driverName || "",
      vehicle_no: vehicleNo || "",
      lr_no: lrNo || "",
      lr_date: lrDate || null,
      po_no: poNo || null,
      po_date: poDate || null,
      taxes_and_charges: taxTemplate || null,
      taxes: displayedTaxes.map(({ tax_amount: _a, total: _t, ...tax }) => tax),
      terms: terms || null,
      remarks: remarks || "",
      items,
    };

    if (shouldSubmit) setIsSubmitting(true);
    try {
      const saved = await saveMutation.mutateAsync({
        name: deliveryNote?.name || savedDraftNameRef.current || undefined,
        values: payload,
      });
      if (saved?.name) {
        savedDraftNameRef.current = saved.name;
        if (!deliveryNote?.name && saved.custom_reference_no !== saved.name) {
          try {
            await erpApi.saveDeliveryNote({ custom_reference_no: saved.name }, saved.name);
          } catch {
            /* non-blocking */
          }
        }
      }
      if (shouldSubmit && saved?.name) await submitMutation.mutateAsync(saved.name);
      onOpenChange(false);
    } catch {
      /* hooks toast */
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
            : "w-[96vw] sm:max-w-[95vw] lg:max-w-[1600px] max-h-[94vh] rounded-xl",
        )}
      >
        <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-3 border-b border-border/60 gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex size-7 items-center justify-center rounded-md bg-muted/60 shrink-0">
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
          <div className="space-y-3">
            <Label className="text-xs font-semibold">Delivery Note Details</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs text-muted-foreground">Customer *</Label>
                <Select
                  value={customer}
                  onValueChange={(v) => {
                    setCustomer(v);
                    const c = customers.find((x) => x.name === v);
                    const rec = c as Record<string, unknown> | undefined;
                    setContact(String(rec?.["mobile_no"] || rec?.["phone"] || ""));
                  }}
                  disabled={readOnly}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select customer..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {customers.map((c) => (
                      <SelectItem key={c.name} value={c.name} className="text-xs">
                        {String((c as Record<string, unknown>)["customer_name"] || c.name)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Date *</Label>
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
                <Label className="text-xs text-muted-foreground">Tax Template</Label>
                <Select
                  value={taxTemplate || "__none__"}
                  disabled={readOnly}
                  onValueChange={(v) => setTaxTemplate(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="No tax template" />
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
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Customer Contact</Label>
                <Input
                  value={contact}
                  disabled={readOnly}
                  onChange={(e) => setContact(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Billing Address</Label>
                <Select
                  value={customerAddress || "__none__"}
                  disabled={readOnly || !customer}
                  onValueChange={(v) => setCustomerAddress(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select billing address..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      — None —
                    </SelectItem>
                    {addresses.map((a) => (
                      <SelectItem key={a.name} value={a.name} className="text-xs">
                        {erpApi.deliveryNoteAddressLabel(a)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Shipping Address</Label>
                <Select
                  value={shippingAddress || "__none__"}
                  disabled={readOnly || !customer}
                  onValueChange={(v) => setShippingAddress(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select shipping address..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      — None —
                    </SelectItem>
                    {addresses.map((a) => (
                      <SelectItem key={a.name} value={a.name} className="text-xs">
                        {erpApi.deliveryNoteAddressLabel(a)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {(selectedBilling || selectedShipping) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {selectedBilling && (
                  <div className="rounded-md border bg-muted/20 p-2 text-xs">
                    <div className="font-medium text-muted-foreground mb-1">Billing Address</div>
                    <div className="whitespace-pre-line">
                      {erpApi.deliveryNoteAddressText(selectedBilling)}
                    </div>
                  </div>
                )}
                {selectedShipping && (
                  <div className="rounded-md border bg-muted/20 p-2 text-xs">
                    <div className="font-medium text-muted-foreground mb-1">Shipping Address</div>
                    <div className="whitespace-pre-line">
                      {erpApi.deliveryNoteAddressText(selectedShipping)}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2 rounded-lg border border-border/60 p-3">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-semibold">Items</Label>
              {!readOnly && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1"
                  onClick={() => setRows((c) => [...c, newRow(nextId.current++, setWarehouse)])}
                >
                  <Plus className="size-3.5" /> Add Item
                </Button>
              )}
            </div>
            <div className="overflow-x-auto">
              <Table className="min-w-[980px]">
                <TableHeader>
                  <TableRow className="text-[11px]">
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[80px]">Qty</TableHead>
                    <TableHead className="w-[80px]">Packages</TableHead>
                    <TableHead className="w-[90px]">UOM</TableHead>
                    <TableHead className="w-[100px]">Rate</TableHead>
                    <TableHead className="w-[100px]">Amount</TableHead>
                    <TableHead className="w-[140px]">Warehouse</TableHead>
                    {!readOnly && <TableHead className="w-[40px]" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="py-1.5">
                        <Select
                          value={row.item_code}
                          disabled={readOnly}
                          onValueChange={(v) => void handleItemSelect(row.id, v)}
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
                          onChange={(e) => updateRow(row.id, { qty: e.target.value })}
                          className="h-8 text-xs"
                        />
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Input
                          type="number"
                          min="0"
                          step="any"
                          disabled={readOnly}
                          value={row.packageCount}
                          onChange={(e) => updateRow(row.id, { packageCount: e.target.value })}
                          className="h-8 text-xs"
                        />
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Input
                          value={row.uom}
                          disabled={readOnly}
                          onChange={(e) => updateRow(row.id, { uom: e.target.value })}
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
                          onChange={(e) => updateRow(row.id, { rate: e.target.value })}
                          className="h-8 text-xs"
                        />
                      </TableCell>
                      <TableCell className="py-1.5 text-right text-xs font-semibold tabular-nums">
                        {toNum(row.amount).toLocaleString()}
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Select
                          value={row.warehouse || "__none__"}
                          disabled={readOnly}
                          onValueChange={(v) =>
                            updateRow(row.id, { warehouse: v === "__none__" ? "" : v })
                          }
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Source" />
                          </SelectTrigger>
                          <SelectContent className="max-h-56">
                            <SelectItem value="__none__" className="text-xs text-muted-foreground">
                              Source warehouse
                            </SelectItem>
                            {companyWarehouses.map((w) => (
                              <SelectItem key={w.name} value={w.name} className="text-xs">
                                {w.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      {!readOnly && (
                        <TableCell className="py-1.5 text-right">
                          {rows.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => setRows((c) => c.filter((r) => r.id !== row.id))}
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
            {displayedTaxes.length > 0 && (
              <div className="overflow-x-auto rounded-md border mt-2">
                <Table className="min-w-[360px]">
                  <TableHeader>
                    <TableRow className="text-[11px]">
                      <TableHead>Tax / Charge</TableHead>
                      <TableHead>Rate</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {displayedTaxes.map((t, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-xs">
                          {t.description || t.account_head || "Tax"}
                        </TableCell>
                        <TableCell className="text-xs">{toNum(t.rate)}%</TableCell>
                        <TableCell className="text-xs text-right">
                          {amountText(toNum(t.tax_amount), currency)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-4 pt-2 border-t border-border/40 text-xs font-semibold">
              <span>Subtotal: {amountText(subtotal, currency)}</span>
              <span>Tax: {amountText(taxesTotal, currency)}</span>
              <span>Total: {amountText(total, currency)}</span>
            </div>
          </div>

          <div className="space-y-3">
            <Label className="text-xs font-semibold">Transport & Reference</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Ada</Label>
                <Select
                  value={adda || "__none__"}
                  disabled={readOnly}
                  onValueChange={(v) => setAdda(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select Ada..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      — None —
                    </SelectItem>
                    {transporters.map((t) => (
                      <SelectItem key={t.name} value={t.name} className="text-xs">
                        {t.transporter_name || t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  For (Transporter / Destination)
                </Label>
                <Select
                  value={forTransporter || "__none__"}
                  disabled={readOnly}
                  onValueChange={(v) => setForTransporter(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select destination..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      — None —
                    </SelectItem>
                    {transporters.map((t) => (
                      <SelectItem key={t.name} value={t.name} className="text-xs">
                        {t.transporter_name || t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Transporter</Label>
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
                <Label className="text-xs text-muted-foreground">Vehicle No</Label>
                <Input
                  value={vehicleNo}
                  disabled={readOnly}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Driver</Label>
                <Select
                  value={driver || "__none__"}
                  disabled={readOnly}
                  onValueChange={(v) => {
                    const val = v === "__none__" ? "" : v;
                    setDriver(val);
                    setDriverName(val);
                  }}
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
                <Label className="text-xs text-muted-foreground">Driver Name</Label>
                <Input
                  value={driverName}
                  disabled={readOnly}
                  onChange={(e) => setDriverName(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">LR No</Label>
                <Input
                  value={lrNo}
                  disabled={readOnly}
                  onChange={(e) => setLrNo(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">LR Date</Label>
                <Input
                  type="date"
                  value={lrDate}
                  disabled={readOnly}
                  onChange={(e) => setLrDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">PO No</Label>
                <Input
                  value={poNo}
                  disabled={readOnly}
                  onChange={(e) => setPoNo(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">PO Date</Label>
                <Input
                  type="date"
                  value={poDate}
                  disabled={readOnly}
                  onChange={(e) => setPoDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Rickshaw Fare</Label>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={rentAmount}
                  disabled={readOnly}
                  onChange={(e) => setRentAmount(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Rickshaw Payment Status</Label>
                <Select
                  value={rentStatus || "__none__"}
                  disabled={readOnly}
                  onValueChange={(v) => setRentStatus(v === "__none__" ? "" : v)}
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select status..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      — None —
                    </SelectItem>
                    <SelectItem value="paid" className="text-xs">
                      Paid
                    </SelectItem>
                    <SelectItem value="pending" className="text-xs">
                      Pending
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Terms and Conditions</Label>
                <Textarea
                  value={terms}
                  disabled={readOnly}
                  onChange={(e) => setTerms(e.target.value)}
                  className="min-h-[80px] text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">
                  Additional Details (Ada Parchi)
                </Label>
                <Textarea
                  value={remarks}
                  disabled={readOnly}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="min-h-[80px] text-xs"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 px-4 sm:px-5 py-3 border-t border-border/40">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full sm:w-auto"
            onClick={printAdaParchi}
          >
            <Printer className="size-3.5 mr-1.5" />
            Print Ada Parchi
          </Button>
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
