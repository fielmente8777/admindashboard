import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export interface ClientProperty {
  hid: string;
  name: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  pinCode: string | null;
}

export interface ClientSummary {
  ndid: string;
  hotelName: string | null;
  domain: string | null;
  hotelEmail: string | null;
  planName: string | null;
  /** As recorded on the profile, "yy-mm-dd". */
  planExpiry: string | null;
  /** business_categories code (e.g. "travel_company"); null: not chosen */
  businessCategory: string | null;
  /** For an admin, only the properties assigned to them. */
  properties: ClientProperty[];
}

/** Where a suggested address comes from: shown as a small tag. */
export type ContactSource = "hotel" | "owner" | "team" | "alerts" | "report";

export interface ContactSuggestion {
  /** "reservas@hotel.com" or "+919876543210" */
  value: string;
  /** "Hotel email", "Riya (team)" */
  label: string;
  source: ContactSource;
}

export interface ClientContacts {
  hotelName: string | null;
  emails: ContactSuggestion[];
  phones: ContactSuggestion[];
}

export interface PropertyReportSettings {
  hid: string;
  name: string | null;
  /** false: never saved, gian's defaults apply */
  saved: boolean;
  monthly: boolean;
  /** null = the defaults (defaultEmails) */
  emails: string[] | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface ClientReportSettings {
  defaultEmails: string[];
  properties: PropertyReportSettings[];
}

export type SetupIssue =
  | "report_off"
  | "report_no_recipient"
  | "whatsapp_no_number"
  | "whatsapp_off"
  | "alerts_not_saved";

export interface PropertySetup {
  hid: string;
  name: string | null;
  report: PropertyReportSettings & {
    sendsTo: string[];
    /** next month's report will be emailed: active subscription, on, someone to send to */
    willSend: boolean;
  };
  alerts: PropertyAlerts;
  /** the hotel phone plus every extra number, "+digits" */
  whatsappNumbers: string[];
  whatsappSourcesOn: number;
  issues: SetupIssue[];
}

/** only active ones (trials count) get the monthly report */
export type SubscriptionStatus = "active" | "ended" | "stopped" | "none";
export type SetupStatusFilter = "all" | "active" | "inactive" | "test";

export interface ClientSetup {
  ndid: string;
  subscription: { status: SubscriptionStatus; endDate: string | null; planName: string | null };
  test: boolean;
  hotelName: string | null;
  hotelEmail: string | null;
  hotelPhone: string | null;
  marketingEmail?: string | null;
  ownerEmail: string | null;
  properties: PropertySetup[];
}

export interface ClientSetupPage {
  items: ClientSetup[];
  nextCursor: string | null;
  scanned: number;
}

export interface ClientPage {
  items: ClientSummary[];
  nextCursor: string | null;
}

export interface Client {
  ndid: string;
  hotelName: string | null;
  hotelDescription: string | null;
  hotelEmail: string | null;
  hotelPhone: string | null;
  marketingEmail: string | null;
  domain: string | null;
  currency: string | null;
  isVerified: boolean;
  plan: {
    name: string | null;
    activationDate: string | null;
    expiryDate: string | null;
  } | null;
  onboardedAt: string | null;
  /** business_categories code; null: not chosen */
  businessCategory: string | null;
  properties: ClientProperty[];
  owner: {
    email: string;
    name: string | null;
    phone: string | null;
    isActive: boolean;
  } | null;
  /** set while the client is in the trash (hidden from every list) */
  trash: TrashInfo | null;
}

export interface TrashInfo {
  by: string;
  reason: string | null;
  trashedAt: string;
  /** moving it paused a running subscription; restoring resumes it */
  pausedSubscription: boolean;
}

export interface TrashedClient extends TrashInfo {
  ndid: string;
  hotelName: string | null;
}

/** pause / resume the subscription; trash = temporary delete (hidden, nothing deleted); restore; delete = forever */
export type BulkAction = "pause" | "resume" | "trash" | "restore" | "delete";

export interface BulkResult {
  results: {
    ndid: string;
    hotelName: string | null;
    ok: boolean;
    note: string | null;
    error: string | null;
    message: string | null;
  }[];
  done: number;
  failed: number;
}

export type EditablePropertyFields = Partial<Omit<ClientProperty, "hid">>;

export type ClientServiceName = "chatbot" | "leads";

export interface ClientServices {
  /** what staff set per service */
  switches: Record<
    ClientServiceName,
    { enabled: boolean; changedAt: string | null; changedBy: string | null }
  >;
  /** false while the subscription is paused or expired by staff: every service is off */
  subscriptionServing: boolean;
  /** what actually runs now */
  chatbot: boolean;
  leads: boolean;
  /** leads kept back while leads were off, not yet shown to the hotel */
  heldLeads: number;
  released?: { leads: number; contacts: number };
  /** leads in the catch-up email just sent */
  emailed?: number;
}

/** Where a lead came from, as gian names it. */
export type LeadSource =
  "webform" | "eazbot" | "whatsapp" | "facebook" | "google";

export interface SourceAlerts {
  /** a "New lead" email to the hotel's email plus `emails` */
  email: boolean;
  emails: string[];
  /** a WhatsApp message to the hotel's phone plus `phones` (digits with country code) */
  whatsapp: boolean;
  phones: string[];
}

export interface PropertyAlerts {
  hid: string;
  name: string | null;
  /** false: never saved, so gian's defaults apply (no email, WhatsApp on) */
  saved: boolean;
  sources: Record<LeadSource, SourceAlerts>;
}

export interface ClientNotifications {
  hotelEmail: string | null;
  hotelPhone: string | null;
  /** false while the Leads switch is off or the subscription is stopped: nothing is sent */
  leadsDelivered: boolean;
  subscriptionServing: boolean;
  properties: PropertyAlerts[];
}

export interface DeletionPreview {
  ndid: string;
  hotelName: string | null;
  collections: { collection: string; count: number }[];
  total: number;
}

export interface DeletionResult {
  ndid: string;
  deletionId: string;
  collections: { collection: string; count: number }[];
  total: number;
}

export interface OpenedAccount {
  token: string;
  expiresAt: string;
  ndid: string;
  hid: string | null;
  accountEmail: string;
}

/**
 * Who a property's email campaigns come from, in gian's order: a verified Amazon sender (ses),
 * else the hotel's own mailbox, else "Hotel via Eazotel" <support@eazotel.com>.
 */
export interface CampaignSender {
  hid: string;
  name: string | null;
  via: "ses" | "mailbox" | "eazotel";
  fromEmail: string;
  displayName: string | null;
  status: string | null;
  /** any address on this domain can be set here; null = the From cannot change here */
  changeableDomain: string | null;
}

/** Only the fields sent change. Empty text clears a field. */
export interface ClientChanges {
  /** also renames the booking engine records */
  hotelName?: string;
  hotelDescription?: string;
  hotelEmail?: string;
  hotelPhone?: string;
  marketingEmail?: string;
  properties?: Record<string, EditablePropertyFields>;
}

/** gian-new's /api/v1/admin/clients endpoints. Admins only reach their assigned properties. */
export class ClientsApi {
  constructor(private readonly client: ApiClient) {}

