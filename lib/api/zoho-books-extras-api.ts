import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";
import type { BooksClient, BooksInvoice, Page, PaymentMode } from "./zoho-books-api";

export type ExtraSection = "credit_notes" | "recurring" | "expenses";

/** When gian-new last read each list from Zoho, and the error that stopped it (if any). */
export interface ExtrasStatus {
  sections: Record<ExtraSection, { lastReadAt: string | null; lastError: string | null; rows: number }>;
}

/** Every amount in paise. */
export interface BooksCreditNote {
  creditNoteId: string;
  number: string;
  /** draft, open (credit left), closed, void */
  status: string;
  customerId: string;
  customerName: string;
  referenceNumber: string;
  date: string;
  totalPaise: number;
  /** credit still left to use or refund */
  balancePaise: number;
  currency: string;
  client: BooksClient;
}

export interface CreditNoteSummary {
  openCount: number;
  openBalancePaise: number;
  issuedCount: number;
  issuedPaise: number;
  draftCount: number;
  voidCount: number;
}

export interface BooksRecurring {
  recurringId: string;
  name: string;
  /** active, stopped, expired */
  status: string;
  customerId: string;
  customerName: string;
  /** days, weeks, months, years */
  frequency: string;
  repeatEvery: number;
  startDate: string;
  endDate: string;
  nextInvoiceDate: string;
  lastSentDate: string;
  totalPaise: number;
  client: BooksClient;
}

export interface RecurringSummary {
  active: number;
  stopped: number;
  expired: number;
  monthlyPaise: number;
  next30Days: { count: number; paise: number };
  upcoming: BooksRecurring[];
}

export interface BooksExpense {
  expenseId: string;
  date: string;
  /** the category */
  accountName: string;
  paidThroughAccountName: string;
  description: string;
  totalPaise: number;
  isBillable: boolean;
  referenceNumber: string;
  customerName: string;
  vendorName: string;
  /** unbilled, invoiced, reimbursed, non-billable */
  status: string;
}

export interface ExpenseSummary {
  totalPaise: number;
  count: number;
  collectedPaise: number;
  netPaise: number;
  byCategory: { name: string; paise: number; count: number }[];
  monthly: { month: string; expensesPaise: number; collectedPaise: number }[];
  truncated: boolean;
}

export interface ZohoAccount {
  accountId: string;
  name: string;
  type: string;
}

export interface ExpenseOptions {
  expense: ZohoAccount[];
  paidThrough: ZohoAccount[];
  taxes: { id: string; name: string; percentage: number }[];
}

export const CREDIT_NOTE_FILTERS = ["all", "open", "closed", "draft", "void"] as const;
export type CreditNoteFilter = (typeof CREDIT_NOTE_FILTERS)[number];
export const RECURRING_FILTERS = ["all", "active", "stopped", "expired"] as const;
export type RecurringFilter = (typeof RECURRING_FILTERS)[number];

export interface CreditNoteQuery {
  status: CreditNoteFilter;
  search: string;
  from: string;
  to: string;
  page: number;
  pageSize: number;
}

export interface RecurringQuery {
  status: RecurringFilter;
  search: string;
  page: number;
  pageSize: number;
}

export interface ExpenseQuery {
  category: string;
  search: string;
  from: string;
  to: string;
  page: number;
  pageSize: number;
}

export interface NewCreditNote {
  customerId: string;
  date: string;
  referenceNumber: string;
  lines: { description: string; amountPaise: number }[];
  taxId: string | null;
  notes: string;
  /** use the new credit on this invoice straight away */
  applyToInvoiceId: string | null;
}

export interface NewExpense {
  accountId: string;
  paidThroughAccountId: string;
  date: string;
  amountPaise: number;
  taxId: string | null;
  isInclusiveTax: boolean;
  referenceNumber: string;
  description: string;
}

export interface Refund {
  amountPaise: number;
  date: string;
  mode: PaymentMode;
  fromAccountId: string;
  referenceNumber: string;
  note: string;
}

