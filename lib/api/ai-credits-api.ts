import { adminClient } from "./admin-client";
import type { ClientState, ClientStateCounts } from "./client-states-api";
import type { ApiClient } from "./api-client";

// gian-new's /api/v1/admin/ai-credits. Wallets, prices, packages and settings are gian's (it charges
// every AI call); the console reads them and changes them with gian's own rules.

export type WalletStatus = "active" | "suspended";
export type WalletLevel = "healthy" | "low" | "critical" | "empty";
export type RowStatus = "active" | "inactive";

export interface Wallet {
  ndid: string;
  /** false until gian or staff create the wallet */
  exists: boolean;
  balance: number;
  /** held by AI requests running right now */
  reservedCredits: number;
  available: number;
  totalPurchased: number;
  totalUsed: number;
  totalAdjustedIn: number;
  totalAdjustedOut: number;
  status: WalletStatus;
  lastRechargeAt: string | null;
}

export interface AiClientRow {
  ndid: string;
  /** subscription state (Active, Ending soon, ... or "none") */
  state?: ClientState | null;
  hotelName: string | null;
  hotelEmail: string | null;
  wallet: Wallet;
  level: WalletLevel;
}

export interface UsageRow {
  key: string;
  credits: number;
  tokens: number;
  costUsd: number;
  operations: number;
}

export interface AiClientDetail extends AiClientRow {
  usage: {
    from: string;
    credits: number;
    uncollectedCredits: number;
    tokens: number;
    costUsd: number;
    operations: number;
    byService: UsageRow[];
    byModel: UsageRow[];
  };
}

export type ChatApp = "whatsapp" | "instagram" | "website_chatbot";

/** One lead's AI use: every AI reply in its chat. */
export interface ChatUsageRow {
  chatId: string;
  app: ChatApp;
  name: string | null;
  contact: string | null;
  /** answered; failed replies are never charged */
  replies: number;
  failed: number;
  credits: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  lastUsedAt: string;
  /** null when no lead has this chat or phone number */
  lead: { id: string; hid: string; name: string | null; stage: string | null; source: string | null } | null;
}

export interface ChatUsage {
  items: ChatUsageRow[];
  page: number;
  limit: number;
  total: number;
  /** every chat of the period, whatever the search */
  totals: { chats: number; replies: number; failed: number; credits: number; totalTokens: number; costUsd: number };
  /** replies saved before chats were, so no lead can be named */
  unlinked: { replies: number; credits: number };
}

export interface ChatUsageQuery {
  days: number;
  app?: ChatApp;
  search?: string;
  sort?: "credits" | "replies" | "recent";
  page: number;
  limit?: number;
}