  list({
    search,
    after,
    limit,
    kind,
    businessCategory,
  }: {
    search?: string;
    after?: string;
    limit?: number;
    /** clients (default) = real hotels; test = Eazotel's own test dashboards */
    kind?: "clients" | "test";
    /** a category code, or "none" for clients without one */
    businessCategory?: string;
  }): Promise<ClientPage> {
    const query = new URLSearchParams();
    if (kind) query.set("kind", kind);
    if (businessCategory) query.set("businessCategory", businessCategory);
    if (search) query.set("search", search);
    if (after) query.set("after", after);
    if (limit) query.set("limit", String(limit));
    return this.client.get<ClientPage>(`/admin/clients?${query}`);
  }

  get(ndid: string): Promise<Client> {
    return this.client.get<Client>(
      `/admin/clients/${encodeURIComponent(ndid)}`,
    );
  }

  /** A one-hour sign-in to the hotel dashboard as this client. Needs clients.open_account. */
  openAccount(ndid: string): Promise<OpenedAccount> {
    return this.client.post<OpenedAccount>(
      `/admin/clients/${encodeURIComponent(ndid)}/open-account`,
    );
  }

  getServices(ndid: string): Promise<ClientServices> {
    return this.client.get<ClientServices>(
      `/admin/clients/${encodeURIComponent(ndid)}/services`,
    );
  }

  setService(
    ndid: string,
    service: ClientServiceName,
    enabled: boolean,
  ): Promise<ClientServices> {
    return this.client.put<ClientServices>(
      `/admin/clients/${encodeURIComponent(ndid)}/services/${service}`,
      { enabled },
    );
  }

  /** Each property's email and WhatsApp alerts, per lead source. */
  getNotifications(ndid: string): Promise<ClientNotifications> {
    return this.client.get<ClientNotifications>(
      `/admin/clients/${encodeURIComponent(ndid)}/notifications`,
    );
  }