const qs = (params: Record<string, string | number>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();
const BASE = "/admin/zoho/books";
const id = (value: string) => encodeURIComponent(value);

/** gian-new's credit note, recurring invoice and expense endpoints of the Zoho Books dashboard. */
export class ZohoBooksExtrasApi {
  constructor(private readonly client: ApiClient) {}

  status(): Promise<ExtrasStatus> {
    return this.client.get(`${BASE}/extras/status`);
  }

  creditNotes(q: CreditNoteQuery): Promise<Page<BooksCreditNote> & { summary: CreditNoteSummary }> {
    return this.client.get(`${BASE}/credit-notes?${qs({ ...q })}`);
  }

  createCreditNote(input: NewCreditNote): Promise<{
    creditNote: BooksCreditNote;
    applied: { invoice: BooksInvoice | null; amountPaise: number } | null;
    applyError: string | null;
  }> {
    return this.client.post(`${BASE}/credit-notes`, input);
  }

  applyCreditNote(creditNoteId: string, invoiceId: string, amountPaise: number): Promise<{ creditNote: BooksCreditNote }> {
    return this.client.post(`${BASE}/credit-notes/${id(creditNoteId)}/apply`, { invoiceId, amountPaise });
  }

  refundCreditNote(creditNoteId: string, refund: Refund): Promise<{ creditNote: BooksCreditNote }> {
    return this.client.post(`${BASE}/credit-notes/${id(creditNoteId)}/refunds`, refund);
  }

  voidCreditNote(creditNoteId: string, reason: string): Promise<{ creditNote: BooksCreditNote }> {
    return this.client.post(`${BASE}/credit-notes/${id(creditNoteId)}/void`, { reason });
  }

  refundAccounts(): Promise<{ paidThrough: ZohoAccount[] }> {
    return this.client.get(`${BASE}/refund-accounts`);
  }

  recurring(q: RecurringQuery): Promise<Page<BooksRecurring> & { summary: RecurringSummary }> {
    return this.client.get(`${BASE}/recurring?${qs({ ...q })}`);
  }

  stopRecurring(recurringId: string, reason: string): Promise<{ recurring: BooksRecurring }> {
    return this.client.post(`${BASE}/recurring/${id(recurringId)}/stop`, { reason });
  }

  resumeRecurring(recurringId: string): Promise<{ recurring: BooksRecurring }> {
    return this.client.post(`${BASE}/recurring/${id(recurringId)}/resume`);
  }

  expenses(q: ExpenseQuery): Promise<Page<BooksExpense> & { categories: string[] }> {
    return this.client.get(`${BASE}/expenses?${qs({ ...q })}`);
  }

  expenseSummary(from: string, to: string): Promise<ExpenseSummary> {
    return this.client.get(`${BASE}/expenses/summary?${qs({ from, to })}`);
  }

  expenseOptions(): Promise<ExpenseOptions> {
    return this.client.get(`${BASE}/expenses/options`);
  }

  createExpense(input: NewExpense): Promise<{ expense: BooksExpense }> {
    return this.client.post(`${BASE}/expenses`, input);
  }

  deleteExpense(expenseId: string, reason: string): Promise<{ expense: BooksExpense }> {
    return this.client.post(`${BASE}/expenses/${id(expenseId)}/delete`, { reason });
  }
}

export const zohoBooksExtrasApi = new ZohoBooksExtrasApi(adminClient);

export const CREDIT_STATUS_LABELS: Record<string, string> = {
  open: "Credit left",
  closed: "Used up",
  draft: "Draft",
  void: "Void",
};

export const RECURRING_STATUS_LABELS: Record<string, string> = {
  active: "Active",
  stopped: "Stopped",
  expired: "Ended",
};

const UNIT: Record<string, [string, string]> = {
  days: ["day", "days"],
  weeks: ["week", "weeks"],
  months: ["month", "months"],
  years: ["year", "years"],
};

/** "Every month", "Every 3 months" */
export function everyText(frequency: string, repeatEvery: number): string {
  const [one, many] = UNIT[frequency] ?? [frequency, frequency];
  return repeatEvery > 1 ? `Every ${repeatEvery} ${many}` : `Every ${one}`;
}
