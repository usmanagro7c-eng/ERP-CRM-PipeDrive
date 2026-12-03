import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronsUpDown,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  customersListOptions,
  incotermsListOptions,
  itemsListOptions,
  quotationDetailOptions,
} from "@/hooks/use-quotations";
import {
  companiesListOptions,
  employeesListOptions,
  paymentTermsListOptions,
  salesOrderDetailOptions,
  salesOrderLinkedStatusesOptions,
  sellingPriceListsOptions,
  useSaveSalesOrder,
  useSubmitSalesOrder,
  type SalesOrder,
} from "@/hooks/use-sales-orders";
import { DEAL_QUERY_ROOT, DEAL_STATUSES_QUERY_ROOT, findWonStageName } from "@/hooks/use-deals";
import * as api from "@/lib/api";
import type {
  AddressOption,
  PartyDetails,
  QuotationItem,
  SalesOrderItem,
  WorkflowTransition,
} from "@/lib/api";
import { calculatePaymentDueDate } from "@/lib/payment-term-date";
import { cn } from "@/lib/utils";
import { SalesOrderAssignDialog } from "./sales-order-assign-dialog";

export interface SalesOrderInitialValues {
  customer?: string | undefined;
  items?: QuotationItem[] | undefined;
  quotation_ref?: string | undefined;
  deal_id?: string | undefined;
  currency?: string | undefined;
  incoterm?: string | undefined;
  named_place?: string | undefined;
}

export interface SalesOrderFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order?: SalesOrder | null;
  initialValues?: SalesOrderInitialValues | null | undefined;
  onSuccess?: ((createdOrder: SalesOrder) => void) | undefined;
}

interface OrderRow {
  item_code: string;
  item_name: string;
  qty: string;
  uom: string;
  stock_uom: string;
  rate: string;
  discount_percentage: number;
}

const EMPTY_PARTY: PartyDetails = {
  name: "",
  companyName: "",
  postalAddress: "",
  phoneNo: "",
  faxNo: "",
  email: "",
  ntn: "",
};

const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

function pickActiveItemPrice(
  prices: api.ItemPriceOption[],
  uom: string,
  orderDate: string,
): number | null {
  const valid = prices.filter((p) => {
    if (p.valid_from && orderDate && orderDate < p.valid_from) return false;
    if (p.valid_upto && orderDate && orderDate > p.valid_upto) return false;
    return Number.isFinite(Number(p.price_list_rate));
  });
  const uomMatch = valid.find((p) => uom && p.uom === uom);
  if (uomMatch) return Number(uomMatch.price_list_rate);
  const anyMatch = valid.find((p) => !p.uom) ?? valid[0];
  return anyMatch ? Number(anyMatch.price_list_rate) : null;
}

