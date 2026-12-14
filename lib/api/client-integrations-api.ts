import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export type IntegrationApp =
  | "whatsapp"
  | "meta_leads"
  | "exotel"
  | "gmail"
  | "google_ads"
  | "google_analytics"
  | "google_business"
  | "sender_email";

/** What staff can disconnect here. Google Ads, Google Business and sender email have their own places. */
export type DisconnectableApp = "whatsapp" | "meta_leads" | "exotel" | "gmail" | "google_analytics";

export interface MetaPropertyPage {
  pageId: string;
  name: string | null;
  /** false: the page is in the hotel's own sign-in but linked to nobody, so its leads are lost */
  leadsArrive: boolean;
  via: "own" | "eazotel";
}

/** One app of one property, read from the app's own records (the same answer the hotel's dashboard gets). */
export interface IntegrationState {
  app: IntegrationApp;
  connected: boolean;
  level: "property" | "account";
  summary: string | null;
  since: string | null;
  managedBy: "hotel" | "eazotel" | null;
  warnings: { code: string; message: string }[];
  details: Record<string, unknown>;
}

export interface PropertyIntegrations {
  ndid: string;
  hid: string;
  name: string | null;
  apps: Record<IntegrationApp, IntegrationState>;
}

/** What the backend can do with its current settings: the screen hides the rest. */
export interface IntegrationCapabilities {
  whatsappDisconnect: boolean;
  exotelKeys: boolean;
  metaSignIn: boolean;
  metaUnsubscribe: boolean;
}

export interface ClientIntegrationsPage {
  ndid: string;
  hotelName: string | null;
  properties: PropertyIntegrations[];
  capabilities: IntegrationCapabilities;
}

export interface DisconnectResult {
  app: string;
  changed: boolean;
  message: string;
  pages?: { pageId: string; name: string | null }[];
  /** WhatsApp coexistence: the business must also disconnect in the WhatsApp Business app */
  finishInApp?: boolean;
}

export interface ExotelKeys {
  apiKey: string;
  authToken: string;
  accountSID: string;
  subDomain: string;
  virtualNumber: string;
}

/** gian-new /api/v1/admin/clients/:ndid/integrations. Changes need clients.integrations. */
export class ClientIntegrationsApi {
  constructor(private readonly client: ApiClient) {}

  private base(ndid: string) {
    return `/admin/clients/${encodeURIComponent(ndid)}/integrations`;
  }

  get(ndid: string): Promise<ClientIntegrationsPage> {
    return this.client.get<ClientIntegrationsPage>(this.base(ndid));
  }

  disconnect(ndid: string, hid: string, app: DisconnectableApp): Promise<DisconnectResult> {
    return this.client.post<DisconnectResult>(`${this.base(ndid)}/${app}/disconnect`, { hid });
  }

  saveExotelKeys(ndid: string, hid: string, keys: ExotelKeys): Promise<{ saved: true }> {
    return this.client.put<{ saved: true }>(`${this.base(ndid)}/exotel`, { hid, ...keys });
  }

  /** A link the hotel opens to sign in with Meta for this property (valid 3 days). */
  metaSignInLink(ndid: string, hid: string): Promise<{ url: string; expiresInDays: number }> {
    return this.client.post<{ url: string; expiresInDays: number }>(`${this.base(ndid)}/meta/sign-in-link`, { hid });
  }
}

export const clientIntegrationsApi = new ClientIntegrationsApi(adminClient);
