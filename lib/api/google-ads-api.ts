import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";
import type { ClientState, ClientStateCounts } from "./client-states-api";

export type ConnectionKind = "agency" | "hotel";

/** A Google sign-in that reaches Google Ads accounts. */
export interface GoogleAdsConnection {
  id: string;
  kind: ConnectionKind;
  ndid: string | null;
  hid: string | null;
  hotelName: string | null;
  googleAccountId: string;
  googleEmail: string | null;
  status: "active" | "broken" | "revoked";
  lastError: string | null;
  lastErrorCode: string | null;
  accountsCheckedAt: string | null;
  accountCount: number;
  createdAt: string;
}

/** A Google login gian's old connect flow saved, not imported yet. */
export interface LegacyLogin {
  googleAccountId: string;
  googleEmail: string | null;
  hotels: { ndid: string; hotelName: string | null; connected: boolean; updatedAt: string | null }[];
}

export interface GoogleAdsOverview {
  configured: boolean;
  leadWebhookConfigured: boolean;
  /** Google's words when our Cloud project is approved for test accounts only */
  accessProblem: string | null;
  connections: GoogleAdsConnection[];
  legacyLogins: LegacyLogin[];
  counts: {
    accounts: number;
    linked: number;
    unlinked: number;
    problems: number;
    agencyConnections: number;
    hotelConnections: number;
  };
}

export interface SyncCounts {
  campaigns: number;
  adGroups: number;
  ads: number;
  keywords: number;
  metricRows: number;
  warnings: string[];
}

export interface SyncState {
  status: "queued" | "running" | "done" | "failed";
  at: string;
  runId: string;
  error: string | null;
  counts: SyncCounts | null;
}

export interface GoogleAdsLink {
  customerId: string;
  ndid: string;
  hid: string;
  connectionId: string;
  loginCustomerId: string;
  name: string | null;
  currency: string | null;
  source: ConnectionKind;
  linkedBy: { type: string; id: string | null; email: string | null };
  linkedAt: string;
  lastSync: SyncState | null;
  lastSyncedAt: string | null;
  leadKey: string | null;
  target: { ndid: string; hid: string; hotelName: string | null; propertyName: string | null };
}

/** One hotel property's Google Analytics connection (read only). */
export interface AnalyticsConnectionRow {
  ndid: string | null;
  hid: string;
  hotelName: string | null;
  propertyName: string | null;
  googleEmail: string | null;
  propertyId: string | null;
  clientState: ClientState;
}

export interface AnalyticsDay {
  date: string;
  users: number;
  newUsers: number;
  sessions: number;
  pageViews: number;
  eventCount: number;
  /** seconds */
  avgSessionDuration: number;
  /** 0 to 1 */
  bounceRate: number;
}

/** One property's Google Analytics page. A part is null when Google didn't give it. */
export interface AnalyticsReports {
  range: { startDate: string; endDate: string };
  /** the same number of days just before */
  previousRange: { startDate: string; endDate: string };
  overview: AnalyticsDay[];
  previousOverview: AnalyticsDay[];
  trafficSources: {
    channels: { channel: string; sessions: number; users: number }[];
    sources: { source: string; medium: string; sessions: number; users: number }[];
  } | null;
  pages:
    | { pageName: string; pagePath: string; fullUrl: string; views: number; users: number; bounceRate: number; avgDuration: number }[]
    | null;
  conversions: {
    events: { eventName: string; eventCount: number; users: number }[];
    conversions: { eventName: string; conversions: number; users: number }[];
    guestActions: { whatsapp: number; call: number; form: number };
  } | null;
  devices: {
    devices: { name: string; value: number; sessions: number }[];
    browsers: { name: string; value: number }[];
    operatingSystems: { name: string; value: number }[];
  } | null;
  geo: {
    countries: { country: string; countryCode: string; users: number }[];
    cities: { country: string; city: string; users: number }[];
  } | null;
  search: { siteUrl: string; queries: { keyword: string; clicks: number; impressions: number; ctr: number; position: number }[] } | null;
  failed: string[];
}

export interface GoogleAdsAccountRow {
  customerId: string;
  /** subscription state of the linked client; null when not linked */
  clientState?: ClientState | null;
  name: string | null;
  currency: string | null;
  timeZone: string | null;
  testAccount: boolean;
  status: string | null;
  routes: { connectionId: string; kind: ConnectionKind; googleEmail: string | null; via: string; missing: boolean }[];
  link: GoogleAdsLink | null;
  problem: string | null;
}

export interface Paged<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

export interface SyncRun {
  id: string;
  customerId: string;
  // open: the hotel opened its Google Ads page with data older than 6 hours
  trigger: "manual" | "link" | "daily" | "open";
  requestedBy: { email: string | null; type: string };
  start: string;
  end: string;
  status: "queued" | "running" | "done" | "failed";
  counts: SyncCounts | null;
  error: string | null;
  errorCode: string | null;
  createdAt: string;
  finishedAt: string | null;
}

