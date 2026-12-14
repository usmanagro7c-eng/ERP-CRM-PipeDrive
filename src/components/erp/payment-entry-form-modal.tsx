import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronsUpDown, Loader2, Maximize2, Minimize2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { uploadAttachment } from "@/lib/api";
import * as erpApi from "@/lib/erp-modules-api";
import type {
  BankAccountMatch,
  PaymentAttachment,
  PaymentDestination,
  PaymentDoctype,
  PaymentEntryRecord,
  PaymentFormValues,
  PaymentListRecord,
  PaymentRecord,
  PaymentRoutingRecord,
  PaymentWorkflowTransition,
} from "@/lib/erp-modules-api";
import {
  companyBankAccountsOptions,
  paymentAttachmentsOptions,
  paymentOptionsQueryOptions,
  paymentWorkflowTransitionsOptions,
  thirdPartyBankAccountsOptions,
  useApplyPaymentWorkflow,
  useSavePaymentDocument,
  useSubmitPaymentDocument,
} from "@/hooks/use-erp-modules";

interface PaymentEntryInitialValues {
  customer?: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (entry: PaymentEntryRecord) => void;
  paymentEntry?: PaymentEntryRecord | PaymentListRecord | null;
  paymentDoctype?: PaymentDoctype;
  initialValues?: PaymentEntryInitialValues | null;
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function errText(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Unexpected error.";
}

function accountNumberOf(match: BankAccountMatch | null): string {
  return match?.bank_account_no || match?.iban || "";
}

function valuesFromRecord(
  doctype: PaymentDoctype,
  record: PaymentRecord,
  match: BankAccountMatch | null,
  options: erpApi.PaymentOptions | null,
): PaymentFormValues {
  const customerName = (customer: string) =>
    options?.customers.find((c) => c.name === customer)?.customer_name || customer;
  if (doctype === "Payment Entry") {
    const e = record as PaymentEntryRecord;
    return {
      destination: e.payment_type === "Pay" ? "third-party" : "company",
      company: e.company || "",
      customer: e.party || "",
      customerName: e.party_name || customerName(e.party || ""),
      modeOfPayment: e.mode_of_payment ?? "",
      accountNo: accountNumberOf(match),
      amount: e.paid_amount == null ? "" : String(e.paid_amount),
      referenceNo: e.reference_no ?? "",
      referenceDate: e.reference_date ?? "",
    };
  }
  const r = record as PaymentRoutingRecord;
  return {
    destination: "third-party",
    company: r.company || "",
    customer: r.party_1 ?? "",
    customerName: customerName(r.party_1 ?? ""),
    modeOfPayment: r.mode_of_payment ?? "",
    accountNo: accountNumberOf(match),
    amount: r.paid_amount_1 == null ? "" : String(r.paid_amount_1),
    referenceNo: r.reference_no_1 ?? "",
    referenceDate: r.reference_date_1 ?? "",
  };
}

export function PaymentEntryFormModal({
  open,
  onOpenChange,
  onSaved,
  paymentEntry,
  paymentDoctype,
  initialValues,
}: Props) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [options, setOptions] = useState<erpApi.PaymentOptions | null>(null);
  const [values, setValues] = useState<PaymentFormValues>(erpApi.emptyPaymentForm());
  const [record, setRecord] = useState<PaymentRecord | null>(null);
  const [recordDoctype, setRecordDoctype] = useState<PaymentDoctype | null>(null);
  const [accountMatch, setAccountMatch] = useState<BankAccountMatch | null>(null);
  const [accountChecking, setAccountChecking] = useState(false);
  const [accountError, setAccountError] = useState("");
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [accountSearch, setAccountSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [workflowError, setWorkflowError] = useState("");
  const [transitions, setTransitions] = useState<PaymentWorkflowTransition[]>([]);
  const [transitionsLoading, setTransitionsLoading] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [attachments, setAttachments] = useState<PaymentAttachment[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [attaching, setAttaching] = useState(false);
  const [attachmentError, setAttachmentError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const savedNameRef = useRef<string | null>(null);

  const optionsQuery = useQuery({ ...paymentOptionsQueryOptions(), enabled: open });
  useEffect(() => {
    if (optionsQuery.data) setOptions(optionsQuery.data);
  }, [optionsQuery.data]);

  const destination = values.destination;
  const doctype: PaymentDoctype | null =
    recordDoctype ?? (destination ? erpApi.paymentDoctypeFor(destination) : null);
  const workflow = doctype ? (options?.workflows[doctype] ?? null) : null;
  const workflowActive = Boolean(
    workflow && Number(workflow.is_active) === 1 && workflow.workflow_state_field.trim(),
  );
  const docstatus = record?.docstatus ?? 0;
  const isReadOnly = Boolean(record && docstatus !== 0);
  const accountCustomer =
    destination === "company" && accountMatch?.party_type === "Customer" && accountMatch.party
      ? accountMatch.party
      : "";
  const customerReadOnly = isReadOnly || Boolean(accountCustomer);

  const selectedModeAccount = options?.modesOfPayment.find(
    (mode) => mode.name === values.modeOfPayment,
  )?.defaultAccounts[values.company];
  const companyAccountsQuery = useQuery({
    ...companyBankAccountsOptions(
      values.company,
      values.modeOfPayment ? selectedModeAccount : undefined,
    ),
    enabled:
      open &&
      destination === "company" &&
      Boolean(values.company) &&
      (!values.modeOfPayment || Boolean(selectedModeAccount)),
  });
  const thirdPartyAccountsQuery = useQuery({
    ...thirdPartyBankAccountsOptions(values.customer),
    enabled: open && destination === "third-party" && Boolean(values.customer),
  });
  const accountOptions = useMemo(() => {
    const accounts =
      destination === "company"
        ? (companyAccountsQuery.data ?? [])
        : destination === "third-party"
          ? (thirdPartyAccountsQuery.data ?? [])
          : [];
    const matchesSelectedMode =
      destination !== "company" ||
      !values.modeOfPayment ||
      accountMatch?.account === selectedModeAccount;
    const matchesSelectedCustomer =
      destination !== "third-party" ||
      (accountMatch?.party_type === "Customer" && accountMatch.party === values.customer);
    return (
      accountMatch &&
      matchesSelectedMode &&
      matchesSelectedCustomer &&
      !accounts.some((account) => account.name === accountMatch.name)
    )
      ? [accountMatch, ...accounts]
      : accounts;
  }, [
    accountMatch,
    companyAccountsQuery.data,
    destination,
    thirdPartyAccountsQuery.data,
    selectedModeAccount,
    values.modeOfPayment,
    values.customer,
  ]);
  const filteredAccountOptions = useMemo(() => {
    const query = accountSearch.trim().toLowerCase();
    if (!query) return accountOptions;
    return accountOptions.filter((account) =>
      [
        account.bank_account_no,
        account.iban,
        account.account_name,
        account.name,
        account.company,
        account.party,
      ].some((value) => String(value ?? "").toLowerCase().includes(query)),
    );
  }, [accountOptions, accountSearch]);

  const modeChoices = useMemo(() => {
    const available = (options?.modesOfPayment ?? []).map((m) => m.name);
    return values.modeOfPayment && !available.includes(values.modeOfPayment)
      ? [values.modeOfPayment, ...available]
      : available;
  }, [options?.modesOfPayment, values.modeOfPayment]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return (options?.customers ?? []).filter((c) => {
      const name = c.customer_name || c.name;
      return !q || name.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
    });
  }, [customerSearch, options?.customers]);

  const saveMutation = useSavePaymentDocument();
  const submitMutation = useSubmitPaymentDocument();
  const workflowMutation = useApplyPaymentWorkflow();

  async function showRecord(
    target: PaymentDoctype,
    saved: PaymentRecord,
    loadedOptions: erpApi.PaymentOptions | null,
  ) {
    const match =
      target === "Payment Entry"
        ? await erpApi.getEntryBankAccount(saved as PaymentEntryRecord)
        : await erpApi.getRoutingBankAccount(saved as PaymentRoutingRecord);
    setRecord(saved);
    setRecordDoctype(target);
    setAccountMatch(match);
    setAccountError("");
    setValues(valuesFromRecord(target, saved, match, loadedOptions));
    savedNameRef.current = saved.name;
  }

  async function refreshAttachments(target: PaymentDoctype, savedName: string) {
    try {
      setAttachments(await erpApi.getPaymentAttachments(target, savedName));
    } catch (cause) {
      setAttachmentError(`Could not load attachments: ${errText(cause)}`);
    }
  }

  async function refreshTransitions(target: PaymentDoctype, savedName: string) {
    setTransitionsLoading(true);
    setWorkflowError("");
    try {
      setTransitions(await erpApi.getPaymentWorkflowTransitions(target, savedName));
    } catch (cause) {
      setWorkflowError(`Could not load workflow actions: ${errText(cause)}`);
    } finally {
      setTransitionsLoading(false);
    }
  }
  const entryRecordDoctype =
    paymentDoctype ||
    (paymentEntry && "doctype" in paymentEntry
      ? (paymentEntry as PaymentListRecord).doctype
      : undefined);

  useEffect(() => {
    if (!open) return;
    let active = true;
    async function init() {
      setLoading(true);
      setError("");
      setMessage("");
      setWorkflowError("");
      setAttachmentError("");
      setPendingFiles([]);
      setAttachments([]);
      setTransitions([]);
      setAccountMatch(null);
      setAccountError("");
      savedNameRef.current = null;
      try {
        const loaded = options ?? (await erpApi.loadPaymentOptions());
        if (!active) return;
        setOptions(loaded);
        const name = paymentEntry?.name;
        const targetDoctype: PaymentDoctype = entryRecordDoctype || "Payment Entry";
        if (!name) {
          setRecord(null);
          setRecordDoctype(null);
          const initialCustomer = initialValues?.customer?.trim() || "";
          const initialCustomerName =
            loaded.customers.find((c) => c.name === initialCustomer)?.customer_name || initialCustomer;
          if (initialCustomer && !loaded.customers.some((c) => c.name === initialCustomer)) {
            loaded.customers.push({ name: initialCustomer, customer_name: initialCustomerName });
            setOptions({ ...loaded, customers: [...loaded.customers] });
          }
          setValues({
            ...erpApi.emptyPaymentForm(),
            company: loaded.companies.length === 1 ? (loaded.companies[0]?.name ?? "") : "",
            customer: initialCustomer,
            customerName: initialCustomerName,
          });
          return;
        }
        const loadedRecord = await erpApi.getPaymentDocument<PaymentRecord>(targetDoctype, name);
        if (!active) return;
        const customer =
          targetDoctype === "Payment Entry"
            ? (loadedRecord as PaymentEntryRecord).party
            : ((loadedRecord as PaymentRoutingRecord).party_1 ?? "");
        if (customer && !loaded.customers.some((c) => c.name === customer)) {
          const customerName =
            targetDoctype === "Payment Entry"
              ? ((loadedRecord as PaymentEntryRecord).party_name ?? customer)
              : customer;
          loaded.customers.push({ name: customer, customer_name: customerName });
          setOptions({ ...loaded, customers: [...loaded.customers] });
        }
        await showRecord(targetDoctype, loadedRecord, loaded);
        if (!active) return;
        await refreshAttachments(targetDoctype, name);
        if (!active) return;
        const wf = loaded.workflows[targetDoctype];
        if (
          wf &&
          Number(wf.is_active) === 1 &&
          wf.workflow_state_field.trim() &&
          Number(loadedRecord.docstatus) !== 2
        ) {
          await refreshTransitions(targetDoctype, name);
        }
      } catch (cause) {
        if (active) setError(`Could not load payment: ${errText(cause)}`);
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, paymentEntry?.name, entryRecordDoctype, initialValues?.customer]);

  function setField<K extends keyof PaymentFormValues>(field: K, value: PaymentFormValues[K]) {
    setValues((c) => ({ ...c, [field]: value }));
  }

  function setDestination(value: PaymentDestination) {
    setValues((c) => ({ ...c, destination: value, accountNo: "" }));
    setAccountMatch(null);
    setAccountError("");
    setAccountPickerOpen(false);
    setAccountSearch("");
    setError("");
    setMessage("");
  }

  function setCompany(company: string) {
    setValues((c) => ({ ...c, company, modeOfPayment: "", accountNo: "" }));
    setAccountMatch(null);
    setAccountError("");
    setAccountSearch("");
  }

  function setModeOfPayment(value: string) {
    const modeOfPayment = value === "none" ? "" : value;
    setValues((current) => ({
      ...current,
      modeOfPayment,
      ...(destination === "company" ? { accountNo: "" } : {}),
    }));
    if (destination === "company") {
      setAccountMatch(null);
      setAccountError("");
      setAccountPickerOpen(false);
      setAccountSearch("");
    }
  }

  function selectBankAccount(accountName: string) {
    if (!destination) return;
    const match = accountOptions.find((account) => account.name === accountName) ?? null;
    setAccountMatch(match);
    setAccountError(erpApi.paymentBankAccountProblem(match, destination, values.company));
    setField("accountNo", accountNumberOf(match) || match?.name || "");
    setAccountPickerOpen(false);
    setAccountSearch("");
    if (destination === "company" && match?.party_type === "Customer" && match.party) {
      const c = options?.customers.find((x) => x.name === match.party);
      setValues((cur) => ({
        ...cur,
        customer: match.party!,
        customerName: c?.customer_name || match.party!,
      }));
    }
  }

  async function checkAccount(): Promise<BankAccountMatch | null> {
    if (!destination) return null;
    const accountNo = values.accountNo.trim();
    if (
      accountMatch &&
      (accountMatch.bank_account_no === accountNo ||
        accountMatch.iban === accountNo ||
        accountMatch.name === accountNo)
    ) {
      const problem = erpApi.paymentBankAccountProblem(accountMatch, destination, values.company);
      setAccountError(problem);
      return problem ? null : accountMatch;
    }
    setAccountMatch(null);
    setAccountError("");
    if (!accountNo) return null;
    setAccountChecking(true);
    try {
      const match = await erpApi.lookupBankAccount(accountNo);
      if (destination === "company" && match.party_type === "Customer" && match.party) {
        const c = options?.customers.find((x) => x.name === match.party);
        setValues((cur) => ({
          ...cur,
          customer: match.party!,
          customerName: c?.customer_name || match.party!,
        }));
      }
      const problem = erpApi.paymentBankAccountProblem(match, destination, values.company);
      setAccountMatch(match);
      setAccountError(problem);
      return problem ? null : match;
    } catch (cause) {
      setAccountError(errText(cause));
      return null;
    } finally {
      setAccountChecking(false);
    }
  }

  async function uploadFiles(target: PaymentDoctype, savedName: string, files: File[]) {
    const failed: string[] = [];
    for (const file of files) {
      try {
        await uploadAttachment({ doctype: target, docname: savedName, file });
      } catch (cause) {
        failed.push(`"${file.name}" (${errText(cause)})`);
      }
    }
    await refreshAttachments(target, savedName);
    return failed.length ? `Could not attach ${failed.join(", ")}.` : "";
  }

  async function addFiles(files: File[]) {
    if (!files.length) return;
    setAttachmentError("");
    if (!record || !doctype) {
      setPendingFiles((c) => [...c, ...files]);
      return;
    }
    setAttaching(true);
    try {
      setAttachmentError(await uploadFiles(doctype, record.name, files));
    } finally {
      setAttaching(false);
    }
  }

  async function completeSave(submit: boolean, workflowAction = false, existingAction?: string) {
    if (loading || saving || isReadOnly) return;
    setError("");
    setMessage("");
    if (!destination) {
      setError("Select Payment Destination.");
      return;
    }
    const target =
      record && recordDoctype ? recordDoctype : erpApi.paymentDoctypeFor(destination);
    if (
      !values.company ||
      !values.customer ||
      !values.accountNo.trim() ||
      !values.amount.trim() ||
      !values.referenceNo.trim() ||
      !values.referenceDate
    ) {
      setError(
        "Complete required fields: customer, account number, amount, reference no, reference date.",
      );
      return;
    }
    const amount = Number(values.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    const mode = options?.modesOfPayment.find((m) => m.name === values.modeOfPayment);
    const modeAccount = mode?.defaultAccounts[values.company];
    if (values.modeOfPayment && (!mode || !modeAccount)) {
      setError(`Select a bank mode of payment set up for ${values.company}.`);
      return;
    }

    setSaving(true);
    try {
      const match = destination === "company" ? accountMatch : await checkAccount();
      const finalMatch = match ?? accountMatch;
      if (!finalMatch) {
        setError("Enter a valid account number before saving.");
        return;
      }
      const problem = erpApi.paymentBankAccountProblem(finalMatch, destination, values.company);
      if (problem) {
        setError(problem);
        return;
      }
      if (
        destination === "third-party" &&
        (finalMatch.party_type !== "Customer" || finalMatch.party !== values.customer)
      ) {
        setError("Select a third-party account linked to the selected customer.");
        return;
      }
      if (
        destination === "company" &&
        modeAccount &&
        finalMatch.account !== modeAccount
      ) {
        setError("Select a company bank account linked to the selected mode of payment.");
        return;
      }

      const companyDefaults = options?.companies.find((company) => company.name === values.company);
      const paidFrom =
        modeAccount || companyDefaults?.default_bank_account || companyDefaults?.default_cash_account;
      const paidTo =
        finalMatch.party_type === "Supplier"
          ? companyDefaults?.default_payable_account
          : finalMatch.party_type === "Customer"
            ? companyDefaults?.default_receivable_account
            : undefined;
      if (target === "Payment Entry" && destination === "third-party" && !paidFrom) {
        setError("Select a mode of payment or configure a default company bank/cash account.");
        return;
      }
      if (target === "Payment Entry" && destination === "third-party" && !paidTo) {
        setError("Configure the company's payable or receivable account for this third-party party.");
        return;
      }

      const referenceNo = values.referenceNo.trim();
      const postingDate = (record?.posting_date as string | undefined) || today();
      const document: Record<string, unknown> =
        target === "Payment Routing"
          ? {
              doctype: target,
              company: values.company,
              posting_date: postingDate,
              mode_of_payment: mode?.name ?? null,
              account_no: modeAccount ?? null,
              payment_type_1: "Receive",
              party_type_1: "Customer",
              party_1: values.customer,
              payment_type_2: "Pay",
              party_type_2: finalMatch.party_type,
              party_2: finalMatch.party,
              paid_amount_1: amount,
              paid_amount_2: amount,
              received_amount_1: null,
              received_amount_2: null,
              exchange_rate_1: null,
              exchange_rate_2: null,
              base_amount_1: null,
              base_amount_2: null,
              payment_account_1: null,
              payment_account_2: null,
              paid_account_currency_1: null,
              paid_account_currency_2: null,
              reference_no_1: referenceNo,
              reference_date_1: values.referenceDate,
              reference_no_2: referenceNo,
              reference_date_2: values.referenceDate,
            }
          : destination === "third-party"
            ? {
                doctype: erpApi.PAYMENT_ENTRY_DOCTYPE,
                company: values.company,
                posting_date: postingDate,
                payment_type: "Pay",
                party_type: "Customer",
                party: values.customer,
                mode_of_payment: mode?.name ?? null,
                party_bank_account: finalMatch.name,
                paid_from: paidFrom,
                paid_to: paidTo,
                paid_amount: amount,
                received_amount: amount,
                reference_no: referenceNo,
                reference_date: values.referenceDate,
              }
            : {
              doctype: target,
              company: values.company,
              posting_date: postingDate,
              payment_type: "Receive",
              party_type: "Customer",
              party: values.customer,
              mode_of_payment: mode?.name ?? null,
              bank_account: finalMatch.name,
              paid_from: null,
              paid_to: finalMatch.account,
              paid_amount: amount,
              received_amount: amount,
              reference_no: referenceNo,
              reference_date: values.referenceDate,
            };

      let saved = await saveMutation.mutateAsync({
        doctype: target,
        name: record?.name,
        values: document,
      });
      let submitError = "";
      if (pendingFiles.length) {
        const uploadError = await uploadFiles(target, saved.name, pendingFiles);
        setPendingFiles([]);
        if (uploadError) {
          submitError =
            submit || workflowAction
              ? `Draft saved, but not submitted because attachment failed. ${uploadError}`
              : `Draft saved, but attachment failed. ${uploadError}`;
        }
      }
      if (!submitError && workflowAction) {
        const action =
          existingAction ??
          (await erpApi.getPaymentWorkflowTransitions(target, saved.name))[0]?.action;
        if (!action) throw new Error(`No workflow action available for this ${target}.`);
        try {
          saved = await erpApi.applyPaymentWorkflow(target, saved.name, action);
        } catch (cause) {
          saved = await erpApi.getPaymentDocument(target, saved.name);
          submitError = `Draft saved, but workflow action failed: ${errText(cause)}`;
        }
      } else if (!submitError && submit) {
        try {
          saved = await erpApi.submitPaymentDocument(saved);
        } catch (cause) {
          saved = await erpApi.getPaymentDocument(target, saved.name);
          submitError = `Draft saved, but submit failed: ${errText(cause)}`;
        }
      }
      await showRecord(target, saved, options);
      setError(submitError);
      setMessage(
        submitError
          ? `${target} ${saved.name} remains a draft.`
          : submit
            ? `${target} ${saved.name} submitted successfully.`
            : workflowAction
              ? `${target} ${saved.name} workflow action completed.`
              : `${target} ${saved.name} saved successfully.`,
      );
      if (workflowActive && saved.docstatus !== 2) await refreshTransitions(target, saved.name);
      else setTransitions([]);
      if (!submit && !workflowAction && !submitError && target === "Payment Entry") {
        onSaved?.(saved as PaymentEntryRecord);
      }
    } catch (cause) {
      setError(errText(cause));
    } finally {
      setSaving(false);
    }
  }

  async function runWorkflowAction(action: string) {
    if (!record || !doctype || saving) return;
    setSaving(true);
    setError("");
    setMessage("");
    setWorkflowError("");
    try {
      const updated = await erpApi.applyPaymentWorkflow<PaymentRecord>(
        doctype,
        record.name,
        action,
      );
      await showRecord(doctype, updated, options);
      setMessage(`${doctype} ${updated.name}: ${action} completed.`);
      await refreshTransitions(doctype, updated.name);
    } catch (cause) {
      setWorkflowError(`Could not apply workflow action: ${errText(cause)}`);
    } finally {
      setSaving(false);
    }
  }

  const statusLabel = record ? erpApi.paymentDocumentStatus(record, workflow) : "New";
  const routing = recordDoctype === "Payment Routing" ? (record as PaymentRoutingRecord) : null;
  const linkedEntries = [routing?.payment_entry_1, routing?.payment_entry_2].filter(
    (v): v is string => Boolean(v),
  );

  const title = record ? `${doctype} ${record.name}` : "New Payment Entry";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className={
          isExpanded
            ? "!left-0 !top-0 !h-[100dvh] !w-[100vw] !max-w-[100vw] !translate-x-0 !translate-y-0 !rounded-none sm:!left-0 sm:!top-0 sm:!h-[100dvh] sm:!w-[100vw] sm:!max-w-[100vw] sm:!translate-x-0 sm:!translate-y-0 sm:!rounded-none"
            : "w-[96vw] sm:max-w-[95vw] lg:max-w-[1400px] max-h-[96dvh] overflow-hidden p-0"
        }
      >
        <div className="flex flex-col h-full max-h-[96dvh]">
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-6">
            <div className="min-w-0">
              <DialogTitle className="truncate text-base font-semibold">{title}</DialogTitle>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{record ? statusLabel : "Record a customer bank payment"}</span>
                {doctype && <Badge variant="outline">{doctype}</Badge>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="hidden sm:inline-flex"
                onClick={() => setIsExpanded((v) => !v)}
              >
                {isExpanded ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </Button>
              <Button type="button" variant="ghost" size="icon" onClick={() => onOpenChange(false)}>
                <X className="size-4" />
              </Button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6 space-y-5">
            {loading || optionsQuery.isLoading ? (
              <div className="flex items-center justify-center py-12 text-sm text-muted-foreground">
                <Loader2 className="mr-2 size-4 animate-spin" />
                Loading...
              </div>
            ) : (
              <>
                <section className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label>Payment Destination *</Label>
                      <Select
                        value={destination}
                        onValueChange={(v) => setDestination(v as PaymentDestination)}
                        disabled={Boolean(record)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select destination" />
                        </SelectTrigger>
                        <SelectContent>
                          {erpApi.paymentDestinations.map((d) => (
                            <SelectItem key={d.value} value={d.value}>
                              {d.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {(options?.companies.length ?? 0) > 1 && (
                      <div className="space-y-1.5">
                        <Label>Company *</Label>
                        <Select
                          value={values.company}
                          onValueChange={setCompany}
                          disabled={isReadOnly || Boolean(record)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select company" />
                          </SelectTrigger>
                          <SelectContent>
                            {(options?.companies ?? []).map((c) => (
                              <SelectItem key={c.name} value={c.name}>
                                {c.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}
                  </div>
                </section>

                {destination && (
                  <>
                    <section className="space-y-3">
                      <h3 className="text-sm font-semibold">Payment Details</h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <Label>Customer *</Label>
                          <div className="relative">
                            <Button
                              type="button"
                              variant="outline"
                              className="w-full justify-between font-normal"
                              disabled={customerReadOnly}
                              onClick={() => {
                                setCustomerOpen((o) => !o);
                                setCustomerSearch("");
                              }}
                            >
                              <span className="truncate">
                                {values.customer
                                  ? values.customerName || values.customer
                                  : "Select customer..."}
                              </span>
                            </Button>
                            {customerOpen && !customerReadOnly && (
                              <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-md">
                                <div className="p-2 border-b">
                                  <Input
                                    autoFocus
                                    placeholder="Search customers"
                                    value={customerSearch}
                                    onChange={(e) => setCustomerSearch(e.target.value)}
                                  />
                                </div>
                                <div className="max-h-56 overflow-auto p-1">
                                  {filteredCustomers.length ? (
                                    filteredCustomers.map((c) => (
                                      <button
                                        key={c.name}
                                        type="button"
                                        className="w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent"
                                        onClick={() => {
                                          setValues((cur) => ({
                                            ...cur,
                                            customer: c.name,
                                            customerName: c.customer_name || c.name,
                                            ...(destination === "third-party"
                                              ? { accountNo: "" }
                                              : {}),
                                          }));
                                          if (destination === "third-party") {
                                            setAccountMatch(null);
                                            setAccountError("");
                                            setAccountPickerOpen(false);
                                            setAccountSearch("");
                                          }
                                          setCustomerOpen(false);
                                          setCustomerSearch("");
                                        }}
                                      >
                                        {c.customer_name || c.name}
                                      </button>
                                    ))
                                  ) : (
                                    <div className="px-2 py-2 text-sm text-muted-foreground">
                                      No matching customers.
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <Label>Mode of Payment</Label>
                          <Select
                            value={values.modeOfPayment || "none"}
                            onValueChange={setModeOfPayment}
                            disabled={isReadOnly}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select mode of payment (optional)" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="none">No mode</SelectItem>
                              {modeChoices.map((m) => (
                                <SelectItem key={m} value={m}>
                                  {m}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {!isReadOnly && !modeChoices.length && (
                            <p className="text-xs text-destructive">
                              No bank mode of payment set up for {values.company || "this company"}.
                            </p>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <Label>
                            {destination === "company"
                              ? "Company Account Number *"
                              : "Paid Into Account Number *"}
                          </Label>
                          <Popover
                            open={accountPickerOpen}
                            onOpenChange={setAccountPickerOpen}
                          >
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                role="combobox"
                                aria-expanded={accountPickerOpen}
                                disabled={
                                  isReadOnly ||
                                  !destination ||
                                  (destination === "company" && !values.company) ||
                                  (destination === "third-party" && !values.customer)
                                }
                                className="w-full justify-between font-normal"
                              >
                                <span className="truncate">
                                  {accountMatch
                                    ? [accountNumberOf(accountMatch), accountMatch.account_name]
                                        .filter(Boolean)
                                        .join(" - ") || accountMatch.name
                                    : (companyAccountsQuery.isLoading ||
                                          thirdPartyAccountsQuery.isLoading) &&
                                        destination === "third-party"
                                      ? "Loading accounts..."
                                      : destination === "third-party" && !values.customer
                                        ? "Select customer first"
                                        : "Select account number"}
                                </span>
                                <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent
                              className="w-[--radix-popover-trigger-width] p-0"
                              align="start"
                            >
                              <Command>
                                <CommandInput
                                  placeholder="Search account number..."
                                  value={accountSearch}
                                  onValueChange={setAccountSearch}
                                  className="h-9 text-sm"
                                />
                                <CommandList>
                                  <CommandEmpty>
                                    {companyAccountsQuery.isLoading ||
                                    thirdPartyAccountsQuery.isLoading
                                      ? "Loading accounts..."
                                      : "No matching accounts."}
                                  </CommandEmpty>
                                  <CommandGroup>
                                    {filteredAccountOptions.map((account) => (
                                      <CommandItem
                                        key={account.name}
                                        value={[
                                          account.bank_account_no,
                                          account.iban,
                                          account.account_name,
                                          account.name,
                                          account.company,
                                          account.party,
                                        ]
                                          .filter(Boolean)
                                          .join(" ")}
                                        onSelect={() => selectBankAccount(account.name)}
                                      >
                                        <span className="truncate">
                                          {account.bank_account_no || account.iban || account.name}
                                        </span>
                                        <span className="ml-auto truncate text-xs text-muted-foreground">
                                          {account.account_name ||
                                            account.company ||
                                            account.party ||
                                            ""}
                                        </span>
                                      </CommandItem>
                                    ))}
                                  </CommandGroup>
                                </CommandList>
                              </Command>
                            </PopoverContent>
                          </Popover>
                          {accountChecking ? (
                            <p className="text-xs text-muted-foreground">
                              Checking account number...
                            </p>
                          ) : accountError ? (
                            <p className="text-xs text-destructive">{accountError}</p>
                          ) : accountMatch ? (
                            <p className="text-xs text-emerald-600">
                              ✓ {erpApi.paymentBankAccountHolder(accountMatch)}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-1.5">
                          <Label>Amount *</Label>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={values.amount}
                            disabled={isReadOnly}
                            onChange={(e) => setField("amount", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Reference No *</Label>
                          <Input
                            value={values.referenceNo}
                            disabled={isReadOnly}
                            placeholder="Cheque or transaction reference"
                            onChange={(e) => setField("referenceNo", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Reference Date *</Label>
                          <Input
                            type="date"
                            value={values.referenceDate}
                            disabled={isReadOnly}
                            onChange={(e) => setField("referenceDate", e.target.value)}
                          />
                        </div>
                      </div>
                    </section>

                    <section className="space-y-3">
                      <h3 className="text-sm font-semibold">Attachments</h3>
                      {attachments.length > 0 && (
                        <ul className="space-y-1 text-sm">
                          {attachments.map((a) => (
                            <li key={a.name}>
                              <a
                                className="text-primary hover:underline"
                                href={erpApi.paymentAttachmentDownloadUrl(a)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {a.file_name}
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                      {pendingFiles.length > 0 && (
                        <ul className="space-y-1 text-sm">
                          {pendingFiles.map((f, i) => (
                            <li key={`${f.name}-${i}`} className="flex items-center gap-2">
                              <span className="truncate">{f.name}</span>
                              <span className="text-xs text-muted-foreground">
                                Will attach on save
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-6 px-2 text-destructive"
                                disabled={saving}
                                onClick={() =>
                                  setPendingFiles((c) => c.filter((_, idx) => idx !== i))
                                }
                              >
                                Remove
                              </Button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {!attachments.length && !pendingFiles.length && (
                        <p className="text-sm text-muted-foreground">No attachments yet.</p>
                      )}
                      {docstatus !== 2 && (
                        <>
                          <input
                            ref={fileInput}
                            className="hidden"
                            type="file"
                            multiple
                            onChange={(e) => {
                              const files = Array.from(e.target.files ?? []);
                              e.target.value = "";
                              void addFiles(files);
                            }}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={attaching || saving}
                            onClick={() => fileInput.current?.click()}
                          >
                            <Paperclip className="mr-1.5 size-3.5" />
                            {attaching ? "Attaching..." : "Add attachment"}
                          </Button>
                        </>
                      )}
                      {attachmentError && (
                        <p className="text-sm text-destructive">{attachmentError}</p>
                      )}
                    </section>

                    {linkedEntries.length > 0 && (
                      <section className="space-y-2">
                        <h3 className="text-sm font-semibold">Linked Payment Entries</h3>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-sm">
                          {linkedEntries.map((entry, i) => (
                            <div key={entry} className="rounded-md border p-2">
                              <div className="text-xs text-muted-foreground">
                                Payment Entry {i + 1}
                              </div>
                              <div className="font-medium">{entry}</div>
                            </div>
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                )}

                {message && (
                  <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                    {message}
                  </div>
                )}
                {error && (
                  <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    {error}
                  </div>
                )}
                {workflowError && (
                  <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    {workflowError}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3 sm:px-6">
            {workflowActive ? (
              <>
                {!isReadOnly && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving || loading}
                    onClick={() => void completeSave(false)}
                  >
                    {saving ? "Saving..." : "Save Draft"}
                  </Button>
                )}
                {transitionsLoading ? (
                  <Button type="button" disabled>
                    Loading workflow...
                  </Button>
                ) : transitions.length ? (
                  transitions.map((t) => (
                    <Button
                      key={`${t.action}:${t.next_state}`}
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        isReadOnly
                          ? void runWorkflowAction(t.action)
                          : void completeSave(false, true, t.action)
                      }
                    >
                      {saving ? "Applying..." : t.action}
                    </Button>
                  ))
                ) : !record ? (
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => void completeSave(false, true)}
                  >
                    {saving ? "Saving..." : "Save & Continue"}
                  </Button>
                ) : (
                  <span className="text-sm text-muted-foreground">
                    No workflow actions currently available.
                  </span>
                )}
              </>
            ) : docstatus === 0 ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving || loading}
                  onClick={() => void completeSave(false)}
                >
                  {saving ? "Saving..." : "Save Draft"}
                </Button>
                <Button
                  type="button"
                  disabled={saving || loading}
                  onClick={() => void completeSave(true)}
                >
                  {saving ? "Submitting..." : "Submit Payment"}
                </Button>
              </>
            ) : (
              <span className="text-sm text-muted-foreground">
                This {doctype ?? "payment"} is {statusLabel.toLowerCase()}.
              </span>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
