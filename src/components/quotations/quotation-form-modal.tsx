import { useEffect, useMemo, useRef, useState } from "react";
import {
  Loader2,
  CheckCircle2,
  Maximize2,
  Minimize2,
  X,
  ShoppingCart,
  ChevronsUpDown,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ItemRowPicker } from "./item-row-picker";
import {
  customersListOptions,
  currenciesListOptions,
  defaultCompanyOptions,
  exchangeRateOptions,
  incotermsListOptions,
  quotationDetailOptions,
  useSaveQuotation,
  useSubmitQuotation,
  type Quotation,
  itemsListOptions,
} from "@/hooks/use-quotations";
import { dealDetailOptions, dealListOptions } from "@/hooks/use-deals";
import type { QuotationItem } from "@/lib/api";
import * as api from "@/lib/api";
import { cn } from "@/lib/utils";

interface QuotationFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  quotation?: Quotation | null | undefined;
  initialValues?:
    | {
        party_name?: string | undefined;
        crm_deal?: string | undefined;
        items?: QuotationItem[] | undefined;
        currency?: string | undefined;
        incoterm?: string | undefined;
        named_place?: string | undefined;
      }
    | null
    | undefined;
  onConvertToSalesOrder?: ((quotation: Quotation) => void) | undefined;
}

const INCOTERM_SPECIAL = { label: "CNF Karachi", incoterm: "CFR", named_place: "Karachi" } as const;
type IncotermValue = string;