export interface Totals {
  impressions: number;
  clicks: number;
  cost: number;
  conversions: number;
  conversionsValue: number;
}

export interface BreakdownMetrics extends Totals {
  id: string;
  lastActivity: string | null;
  ctr: number;
  averageCpc: number;
  costPerConversion: number;
  roas: number;
}

export interface CampaignRow {
  accountId: string;
  campaignId: string;
  name: string | null;
  status: string | null;
  channelType: string | null;
  biddingStrategy: string | null;
  budget: number | null;
  metrics: BreakdownMetrics | null;
}

export interface AdGroupRow {
  campaignId: string;
  adGroupId: string;
  name: string | null;
  status: string | null;
  metrics: BreakdownMetrics | null;
}

export interface Derived {
  ctr: number;
  averageCpc: number;
  conversionRate: number;
  costPerConversion: number;
  roas: number;
}

export interface Performance {
  link: GoogleAdsLink;
  summary: {
    lastActivity: string | null;
    totals: Totals;
    derived: Derived;
    series: (Totals & { date: string })[];
  };
  /** the same number of days just before, for "vs previous period" */
  previous?: { totals: Totals; derived: Derived; start: string; end: string };
  /** clicks and impressions by device (MOBILE, DESKTOP, TABLET, …) */
  devices?: { device: string; clicks: number; impressions: number }[];
  campaigns: Paged<CampaignRow>;
}

export interface LeadForm {
  assetId: string;
  name: string | null;
  businessName: string | null;
  headline: string | null;
  webhook: { state: "connected" | "other" | "none" | "unknown"; url: string | null };
  campaigns: { campaignId: string; name: string | null; status: string | null }[];
}

export interface ManualWebhook {
  url: string;
  key: string;
  steps: string[];
}

export interface LeadForms {
  forms: LeadForm[];
  manual: ManualWebhook | null;
  stats: { last30Days: number | null; lastLeadAt: string | null };
  deliveryReadable: boolean;
}

export interface ChangeEntry {
  by: string | null;
  via: "dashboard" | "admin";
  action: string;
  level: string;
  ids: string[];
  before?: unknown;
  after?: unknown;
  ok: boolean;
  error?: string;
  at: string;
}

export interface OldCopy {
  ndid: string;
  hotelName: string | null;
  customerId: string;
  name: string | null;
  campaigns: number;
  updatedAt: string | null;
}

export interface NewCampaign {
  name: string;
  dailyBudget: number;
  locationIds: string[];
  languageId?: string;
  bidding: "clicks" | "conversions";
  finalUrl: string;
  keywords: { text: string; match: "BROAD" | "PHRASE" | "EXACT" }[];
  headlines: string[];
  descriptions: string[];
}

export type AccountFilter = "all" | "linked" | "unlinked" | "problems";