function SearchableSelect({
  value,
  placeholder,
  searchPlaceholder,
  emptyText,
  options,
  disabled,
  onSelect,
}: {
  value: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  options: Array<{ value: string; label: string; sublabel?: string }>;
  disabled?: boolean;
  onSelect: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((o) => o.value === value);
  const filtered = query.trim()
    ? options.filter(
        (o) =>
          o.label.toLowerCase().includes(query.toLowerCase()) ||
          o.value.toLowerCase().includes(query.toLowerCase()) ||
          (o.sublabel && o.sublabel.toLowerCase().includes(query.toLowerCase())),
      )
    : options;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="h-8 w-full justify-between text-xs font-normal bg-muted/30 px-2.5 hover:bg-muted/40 border-muted-foreground/20 rounded-md cursor-pointer truncate"
        >
          <span className="truncate">{selected?.label || value || placeholder}</span>
          <ChevronsUpDown className="ml-1 size-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0 shadow-lg" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={searchPlaceholder}
            value={query}
            onValueChange={setQuery}
            className="h-8 text-xs"
          />
          <CommandList className="max-h-60 overflow-y-auto">
            {filtered.length === 0 ? (
              <CommandEmpty className="py-3 text-center text-xs text-muted-foreground">
                {emptyText}
              </CommandEmpty>
            ) : (
              <CommandGroup>
                {filtered.slice(0, 80).map((opt) => (
                  <CommandItem
                    key={opt.value}
                    value={opt.value}
                    onSelect={() => {
                      onSelect(opt.value);
                      setOpen(false);
                      setQuery("");
                    }}
                    className="text-xs cursor-pointer flex items-center justify-between py-1.5 px-2"
                  >
                    <div className="flex flex-col min-w-0 pr-2">
                      <span className="font-medium text-foreground truncate">{opt.label}</span>
                      {opt.sublabel && opt.sublabel !== opt.label && (
                        <span className="text-[10px] text-muted-foreground truncate">
                          {opt.sublabel}
                        </span>
                      )}
                    </div>
                    {opt.value === value && <Check className="size-3.5 text-primary shrink-0" />}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function SalesOrderFormModal({
  open,
  onOpenChange,
  order,
  initialValues,
  onSuccess,
}: SalesOrderFormModalProps) {
  const queryClient = useQueryClient();
  const { data: rawCustomerOptions = [] } = useQuery(customersListOptions());
  const { data: catalogItems = [] } = useQuery(itemsListOptions());
  const { data: companies = [] } = useQuery(companiesListOptions());
  const {
    data: employees = [],
    isLoading: isEmployeesLoading,
    isError: isEmployeesError,
    refetch: refetchEmployees,
  } = useQuery(employeesListOptions());
  const { data: paymentTerms = [] } = useQuery(paymentTermsListOptions());
  const { data: priceLists = [] } = useQuery(sellingPriceListsOptions());
  const { data: incoterms = [] } = useQuery(incotermsListOptions());

  const orderName = order?.name || "";
  const { data: fullOrder, isLoading: isLoadingOrder } = useQuery({
    ...salesOrderDetailOptions(orderName),
    enabled: Boolean(open && orderName),
  });
  const activeOrder = fullOrder || order;

  const { data: linkedStatuses } = useQuery({
    ...salesOrderLinkedStatusesOptions(activeOrder?.name || ""),
    enabled: Boolean(open && activeOrder?.name),
  });

  const quotationRef = initialValues?.quotation_ref;
  const shouldFetchQuotation = Boolean(
    open &&
    !activeOrder &&
    quotationRef &&
    (!initialValues?.items || initialValues.items.length === 0),
  );
  const { data: quotationData, isLoading: isLoadingQuotation } = useQuery({
    ...quotationDetailOptions(quotationRef || ""),
    enabled: shouldFetchQuotation,
  });

  const saveMutation = useSaveSalesOrder();
  const submitMutation = useSubmitSalesOrder();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);

  // Order Information
  const [customer, setCustomer] = useState("");
  const [customerLabel, setCustomerLabel] = useState("");
  const [salesRep, setSalesRep] = useState("");
  const [company, setCompany] = useState("");
  const [priceList, setPriceList] = useState("");
  const [orderType, setOrderType] = useState("Sales");
  const [transactionDate, setTransactionDate] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [paymentTerm, setPaymentTerm] = useState("");
  const [incoterm, setIncoterm] = useState("");
  const [remarks, setRemarks] = useState("");

  // Bill To / Ship To
  const [billAddresses, setBillAddresses] = useState<AddressOption[]>([]);
  const [shipAddresses, setShipAddresses] = useState<AddressOption[]>([]);
  const [billAddress, setBillAddress] = useState("");
  const [shipAddress, setShipAddress] = useState("");
  const [emails, setEmails] = useState<string[]>([]);
  const [billEmail, setBillEmail] = useState("");
  const [billParty, setBillParty] = useState<PartyDetails>(EMPTY_PARTY);
  const [shipParty, setShipParty] = useState<PartyDetails>(EMPTY_PARTY);

  // Line items & UOMs
  const [rows, setRows] = useState<OrderRow[]>([]);
  const [uomsByRow, setUomsByRow] = useState<Record<number, string[]>>({});

  // Workflow transitions
  const [transitions, setTransitions] = useState<WorkflowTransition[]>([]);
  const [applyingTransition, setApplyingTransition] = useState(false);
  const [isSubmittingDirect, setIsSubmittingDirect] = useState(false);

  const wasOpenRef = useRef(false);
  const quotationSyncedRef = useRef(false);

  const readOnly = Boolean(activeOrder && activeOrder.docstatus !== 0);

  const customerSelectOptions = useMemo(() => {
    const list = rawCustomerOptions.map((c) => ({
      value: c.name,
      label: c.name,
      sublabel: c.name,
    }));
    const extra = [initialValues?.customer, customer].filter((v): v is string =>
      Boolean(v && v.trim()),
    );
    for (const val of extra) {
      if (!list.some((c) => c.value.toLowerCase() === val.toLowerCase())) {
        list.unshift({ value: val, label: val, sublabel: val });
      }
    }
    return list;
  }, [rawCustomerOptions, initialValues?.customer, customer]);

  const itemSelectOptions = useMemo(
    () =>
      catalogItems.map((it) => ({
        value: it.item_code || it.name,
        label: it.item_name || it.name,
        sublabel: it.item_code || it.name,
      })),
    [catalogItems],
  );

  const selectedCompanyObj = useMemo(
    () => companies.find((c) => c.name === company) ?? companies[0],
    [companies, company],
  );
  const companyCurrency = String(
    activeOrder?.currency ||
      initialValues?.currency ||
      selectedCompanyObj?.default_currency ||
      quotationData?.currency ||
      "PKR",
  );

  const filteredPriceLists = useMemo(() => {
    const matching = priceLists.filter((p) => p.currency === companyCurrency);
    const base = matching.length > 0 ? matching : priceLists;
    const selected = priceLists.find((p) => p.name === priceList);
    if (selected && !base.some((p) => p.name === selected.name)) {
      return [...base, selected];
    }
    return base;
  }, [priceLists, companyCurrency, priceList]);

  async function loadCustomerAddressesAndContacts(
    customerId: string,
    existingBillAddr?: string,
    existingShipAddr?: string,
    existingEmail?: string,
  ) {
    if (!customerId) return;
    try {
      const details = await api.getCustomerDetails(customerId);
      setCustomerLabel(details.displayName || customerId);
      setBillAddresses(details.billToAddresses);
      setShipAddresses(details.shipToAddresses);
      setEmails(details.emails);

      const chosenBill =
        (existingBillAddr && details.billToAddresses.find((a) => a.docName === existingBillAddr)) ||
        details.billToAddresses[0];
      const chosenShip =
        (existingShipAddr && details.shipToAddresses.find((a) => a.docName === existingShipAddr)) ||
        details.shipToAddresses[0];

      setBillAddress(chosenBill?.docName || existingBillAddr || "");
      setShipAddress(chosenShip?.docName || existingShipAddr || "");
      const emailToUse = existingEmail || chosenBill?.details.email || details.emails[0] || "";
      setBillEmail(emailToUse);
      setBillParty(
        chosenBill?.details
          ? { ...chosenBill.details, email: emailToUse || chosenBill.details.email }
          : {
              ...EMPTY_PARTY,
              companyName: details.displayName,
              email: emailToUse,
              ntn: details.taxId,
            },
      );
      setShipParty(
        chosenShip?.details ?? {
          ...EMPTY_PARTY,
          companyName: details.displayName,
        },
      );
    } catch {
      // Customer might be newly auto-created or have no linked addresses yet
    }
  }

  function applyPaymentTermDate(termName: string, orderDate: string) {
    setPaymentTerm(termName);
    const term = paymentTerms.find((t) => t.name === termName);
    if (!term) return;
    const calculated = calculatePaymentDueDate(orderDate, term);
    if (calculated) setDueDate(calculated);
  }

  const savedDraftNameRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      quotationSyncedRef.current = false;
      savedDraftNameRef.current = null;
      setTransitions([]);
      return;
    }

    const today = new Date().toISOString().split("T")[0]!;
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]!;

    if (!wasOpenRef.current) {
      if (orderName && !fullOrder) return;
      wasOpenRef.current = true;

      if (activeOrder) {
        const cust = activeOrder.customer || "";
        setCustomer(cust);
        setCustomerLabel(activeOrder.customer_name || cust);
        setSalesRep(activeOrder.custom_rep || "");
        setCompany(activeOrder.company || companies[0]?.name || "");
        setPriceList(activeOrder.selling_price_list || "Standard Selling");
        setOrderType(activeOrder.order_type || "Sales");
        setTransactionDate(activeOrder.transaction_date || today);
        setDeliveryDate(activeOrder.delivery_date || nextWeek);
        setPaymentTerm(activeOrder.payment_terms_template || "");
        setDueDate(
          activeOrder.payment_schedule?.[0]?.due_date || activeOrder.delivery_date || today,
        );
        setIncoterm(activeOrder.incoterm || "");
        setRemarks(activeOrder.terms || "");

        const mappedRows: OrderRow[] = (activeOrder.items || []).map((i) => ({
          item_code: i.item_code,
          item_name: i.item_name || i.item_code,
          qty: String(i.qty ?? 1),
          uom: i.uom || i.stock_uom || "",
          stock_uom: i.stock_uom || i.uom || "",
          rate: String(i.rate ?? 0),
          discount_percentage: Number(i["discount_percentage"] || 0),
        }));
        setRows(mappedRows);

        void loadCustomerAddressesAndContacts(
          cust,
          activeOrder.customer_address,
          activeOrder.shipping_address_name,
          activeOrder.contact_email,
        );

        // Fetch workflow transitions for existing order
        void api.getSalesOrderWorkflowTransitions(activeOrder).then(setTransitions);
      } else {
        const defaultCust = initialValues?.customer || quotationData?.party_name || "";
        const defaultComp = companies[0]?.name || "";
        const defaultPl =
          priceLists.find((p) => p.name === "Standard Selling")?.name ||
          priceLists[0]?.name ||
          "Standard Selling";

        setCustomer(defaultCust);
        setCustomerLabel(defaultCust);
        setSalesRep("");
        setCompany(defaultComp);
        setPriceList(defaultPl);
        setOrderType("Sales");
        setTransactionDate(today);
        setDeliveryDate(nextWeek);
        setDueDate(today);
        setPaymentTerm("");
        setIncoterm(initialValues?.incoterm || "");
        setRemarks("");
        setBillAddresses([]);
        setShipAddresses([]);
        setBillAddress("");
        setShipAddress("");
        setEmails([]);
        setBillEmail("");
        setBillParty(EMPTY_PARTY);
        setShipParty(EMPTY_PARTY);

        if (defaultCust) {
          void loadCustomerAddressesAndContacts(defaultCust);
        }

        if (initialValues?.items && initialValues.items.length > 0) {
          setRows(
            initialValues.items.map((i) => ({
              item_code: i.item_code,
              item_name: i.item_name || i.item_code,
              qty: String(i.qty ?? 1),
              uom: String((i as Record<string, unknown>)["uom"] || "Nos"),
              stock_uom: String((i as Record<string, unknown>)["stock_uom"] || "Nos"),
              rate: String(i.rate ?? 0),
              discount_percentage: Number(i["discount_percentage"] || 0),
            })),
          );
          quotationSyncedRef.current = true;
        } else {
          setRows([
            {
              item_code: "",
              item_name: "",
              qty: "1",
              uom: "",
              stock_uom: "",
              rate: "0",
              discount_percentage: 0,
            },
          ]);
        }
      }
    }

    if (!activeOrder && quotationData && !quotationSyncedRef.current) {
      quotationSyncedRef.current = true;
      if (quotationData.party_name && !customer) {
        setCustomer(quotationData.party_name);
        void loadCustomerAddressesAndContacts(quotationData.party_name);
      }
      if (quotationData.incoterm && !incoterm) {
        setIncoterm(quotationData.incoterm);
      }
      if (
        (!initialValues?.items || initialValues.items.length === 0) &&
        quotationData.items?.length
      ) {
        setRows(
          quotationData.items.map((i) => ({
            item_code: i.item_code,
            item_name: i.item_name || i.item_code,
            qty: String(i.qty || 1),
            uom: String((i as Record<string, unknown>)["uom"] || "Nos"),
            stock_uom: String((i as Record<string, unknown>)["stock_uom"] || "Nos"),
            rate: String(i.rate || 0),
            discount_percentage: Number(i.discount_percentage) || 0,
          })),
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orderName, fullOrder, activeOrder, quotationData, companies, priceLists]);

  async function handleRowItemSelect(rowIdx: number, itemCode: string) {
    const catalogItem = catalogItems.find(
      (it) => (it.item_code || it.name) === itemCode || it.name === itemCode,
    );
    const defaultUom = catalogItem?.stock_uom || "Nos";
    const fallbackRate = Number(catalogItem?.standard_rate || 0);

    setRows((curr) =>
      curr.map((r, idx) =>
        idx === rowIdx
          ? {
              ...r,
              item_code: itemCode,
              item_name: catalogItem?.item_name || itemCode,
              uom: defaultUom,
              stock_uom: defaultUom,
              rate: String(fallbackRate),
            }
          : r,
      ),
    );

    const [uoms, prices] = await Promise.all([
      api.getItemUoms(itemCode),
      priceList ? api.getItemPrices(itemCode, priceList) : Promise.resolve([]),
    ]);
    if (uoms.length > 0) {
      setUomsByRow((prev) => ({ ...prev, [rowIdx]: uoms }));
    }
    const matchedRate = pickActiveItemPrice(prices, defaultUom, transactionDate);
    if (matchedRate != null) {
      setRows((curr) =>
        curr.map((r, idx) =>
          idx === rowIdx && r.item_code === itemCode ? { ...r, rate: String(matchedRate) } : r,
        ),
      );
    }
  }

  function handleCompanyChange(nextCompany: string) {
    setCompany(nextCompany);
    const nextCompObj = companies.find((c) => c.name === nextCompany);
    const nextCurrency = nextCompObj?.default_currency;
    if (nextCurrency) {
      const matching = priceLists.filter((p) => p.currency === nextCurrency);
      if (matching.length > 0 && !matching.some((p) => p.name === priceList)) {
        setPriceList(matching[0]!.name);
      }
    }
  }

  async function handleRowUomChange(rowIdx: number, newUom: string) {
    const row = rows[rowIdx];
    setRows((curr) => curr.map((r, idx) => (idx === rowIdx ? { ...r, uom: newUom } : r)));
    if (row?.item_code && priceList) {
      const prices = await api.getItemPrices(row.item_code, priceList);
      const matchedRate = pickActiveItemPrice(prices, newUom, transactionDate);
      if (matchedRate != null) {
        setRows((curr) =>
          curr.map((r, idx) =>
            idx === rowIdx && r.item_code === row.item_code && r.uom === newUom
              ? { ...r, rate: String(matchedRate) }
              : r,
          ),
        );
      }
    }
  }

  const itemsSubtotal = useMemo(
    () =>
      money(
        rows.reduce((sum, r) => {
          const q = Number(r.qty) || 0;
          const p = Number(r.rate) || 0;
          const disc = r.discount_percentage || 0;
          return sum + q * p * (1 - disc / 100);
        }, 0),
      ),
    [rows],
  );

  async function handleSaveOrder(shouldSubmit = false) {
    if (!customer.trim()) {
      toast.error("Please select a customer");
      return;
    }
    if (!deliveryDate) {
      toast.error("Please specify a delivery date");
      return;
    }
    const validRows = rows.filter((r) => r.item_code.trim());
    if (validRows.length === 0) {
      toast.error("Please add at least one item");
      return;
    }
    for (const r of validRows) {
      const qty = Number(r.qty);
      const rate = Number(r.rate);
      if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate < 0) {
        toast.error(`Enter valid quantity and unit price for ${r.item_name || r.item_code}`);
        return;
      }
    }

    const selectedPl = priceLists.find((p) => p.name === priceList);
    const plCurrency = selectedPl?.currency || companyCurrency;
    let plcConversionRate = 1;
    if (plCurrency !== companyCurrency) {
      try {
        plcConversionRate = await api.getExchangeRate(plCurrency, companyCurrency, transactionDate);
      } catch {
        plcConversionRate = 1;
      }
    }

    const selectedTerm = paymentTerms.find((t) => t.name === paymentTerm);
    const paymentSchedule = selectedTerm
      ? [
          {
            payment_term: selectedTerm.name,
            due_date: dueDate || calculatePaymentDueDate(transactionDate, selectedTerm),
            invoice_portion: 100,
            credit_days: selectedTerm.credit_days ?? 0,
            credit_months: selectedTerm.credit_months ?? 0,
          },
        ]
      : activeOrder?.payment_schedule;

    const defaultWarehouse = selectedCompanyObj?.default_warehouse || undefined;

    const payloadItems: SalesOrderItem[] = validRows.map((r) => ({
      item_code: r.item_code,
      item_name: r.item_name || r.item_code,
      qty: Number(r.qty),
      uom: r.uom || r.stock_uom || "Nos",
      stock_uom: r.stock_uom || r.uom || "Nos",
      warehouse: defaultWarehouse,
      rate: Number(r.rate),
      discount_percentage: r.discount_percentage || 0,
      amount: money(Number(r.qty) * Number(r.rate) * (1 - (r.discount_percentage || 0) / 100)),
      delivery_date: deliveryDate,
      ...(initialValues?.quotation_ref
        ? {
            prevdoc_docname: initialValues.quotation_ref,
            prevdoc_doctype: "Quotation",
          }
        : {}),
    }));

    const payload: Record<string, unknown> = {
      customer: customer.trim(),
      customer_name: customerLabel || customer.trim(),
      company: company || selectedCompanyObj?.name,
      order_type: orderType || "Sales",
      set_warehouse: defaultWarehouse,
      transaction_date: transactionDate,
      delivery_date: deliveryDate,
      currency: companyCurrency,
      conversion_rate: activeOrder?.conversion_rate ?? 1,
      selling_price_list: priceList || "Standard Selling",
      price_list_currency: plCurrency,
      plc_conversion_rate: plcConversionRate,
      custom_rep: salesRep || undefined,
      payment_terms_template: paymentTerm || undefined,
      incoterm: incoterm || undefined,
      terms: remarks,
      customer_address: billAddress || undefined,
      shipping_address_name: shipAddress || undefined,
      contact_mobile: billParty.phoneNo || undefined,
      contact_email: billEmail || billParty.email || undefined,
      payment_schedule: paymentSchedule,
      items: payloadItems,
    };

    if (shouldSubmit) {
      setIsSubmittingDirect(true);
    }

    try {
      const created = await saveMutation.mutateAsync({
        name: order?.name || savedDraftNameRef.current || undefined,
        values: payload,
      });
      if (created?.name) savedDraftNameRef.current = created.name;

      if (shouldSubmit && created?.name) {
        await submitMutation.mutateAsync(created.name);
      }

      // Automatically mark linked deal as Won when Sales Order is created
      const targetDealId = initialValues?.deal_id || quotationData?.crm_deal;
      if (targetDealId) {
        try {
          const cachedStatuses = queryClient.getQueryData<api.DealStatus[]>([
            DEAL_STATUSES_QUERY_ROOT,
          ]);
          const statuses = cachedStatuses?.length ? cachedStatuses : await api.getDealStatuses();
          const wonStage = findWonStageName(statuses);
          await api.updateDeal(targetDealId, { status: wonStage });
          void queryClient.invalidateQueries({ queryKey: [DEAL_QUERY_ROOT] });
          toast.success(`Deal ${targetDealId} automatically marked as Won!`);
        } catch (err) {
          console.warn("Could not auto-mark linked deal as Won:", err);
        }
      }

      onSuccess?.(created);
      onOpenChange(false);
    } catch {
      // Error toasted by mutation hooks
    } finally {
      setIsSubmittingDirect(false);
    }
  }

  async function handleWorkflowAction(t: WorkflowTransition) {
    if (!activeOrder?.name) return;
    setApplyingTransition(true);
    try {
      const updated = await api.applySalesOrderWorkflow(activeOrder.name, t.action);
      toast.success(`Sales Order ${updated.name}: ${t.action} completed`);
      void queryClient.invalidateQueries({ queryKey: ["sales-orders"] });
      setTransitions(await api.getSalesOrderWorkflowTransitions(updated));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not apply workflow action");
    } finally {
      setApplyingTransition(false);
    }
  }

  const isSaving =
    saveMutation.isPending || isSubmittingDirect || isLoadingQuotation || isLoadingOrder;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          className={cn(
            "p-0 overflow-hidden flex flex-col transition-all duration-200 border border-border bg-card shadow-2xl",
            isFullscreen
              ? "w-screen h-screen max-w-none max-h-none rounded-none"
              : "w-[96vw] sm:max-w-[95vw] lg:max-w-[1600px] max-h-[94vh] rounded-xl",
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 sm:px-6 pt-4 pb-3 border-b border-border/60">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex size-7 items-center justify-center rounded-md bg-muted/60 text-foreground shrink-0">
                <ShoppingCart className="size-4 text-muted-foreground" />
              </div>
              <DialogTitle className="text-base font-semibold text-foreground truncate">
                {activeOrder
                  ? `${readOnly ? "Sales Order" : "Edit Sales Order"}: ${activeOrder.name}`
                  : initialValues?.quotation_ref
                    ? `Convert to Sales Order (${initialValues.quotation_ref})`
                    : "Create Sales Order"}
              </DialogTitle>
              {activeOrder && (
                <Badge variant="outline" className="text-[11px] shrink-0">
                  {activeOrder.workflow_state ||
                    activeOrder.status ||
                    (activeOrder.docstatus === 1
                      ? "Submitted"
                      : activeOrder.docstatus === 2
                        ? "Cancelled"
                        : "Draft")}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {activeOrder?.name && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAssignOpen(true)}
                  className="h-7 text-xs gap-1 px-2.5 cursor-pointer"
                >
                  <UserPlus className="size-3.5" />
                  <span className="hidden sm:inline">Assign</span>
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setIsFullscreen((p) => !p)}
                className="size-7 text-muted-foreground hover:text-foreground cursor-pointer rounded-md"
                title={isFullscreen ? "Minimize" : "Maximize"}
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
                className="size-7 text-muted-foreground hover:text-foreground cursor-pointer rounded-md"
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>

          {/* Scrollable Form Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
            {/* Linked Statuses Banner for existing orders */}
            {activeOrder?.name && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Sales Order Status
                  </span>
                  <p className="text-xs font-semibold text-foreground mt-0.5">
                    {activeOrder.workflow_state ||
                      activeOrder.status ||
                      (activeOrder.docstatus === 1 ? "Submitted" : "Draft")}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Delivery Notes
                  </span>
                  <p className="text-xs font-semibold text-foreground mt-0.5">
                    {linkedStatuses?.deliveryNotes ?? "Loading…"}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Sales Invoices
                  </span>
                  <p className="text-xs font-semibold text-foreground mt-0.5">
                    {linkedStatuses?.invoices ?? "Loading…"}
                  </p>
                </div>
              </div>
            )}
            {/* Section 1: Order Information */}
            <section className="space-y-3 rounded-lg border border-border/60 p-3.5 bg-card">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border/40 pb-2">
                Order Information
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-normal text-muted-foreground">
                    Customer <span className="text-destructive">*</span>
                  </Label>
                  <SearchableSelect
                    value={customer}
                    placeholder="Select customer..."
                    searchPlaceholder="Search customers..."
                    emptyText="No customer found."
                    options={customerSelectOptions}
                    disabled={readOnly}
                    onSelect={(val) => {
                      setCustomer(val);
                      void loadCustomerAddressesAndContacts(val);
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-normal text-muted-foreground">
                    Sales Representative
                  </Label>
                  <Select
                    value={salesRep || "__none__"}
                    onValueChange={(v) => setSalesRep(v === "__none__" ? "" : v)}
                    disabled={readOnly || isEmployeesLoading}
                  >
                    <SelectTrigger className="h-8 text-xs bg-muted/30 border-muted-foreground/20 cursor-pointer">
                      <SelectValue
                        placeholder={
                          isEmployeesLoading ? "Loading employees..." : "Select employee..."
                        }
                      />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      <SelectItem value="__none__" className="text-xs text-muted-foreground">
                        — None —
                      </SelectItem>
                      {salesRep && !employees.some((e) => e.name === salesRep) && (
                        <SelectItem value={salesRep} className="text-xs">
                          {salesRep}
                        </SelectItem>
                      )}
                      {!isEmployeesLoading && !isEmployeesError && employees.length === 0 && (
                        <div className="px-2 py-1.5 text-xs text-muted-foreground">
                          No employees found
                        </div>
                      )}
                      {employees.map((e) => (
                        <SelectItem key={e.name} value={e.name} className="text-xs">
                          {e.employee_name || e.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {isEmployeesError && !readOnly && (
                    <div className="flex items-center gap-2 text-[11px] text-destructive">
                      <span>Could not load employees.</span>
                      <button
                        type="button"
                        className="underline underline-offset-2 hover:no-underline"
                        onClick={() => void refetchEmployees()}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-normal text-muted-foreground">Order Date</Label>
                  <Input
                    type="date"
                    value={transactionDate}
                    disabled={readOnly}
                    onChange={(e) => {
                      const nextDate = e.target.value;
                      setTransactionDate(nextDate);
                      if (paymentTerm) applyPaymentTermDate(paymentTerm, nextDate);
                    }}
                    className="h-8 text-xs bg-muted/30 border-muted-foreground/20"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-normal text-muted-foreground">Company</Label>
                  <Select value={company} onValueChange={handleCompanyChange} disabled={readOnly}>
                    <SelectTrigger className="h-8 text-xs bg-muted/30 border-muted-foreground/20 cursor-pointer">
                      <SelectValue placeholder="Select company..." />
                    </SelectTrigger>
                    <SelectContent>
                      {companies.map((c) => (
                        <SelectItem key={c.name} value={c.name} className="text-xs">
                          {c.name} ({c.default_currency})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-normal text-muted-foreground">
                    Selling Price List
                  </Label>
                  <Select value={priceList} onValueChange={setPriceList} disabled={readOnly}>
                    <SelectTrigger className="h-8 text-xs bg-muted/30 border-muted-foreground/20 cursor-pointer">
                      <SelectValue placeholder="Select price list..." />
                    </SelectTrigger>
                    <SelectContent>
                      {filteredPriceLists.map((p) => (
                        <SelectItem key={p.name} value={p.name} className="text-xs">
                          {p.name} ({p.currency})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </section>
            {/* Section 2: Bill To & Ship To */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <section className="space-y-3 rounded-lg border border-border/60 p-3.5 bg-card">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border/40 pb-2">
                  Bill To
                </h3>
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Billing Address</Label>
                    <Select
                      value={billAddress || "__none__"}
                      disabled={readOnly}
                      onValueChange={(v) => {
                        const val = v === "__none__" ? "" : v;
                        setBillAddress(val);
                        const found = billAddresses.find((a) => a.docName === val);
                        if (found) setBillParty(found.details);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs bg-muted/30 border-muted-foreground/20">
                        <SelectValue placeholder="Select billing address..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" className="text-xs text-muted-foreground">
                          Select address...
                        </SelectItem>
                        {billAddresses.map((a) => (
                          <SelectItem key={a.docName} value={a.docName} className="text-xs">
                            {a.label}
                            {a.isPrimary ? " (Primary)" : ""}
                            {a.isShipping ? " (Shipping)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Contact Email</Label>
                    <Select
                      value={billEmail || "__none__"}
                      disabled={readOnly}
                      onValueChange={(v) => {
                        const val = v === "__none__" ? "" : v;
                        setBillEmail(val);
                        setBillParty((prev) => ({ ...prev, email: val }));
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs bg-muted/30 border-muted-foreground/20">
                        <SelectValue placeholder="Select contact email..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" className="text-xs text-muted-foreground">
                          Select contact email...
                        </SelectItem>
                        {[...new Set([billParty.email, ...emails].filter(Boolean))].map((em) => (
                          <SelectItem key={em} value={em} className="text-xs">
                            {em}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        ["Name", "name"],
                        ["Company Name", "companyName"],
                        ["Phone No", "phoneNo"],
                        ["Fax No", "faxNo"],
                        ["Email", "email"],
                        ["NTN", "ntn"],
                      ] as const
                    ).map(([label, key]) => (
                      <div key={key} className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">{label}</Label>
                        <Input
                          readOnly
                          value={billParty[key] || ""}
                          className="h-8 text-xs bg-muted/20"
                        />
                      </div>
                    ))}
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-[10px] text-muted-foreground">Postal Address</Label>
                      <Textarea
                        readOnly
                        value={billParty.postalAddress || ""}
                        className="text-xs bg-muted/20 min-h-[56px]"
                      />
                    </div>
                  </div>
                </div>
              </section>

              <section className="space-y-3 rounded-lg border border-border/60 p-3.5 bg-card">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border/40 pb-2">
                  Ship To
                </h3>
                <div className="space-y-2.5">
                  <div className="space-y-1">
                    <Label className="text-[11px] text-muted-foreground">Shipping Address</Label>
                    <Select
                      value={shipAddress || "__none__"}
                      disabled={readOnly}
                      onValueChange={(v) => {
                        const val = v === "__none__" ? "" : v;
                        setShipAddress(val);
                        const found = shipAddresses.find((a) => a.docName === val);
                        if (found) setShipParty(found.details);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs bg-muted/30 border-muted-foreground/20">
                        <SelectValue placeholder="Select shipping address..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__" className="text-xs text-muted-foreground">
                          Select address...
                        </SelectItem>
                        {shipAddresses.map((a) => (
                          <SelectItem key={a.docName} value={a.docName} className="text-xs">
                            {a.label}
                            {a.isPrimary ? " (Primary)" : ""}
                            {a.isShipping ? " (Shipping)" : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        ["Name", "name"],
                        ["Company Name", "companyName"],
                        ["Phone No", "phoneNo"],
                        ["Fax No", "faxNo"],
                        ["Email", "email"],
                        ["NTN", "ntn"],
                      ] as const
                    ).map(([label, key]) => (
                      <div key={key} className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground">{label}</Label>
                        <Input
                          readOnly
                          value={shipParty[key] || ""}
                          className="h-8 text-xs bg-muted/20"
                        />
                      </div>
                    ))}
                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-[10px] text-muted-foreground">Postal Address</Label>
                      <Textarea
                        readOnly
                        value={shipParty.postalAddress || ""}
                        className="text-xs bg-muted/20 min-h-[56px]"
                      />
                    </div>
                  </div>
                </div>
              </section>
            </div>
            {/* Section 3: Dates & Terms */}
            <section className="space-y-3 rounded-lg border border-border/60 p-3.5 bg-card">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border/40 pb-2">
                Dates &amp; Terms
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div className="space-y-1.5">
                  <Label className="text-xs font-normal text-muted-foreground">
                    Delivery Date <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    type="date"
                    value={deliveryDate}
                    disabled={readOnly}
                    onChange={(e) => setDeliveryDate(e.target.value)}
                    className="h-8 text-xs bg-muted/30 border-muted-foreground/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-normal text-muted-foreground">Due Date</Label>
                  <Input
                    type="date"
                    value={dueDate}
                    disabled={readOnly}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="h-8 text-xs bg-muted/30 border-muted-foreground/20"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-normal text-muted-foreground">Payment Terms</Label>
                  <Select
                    value={paymentTerm || "__none__"}
                    disabled={readOnly}
                    onValueChange={(v) => {
                      const val = v === "__none__" ? "" : v;
                      applyPaymentTermDate(val, transactionDate);
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs bg-muted/30 border-muted-foreground/20 cursor-pointer">
                      <SelectValue placeholder="Select payment term..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
                      <SelectItem value="__none__" className="text-xs text-muted-foreground">
                        — None —
                      </SelectItem>
                      {paymentTerms.map((t) => (
                        <SelectItem key={t.name} value={t.name} className="text-xs">
                          {t.payment_term_name || t.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-normal text-muted-foreground">Incoterm</Label>
                  <Select
                    value={incoterm || "__none__"}
                    disabled={readOnly}
                    onValueChange={(v) => setIncoterm(v === "__none__" ? "" : v)}
                  >
                    <SelectTrigger className="h-8 text-xs bg-muted/30 border-muted-foreground/20 cursor-pointer">
                      <SelectValue placeholder="Select incoterm..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-56">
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
            </section>
            {/* Section 4: Items & Pricing */}
            <section className="space-y-3 rounded-lg border border-border/60 p-3.5 bg-card">
              <div className="flex items-center justify-between border-b border-border/40 pb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Items &amp; Pricing ({companyCurrency})
                </h3>
                {!readOnly && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setRows((curr) => [
                        ...curr,
                        {
                          item_code: "",
                          item_name: "",
                          qty: "1",
                          uom: "",
                          stock_uom: "",
                          rate: "0",
                          discount_percentage: 0,
                        },
                      ])
                    }
                    className="h-7 text-xs gap-1"
                  >
                    <Plus className="size-3.5" />
                    Add Row
                  </Button>
                )}
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="text-[11px]">
                      <TableHead className="min-w-[200px]">Product / Item</TableHead>
                      <TableHead className="w-[90px]">Qty</TableHead>
                      <TableHead className="w-[120px]">Unit (UOM)</TableHead>
                      <TableHead className="w-[120px]">Unit Price</TableHead>
                      <TableHead className="w-[120px] text-right">Total</TableHead>
                      {!readOnly && <TableHead className="w-[44px]" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r, idx) => {
                      const rowTotal = money(
                        (Number(r.qty) || 0) *
                          (Number(r.rate) || 0) *
                          (1 - (r.discount_percentage || 0) / 100),
                      );
                      const rowUoms = uomsByRow[idx] ?? [
                        ...new Set([r.uom, r.stock_uom].filter(Boolean)),
                      ];
                      return (
                        <TableRow key={idx}>
                          <TableCell className="py-1.5">
                            <SearchableSelect
                              value={r.item_code}
                              placeholder="Select item..."
                              searchPlaceholder="Search items..."
                              emptyText="No item found."
                              options={itemSelectOptions}
                              disabled={readOnly}
                              onSelect={(val) => void handleRowItemSelect(idx, val)}
                            />
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Input
                              type="number"
                              min="0"
                              step="any"
                              disabled={readOnly}
                              value={r.qty}
                              onChange={(e) =>
                                setRows((curr) =>
                                  curr.map((row, i) =>
                                    i === idx ? { ...row, qty: e.target.value } : row,
                                  ),
                                )
                              }
                              className="h-8 text-xs"
                            />
                          </TableCell>
                          <TableCell className="py-1.5">
                            <Select
                              value={r.uom || "__none__"}
                              disabled={readOnly}
                              onValueChange={(val) =>
                                void handleRowUomChange(idx, val === "__none__" ? "" : val)
                              }
                            >
                              <SelectTrigger className="h-8 text-xs">
                                <SelectValue placeholder="UOM" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem
                                  value="__none__"
                                  className="text-xs text-muted-foreground"
                                >
                                  Unit
                                </SelectItem>
                                {rowUoms.map((u) => (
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
                              value={r.rate}
                              onChange={(e) =>
                                setRows((curr) =>
                                  curr.map((row, i) =>
                                    i === idx ? { ...row, rate: e.target.value } : row,
                                  ),
                                )
                              }
                              className="h-8 text-xs"
                            />
                          </TableCell>
                          <TableCell className="py-1.5 text-right text-xs font-semibold tabular-nums">
                            {companyCurrency} {rowTotal.toLocaleString()}
                          </TableCell>
                          {!readOnly && (
                            <TableCell className="py-1.5 text-right">
                              {rows.length > 1 && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  onClick={() =>
                                    setRows((curr) => curr.filter((_, i) => i !== idx))
                                  }
                                  className="size-7 text-muted-foreground hover:text-destructive"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              )}
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </section>
            {/* Section 5: Remarks */}
            <section className="space-y-2 rounded-lg border border-border/60 p-3.5 bg-card">
              <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Remarks / Terms
              </Label>
              <Textarea
                rows={4}
                disabled={readOnly}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Enter remarks for this Sales Order..."
                className="text-xs"
              />
            </section>
            {/* Section 6: Taxes and Charges */}
            {activeOrder?.taxes && activeOrder.taxes.length > 0 && (
              <section className="space-y-3 rounded-lg border border-border/60 p-3.5 bg-card overflow-x-auto">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground border-b border-border/40 pb-2">
                  Taxes and Charges
                </h3>
                <div className="min-w-[520px]">
                  <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold text-muted-foreground border-b border-border/40 pb-2 mb-1">
                    <div className="col-span-5">Description</div>
                    <div className="col-span-4">Account</div>
                    <div className="col-span-1 text-right">Rate</div>
                    <div className="col-span-2 text-right">Tax Amount</div>
                  </div>
                  {activeOrder.taxes.map((tx, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 py-1.5 text-xs border-b border-border/20 last:border-0"
                    >
                      <div className="col-span-5 truncate">
                        {tx.description || tx.charge_type || "—"}
                      </div>
                      <div className="col-span-4 truncate text-muted-foreground">
                        {tx.account_head || "—"}
                      </div>
                      <div className="col-span-1 text-right tabular-nums">
                        {tx.rate != null ? `${tx.rate}%` : "—"}
                      </div>
                      <div className="col-span-2 text-right tabular-nums font-medium">
                        {companyCurrency} {Number(tx.tax_amount || 0).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {/* Totals */}
            <section className="space-y-2 rounded-lg border border-border/60 p-3.5 bg-muted/20">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground pb-2">
                Totals
              </h3>
              <div className="space-y-1 max-w-sm ml-auto">
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Items Subtotal:</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {companyCurrency} {itemsSubtotal.toLocaleString()}
                  </span>
                </div>
                {activeOrder?.total_taxes_and_charges != null &&
                  Number(activeOrder.total_taxes_and_charges) !== 0 && (
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Total Taxes &amp; Charges:</span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {companyCurrency}{" "}
                        {Number(activeOrder.total_taxes_and_charges).toLocaleString()}
                      </span>
                    </div>
                  )}
                <div className="flex justify-between items-baseline pt-1.5 border-t border-border/50">
                  <span className="text-xs font-semibold text-foreground">Grand Total:</span>
                  <span className="text-base sm:text-lg font-bold text-foreground tabular-nums">
                    {companyCurrency}{" "}
                    {(activeOrder?.grand_total != null && readOnly
                      ? Number(activeOrder.grand_total)
                      : itemsSubtotal + Number(activeOrder?.total_taxes_and_charges || 0)
                    ).toLocaleString()}
                  </span>
                </div>
                {activeOrder?.in_words && (
                  <p className="text-[11px] text-muted-foreground italic text-right">
                    {activeOrder.in_words}
                  </p>
                )}
              </div>
            </section>
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 border-t border-border/40 bg-card">
            <div className="flex items-center gap-2">
              {transitions.map((t) => (
                <Button
                  key={`${t.state}-${t.action}`}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={applyingTransition || isSaving}
                  onClick={() => void handleWorkflowAction(t)}
                  className="h-8 text-xs font-medium cursor-pointer"
                >
                  {t.action}
                </Button>
              ))}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
                disabled={isSaving}
                className="h-8 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {readOnly ? "Close" : "Cancel"}
              </Button>
              {!readOnly && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleSaveOrder(false)}
                    disabled={isSaving}
                    className="h-8 text-xs font-semibold px-4 cursor-pointer"
                  >
                    {saveMutation.isPending && !isSubmittingDirect && (
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" />
                    )}
                    {order ? "Update Draft" : "Save as Draft"}
                  </Button>
                  <Button
                    type="button"
                    variant="contrast"
                    onClick={() => void handleSaveOrder(true)}
                    disabled={isSaving}
                    className="h-8 text-xs font-semibold px-4 cursor-pointer shadow-sm"
                  >
                    {isSubmittingDirect && <Loader2 className="mr-1.5 size-3.5 animate-spin" />}
                    {order ? "Submit Order" : "Create & Submit"}
                  </Button>
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {activeOrder?.name && (
        <SalesOrderAssignDialog
          open={assignOpen}
          onOpenChange={setAssignOpen}
          orderName={activeOrder.name}
        />
      )}
    </>
  );
}