export interface LedgerEntry {
  id: string;
  type: "purchase" | "usage" | "adjustment";
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  service: string | null;
  description: string;
  referenceId: string;
  performedBy: string | null;
  createdAt: string;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface AdjustmentResult {
  transactionId: string;
  balanceBefore: number;
  balanceAfter: number;
  replayed: boolean;
}

export interface BulkGrantResult {
  results: { ndid: string; ok: boolean; balanceAfter?: number; replayed?: boolean; error?: string }[];
  granted: number;
  failed: number;
}

export interface SyncStatus {
  at: string;
  ok: boolean;
  from: string | null;
  to: string | null;
  rows: number;
  error: string | null;
}

export interface PoolSettings {
  lowPoolUsd: number;
  lowRunwayDays: number;
  /** alerts sent for one problem before going quiet, one a day (1 to 30) */
  alertMaxReminders: number;
  alertEmails: string[];
  /** told on WhatsApp from Eazotel's own number when OpenAI needs money */
  alertWhatsappNumbers: string[];
  /** the approved template (openai_balance_low): {{1}} what happened, {{2}} what to do */
  alertWhatsappTemplate: { name: string; language: string };
  usdInrRate: number | null;
  usdInrRateUpdatedAt: string | null;
  /** YYYY-MM-DD (UTC) hotels started paying for AI; before it is the free trial. null = still free */
  chargingFrom: string | null;
  updatedBy: string | null;
}

export interface CreditSettings {
  /** Master switch. Off: gian runs AI free for every hotel (nothing held, charged or blocked). */
  enabled: boolean;
  lowThreshold: number;
  criticalThreshold: number;
  chatReserveCredits: number;
  reserveMultiplier: number;
  reservationTtlMinutes: number;
  fallbackCreditsPer1kTokens: number;
  fallbackCreditsPerRequest: number;
  /** Flat ₹ per use by service (1 credit = ₹1). 0 = free; a service not listed is charged by tokens. */
  servicePrices: Record<string, number>;
  /** Display only: AI tokens shown per ₹1 on the hotels' recharge packages. */
  tokensPerRupee: number;
  /** flat: the price per use above. cost_plus: what the AI cost us × marginMultiplier. */
  pricingMode: PricingMode;
  /** ₹ the hotel pays per ₹ the AI costs us (1.5 = we pay ₹100, the hotel pays ₹150). */
  marginMultiplier: number;
  /** ₹ per US dollar, to charge USD model prices in ₹. */
  usdInrRate: number | null;
}

export type PricingMode = "flat" | "cost_plus";

// ── profit, adoption and payment links ──────────────────────────────────────────────────

/** Where a cost came from: OpenAI's bill (shared by tokens), an estimate before the bill syncs, gian's price, or nothing. */
export type CostSource = "bill" | "estimate" | "price" | "none";
/** free: before the day charging started (or no day set); charging: from that day on */
export type ChargePhase = "free" | "charging";

/** The ₹ per $ and charging settings a view was worked out with. */
export interface InsightRates {
  usdInrRate: number;
  /** no ₹ per $ set in the console: a typical rate was used */
  rateAssumed: boolean;
  rateUpdatedAt: string | null;
  pricingMode: PricingMode;
  marginMultiplier: number;
  /** YYYY-MM-DD (UTC) hotels started paying for AI; null = AI still free */
  chargingFrom: string | null;
}

export interface ProfitRow {
  charged: number;
  cost: number;
  costUsd: number;
  profit: number;
  marginPct: number | null;
  /** cost × margin: what this use is worth at the console's margin */
  atMargin: number;
  uses: number;
  calls: number;
  failed: number;
  tokens: number;
}

export interface PhaseRow extends ProfitRow {
  phase: ChargePhase;
  from: string;
  to: string;
  clients: number;
}

export interface MonthRow {
  month: string;
  phase: ChargePhase | "mixed";
  cost: number;
  costUsd: number;
  charged: number;
  profit: number;
  atMargin: number;
  uses: number;
  calls: number;
  clients: number;
}

export interface DayRow {
  date: string;
  phase: ChargePhase;
  cost: number;
  costUsd: number;
  charged: number;
  calls: number;
}

export interface ServiceProfit extends ProfitRow {
  service: string;
  clients: number;
}

export interface ModelUse {
  service: string;
  provider: string;
  model: string;
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  costUsd: number;
  source: CostSource;
  estimated: boolean;
  lastAt: string | null;
}

export interface ClientProfit extends ProfitRow {
  ndid: string;
  hotelName: string | null;
  paid: number;
  freeCredits: number;
  /** AI cost while AI was free */
  freeCost: number;
  /** charged − cost while charging; null when no day of the period was charging */
  chargingProfit: number | null;
}

export interface ProfitView extends InsightRates {
  days: number;
  from: string;
  to: string;
  totals: ProfitRow & {
    paid: number;
    gstCollected: number;
    recharges: number;
    freeCredits: number;
    billed: number;
    billedUsd: number;
    otherProviders: number;
    estimated: number;
    unattributed: number;
    clients: number;
  };
  phases: { free: PhaseRow | null; charging: PhaseRow | null };
  clients: ClientProfit[];
  services: ServiceProfit[];
  packages: { packageName: string; count: number; paid: number; credits: number }[];
  daily: DayRow[];
  monthly: MonthRow[];
}

/** One client's AI use, for the client panel. */
export interface ClientInsight extends InsightRates {
  ndid: string;
  hotelName: string | null;
  days: number;
  from: string;
  to: string;
  totals: ProfitRow & {
    inputTokens: number;
    outputTokens: number;
    paid: number;
    freeCredits: number;
    recharges: number;
    estimated: number;
  };
  phases: { free: PhaseRow | null; charging: PhaseRow | null };
  services: ServiceProfit[];
  models: ModelUse[];
  daily: DayRow[];
  monthly: MonthRow[];
  firstAt: string | null;
  lastAt: string | null;
}

export interface AdoptionView extends InsightRates {
  days: number;
  from: string;
  to: string;
  totals: {
    clients: number;
    usingAi: number;
    adoptionPct: number | null;
    active7: number;
    newInPeriod: number;
    paying: number;
    calls: number;
    failed: number;
    cost: number;
    costUsd: number;
    charged: number;
  };
  features: {
    service: string;
    clients: number;
    calls: number;
    failed: number;
    cost: number;
    costUsd: number;
    charged: number;
    lastAt: string | null;
  }[];
  clients: {
    ndid: string;
    hotelName: string | null;
    services: string[];
    calls: number;
    failed: number;
    tokens: number;
    cost: number;
    costUsd: number;
    charged: number;
    atMargin: number;
    firstAt: string | null;
    lastAt: string | null;
  }[];
  daily: { date: string; clients: number; calls: number }[];
}

export interface ModelRate {
  model: string;
  /** the model names gian logs and prices by */
  names: string[];
  billedUsd: number;
  tokens: number;
  calls: number;
  /** what OpenAI really charged, USD per 1M tokens (bill ÷ tokens) */
  usdPer1M: number | null;
}

export type PaymentLinkStatus = "created" | "paid" | "expired" | "cancelled";
export type PaymentLinkChannel = "email" | "whatsapp";

export interface PaymentLink {
  id: string;
  linkId: string;
  ndid: string;
  hotelName: string | null;
  url: string;
  status: PaymentLinkStatus;
  packageId: string | null;
  packageName: string;
  credits: number;
  taxablePaise: number;
  gstPercent: number;
  gstPaise: number;
  totalPaise: number;
  currency: string;
  note: string | null;
  expiresAt: string;
  createdBy: string;
  createdAt: string;
  paidAt: string | null;
  paymentId: string | null;
  sends: { channel: PaymentLinkChannel; to: string; at: string; ok: boolean; error: string | null; by: string }[];
}

export interface PaymentLinkPage {
  items: PaymentLink[];
  nextCursor: string | null;
  /** Razorpay keys are set on the server */
  configured: boolean;
  /** WhatsApp from Eazotel's number works on the server */
  whatsappReady: boolean;
}

export interface SendResult {
  channel: PaymentLinkChannel;
  to: string;
  ok: boolean;
  error: string | null;
}

export interface Overview {
  openai: {
    configured: boolean;
    lastSync: SyncStatus | null;
    topUpsUsd: number;
    trackedSince: string | null;
    spentUsd: number;
    remainingUsd: number | null;
    spend: { todayUsd: number; last7Usd: number; last30Usd: number };
    avgDailyUsd: number;
    runwayDays: number | null;
    /** the latest balance copied from OpenAI's billing page; the count starts from it */
    balance: { amountUsd: number; on: string } | null;
    /** OpenAI refused calls for want of credit in the last 2 hours */
    outOfCredit: { calls: number; firstAt: string; lastAt: string; services: string[] } | null;
  };
  credits: {
    wallets: number;
    suspended: number;
    balance: number;
    reserved: number;
    available: number;
    totalPurchased: number;
    totalUsed: number;
  };
  coverage: { creditsPerUsd: number | null; liabilityUsd: number | null; ratio: number | null };
  alerts: ("low_pool" | "low_runway" | "out_of_credit")[];
  settings: PoolSettings;
  lowWallets: AiClientRow[];
  appliesWithinSeconds: number;
  /** gian's AI credits switch (Settings tab) */
  chargingEnabled: boolean;
}

export interface ReconciliationDay {
  date: string;
  openaiUsd: number;
  trackedUsd: number;
  billedUsd: number;
  gapUsd: number;
  calls: number;
}

export interface Reconciliation {
  from: string;
  to: string;
  days: ReconciliationDay[];
  totals: Omit<ReconciliationDay, "date">;
  lineItems: { lineItem: string; amountUsd: number }[];
}

export interface TopUp {
  id: string;
  /** topup: money paid in. balance: what OpenAI's billing page showed that day */
  kind: "topup" | "balance";
  amountUsd: number;
  paidOn: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string | null;
}
export type TopUpInput = Pick<TopUp, "amountUsd" | "paidOn" | "note"> & { kind?: TopUp["kind"] };

/** One feature × provider × model of Eazotel's AI calls (gian's records). */
export interface ServiceUsageRow {
  service: string;
  provider: string;
  model: string;
  calls: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  /** gian's price table (most models have none) */
  costUsd: number;
  /** the row's share of OpenAI's real bill (or gian's price for other providers) */
  realCostUsd?: number;
  realCostInr?: number;
  costSource?: CostSource;
  estimated?: boolean;
  lastAt: string;
}

export interface FailureRow {
  provider: string;
  service: string;
  model: string;
  httpStatus: number | null;
  errorType: string | null;
  count: number;
  firstAt: string;
  lastAt: string;
}

/** The OpenAI usage screen, laid out like OpenAI's own dashboard. */
export interface OpenAiUsage {
  configured: boolean;
  from: string;
  to: string;
  usageError: string | null;
  totals: {
    spendUsd: number;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    calls: number;
    failedCalls: number;
  };
  daily: {
    date: string;
    spendUsd: number;
    requests: number;
    inputTokens: number;
    outputTokens: number;
    spendByModel: Record<string, number>;
  }[];
  models: { model: string; spendUsd: number; requests: number; inputTokens: number; outputTokens: number }[];
  apiKeys: {
    id: string;
    name: string;
    redactedValue: string;
    project: string;
    owner: string | null;
    createdAt: string | null;
    lastUsedAt: string | null;
    requests: number;
    inputTokens: number;
    outputTokens: number;
  }[];
  projects: { id: string; name: string; status: string; spendUsd: number; requests: number }[];
  services: ServiceUsageRow[];
  failures: FailureRow[];
  /** the ₹ rate the real costs were worked out with; null when that part could not be read */
  rates?: InsightRates | null;
}

export interface PricingRow {
  id: string;
  provider: string;
  model: string;
  inputPrice: number;
  outputPrice: number;
  embeddingPrice: number;
  requestPrice: number;
  currency: string;
  creditConversionRate: number;
  status: RowStatus;
  updatedAt: string | null;
  updatedBy: string | null;
  costPerCreditUsd: number | null;
  costPerCreditInr: number | null;
  marginPct: number | null;
}
export type PricingInput = Pick<
  PricingRow,
  | "provider"
  | "model"
  | "inputPrice"
  | "outputPrice"
  | "embeddingPrice"
  | "requestPrice"
  | "currency"
  | "creditConversionRate"
  | "status"
>;

export interface PricingList {
  items: PricingRow[];
  salePerCreditInr: { min: number; max: number } | null;
  /** what OpenAI really charged per model over the last 30 days */
  realRates: ModelRate[];
  appliesWithinSeconds: number;
}

export interface CreditPackage {
  id: string;
  name: string;
  credits: number;
  price: number;
  currency: string;
  status: RowStatus;
  popular: boolean;
  sortOrder: number;
  updatedAt: string | null;
}
export type PackageInput = Omit<CreditPackage, "id" | "updatedAt">;

export interface AiSettings {
  credits: CreditSettings;
  pool: PoolSettings;
  appliesWithinSeconds: number;
}

export interface GianAuditEntry {
  id: string;
  actor: string;
  action: string;
  tenantId: string | null;
  target: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  ip: string | null;
  createdAt: string;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") query.set(key, String(value));
  const text = query.toString();
  return text ? `?${text}` : "";
};

/** gian-new's /api/v1/admin/ai-credits endpoints. */
export class AiCreditsApi {
  constructor(private readonly client: ApiClient) {}

