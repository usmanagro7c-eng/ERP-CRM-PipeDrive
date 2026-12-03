import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardList,
  Loader2,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  currenciesListOptions,
  incotermsListOptions,
  itemsListOptions,
} from "@/hooks/use-quotations";
import { companiesListOptions } from "@/hooks/use-sales-orders";
import {
  customerInquiryDetailOptions,
  customerInquiryMetaOptions,
  customerInquiryTransitionsOptions,
  inquiryUsersOptions,
  useApplyCustomerInquiryWorkflow,
  useCancelCustomerInquiry,
  useSaveCustomerInquiry,
  useSubmitCustomerInquiry,
} from "@/hooks/use-erp-modules";
import * as erpApi from "@/lib/erp-modules-api";
import type { CustomerInquiryRecord, DocTypeFieldMeta } from "@/lib/erp-modules-api";
import { cn } from "@/lib/utils";

interface CustomerInquiryFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inquiry?: CustomerInquiryRecord | null;
}

interface DraftItem {
  rowId: number;
  item_code: string;
  item_description: string;
  qty: string;
  uom: string;
  container_no: string;
  target_price: string;
  preferred_brand: string;
  shipment_load: string;
  remarks: string;
}

const today = () => new Date().toISOString().split("T")[0]!;
const dateAfterDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split("T")[0]!;
};

function emptyItem(rowId: number, containerNo = "1", shipmentLoad = "FCL"): DraftItem {
  return {
    rowId,
    item_code: "",
    item_description: "",
    qty: "",
    uom: "",
    container_no: containerNo,
    target_price: "",
    preferred_brand: "",
    shipment_load: shipmentLoad,
    remarks: "",
  };
}

function getFieldOptions(fields: DocTypeFieldMeta[] | undefined, fieldname: string): string[] {
  return (
    fields
      ?.find((f) => f.fieldname === fieldname)
      ?.options?.split("\n")
      .map((o) => o.trim())
      .filter(Boolean) ?? []
  );
}

function getFieldDefault(fields: DocTypeFieldMeta[] | undefined, fieldname: string): string {
  return fields?.find((f) => f.fieldname === fieldname)?.default?.trim() ?? "";
}

function docStatusLabel(docstatus: number, status?: string | null) {
  const s = status || "Open";
  if (docstatus === 1) return `${s} · Submitted`;
  if (docstatus === 2) return "Cancelled";
  return `${s} · Draft`;
}

