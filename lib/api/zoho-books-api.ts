import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

/** How fresh the console's copy of Zoho Books is (gian-new reads Zoho every 30 minutes). */
export interface BooksStatus {
  lastRecentAt: string | null;
  lastFullAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  running: { holder: string; kind: "recent" | "full"; startedAt: string; heartbeatAt: string } | null;
  invoices: number;
  payments: number;
  /** false until the first full read finished: figures are not complete yet */
  ready: boolean;
}

export type BooksClient = { ndid: string; hotelName: string | null } | null;

export type AgingBucket = "current" | "1-30" | "31-60" | "61-90" | "90+";

/** Every amount in paise. */
export interface BooksOverview {
  range: { from: string; to: string };
  totals: {
    invoicedPaise: number;
    invoiceCount: number;
    collectedPaise: number;
    paymentCount: number;
    gstEstimatePaise: number;
    gstPercent: number;
    writtenOffPaise: number;
    collectionRatePercent: number;
    outstandingPaise: number;
    openCount: number;
    overduePaise: number;
    overdueCount: number;
    avgMonthlyCollectedPaise: number;
    unusedPaise: number;
  };
  monthly: { month: string; invoicedPaise: number; collectedPaise: number }[];
  aging: { bucket: AgingBucket; paise: number; count: number }[];
  topCustomers: {
    customerId: string;
    name: string;
    invoicedPaise: number;
    paidPaise: number;
    outstandingPaise: number;
    invoiceCount: number;
    client: BooksClient;
  }[];
  paymentModes: { mode: string; paise: number; count: number }[];
  statusCounts: Record<string, number>;
  truncated: boolean;
  status: BooksStatus;
}

export interface BooksInvoice {
  invoiceId: string;
  number: string;
  status: string;
  /** Zoho's status with "overdue" / "partially_paid" worked out from today */
  displayStatus: string;
  customerId: string;
  customerName: string;
  referenceNumber: string;
  date: string;
  dueDate: string;
  totalPaise: number;
  balancePaise: number;
  writeOffPaise: number;
  currency: string;
  invoiceUrl: string | null;
  lastPaymentDate: string | null;
  remindersSent: number;
  lastReminderSentDate: string | null;
  remindedAt: string | null;
  client: BooksClient;
}

export interface BooksPayment {
  paymentId: string;
  number: string;
  customerId: string;
  customerName: string;
  mode: string;
  date: string;
  amountPaise: number;
  unusedPaise: number;
  referenceNumber: string;
  invoiceNumbers: string;
  client: BooksClient;
}

export const INVOICE_FILTERS = ["all", "unpaid", "overdue", "partially_paid", "paid", "draft", "void"] as const;
export type InvoiceFilter = (typeof INVOICE_FILTERS)[number];
export type InvoiceSort = "date" | "due_date" | "total" | "balance" | "customer";

export interface InvoiceQuery {
  status: InvoiceFilter;
  search: string;
  from: string;
  to: string;
  sort: InvoiceSort;
  order: "asc" | "desc";
  page: number;
  pageSize: number;
  /** only this Zoho customer's invoices */
  customerId?: string;
}

export interface PaymentQuery {
  mode: string;
  search: string;
  from: string;
  to: string;
  page: number;
  pageSize: number;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export const PAYMENT_MODES = ["banktransfer", "cash", "check", "creditcard", "bankremittance", "others"] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export interface RecordPayment {
  amountPaise: number;
  date: string;
  mode: PaymentMode;
  referenceNumber: string;
  note: string;
}

export interface QuoteChoice {
  /** null = a new hotel */
  ndid: string | null;
  planId: string;
  cycleMonths: number;
  addonCodes: string[];
  seats: number;
  frontDeskSeats: number;
  offerCode: string | null;
}

/** The dashboard's exact price, as gian-new's checkout works it out. Paise. */
export interface Quote {
  kind: "new" | "renew" | "change" | "addon";
  plan: { id: string; code: string; name: string };
  cycleMonths: number;
  cycleLabel: string;
  lines: { kind: string; code: string; label: string; monthlyPaise: number }[];
  monthlyPaise: number;
  grossPaise: number;
  cycleDiscountPercent: number;
  cycleDiscountPaise: number;
  offer: { code: string; name: string; discountPaise: number } | null;
  offerError: string | null;
  creditPaise: number;
  bonusDays: number;
  taxablePaise: number;
  gstPercent: number;
  gstPaise: number;
  totalPaise: number;
  periodStart: string;
  periodEnd: string;
  renewalPaise: number;
  users: { included: number; extra: number; full: number; frontDesk: number };
}

const qs = (params: Record<string, string | number>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== "" && v !== null && v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  ).toString();

/** gian-new's /api/v1/admin/zoho/books endpoints: the Zoho Books dashboard. */
export class ZohoBooksApi {
  constructor(private readonly client: ApiClient) {}

  status(): Promise<BooksStatus> {
    return this.client.get("/admin/zoho/books/status");
  }

  refresh(kind: "recent" | "full"): Promise<BooksStatus> {
    return this.client.post("/admin/zoho/books/refresh", { kind });
  }

  overview(from: string, to: string): Promise<BooksOverview> {
    return this.client.get(`/admin/zoho/books/overview?${qs({ from, to })}`);
  }

  invoices(q: InvoiceQuery): Promise<Page<BooksInvoice>> {
    return this.client.get(`/admin/zoho/books/invoices?${qs({ ...q })}`);
  }

  payments(q: PaymentQuery): Promise<Page<BooksPayment> & { modes: string[] }> {
    return this.client.get(`/admin/zoho/books/payments?${qs({ ...q })}`);
  }

  remind(invoiceId: string): Promise<{ invoice: BooksInvoice; to: string[] }> {
    return this.client.post(`/admin/zoho/books/invoices/${encodeURIComponent(invoiceId)}/remind`);
  }

  markSent(invoiceId: string): Promise<{ invoice: BooksInvoice }> {
    return this.client.post(`/admin/zoho/books/invoices/${encodeURIComponent(invoiceId)}/mark-sent`);
  }

  void(invoiceId: string, reason: string): Promise<{ invoice: BooksInvoice }> {
    return this.client.post(`/admin/zoho/books/invoices/${encodeURIComponent(invoiceId)}/void`, { reason });
  }

  writeOff(invoiceId: string, reason: string): Promise<{ invoice: BooksInvoice; amountPaise: number }> {
    return this.client.post(`/admin/zoho/books/invoices/${encodeURIComponent(invoiceId)}/write-off`, { reason });
  }

  recordPayment(invoiceId: string, payment: RecordPayment): Promise<{ invoice: BooksInvoice; paymentId: string }> {
    return this.client.post(`/admin/zoho/books/invoices/${encodeURIComponent(invoiceId)}/payments`, payment);
  }

  quote(choice: QuoteChoice): Promise<Quote> {
    return this.client.post("/admin/zoho/books/quote", choice);
  }
}

export const zohoBooksApi = new ZohoBooksApi(adminClient);

export const MODE_LABELS: Record<string, string> = {
  banktransfer: "Bank transfer",
  bankremittance: "Bank remittance",
  cash: "Cash",
  check: "Cheque",
  creditcard: "Card",
  autotransaction: "Auto charge",
  others: "Other",
};
export const modeLabel = (mode: string) => MODE_LABELS[mode.toLowerCase().replace(/\s+/g, "")] ?? (mode || "Other");

export const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  viewed: "Viewed",
  unpaid: "Unpaid",
  overdue: "Overdue",
  partially_paid: "Partly paid",
  paid: "Paid",
  void: "Void",
};