  // credits.view (assigned clients only)
  clients(q: {
    search?: string;
    after?: string;
    limit?: number;
    state?: ClientState;
  }): Promise<Page<AiClientRow> & { stateCounts?: ClientStateCounts }> {
    return this.client.get(`/admin/ai-credits/clients${qs(q)}`);
  }
  clientWallet(ndid: string): Promise<AiClientDetail> {
    return this.client.get(`/admin/ai-credits/clients/${encodeURIComponent(ndid)}`);
  }
  /** Credits per lead: what the AI's replies in each guest chat cost. */
  chatUsage(ndid: string, q: ChatUsageQuery): Promise<ChatUsage> {
    return this.client.get(`/admin/ai-credits/clients/${encodeURIComponent(ndid)}/chats${qs({ ...q })}`);
  }
  transactions(ndid: string, before?: string): Promise<Page<LedgerEntry>> {
    return this.client.get(`/admin/ai-credits/clients/${encodeURIComponent(ndid)}/transactions${qs({ before, limit: 25 })}`);
  }

  // credits.manage
  adjust(
    ndid: string,
    body: { direction: "add" | "deduct"; amount: number; reason: string; idempotencyKey: string },
  ): Promise<AdjustmentResult> {
    return this.client.post(`/admin/ai-credits/clients/${encodeURIComponent(ndid)}/adjust`, body);
  }
  setStatus(ndid: string, status: WalletStatus, reason: string): Promise<Wallet> {
    return this.client.put(`/admin/ai-credits/clients/${encodeURIComponent(ndid)}/status`, { status, reason });
  }
  bulkGrant(body: { ndids: string[]; amount: number; reason: string; batchId: string }): Promise<BulkGrantResult> {
    return this.client.post("/admin/ai-credits/clients/bulk-grant", body);
  }