  /** Every client's report email and WhatsApp alerts, a page at a time. */
  setup(query: {
    after?: string;
    search?: string;
    onlyIssues?: boolean;
    limit?: number;
    status?: SetupStatusFilter;
  }): Promise<ClientSetupPage> {
    const params = new URLSearchParams();
    if (query.status && query.status !== "all") params.set("status", query.status);
    if (query.after) params.set("after", query.after);
    if (query.search) params.set("search", query.search);
    if (query.onlyIssues) params.set("onlyIssues", "true");
    if (query.limit) params.set("limit", String(query.limit));
    return this.client.get<ClientSetupPage>(`/admin/clients/setup?${params}`);
  }

  /** Who each property's email campaigns come from (Amazon sender, own mailbox, or Eazotel). */
  getCampaignSenders(ndid: string): Promise<CampaignSender[]> {
    return this.client.get<CampaignSender[]>(`/admin/clients/${encodeURIComponent(ndid)}/campaign-senders`);
  }

  /** Changes the From address of a property's Amazon sender (an address on its verified domain). */
  changeCampaignSender(ndid: string, hid: string, body: { fromEmail: string; displayName?: string }): Promise<CampaignSender[]> {
    return this.client.put<CampaignSender[]>(
      `/admin/clients/${encodeURIComponent(ndid)}/campaign-senders/${encodeURIComponent(hid)}`,
      body,
    );
  }

  /** The client's own emails and WhatsApp numbers, to suggest while typing recipients. */
  getContacts(ndid: string): Promise<ClientContacts> {
    return this.client.get<ClientContacts>(`/admin/clients/${encodeURIComponent(ndid)}/contacts`);
  }

  /** Each property's monthly dashboard report email. */
  getReportSettings(ndid: string): Promise<ClientReportSettings> {
    return this.client.get<ClientReportSettings>(
      `/admin/clients/${encodeURIComponent(ndid)}/report-settings`,
    );
  }

  /** Saves one property's monthly report email. Empty emails = the defaults. Needs clients.edit. */
  saveReportSettings(
    ndid: string,
    hid: string,
    body: { monthly: boolean; emails: string[] },
  ): Promise<ClientReportSettings> {
    return this.client.put<ClientReportSettings>(
      `/admin/clients/${encodeURIComponent(ndid)}/report-settings/${encodeURIComponent(hid)}`,
      body,
    );
  }

  /** Saves every source of one property's alerts. Needs clients.edit. */
  saveNotifications(
    ndid: string,
    hid: string,
    sources: Record<LeadSource, SourceAlerts>,
  ): Promise<ClientNotifications> {
    return this.client.put<ClientNotifications>(
      `/admin/clients/${encodeURIComponent(ndid)}/notifications/${encodeURIComponent(hid)}`,
      { sources },
    );
  }

  /** What deleting this client would remove. Super admins only. */
  deletionPreview(ndid: string): Promise<DeletionPreview> {
    return this.client.get<DeletionPreview>(
      `/admin/clients/${encodeURIComponent(ndid)}/deletion-preview`,
    );
  }

  /** Deletes the client after archiving every record. `confirmName` must be its hotel name. */
  delete(
    ndid: string,
    confirmName: string,
    reason?: string,
  ): Promise<DeletionResult> {
    return this.client.delete<DeletionResult>(
      `/admin/clients/${encodeURIComponent(ndid)}`,
      { confirmName, reason },
    );
  }

  update(ndid: string, changes: ClientChanges): Promise<Client> {
    return this.client.patch<Client>(
      `/admin/clients/${encodeURIComponent(ndid)}`,
      changes,
    );
  }
}

export const clientsApi = new ClientsApi(adminClient);

/** The client list's bulk buttons and the trash. */
export class ClientBulkApi {
  constructor(private readonly client: ApiClient) {}

  /** Up to 50 at a time. `confirm` (delete only): "DELETE <count>". */
  run(
    action: BulkAction,
    ndids: string[],
    extra: { reason?: string | null; confirm?: string } = {},
  ): Promise<BulkResult> {
    return this.client.post<BulkResult>("/admin/clients/bulk", { action, ndids, ...extra });
  }

  async trash(): Promise<TrashedClient[]> {
    return (await this.client.get<{ items: TrashedClient[] }>("/admin/clients/trash")).items;
  }
}

export const clientBulkApi = new ClientBulkApi(adminClient);

/** A property's label: its own name, else the hotel's name with its id. */
export function propertyLabel(
  property: ClientProperty,
  hotelName: string | null,
): string {
  return property.name ?? `${hotelName ?? "Property"} (${property.hid})`;
}