const enc = encodeURIComponent;
const qs = (params: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(params)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();

/** gian-new's /api/v1/admin/google-ads endpoints. All need google_ads.manage. */
export class GoogleAdsApi {
  constructor(private readonly client: ApiClient) {}

  overview(): Promise<GoogleAdsOverview> {
    return this.client.get("/admin/google-ads");
  }

  accounts(query: {
    search?: string;
    filter: AccountFilter;
    page: number;
    limit: number;
    state?: ClientState;
  }): Promise<Paged<GoogleAdsAccountRow> & { stateCounts?: ClientStateCounts }> {
    return this.client.get(`/admin/google-ads/accounts?${qs(query)}`);
  }

  /** Every hotel property's Google Analytics connection, with its client's subscription state. */
  analytics(query: { search?: string; state?: ClientState }): Promise<{ items: AnalyticsConnectionRow[]; stateCounts: ClientStateCounts }> {
    return this.client.get(`/admin/google-ads/analytics?${qs(query)}`);
  }

  /** One property's Analytics report, read from Google with the hotel's own login. */
  analyticsReports(
    ndid: string,
    hid: string,
    range: { startDate: string; endDate: string },
  ): Promise<{ connection: AnalyticsConnectionRow; reports: AnalyticsReports }> {
    return this.client.get(`/admin/google-ads/analytics/${enc(ndid)}/${enc(hid)}?${qs(range)}`);
  }

  account(customerId: string): Promise<GoogleAdsAccountRow & { runs: SyncRun[] }> {
    return this.client.get(`/admin/google-ads/accounts/${enc(customerId)}`);
  }

  /** Google's consent page for Eazotel's own Google login. */
  startAgency(): Promise<{ url: string }> {
    return this.client.post("/admin/google-ads/connections/start");
  }

  refreshConnection(id: string): Promise<{ accounts: number; managers: number; added: number; missing: number; skipped: { customerId: string; reason: string }[] }> {
    return this.client.post(`/admin/google-ads/connections/${enc(id)}/refresh`);
  }

  disconnect(id: string): Promise<{ unlinked: number; moved: number }> {
    return this.client.delete(`/admin/google-ads/connections/${enc(id)}`);
  }

  importLegacy(googleAccountId: string): Promise<{ connection: GoogleAdsConnection; discovery: { accounts: number } | null; problem: string | null; turnedOff: number }> {
    return this.client.post(`/admin/google-ads/legacy/${enc(googleAccountId)}/import`);
  }

  turnOffLegacy(googleAccountId: string, ndid: string): Promise<{ turnedOff: number }> {
    return this.client.post(`/admin/google-ads/legacy/${enc(googleAccountId)}/hotels/${enc(ndid)}/turn-off`);
  }

  link(customerId: string, ndid: string, hid: string): Promise<{ link: GoogleAdsLink; movedFrom: { ndid: string; hid: string } | null; sync: SyncRun | null }> {
    return this.client.put(`/admin/google-ads/accounts/${enc(customerId)}/link`, { ndid, hid });
  }

  unlink(customerId: string): Promise<{ customerId: string; removed: Record<string, number> }> {
    return this.client.delete(`/admin/google-ads/accounts/${enc(customerId)}/link`);
  }

  sync(customerId: string, days?: number): Promise<{ run: SyncRun; created: boolean }> {
    return this.client.post(`/admin/google-ads/accounts/${enc(customerId)}/sync`, days ? { days } : {});
  }

  run(runId: string): Promise<SyncRun> {
    return this.client.get(`/admin/google-ads/runs/${enc(runId)}`);
  }

  performance(customerId: string, query: { startDate: string; endDate: string; page: number; limit: number; search?: string; status?: string }): Promise<Performance> {
    return this.client.get(`/admin/google-ads/accounts/${enc(customerId)}/performance?${qs(query)}`);
  }

  adGroups(customerId: string, campaignId: string, query: { startDate: string; endDate: string; page: number; limit: number }): Promise<Paged<AdGroupRow>> {
    return this.client.get(`/admin/google-ads/accounts/${enc(customerId)}/campaigns/${enc(campaignId)}/adgroups?${qs(query)}`);
  }

  access(customerId: string): Promise<{ canManage: boolean; reason: string | null; problem: string | null }> {
    return this.client.get(`/admin/google-ads/accounts/${enc(customerId)}/access`);
  }

  setStatus(customerId: string, level: "campaign" | "adgroup" | "ad", ids: string[], status: "ENABLED" | "PAUSED"): Promise<{ changed: number }> {
    return this.client.post(`/admin/google-ads/accounts/${enc(customerId)}/status`, { level, ids, status });
  }

  setBudget(customerId: string, campaignId: string, dailyBudget: number): Promise<{ dailyBudget: number }> {
    return this.client.post(`/admin/google-ads/accounts/${enc(customerId)}/budget`, { campaignId, dailyBudget });
  }

  locations(customerId: string, q: string): Promise<{ id: string; name: string; type: string; country: string }[]> {
    return this.client.get(`/admin/google-ads/accounts/${enc(customerId)}/locations?${qs({ q })}`);
  }

  createCampaign(customerId: string, campaign: NewCampaign, validateOnly: boolean): Promise<{ campaignId: string | null; validated: boolean }> {
    return this.client.post(`/admin/google-ads/accounts/${enc(customerId)}/campaigns`, { campaign, validateOnly });
  }

  changes(customerId: string): Promise<ChangeEntry[]> {
    return this.client.get(`/admin/google-ads/accounts/${enc(customerId)}/changes?limit=20`);
  }

  leadForms(customerId: string): Promise<LeadForms> {
    return this.client.get(`/admin/google-ads/accounts/${enc(customerId)}/lead-forms`);
  }

  connectLeadForm(customerId: string, assetId: string): Promise<{ connected: boolean; manual: ManualWebhook; reason: string | null }> {
    return this.client.post(`/admin/google-ads/accounts/${enc(customerId)}/lead-forms/${enc(assetId)}/webhook`);
  }

  oldCopies(): Promise<OldCopy[]> {
    return this.client.get("/admin/google-ads/old-copies");
  }

  removeOldCopy(ndid: string, customerId: string): Promise<{ removed: Record<string, number> }> {
    return this.client.delete(`/admin/google-ads/old-copies/${enc(ndid)}/${enc(customerId)}`);
  }
}

export const googleAdsApi = new GoogleAdsApi(adminClient);

/** "123-456-7890" */
export function formatCustomerId(id: string): string {
  return id.replace(/^(\d{3})(\d{3})(\d+)$/, "$1-$2-$3");
}

/** "Corbett The Grand · Main property", or the codes when the client is unknown. */
export function targetLabel(t: GoogleAdsLink["target"]): string {
  if (!t.hotelName) return `${t.ndid.slice(0, 8)}… / ${t.hid}`;
  return t.propertyName && t.propertyName !== t.hotelName ? `${t.hotelName} · ${t.propertyName}` : t.hotelName;
}

/** Money in the account's currency. */
export function money(value: number, currency: string | null): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency ?? "INR", maximumFractionDigits: 0 }).format(value);
  } catch {
    return `${Math.round(value)} ${currency ?? ""}`.trim();
  }
}