  // payment links (credits.manage)
  paymentLinks(q: { ndid?: string; status?: PaymentLinkStatus; before?: string; limit?: number } = {}): Promise<PaymentLinkPage> {
    return this.client.get(`/admin/ai-credits/payment-links${qs(q)}`);
  }
  linkContacts(ndid: string): Promise<{ hotelName: string | null; emails: string[]; phones: string[] }> {
    return this.client.get(`/admin/ai-credits/clients/${encodeURIComponent(ndid)}/link-contacts`);
  }
  createPaymentLink(body: {
    ndid: string;
    packageId?: string;
    amount?: number;
    expiresInDays: number;
    note?: string;
  }): Promise<PaymentLink> {
    return this.client.post("/admin/ai-credits/payment-links", body);
  }
  sendPaymentLink(id: string, body: { channel: PaymentLinkChannel; to: string[] }): Promise<{ results: SendResult[]; link: PaymentLink }> {
    return this.client.post(`/admin/ai-credits/payment-links/${encodeURIComponent(id)}/send`, body);
  }
  refreshPaymentLink(id: string): Promise<PaymentLink> {
    return this.client.post(`/admin/ai-credits/payment-links/${encodeURIComponent(id)}/refresh`, {});
  }
  cancelPaymentLink(id: string): Promise<PaymentLink> {
    return this.client.post(`/admin/ai-credits/payment-links/${encodeURIComponent(id)}/cancel`, {});
  }