function IncotermSelect({
  value,
  namedPlace,
  options,
  disabled,
  onChange,
}: {
  value: string;
  namedPlace: string;
  options: { name: string; title?: string }[];
  disabled?: boolean;
  onChange: (value: string, namedPlace: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  // Build combined list: special "CNF Karachi" + ERP incoterms
  const allOptions = useMemo(() => {
    const special = { name: INCOTERM_SPECIAL.label, title: "CNF Karachi (maps to CFR + Karachi)" };
    const erp = options.map((o) => ({ name: o.name, title: o.title || o.name }));
    // dedupe: if CFR exists in ERP, keep it but also show special
    return [special, ...erp.filter((o) => o.name !== INCOTERM_SPECIAL.incoterm)];
  }, [options]);

  const filtered = query.trim()
    ? allOptions.filter(
        (o) =>
          o.name.toLowerCase().includes(query.toLowerCase()) ||
          (o.title && o.title.toLowerCase().includes(query.toLowerCase())),
      )
    : allOptions;

  const displayLabel =
    value === INCOTERM_SPECIAL.label ? INCOTERM_SPECIAL.label : value || "Select incoterm";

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
          <span className="truncate">{displayLabel}</span>
          <ChevronsUpDown className="ml-1 size-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0 shadow-lg" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search incoterm..."
            value={query}
            onValueChange={setQuery}
            className="h-8 text-xs"
          />
          <CommandList className="max-h-60 overflow-y-auto">
            {filtered.length === 0 ? (
              <CommandEmpty className="py-3 text-center text-xs text-muted-foreground">
                No incoterm found.
              </CommandEmpty>
            ) : (
              <CommandGroup>
                {filtered.map((opt) => {
                  const isSelected =
                    value === opt.name ||
                    (value === INCOTERM_SPECIAL.incoterm &&
                      namedPlace === INCOTERM_SPECIAL.named_place &&
                      opt.name === INCOTERM_SPECIAL.label);
                  return (
                    <CommandItem
                      key={opt.name}
                      value={opt.name}
                      onSelect={() => {
                        if (opt.name === INCOTERM_SPECIAL.label) {
                          onChange(INCOTERM_SPECIAL.label, INCOTERM_SPECIAL.named_place);
                        } else {
                          onChange(opt.name, "");
                        }
                        setOpen(false);
                        setQuery("");
                      }}
                      className="text-xs cursor-pointer flex items-center justify-between py-1.5 px-2"
                    >
                      <div className="flex flex-col min-w-0 pr-2">
                        <span className="font-medium text-foreground">{opt.name}</span>
                        {opt.title && opt.title !== opt.name && (
                          <span className="text-[10px] text-muted-foreground truncate">
                            {opt.title}
                          </span>
                        )}
                      </div>
                      {isSelected && <Check className="size-3.5 text-primary shrink-0" />}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function CurrencySearchSelect({
  value,
  options,
  disabled,
  onChange,
}: {
  value: string;
  options: { name: string }[];
  disabled?: boolean;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const opts =
    value && !options.some((o) => o.name === value) ? [{ name: value }, ...options] : options;
  const filtered = query.trim()
    ? opts.filter((o) => o.name.toLowerCase().includes(query.toLowerCase()))
    : opts;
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
          <span className="truncate">{value || "Select currency"}</span>
          <ChevronsUpDown className="ml-1 size-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[220px] p-0 shadow-lg" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search currency..."
            value={query}
            onValueChange={setQuery}
            className="h-8 text-xs"
          />
          <CommandList className="max-h-60 overflow-y-auto">
            {filtered.length === 0 ? (
              <CommandEmpty className="py-3 text-center text-xs text-muted-foreground">
                No currency found.
              </CommandEmpty>
            ) : (
              <CommandGroup>
                {filtered.map((opt) => {
                  const isSelected = opt.name === value;
                  return (
                    <CommandItem
                      key={opt.name}
                      value={opt.name}
                      onSelect={() => {
                        onChange(opt.name);
                        setOpen(false);
                        setQuery("");
                      }}
                      className="text-xs cursor-pointer flex items-center justify-between py-1.5 px-2"
                    >
                      <span className="font-medium text-foreground">{opt.name}</span>
                      {isSelected && <Check className="size-3.5 text-primary shrink-0" />}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function QuotationFormModal({
  open,
  onOpenChange,
  quotation,
  initialValues,
  onConvertToSalesOrder,
}: QuotationFormModalProps) {
  const { data: rawCustomerOptions = [] } = useQuery(customersListOptions());
  const { data: catalogItems = [] } = useQuery(itemsListOptions());
  const { data: dealOptions = [] } = useQuery(
    dealListOptions({ search: "", limit: 100, start: 0, filters: [] }),
  );
  const { data: currencyOptions = [] } = useQuery(currenciesListOptions());
  const { data: incotermOptions = [] } = useQuery(incotermsListOptions());
  const { data: defaultCompany } = useQuery(defaultCompanyOptions());
  const companyCurrency = String(defaultCompany?.currency || "PKR");

  const crmDealRef = initialValues?.crm_deal;
  const shouldFetchDeal = Boolean(
    open && !quotation && crmDealRef && (!initialValues?.items || initialValues.items.length === 0),
  );

  const { data: dealData, isLoading: isLoadingDeal } = useQuery({
    ...dealDetailOptions(crmDealRef || ""),
    enabled: shouldFetchDeal,
  });

  const { data: fetchedQuotation, isLoading: isLoadingQuotation } = useQuery({
    ...quotationDetailOptions(quotation?.name || ""),
    enabled: open && Boolean(quotation?.name),
  });
  const activeQuotation = fetchedQuotation ?? quotation;

  const saveMutation = useSaveQuotation();
  const submitMutation = useSubmitQuotation();

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [partyName, setPartyName] = useState("");
  const customerOptions = useMemo(() => {
    const list = [...rawCustomerOptions];
    const candidates = [
      initialValues?.party_name,
      dealData ? String(dealData["organization_name"] || dealData["organization"] || "") : "",
      partyName,
    ];
    for (const candidate of candidates) {
      const trimmed = candidate?.trim();
      if (trimmed && !list.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
        list.unshift({ name: trimmed });
      }
    }
    return list;
  }, [rawCustomerOptions, initialValues?.party_name, dealData, partyName]);
  const [crmDeal, setCrmDeal] = useState("");
  const [transactionDate, setTransactionDate] = useState("");
  const [validTill, setValidTill] = useState("");
  const [items, setItems] = useState<QuotationItem[]>([]);
  const [currency, setCurrency] = useState("");
  const [incoterm, setIncoterm] = useState<string>(INCOTERM_SPECIAL.incoterm);
  const [namedPlace, setNamedPlace] = useState<string>(INCOTERM_SPECIAL.named_place);
  const [incotermSearch, setIncotermSearch] = useState("");
  const [conversionRate, setConversionRate] = useState("");
  const [rateManuallyEdited, setRateManuallyEdited] = useState(false);
  const crmDealSelectOptions = useMemo(() => {
    const list = (dealOptions ?? [])
      .filter((d) => typeof d?.["name"] === "string")
      .map((d) => ({ name: String(d["name"]) }));
    if (crmDeal && !list.some((d) => d.name === crmDeal)) {
      list.unshift({ name: crmDeal });
    }
    return list;
  }, [dealOptions, crmDeal]);

  const { data: fetchedRate, isFetching: isFetchingRate } = useQuery(
    exchangeRateOptions(
      currency,
      companyCurrency,
      transactionDate || new Date().toISOString().split("T")[0]!,
    ),
  );

  const wasOpenRef = useRef(false);
  const dealSyncedRef = useRef(false);
  const savedDraftNameRef = useRef<string | null>(null);
  const prevCurrencyRef = useRef<string>("");
  const prevConversionRateRef = useRef<number>(1);

  // Initialize or reset form state when modal opens
  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      dealSyncedRef.current = false;
      savedDraftNameRef.current = null;
      prevCurrencyRef.current = "";
      prevConversionRateRef.current = 1;
      return;
    }

    const today = new Date().toISOString().split("T")[0]!;
    const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0]!;

    if (!wasOpenRef.current) {
      // When editing, wait for full quotation (with items) to load
      if (quotation?.name && !fetchedQuotation) {
        return;
      }
      wasOpenRef.current = true;

      if (activeQuotation) {
        setPartyName(activeQuotation.party_name || "");
        setCrmDeal(activeQuotation.crm_deal || "");
        setTransactionDate(activeQuotation.transaction_date || today);
        setValidTill(activeQuotation.valid_till || in30Days);
        setItems(activeQuotation.items || []);
        const qCurrency = String(activeQuotation.currency || companyCurrency);
        setCurrency(qCurrency);
        const qIncoterm = String(activeQuotation.incoterm || INCOTERM_SPECIAL.incoterm);
        const qNamedPlace = String(activeQuotation.named_place || "");
        if (qIncoterm === "CFR" && qNamedPlace === "Karachi") {
          setIncoterm(INCOTERM_SPECIAL.label);
          setNamedPlace("Karachi");
        } else {
          setIncoterm(qIncoterm);
          setNamedPlace(qNamedPlace);
        }
        const initRate = Number(activeQuotation.conversion_rate ?? (qCurrency === companyCurrency ? 1 : 1));
        setConversionRate(String(activeQuotation.conversion_rate ?? (qCurrency === companyCurrency ? 1 : "")));
        setRateManuallyEdited(true);
        prevCurrencyRef.current = qCurrency;
        prevConversionRateRef.current = Number.isFinite(initRate) && initRate > 0 ? initRate : 1;
      } else {
        const defaultParty =
          initialValues?.party_name ||
          String(dealData?.["organization_name"] || dealData?.["organization"] || "") ||
          customerOptions[0]?.name ||
          "";
        setPartyName(defaultParty);
        setCrmDeal(initialValues?.crm_deal || "");
        setTransactionDate(today);
        setValidTill(in30Days);

        if (initialValues?.items && initialValues.items.length > 0) {
          setItems(initialValues.items);
          dealSyncedRef.current = true;
        } else {
          setItems([]);
        }

        const initCurrency = String(
          initialValues?.currency || dealData?.["currency"] || companyCurrency,
        );
        setCurrency(initCurrency);
        const initIncoterm = String(initialValues?.incoterm || INCOTERM_SPECIAL.incoterm);
        const initNamedPlace = String(initialValues?.named_place || INCOTERM_SPECIAL.named_place);
        setIncoterm(initIncoterm);
        setNamedPlace(initNamedPlace);
        setConversionRate(initCurrency === companyCurrency ? "1" : "");
        setRateManuallyEdited(false);
        prevCurrencyRef.current = initCurrency;
        prevConversionRateRef.current = initCurrency === companyCurrency ? 1 : 1;
      }
    }

    if (!activeQuotation && dealData && !dealSyncedRef.current) {
      dealSyncedRef.current = true;
      const dealOrg = String(
        dealData["organization_name"] || dealData["organization"] || "",
      ).trim();
      if (dealOrg && !partyName) {
        setPartyName(dealOrg);
      }
      const dealCurrency = String(dealData["currency"] || "").trim();
      if (dealCurrency && !rateManuallyEdited) {
        setCurrency((prev) => (prev === "" || prev === companyCurrency ? dealCurrency : prev));
      }
      if (!initialValues?.items || initialValues.items.length === 0) {
        const rawProducts = Array.isArray(dealData["products"])
          ? (dealData["products"] as Array<Record<string, unknown>>)
          : Array.isArray(dealData["items"])
            ? (dealData["items"] as Array<Record<string, unknown>>)
            : [];
        const mappedItems: QuotationItem[] = rawProducts
          .map((p) => {
            const code = String(p["product_code"] || p["item_code"] || p["item"] || "");
            const name = String(p["product_name"] || p["item_name"] || code);
            const qty = Number(p["qty"]) || 1;
            const rate = Number(p["rate"] || p["price_list_rate"]) || 0;
            const amount = Number(p["amount"]) || qty * rate;
            return {
              item_code: code,
              item_name: name,
              qty,
              rate,
              amount,
            };
          })
          .filter((it) => it.item_code.trim().length > 0);

        if (mappedItems.length > 0) {
          setItems(mappedItems);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    quotation,
    fetchedQuotation,
    initialValues,
    dealData,
    customerOptions,
    catalogItems,
    partyName,
    companyCurrency,
  ]);

  // Apply ERP-fetched exchange rate unless the user edited it manually.
  useEffect(() => {
    if (rateManuallyEdited) return;
    if (currency === companyCurrency) {
      setConversionRate("1");
      return;
    }
    if (fetchedRate != null && Number.isFinite(fetchedRate)) {
      setConversionRate(String(fetchedRate));
    }
  }, [fetchedRate, currency, companyCurrency, rateManuallyEdited]);

  // When currency changes, convert item rates so company-currency/base amounts remain consistent.
  useEffect(() => {
    const prevCurrency = prevCurrencyRef.current;
    if (!open) return;
    if (!prevCurrency || prevCurrency === currency) return;

    const oldRate = prevConversionRateRef.current;
    const newRate =
      currency === companyCurrency
        ? 1
        : fetchedRate != null && Number.isFinite(fetchedRate)
          ? Number(fetchedRate)
          : NaN;

    if (!Number.isFinite(oldRate) || oldRate <= 0) return;
    if (!Number.isFinite(newRate) || newRate <= 0) return;

    setItems((prev) =>
      prev.map((it) => {
        const qty = Number(it.qty) || 0;
        const rate = Number(it.rate) || 0;
        const baseRate = rate * oldRate;
        const convertedRate = baseRate / newRate;
        return {
          ...it,
          rate: Number(convertedRate.toFixed(6)),
          amount: Number((qty * convertedRate).toFixed(2)),
        };
      }),
    );

    prevCurrencyRef.current = currency;
    prevConversionRateRef.current = newRate;
  }, [currency, fetchedRate, companyCurrency, open]);

  const grandTotal = useMemo(() => {
    return items.reduce(
      (sum, item) => sum + (Number(item.amount) || Number(item.qty * item.rate) || 0),
      0,
    );
  }, [items]);

  const totalQty = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  }, [items]);

  async function handleSave(submitAfterSave: boolean) {
    if (!partyName.trim()) {
      toast.error("Please select or enter a Customer");
      return;
    }
    if (items.length === 0) {
      toast.error("Please add at least one line item");
      return;
    }

    if (!currency) {
      toast.error("Please select a currency");
      return;
    }
    const rateNum = Number(conversionRate);
    if (!Number.isFinite(rateNum) || rateNum <= 0) {
      toast.error("Please enter a valid exchange rate");
      return;
    }
    if (isFetchingRate) {
      toast.error("Exchange rate is still loading, please wait");
      return;
    }

    try {
      // resolve incoterm: "CNF Karachi" special case maps to CFR + Karachi
      const resolvedIncoterm =
        incoterm === INCOTERM_SPECIAL.label ? INCOTERM_SPECIAL.incoterm : incoterm;
      const resolvedNamedPlace =
        incoterm === INCOTERM_SPECIAL.label ? INCOTERM_SPECIAL.named_place : namedPlace || "";
      const payload: Record<string, unknown> = {
        quotation_to: "Customer",
        party_name: partyName.trim(),
        transaction_date: transactionDate,
        valid_till: validTill,
        currency: currency,
        conversion_rate: Number(conversionRate),
        plc_conversion_rate: 1.0,
        incoterm: resolvedIncoterm,
        named_place: resolvedNamedPlace,
        crm_deal: crmDeal.trim() || undefined,
        items: items.map((i) => ({
          item_code: i.item_code,
          item_name: i.item_name,
          qty: Number(i.qty),
          rate: Number(i.rate),
          discount_percentage: Number(i.discount_percentage || 0),
        })),
      };

      const result = await saveMutation.mutateAsync({
        name: quotation?.name || savedDraftNameRef.current || undefined,
        values: payload,
      });
      if (result?.name) savedDraftNameRef.current = result.name;

      const followUps: Array<Promise<unknown>> = [];
      if (crmDeal.trim() && payload["items"]) {
        followUps.push(
          api
            .syncDealProductsFromQuotation(
              crmDeal.trim(),
              payload["items"] as Array<Record<string, unknown>>,
            )
            .catch((err) => {
              console.warn("Could not sync deal products from quotation:", err);
            }),
        );
      }

      if (submitAfterSave && result?.name) {
        followUps.push(submitMutation.mutateAsync(result.name));
      }

      if (followUps.length > 0) {
        await Promise.all(followUps);
      }

      onOpenChange(false);
    } catch {
      // Error handled by mutations
    }
  }

  const isSaving =
    saveMutation.isPending || submitMutation.isPending || isLoadingDeal || isLoadingQuotation;

  return (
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
        {/* Header Matching CRM Backend */}
        <div className="flex items-center justify-between px-4 sm:px-6 pt-4 sm:pt-5 pb-2.5 border-b border-border/50">
          <DialogTitle className="text-base font-semibold text-foreground">
            {quotation ? `Edit Quotation ${quotation.name}` : "Create Quotation"}
          </DialogTitle>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setIsFullscreen((p) => !p)}
              className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
              title={isFullscreen ? "Restore window" : "Maximize window"}
            >
              {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              className="size-7 text-muted-foreground hover:text-foreground cursor-pointer"
              title="Close"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* Modal Form Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4 sm:space-y-5">
          {/* Header Details (2 Columns) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Customer */}
            <div className="space-y-1.5">
              <Label htmlFor="party-name" className="text-xs font-normal text-muted-foreground">
                Customer / Party <span className="text-destructive">*</span>
              </Label>
              {customerOptions.length > 0 ? (
                <Select value={partyName} onValueChange={setPartyName}>
                  <SelectTrigger
                    id="party-name"
                    className="h-8 text-xs bg-muted/30 border-muted-foreground/20 cursor-pointer"
                  >
                    <SelectValue placeholder="Select customer" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {customerOptions.map((opt: { name: string }) => (
                      <SelectItem
                        key={opt.name}
                        value={opt.name}
                        className="text-xs cursor-pointer"
                      >
                        {opt.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Input
                  id="party-name"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder="Customer name"
                  className="h-8 text-xs bg-muted/30 border-muted-foreground/20 focus-visible:bg-background"
                />
              )}
            </div>

            {/* Linked Deal */}
            <div className="space-y-1.5">
              <Label htmlFor="crm-deal" className="text-xs font-normal text-muted-foreground">
                CRM Deal (Optional)
              </Label>
              <Select
                value={crmDeal || "__none__"}
                onValueChange={(v) => setCrmDeal(v === "__none__" ? "" : v)}
                disabled={Boolean(quotation && quotation.docstatus !== 0)}
              >
                <SelectTrigger
                  id="crm-deal"
                  className="h-8 text-xs bg-muted/30 border-muted-foreground/20 cursor-pointer"
                >
                  <SelectValue placeholder="Select CRM Deal" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  <SelectItem value="__none__" className="text-xs cursor-pointer text-muted-foreground">
                    — None —
                  </SelectItem>
                  {crmDealSelectOptions.map((opt) => (
                    <SelectItem
                      key={opt.name}
                      value={opt.name}
                      className="text-xs cursor-pointer"
                    >
                      {opt.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Transaction Date */}
            <div className="space-y-1.5">
              <Label htmlFor="trans-date" className="text-xs font-normal text-muted-foreground">
                Date
              </Label>
              <Input
                id="trans-date"
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="h-8 text-xs bg-muted/30 border-muted-foreground/20 focus-visible:bg-background"
              />
            </div>

            {/* Valid Till */}
            <div className="space-y-1.5">
              <Label htmlFor="valid-till" className="text-xs font-normal text-muted-foreground">
                Valid Till
              </Label>
              <Input
                id="valid-till"
                type="date"
                value={validTill}
                onChange={(e) => setValidTill(e.target.value)}
                className="h-8 text-xs bg-muted/30 border-muted-foreground/20 focus-visible:bg-background"
              />
            </div>

            {/* Currency (searchable) */}
            <div className="space-y-1.5">
              <Label htmlFor="currency" className="text-xs font-normal text-muted-foreground">
                Currency <span className="text-destructive">*</span>
              </Label>
              <CurrencySearchSelect
                value={currency}
                options={currencyOptions}
                disabled={Boolean(quotation && quotation.docstatus !== 0)}
                onChange={(v) => {
                  setCurrency(v);
                  setRateManuallyEdited(false);
                }}
              />
            </div>

            {/* Exchange Rate */}
            <div className="space-y-1.5">
              <Label htmlFor="exchange-rate" className="text-xs font-normal text-muted-foreground">
                Exchange Rate <span className="text-destructive">*</span>
              </Label>
              <Input
                id="exchange-rate"
                type="number"
                step="any"
                min="0"
                value={conversionRate}
                onChange={(e) => {
                  setConversionRate(e.target.value);
                  setRateManuallyEdited(true);
                }}
                disabled={
                  currency === companyCurrency || Boolean(quotation && quotation.docstatus !== 0)
                }
                className="h-8 text-xs bg-muted/30 border-muted-foreground/20 focus-visible:bg-background"
              />
              <p className="text-[10px] text-muted-foreground leading-tight">
                {currency === companyCurrency
                  ? "Base currency"
                  : isFetchingRate
                    ? "Auto-fetching from ERP…"
                    : fetchedRate != null
                      ? `1 ${currency} = ${Number(fetchedRate).toLocaleString(undefined, {
                          maximumFractionDigits: 6,
                        })} ${companyCurrency}`
                      : "Could not auto-fetch — enter manually"}
              </p>
            </div>

            {/* Incoterm */}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="incoterm" className="text-xs font-normal text-muted-foreground">
                Incoterm
              </Label>
              <IncotermSelect
                value={incoterm}
                namedPlace={namedPlace}
                options={incotermOptions}
                disabled={Boolean(quotation && quotation.docstatus !== 0)}
                onChange={(v, np) => {
                  setIncoterm(v);
                  setNamedPlace(np);
                }}
              />
              <p className="text-[10px] text-muted-foreground leading-tight">
                Saves as{" "}
                {incoterm === INCOTERM_SPECIAL.label ? INCOTERM_SPECIAL.incoterm : incoterm} ·{" "}
                {incoterm === INCOTERM_SPECIAL.label
                  ? INCOTERM_SPECIAL.named_place
                  : namedPlace || "—"}
              </p>
            </div>
          </div>

          {/* Line Items Editor */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground">Items & Pricing</Label>
            {isLoadingDeal || isLoadingQuotation ? (
              <div className="flex items-center justify-center p-8 border border-dashed rounded-lg bg-muted/20 gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-4 animate-spin text-primary" />
                <span>
                  {isLoadingQuotation
                    ? `Loading quotation ${quotation?.name || ""}...`
                    : `Loading products from Deal ${crmDealRef}...`}
                </span>
              </div>
            ) : (
              <ItemRowPicker
                items={items}
                onChange={setItems}
                currency={currency || companyCurrency}
              />
            )}
          </div>

          {/* Grand Total Summary */}
          <div className="flex flex-col sm:flex-row items-end sm:items-center justify-between rounded-lg bg-muted/30 border border-border/60 p-3.5 gap-2">
            <div className="text-xs text-muted-foreground">
              <span>Total Items: </span>
              <strong className="text-foreground">{items.length}</strong>
              <span className="mx-2">•</span>
              <span>Total Quantity: </span>
              <strong className="text-foreground">{totalQty}</strong>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-medium text-muted-foreground">Grand Total:</span>
              <span className="text-base sm:text-lg font-bold text-foreground">
                {currency || companyCurrency} {grandTotal.toLocaleString()}
              </span>
            </div>
          </div>
        </div>

        {/* Footer Submit Buttons matching CRM Backend */}
        <div className="flex items-center justify-end gap-2 px-6 py-3 border-t border-border/40 bg-card">
          {quotation &&
          onConvertToSalesOrder &&
          quotation.status?.toLowerCase() !== "lost" &&
          quotation.status?.toLowerCase() !== "cancelled" &&
          quotation.docstatus !== 2 ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                onConvertToSalesOrder(quotation);
              }}
              className="mr-auto h-8 text-xs font-semibold border-emerald-500/30 text-emerald-700 dark:text-emerald-400 hover:text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-400 dark:hover:bg-emerald-950/40 cursor-pointer gap-1.5 shadow-xs"
            >
              <ShoppingCart className="size-3.5" />
              <span>Convert to Sales Order</span>
            </Button>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSave(false)}
            disabled={isSaving}
            className="h-8 text-xs border-border/60 cursor-pointer"
          >
            {isSaving ? <Loader2 className="size-3.5 animate-spin mr-1.5" /> : null}
            <span>Save as Draft</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="contrast"
            onClick={() => handleSave(true)}
            disabled={isSaving}
            className="h-8 text-xs px-4 rounded-md font-medium cursor-pointer shadow-xs gap-1.5"
          >
            {isSaving ? (
              <Loader2 className="size-3.5 animate-spin mr-1" />
            ) : (
              <CheckCircle2 className="size-3.5 mr-1" />
            )}
            <span>Submit Quotation</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