export function CustomerInquiryFormModal({
  open,
  onOpenChange,
  inquiry,
}: CustomerInquiryFormModalProps) {
  const { data: customers = [] } = useQuery({
    queryKey: ["erp", "inquiry-customers"],
    queryFn: erpApi.listInquiryCustomers,
    staleTime: 5 * 60 * 1000,
    enabled: open,
  });
  const { data: companies = [] } = useQuery(companiesListOptions());
  const { data: currencies = [] } = useQuery(currenciesListOptions());
  const { data: incoterms = [] } = useQuery(incotermsListOptions());
  const { data: catalogItems = [] } = useQuery(itemsListOptions());
  const { data: users = [] } = useQuery({ ...inquiryUsersOptions(), enabled: open });
  const { data: meta } = useQuery({ ...customerInquiryMetaOptions(), enabled: open });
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
  const activeDoc = fullInquiry || inquiry || null;
  const docstatus = activeDoc?.docstatus ?? 0;
  const isReadOnly = Boolean(activeDoc && docstatus !== 0);
  const workflowActive = Boolean(
    meta?.workflow &&
    Number(meta.workflow["is_active"]) === 1 &&
    String(meta.workflow["workflow_state_field"] ?? "").trim(),
  );
  const { data: transitions = [], isLoading: transitionsLoading } = useQuery({
    ...customerInquiryTransitionsOptions(inquiryName, workflowActive && docstatus !== 2),
    enabled: Boolean(open && inquiryName && workflowActive && docstatus !== 2),
  });

  const saveMutation = useSaveCustomerInquiry();
  const submitMutation = useSubmitCustomerInquiry();
  const cancelMutation = useCancelCustomerInquiry();
  const workflowMutation = useApplyCustomerInquiryWorkflow();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [customer, setCustomer] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [company, setCompany] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [inquiryDate, setInquiryDate] = useState("");
  const [requiredDate, setRequiredDate] = useState("");
  const [namingSeries, setNamingSeries] = useState("");
  const [status, setStatus] = useState("Open");
  const [responsible, setResponsible] = useState("");
  const [paymentTerm, setPaymentTerm] = useState("");
  const [incotermsValue, setIncotermsValue] = useState("");
  const [amendedFrom, setAmendedFrom] = useState("");
  const [shipmentRequired, setShipmentRequired] = useState(true);
  const [port, setPort] = useState("");
  const [transportType, setTransportType] = useState("");
  const [partialShipment, setPartialShipment] = useState("");
  const [transshipment, setTransshipment] = useState("");
  const [groupTotalsBy, setGroupTotalsBy] = useState("Container No");
  const [confirmationMethod, setConfirmationMethod] = useState("");
  const [confirmationLog, setConfirmationLog] = useState("");
  const [remarks, setRemarks] = useState("");
  const [items, setItems] = useState<DraftItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [editingRowId, setEditingRowId] = useState<number | null>(null);
  const [itemPickerRowId, setItemPickerRowId] = useState<number | null>(null);
  const [workflowError, setWorkflowError] = useState("");

  const wasOpenRef = useRef(false);
  const hydratedKeyRef = useRef<string | null>(null);
  const savedDraftNameRef = useRef<string | null>(null);
  const nextRowId = useRef(1);

  const parentFields = meta?.parent?.fields;
  const childFields = meta?.child?.fields;
  const transportOptions = useMemo(
    () => getFieldOptions(parentFields, "transport_type"),
    [parentFields],
  );
  const partialOptions = useMemo(
    () => getFieldOptions(parentFields, "partial_shipment"),
    [parentFields],
  );
  const transshipmentOptions = useMemo(() => {
    const opts = getFieldOptions(parentFields, "transshipment");
    return opts.length ? opts : partialOptions;
  }, [parentFields, partialOptions]);
  const groupByOptions = useMemo(() => {
    const opts = getFieldOptions(parentFields, "group_totals_by");
    return opts.length ? opts : ["Container No", "Preferred Brand"];
  }, [parentFields]);
  const confirmationOptions = useMemo(
    () => getFieldOptions(parentFields, "confirmation_method"),
    [parentFields],
  );
  const shipmentLoadOptions = useMemo(() => {
    const opts = getFieldOptions(childFields, "shipment_load");
    return opts.length ? opts : ["FCL", "LCL"];
  }, [childFields]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.name === customer),
    [customers, customer],
  );

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      hydratedKeyRef.current = null;
      savedDraftNameRef.current = null;
      setWorkflowError("");
      setEditingRowId(null);
      setItemPickerRowId(null);
      return;
    }

    const docKey = fullInquiry
      ? `full:${fullInquiry.name}`
      : activeDoc
        ? `base:${activeDoc.name}`
        : "new";

    if (wasOpenRef.current && hydratedKeyRef.current === docKey) return;
    wasOpenRef.current = true;
    hydratedKeyRef.current = docKey;
    if (inquiry?.name) savedDraftNameRef.current = inquiry.name;

    const parentDefaults = {
      namingSeries: getFieldDefault(parentFields, "naming_series"),
      status: getFieldDefault(parentFields, "status") || "Open",
      currency: getFieldDefault(parentFields, "currency") || "USD",
      groupTotalsBy: getFieldDefault(parentFields, "group_totals_by") || "Container No",
      shipmentRequired: getFieldDefault(parentFields, "shipment_required") !== "0",
      inquiryDate: getFieldDefault(parentFields, "inquiry_date") === "Today" ? today() : today(),
      requiredDate: dateAfterDays(2),
      responsible: getFieldDefault(parentFields, "responsible"),
    };
    const childContainerDefault = getFieldDefault(childFields, "container_no") || "1";
    const childShipmentDefault = getFieldDefault(childFields, "shipment_load") || "FCL";

    if (activeDoc) {
      setCustomer(activeDoc.customer || "");
      setCustomerName(activeDoc.customer_name || activeDoc.customer || "");
      setCompany(activeDoc.company || companies[0]?.name || "");
      setCurrency(activeDoc.currency || parentDefaults.currency);
      setInquiryDate(activeDoc.inquiry_date || parentDefaults.inquiryDate);
      setRequiredDate(activeDoc.required_date || parentDefaults.requiredDate);
      setNamingSeries(activeDoc.naming_series || parentDefaults.namingSeries);
      setStatus(activeDoc.status || parentDefaults.status);
      setResponsible(activeDoc.responsible || "");
      setPaymentTerm(activeDoc.payment_term ?? activeDoc.payment_terms ?? "");
      setIncotermsValue(activeDoc.incoterms ?? activeDoc.incoterm ?? "");
      setAmendedFrom(activeDoc.amended_from || "");
      setShipmentRequired(
        activeDoc.shipment_required === 1 || activeDoc.shipment_required === true,
      );
      setPort(activeDoc.port || "");
      setTransportType(activeDoc.transport_type || "");
      setPartialShipment(activeDoc.partial_shipment || "");
      setTransshipment(activeDoc.transshipment || "");
      setGroupTotalsBy(activeDoc.group_totals_by || parentDefaults.groupTotalsBy);
      setConfirmationMethod(activeDoc.confirmation_method || "");
      setConfirmationLog(activeDoc.confirmation_log || "");
      setRemarks(activeDoc.remarks || "");
      const docItems = Array.isArray(activeDoc.items) ? activeDoc.items : [];
      setItems(
        docItems.length > 0
          ? docItems.map((it, i) => ({
              rowId: nextRowId.current++ + i,
              item_code: it.item_code || "",
              item_description: it.item_description || it.item_name || it.description || "",
              qty: String(it.qty ?? ""),
              uom: it.uom || "",
              container_no: String(it.container_no ?? childContainerDefault),
              target_price:
                it.target_price === null || it.target_price === undefined
                  ? it.rate === null || it.rate === undefined
                    ? ""
                    : String(it.rate)
                  : String(it.target_price),
              preferred_brand: it.preferred_brand || it.brand || "",
              shipment_load: it.shipment_load || childShipmentDefault,
              remarks: it.remarks || "",
            }))
          : [emptyItem(nextRowId.current++, childContainerDefault, childShipmentDefault)],
      );
    } else {
      setCustomer("");
      setCustomerName("");
      setCompany(companies[0]?.name || "");
      setCurrency(companies[0]?.default_currency || parentDefaults.currency);
      setInquiryDate(parentDefaults.inquiryDate);
      setRequiredDate(parentDefaults.requiredDate);
      setNamingSeries(parentDefaults.namingSeries);
      setStatus(parentDefaults.status);
      setResponsible("");
      setPaymentTerm("");
      setIncotermsValue("");
      setAmendedFrom("");
      setShipmentRequired(parentDefaults.shipmentRequired);
      setPort("");
      setTransportType("");
      setPartialShipment("");
      setTransshipment("");
      setGroupTotalsBy(parentDefaults.groupTotalsBy);
      setConfirmationMethod("");
      setConfirmationLog("");
      setRemarks("");
      setItems([emptyItem(nextRowId.current++, childContainerDefault, childShipmentDefault)]);
    }
  }, [open, activeDoc, fullInquiry, inquiry?.name, companies, parentFields, childFields]);

  useEffect(() => {
    if (open && !activeDoc && !company && companies[0]?.name) {
      setCompany(companies[0].name);
      if (companies[0].default_currency) setCurrency(companies[0].default_currency);
    }
  }, [open, activeDoc, company, companies]);

  const setRowField = useCallback(
    <K extends keyof DraftItem>(rowId: number, field: K, value: DraftItem[K]) => {
      setItems((curr) =>
        curr.map((row) => {
          if (row.rowId !== rowId) return row;
          if (field === "item_code") {
            const selected = catalogItems.find((it) => (it.item_code || it.name) === String(value));
            return {
              ...row,
              item_code: String(value),
              item_description: selected?.item_name || String(value),
              uom: selected?.stock_uom || row.uom,
              preferred_brand:
                (selected as { brand?: string } | undefined)?.brand || row.preferred_brand,
            };
          }
          return { ...row, [field]: value };
        }),
      );
    },
    [catalogItems],
  );

  const appendItem = () => {
    const childContainerDefault = getFieldDefault(childFields, "container_no") || "1";
    const childShipmentDefault = getFieldDefault(childFields, "shipment_load") || "FCL";
    setItems((curr) => [
      ...curr,
      emptyItem(nextRowId.current++, childContainerDefault, childShipmentDefault),
    ]);
  };

  const removeItem = (rowId: number) => {
    setItems((curr) => (curr.length <= 1 ? curr : curr.filter((r) => r.rowId !== rowId)));
    if (editingRowId === rowId) setEditingRowId(null);
  };

  const groupedTotals = useMemo(() => {
    const grouped = new Map<
      string,
      { groupValue: string; shipmentLoad: string; qty: number; uom: string }
    >();
    for (const row of items) {
      if (!row.item_code) continue;
      const groupValue =
        groupTotalsBy === "Preferred Brand" ? row.preferred_brand.trim() : row.container_no.trim();
      const shipmentLoad = row.shipment_load.trim();
      const uom = row.uom.trim();
      const key = JSON.stringify([groupValue, shipmentLoad, uom]);
      const g = grouped.get(key) ?? { groupValue, shipmentLoad, qty: 0, uom };
      const qty = Number(row.qty);
      if (Number.isFinite(qty)) g.qty += qty;
      grouped.set(key, g);
    }
    return [...grouped.values()];
  }, [items, groupTotalsBy]);

  function buildPayload(): Record<string, unknown> | null {
    if (!customer) {
      toast.error("Please select a customer");
      return null;
    }
    if (!inquiryDate || !requiredDate || !company || !currency) {
      toast.error("Complete required fields: customer, dates, company, currency");
      return null;
    }
    const validRows: Array<Record<string, unknown>> = [];
    for (const [index, row] of items.entries()) {
      if (!row.item_code && !row.qty.trim()) continue;
      const qty = Number(row.qty);
      if (!row.item_code || !Number.isFinite(qty) || qty <= 0) {
        toast.error(`Row ${index + 1}: select an item and enter a positive quantity`);
        return null;
      }
      const targetPrice = row.target_price.trim() ? Number(row.target_price) : null;
      if (targetPrice !== null && (!Number.isFinite(targetPrice) || targetPrice < 0)) {
        toast.error(`Row ${index + 1}: target price must be non-negative`);
        return null;
      }
      validRows.push({
        doctype: "Customer Inquiry Item",
        item_code: row.item_code,
        item_description: row.item_description || row.item_code,
        qty,
        uom: row.uom || null,
        container_no: row.container_no || null,
        target_price: targetPrice,
        preferred_brand: row.preferred_brand || null,
        shipment_load: row.shipment_load || null,
        remarks: row.remarks || null,
      });
    }
    if (validRows.length === 0) {
      toast.error("Add at least one requested item");
      return null;
    }

    return {
      naming_series: namingSeries || undefined,
      customer,
      customer_name: customerName || selectedCustomer?.name || customer,
      inquiry_date: inquiryDate,
      required_date: requiredDate,
      status: status || "Open",
      company,
      responsible: responsible || null,
      currency,
      payment_term: paymentTerm || null,
      shipment_required: shipmentRequired ? 1 : 0,
      incoterms: incotermsValue || null,
      port: port || null,
      transport_type: transportType || null,
      partial_shipment: partialShipment || null,
      transshipment: transshipment || null,
      group_totals_by: groupTotalsBy || null,
      confirmation_method: confirmationMethod || null,
      confirmation_log: confirmationLog || null,
      remarks: remarks || null,
      items: validRows,
    };
  }

  async function handleSave(shouldSubmit = false, workflowAction?: string) {
    const payload = buildPayload();
    if (!payload) return;
    setSaving(true);
    setWorkflowError("");
    try {
      const saved = await saveMutation.mutateAsync({
        name: activeDoc?.name || savedDraftNameRef.current || undefined,
        values: payload,
      });
      if (saved?.name) savedDraftNameRef.current = saved.name;

      if (workflowAction && saved?.name) {
        await workflowMutation.mutateAsync({ name: saved.name, action: workflowAction });
      } else if (shouldSubmit && saved?.name) {
        await submitMutation.mutateAsync(saved.name);
      }
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Operation failed";
      if (workflowAction || shouldSubmit) {
        setWorkflowError(msg);
        toast.error(msg);
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleWorkflowAction(action: string) {
    if (!activeDoc?.name) return;
    setSaving(true);
    setWorkflowError("");
    try {
      await workflowMutation.mutateAsync({ name: activeDoc.name, action });
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not apply workflow action";
      setWorkflowError(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel() {
    if (!activeDoc?.name) return;
    setSaving(true);
    try {
      await cancelMutation.mutateAsync(activeDoc.name);
      onOpenChange(false);
    } catch {
      // hook handles toast
    } finally {
      setSaving(false);
    }
  }

  const isBusy =
    saving ||
    saveMutation.isPending ||
    submitMutation.isPending ||
    cancelMutation.isPending ||
    workflowMutation.isPending ||
    isLoading;

  const editingRow = items.find((r) => r.rowId === editingRowId) ?? null;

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
              <ClipboardList className="size-4 text-muted-foreground" />
            </div>
            <DialogTitle className="text-base font-semibold truncate">
              {activeDoc ? `Customer Inquiry: ${activeDoc.name}` : "New Customer Inquiry"}
            </DialogTitle>
            {activeDoc && (
              <ErpStatusBadge
                status={(activeDoc.workflow_state || activeDoc.status) ?? undefined}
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
          {isLoading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <Loader2 className="size-5 animate-spin mr-2" /> Loading inquiry...
            </div>
          ) : (
            <>
              <section className="space-y-3 rounded-lg border border-border/60 p-3 sm:p-4">
                <h3 className="text-sm font-semibold">Document Information</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Series</Label>
                    <Input value={namingSeries} readOnly className="h-8 text-xs bg-muted/30" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Status</Label>
                    <Input
                      value={docStatusLabel(docstatus, status)}
                      readOnly
                      className="h-8 text-xs bg-muted/30"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs text-muted-foreground">
                      Company <span className="text-destructive">*</span>
                    </Label>
                    <Select value={company} onValueChange={setCompany} disabled={isReadOnly}>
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
                  {amendedFrom && (
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label className="text-xs text-muted-foreground">Amended From</Label>
                      <Input value={amendedFrom} readOnly className="h-8 text-xs bg-muted/30" />
                    </div>
                  )}
                  {activeDoc?.rfq_emails_sent ? (
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">RFQ Emails Sent</Label>
                      <Input value="Yes" readOnly className="h-8 text-xs bg-muted/30" />
                    </div>
                  ) : null}
                </div>
              </section>

              <section className="space-y-3 rounded-lg border border-border/60 p-3 sm:p-4">
                <h3 className="text-sm font-semibold">Inquiry Details</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                    <Label className="text-xs text-muted-foreground">
                      Customer <span className="text-destructive">*</span>
                    </Label>
                    <Popover open={customerOpen} onOpenChange={setCustomerOpen}>
                      <PopoverTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          role="combobox"
                          disabled={isReadOnly}
                          className="h-8 w-full justify-between text-xs font-normal"
                        >
                          <span className="truncate">
                            {customer ? customerName || customer : "Select customer..."}
                          </span>
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-[--radix-popover-trigger-width] p-0"
                        align="start"
                      >
                        <Command>
                          <CommandInput placeholder="Search customers..." className="h-8 text-xs" />
                          <CommandList>
                            <CommandEmpty>No customers found.</CommandEmpty>
                            <CommandGroup>
                              {customers.map((c) => (
                                <CommandItem
                                  key={c.name}
                                  value={`${c.name} ${c.customer_name ?? ""}`}
                                  className="text-xs"
                                  onSelect={() => {
                                    setCustomer(c.name);
                                    setCustomerName(c.customer_name || c.name);
                                    setCustomerOpen(false);
                                  }}
                                >
                                  {c.customer_name || c.name}
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">
                      Inquiry Date <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      type="date"
                      value={inquiryDate}
                      disabled={isReadOnly}
                      onChange={(e) => setInquiryDate(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">
                      Required Date <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      type="date"
                      value={requiredDate}
                      disabled={isReadOnly}
                      onChange={(e) => setRequiredDate(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Responsible</Label>
                    <Select
                      value={responsible || "__none__"}
                      disabled={isReadOnly}
                      onValueChange={(v) => setResponsible(v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Select responsible..." />
                      </SelectTrigger>
                      <SelectContent className="max-h-60">
                        <SelectItem value="__none__" className="text-xs text-muted-foreground">
                          — None —
                        </SelectItem>
                        {users.map((u) => (
                          <SelectItem key={u.name} value={u.name} className="text-xs">
                            {u.full_name || u.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">
                      Currency <span className="text-destructive">*</span>
                    </Label>
                    <Select value={currency} onValueChange={setCurrency} disabled={isReadOnly}>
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
                </div>
              </section>

              <section className="space-y-3 rounded-lg border border-border/60 p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Requested Items</h3>
                  {!isReadOnly && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={appendItem}
                    >
                      <Plus className="size-3.5" /> Add Item
                    </Button>
                  )}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <Table className="min-w-[980px]">
                    <TableHeader>
                      <TableRow className="text-[11px]">
                        <TableHead className="min-w-[220px]">Item *</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead className="w-[90px]">Qty *</TableHead>
                        <TableHead className="w-[110px]">UOM</TableHead>
                        <TableHead className="w-[110px]">Container</TableHead>
                        <TableHead className="w-[140px]">Preferred Brand</TableHead>
                        <TableHead className="w-[120px]">Shipment Load</TableHead>
                        {!isReadOnly && <TableHead className="w-[90px]">Action</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((row, idx) => (
                        <TableRow key={row.rowId}>
                          <TableCell className="py-1.5">
                            <ItemPicker
                              value={row.item_code}
                              description={row.item_description}
                              items={catalogItems}
                              disabled={isReadOnly}
                              onSelect={(code) => setRowField(row.rowId, "item_code", code)}
                            />
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Input
                              value={row.item_description}
                              disabled={isReadOnly}
                              onChange={(e) =>
                                setRowField(row.rowId, "item_description", e.target.value)
                              }
                              className="h-8 text-xs"
                            />
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              value={row.qty}
                              disabled={isReadOnly}
                              onChange={(e) => setRowField(row.rowId, "qty", e.target.value)}
                              className="h-8 text-xs"
                            />
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Select
                              value={row.uom || "__none__"}
                              disabled={isReadOnly}
                              onValueChange={(v) =>
                                setRowField(row.rowId, "uom", v === "__none__" ? "" : v)
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="UOM" />
                              </SelectTrigger>
                              <SelectContent className="max-h-56">
                                <SelectItem
                                  value="__none__"
                                  className="text-xs text-muted-foreground"
                                >
                                  —
                                </SelectItem>
                                {[...new Set([row.uom, ...uoms].filter(Boolean) as string[])].map(
                                  (u) => (
                                    <SelectItem key={u} value={u} className="text-xs">
                                      {u}
                                    </SelectItem>
                                  ),
                                )}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Input
                              value={row.container_no}
                              disabled={isReadOnly}
                              onChange={(e) =>
                                setRowField(row.rowId, "container_no", e.target.value)
                              }
                              className="h-8 text-xs"
                            />
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Select
                              value={row.preferred_brand || "__none__"}
                              disabled={isReadOnly}
                              onValueChange={(v) =>
                                setRowField(row.rowId, "preferred_brand", v === "__none__" ? "" : v)
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Brand" />
                              </SelectTrigger>
                              <SelectContent className="max-h-56">
                                <SelectItem
                                  value="__none__"
                                  className="text-xs text-muted-foreground"
                                >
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
                            <Select
                              value={row.shipment_load || "__none__"}
                              disabled={isReadOnly}
                              onValueChange={(v) =>
                                setRowField(row.rowId, "shipment_load", v === "__none__" ? "" : v)
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="Load" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem
                                  value="__none__"
                                  className="text-xs text-muted-foreground"
                                >
                                  —
                                </SelectItem>
                                {shipmentLoadOptions.map((o) => (
                                  <SelectItem key={o} value={o} className="text-xs">
                                    {o}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                          {!isReadOnly && (
                            <TableCell className="py-1.5">
                              <div className="flex items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-7"
                                  onClick={() => setEditingRowId(row.rowId)}
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="size-7 text-muted-foreground hover:text-destructive"
                                  disabled={items.length === 1}
                                  onClick={() => removeItem(row.rowId)}
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="md:hidden space-y-3">
                  {items.map((row, idx) => (
                    <div
                      key={row.rowId}
                      className="rounded-lg border border-border/60 p-3 space-y-2 bg-muted/10"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold">Item {idx + 1}</div>
                          <div className="text-xs text-muted-foreground truncate">
                            {row.item_description || row.item_code || "No item selected"}
                          </div>
                        </div>
                        {!isReadOnly && (
                          <div className="flex gap-1 shrink-0">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => setEditingRowId(row.rowId)}
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs text-destructive"
                              disabled={items.length === 1}
                              onClick={() => removeItem(row.rowId)}
                            >
                              Remove
                            </Button>
                          </div>
                        )}
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-muted-foreground">Qty:</span> {row.qty || "—"}
                        </div>
                        <div>
                          <span className="text-muted-foreground">UOM:</span> {row.uom || "—"}
                        </div>
                        <div>
                          <span className="text-muted-foreground">Container:</span>{" "}
                          {row.container_no || "—"}
                        </div>
                        <div>
                          <span className="text-muted-foreground">Brand:</span>{" "}
                          {row.preferred_brand || "—"}
                        </div>
                        <div>
                          <span className="text-muted-foreground">Load:</span>{" "}
                          {row.shipment_load || "—"}
                        </div>
                        <div>
                          <span className="text-muted-foreground">Target:</span>{" "}
                          {row.target_price || "—"}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-[minmax(220px,320px)_1fr] gap-3 pt-2">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Group Totals By</Label>
                    <Select
                      value={groupTotalsBy}
                      disabled={isReadOnly}
                      onValueChange={setGroupTotalsBy}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {groupByOptions.map((o) => (
                          <SelectItem key={o} value={o} className="text-xs">
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="rounded-md border border-border/60 overflow-x-auto">
                  <Table className="min-w-[520px]">
                    <TableHeader>
                      <TableRow className="text-[11px] bg-muted/20">
                        <TableHead>{groupTotalsBy}</TableHead>
                        <TableHead>Shipment Load</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        <TableHead>UOM</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {groupedTotals.length > 0 ? (
                        groupedTotals.map((g, i) => (
                          <TableRow key={`${g.groupValue}-${g.shipmentLoad}-${g.uom}-${i}`}>
                            <TableCell className="text-xs py-1.5">{g.groupValue || "—"}</TableCell>
                            <TableCell className="text-xs py-1.5">
                              {g.shipmentLoad || "—"}
                            </TableCell>
                            <TableCell className="text-xs py-1.5 text-right">{g.qty}</TableCell>
                            <TableCell className="text-xs py-1.5">{g.uom || "—"}</TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className="text-xs text-muted-foreground text-center py-4"
                          >
                            Select items above to populate group totals.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </section>

              <section className="space-y-3 rounded-lg border border-border/60 p-3 sm:p-4">
                <h3 className="text-sm font-semibold">Shipment Details</h3>
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <Checkbox
                    checked={shipmentRequired}
                    disabled={isReadOnly}
                    onCheckedChange={(v) => setShipmentRequired(Boolean(v))}
                  />
                  Shipment Required
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Payment Term</Label>
                    <Select
                      value={paymentTerm || "__none__"}
                      disabled={isReadOnly}
                      onValueChange={(v) => setPaymentTerm(v === "__none__" ? "" : v)}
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
                      value={incotermsValue || "__none__"}
                      disabled={isReadOnly}
                      onValueChange={(v) => setIncotermsValue(v === "__none__" ? "" : v)}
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
                            {i.title ? `${i.name} - ${i.title}` : i.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Port</Label>
                    <Input
                      value={port}
                      disabled={isReadOnly}
                      onChange={(e) => setPort(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Transport Type</Label>
                    <Select
                      value={transportType || "__none__"}
                      disabled={isReadOnly}
                      onValueChange={(v) => setTransportType(v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Select..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" className="text-xs text-muted-foreground">
                          — None —
                        </SelectItem>
                        {transportOptions.map((o) => (
                          <SelectItem key={o} value={o} className="text-xs">
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Partial Shipment</Label>
                    <Select
                      value={partialShipment || "__none__"}
                      disabled={isReadOnly}
                      onValueChange={(v) => setPartialShipment(v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Select..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" className="text-xs text-muted-foreground">
                          — None —
                        </SelectItem>
                        {partialOptions.map((o) => (
                          <SelectItem key={o} value={o} className="text-xs">
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Trans-shipment</Label>
                    <Select
                      value={transshipment || "__none__"}
                      disabled={isReadOnly}
                      onValueChange={(v) => setTransshipment(v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Select..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" className="text-xs text-muted-foreground">
                          — None —
                        </SelectItem>
                        {transshipmentOptions.map((o) => (
                          <SelectItem key={o} value={o} className="text-xs">
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </section>

              <section className="space-y-3 rounded-lg border border-border/60 p-3 sm:p-4">
                <h3 className="text-sm font-semibold">Customer Confirmation</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Confirmation Method</Label>
                    <Select
                      value={confirmationMethod || "__none__"}
                      disabled={isReadOnly}
                      onValueChange={(v) => setConfirmationMethod(v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue placeholder="Select..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" className="text-xs text-muted-foreground">
                          — None —
                        </SelectItem>
                        {confirmationOptions.map((o) => (
                          <SelectItem key={o} value={o} className="text-xs">
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Confirmation Log</Label>
                    <Textarea
                      rows={3}
                      disabled={isReadOnly}
                      value={confirmationLog}
                      onChange={(e) => setConfirmationLog(e.target.value)}
                      className="text-xs"
                    />
                  </div>
                </div>
              </section>

              <section className="space-y-3 rounded-lg border border-border/60 p-3 sm:p-4">
                <h3 className="text-sm font-semibold">Notes</h3>
                <Textarea
                  rows={3}
                  disabled={isReadOnly}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Enter inquiry remarks..."
                  className="text-xs"
                />
              </section>

              {workflowError && (
                <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
                  {workflowError}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 px-4 sm:px-5 py-3 border-t border-border/40">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="w-full sm:w-auto"
            onClick={() => onOpenChange(false)}
          >
            {isReadOnly ? "Close" : "Cancel"}
          </Button>

          {!isReadOnly && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full sm:w-auto"
                disabled={isBusy}
                onClick={() => void handleSave(false)}
              >
                {saveMutation.isPending && !saving && (
                  <Loader2 className="size-3.5 animate-spin mr-1.5" />
                )}
                {activeDoc ? "Update Draft" : "Save Draft"}
              </Button>
              {workflowActive ? (
                transitionsLoading ? (
                  <Button
                    type="button"
                    variant="contrast"
                    size="sm"
                    className="w-full sm:w-auto"
                    disabled
                  >
                    Loading workflow...
                  </Button>
                ) : transitions.length > 0 ? (
                  <Button
                    type="button"
                    variant="contrast"
                    size="sm"
                    className="w-full sm:w-auto"
                    disabled={isBusy}
                    onClick={() => void handleSave(false, transitions[0]!.action)}
                  >
                    {saving && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
                    {transitions[0]!.action}
                  </Button>
                ) : !activeDoc ? (
                  <Button
                    type="button"
                    variant="contrast"
                    size="sm"
                    className="w-full sm:w-auto"
                    disabled={isBusy}
                    onClick={() => void handleSave(false, undefined)}
                  >
                    {saving && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
                    Save & Continue
                  </Button>
                ) : null
              ) : (
                <Button
                  type="button"
                  variant="contrast"
                  size="sm"
                  className="w-full sm:w-auto"
                  disabled={isBusy}
                  onClick={() => void handleSave(true)}
                >
                  {isSubmittingOrSubmitting(submitMutation.isPending, saving) && (
                    <Loader2 className="size-3.5 animate-spin mr-1.5" />
                  )}
                  {activeDoc ? "Submit" : "Create & Submit"}
                </Button>
              )}
            </>
          )}

          {isReadOnly && docstatus === 1 && !workflowActive && (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="w-full sm:w-auto"
              disabled={isBusy}
              onClick={() => void handleCancel()}
            >
              {cancelMutation.isPending && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
              Cancel Inquiry
            </Button>
          )}
          {isReadOnly && workflowActive && transitions.length > 0 && (
            <Button
              type="button"
              variant="contrast"
              size="sm"
              className="w-full sm:w-auto"
              disabled={isBusy}
              onClick={() => void handleWorkflowAction(transitions[0]!.action)}
            >
              {workflowMutation.isPending && <Loader2 className="size-3.5 animate-spin mr-1.5" />}
              {transitions[0]!.action}
            </Button>
          )}
        </div>

        <Dialog
          open={editingRowId !== null}
          onOpenChange={(o) => {
            if (!o) setEditingRowId(null);
          }}
        >
          <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
            <DialogTitle className="text-base">Edit Requested Item</DialogTitle>
            {editingRow && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">Item *</Label>
                  <ItemPicker
                    value={editingRow.item_code}
                    description={editingRow.item_description}
                    items={catalogItems}
                    disabled={isReadOnly}
                    onSelect={(code) => setRowField(editingRow.rowId, "item_code", code)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">Description</Label>
                  <Input
                    value={editingRow.item_description}
                    disabled={isReadOnly}
                    className="h-8 text-xs"
                    onChange={(e) =>
                      setRowField(editingRow.rowId, "item_description", e.target.value)
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Qty *</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={editingRow.qty}
                    disabled={isReadOnly}
                    className="h-8 text-xs"
                    onChange={(e) => setRowField(editingRow.rowId, "qty", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">UOM</Label>
                  <Select
                    value={editingRow.uom || "__none__"}
                    disabled={isReadOnly}
                    onValueChange={(v) =>
                      setRowField(editingRow.rowId, "uom", v === "__none__" ? "" : v)
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      <SelectItem value="__none__" className="text-xs text-muted-foreground">
                        —
                      </SelectItem>
                      {[...new Set([editingRow.uom, ...uoms].filter(Boolean) as string[])].map(
                        (u) => (
                          <SelectItem key={u} value={u} className="text-xs">
                            {u}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Container No</Label>
                  <Input
                    value={editingRow.container_no}
                    disabled={isReadOnly}
                    className="h-8 text-xs"
                    onChange={(e) => setRowField(editingRow.rowId, "container_no", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Target Price</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    value={editingRow.target_price}
                    disabled={isReadOnly}
                    className="h-8 text-xs"
                    onChange={(e) => setRowField(editingRow.rowId, "target_price", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Preferred Brand</Label>
                  <Select
                    value={editingRow.preferred_brand || "__none__"}
                    disabled={isReadOnly}
                    onValueChange={(v) =>
                      setRowField(editingRow.rowId, "preferred_brand", v === "__none__" ? "" : v)
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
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
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Shipment Load</Label>
                  <Select
                    value={editingRow.shipment_load || "__none__"}
                    disabled={isReadOnly}
                    onValueChange={(v) =>
                      setRowField(editingRow.rowId, "shipment_load", v === "__none__" ? "" : v)
                    }
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__" className="text-xs text-muted-foreground">
                        —
                      </SelectItem>
                      {shipmentLoadOptions.map((o) => (
                        <SelectItem key={o} value={o} className="text-xs">
                          {o}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">Remarks</Label>
                  <Textarea
                    rows={3}
                    value={editingRow.remarks}
                    disabled={isReadOnly}
                    className="text-xs"
                    onChange={(e) => setRowField(editingRow.rowId, "remarks", e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <Button type="button" size="sm" onClick={() => setEditingRowId(null)}>
                    Done
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}

function isSubmittingOrSubmitting(submitPending: boolean, saving: boolean) {
  return submitPending || saving;
}

function ItemPicker({
  value,
  description,
  items,
  disabled,
  onSelect,
}: {
  value: string;
  description?: string;
  items: Array<{
    item_code?: string;
    name: string;
    item_name?: string;
    item_group?: string;
    stock_uom?: string;
  }>;
  disabled?: boolean;
  onSelect: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = items.find((it) => (it.item_code || it.name) === value);
  const label = selected?.item_name || description || value || "Select item...";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          disabled={disabled}
          className="h-8 w-full justify-between text-xs font-normal"
        >
          <span className="truncate">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search items..." className="h-8 text-xs" />
          <CommandList>
            <CommandEmpty>No items found.</CommandEmpty>
            <CommandGroup>
              {items.map((it) => {
                const code = it.item_code || it.name;
                return (
                  <CommandItem
                    key={code}
                    value={`${code} ${it.item_name ?? ""} ${it.item_group ?? ""}`}
                    className="text-xs"
                    onSelect={() => {
                      onSelect(code);
                      setOpen(false);
                    }}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{it.item_name || code}</div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {code}
                        {it.item_group ? ` · ${it.item_group}` : ""}
                      </div>
                    </div>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