  // credits.pricing
  profit(days: number): Promise<ProfitView> {
    return this.client.get(`/admin/ai-credits/profit${qs({ days })}`);
  }
  clientInsight(ndid: string, days: number): Promise<ClientInsight> {
    return this.client.get(`/admin/ai-credits/clients/${encodeURIComponent(ndid)}/insight${qs({ days })}`);
  }
  adoption(days: number): Promise<AdoptionView> {
    return this.client.get(`/admin/ai-credits/adoption${qs({ days })}`);
  }
  overview(): Promise<Overview> {
    return this.client.get("/admin/ai-credits/overview");
  }
  costs(days: number): Promise<Reconciliation> {
    return this.client.get(`/admin/ai-credits/openai/costs${qs({ days })}`);
  }
  sync(): Promise<SyncStatus> {
    return this.client.post("/admin/ai-credits/openai/sync");
  }
  usage(days: number): Promise<OpenAiUsage> {
    return this.client.get(`/admin/ai-credits/openai/usage${qs({ days })}`);
  }
  /** Sends the OpenAI alerts due now; the kinds sent ([] = nothing due or sent recently). */
  checkAlerts(): Promise<{ sent: string[] }> {
    return this.client.post("/admin/ai-credits/openai/alerts/check");
  }
  /** A test of the WhatsApp alert to one number, now. */
  testAlert(to: string): Promise<{ to: string; messageId: string; params: string[] }> {
    return this.client.post("/admin/ai-credits/openai/alerts/test", { to });
  }
  topUps(): Promise<{ items: TopUp[]; totalUsd: number }> {
    return this.client.get("/admin/ai-credits/openai/topups");
  }
  addTopUp(body: TopUpInput): Promise<TopUp> {
    return this.client.post("/admin/ai-credits/openai/topups", body);
  }
  editTopUp(id: string, body: Partial<TopUpInput>): Promise<TopUp> {
    return this.client.patch(`/admin/ai-credits/openai/topups/${id}`, body);
  }
  pricing(): Promise<PricingList> {
    return this.client.get("/admin/ai-credits/pricing");
  }
  createPricing(body: PricingInput): Promise<PricingRow> {
    return this.client.post("/admin/ai-credits/pricing", body);
  }
  updatePricing(id: string, body: Partial<PricingInput>): Promise<PricingRow> {
    return this.client.patch(`/admin/ai-credits/pricing/${id}`, body);
  }
  packages(): Promise<CreditPackage[]> {
    return this.client.get("/admin/ai-credits/packages");
  }
  createPackage(body: PackageInput): Promise<CreditPackage> {
    return this.client.post("/admin/ai-credits/packages", body);
  }
  updatePackage(id: string, body: Partial<PackageInput>): Promise<CreditPackage> {
    return this.client.patch(`/admin/ai-credits/packages/${id}`, body);
  }
  settings(): Promise<AiSettings> {
    return this.client.get("/admin/ai-credits/settings");
  }
  saveSettings(body: { credits?: Partial<CreditSettings>; pool?: Partial<Omit<PoolSettings, "usdInrRateUpdatedAt" | "updatedBy">> }): Promise<AiSettings> {
    return this.client.put("/admin/ai-credits/settings", body);
  }
  audit(q: { ndid?: string; before?: string }): Promise<Page<GianAuditEntry>> {
    return this.client.get(`/admin/ai-credits/audit${qs({ ...q, limit: 50 })}`);
  }
}

export const aiCreditsApi = new AiCreditsApi(adminClient);

// ── formatting ─────────────────────────────────────────────────────────────────────────────

const creditsFormat = new Intl.NumberFormat("en-IN");
export const credits = (n: number) => creditsFormat.format(n);

export function usd(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function inr(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined) return "—";
  return n.toLocaleString("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** "2026-11-11" (or a full ISO time) → "11 Nov 2026" (UTC day, as OpenAI counts it). */
export function utcDay(date: string): string {
  return new Date(`${date.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const LEVEL_LABEL: Record<WalletLevel, string> = {
  healthy: "Healthy",
  low: "Low",
  critical: "Critical",
  empty: "Empty",
};

/** One request key per click, so a retried request adds or removes credits once. */
export const requestKey = () => `console-${crypto.randomUUID()}`;
