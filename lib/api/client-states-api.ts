import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";
import type { ClientPage, ClientSetupPage } from "./clients-api";
import type { SubscriptionState } from "./subscriptions-api";

/** A subscription state, or "none": the client never had a subscription. */
export type ClientState = SubscriptionState | "none";

/** How many clients of a list (matching its search) are in each state. */
export type ClientStateCounts = Record<"all" | ClientState, number>;

/** The Clients list with each row's state, and the state boxes on the first page. */
export interface ClientPageWithStates extends ClientPage {
  states: Record<string, ClientState>;
  stateCounts?: ClientStateCounts;
}

/**
 * gian-new's subscription states for client lists: the Clients list filtered by state, and
 * the state of given clients for screens that load all their clients at once.
 */
export class ClientStatesApi {
  constructor(private readonly client: ApiClient) {}

  list({
    state,
    search,
    after,
    limit,
    kind,
    businessCategory,
  }: {
    state?: ClientState;
    search?: string;
    after?: string;
    limit?: number;
    kind?: "clients" | "test";
    businessCategory?: string;
  }): Promise<ClientPageWithStates> {
    const query = new URLSearchParams();
    if (kind) query.set("kind", kind);
    if (state) query.set("state", state);
    if (businessCategory) query.set("businessCategory", businessCategory);
    if (search) query.set("search", search);
    if (after) query.set("after", after);
    if (limit) query.set("limit", String(limit));
    return this.client.get<ClientPageWithStates>(`/admin/clients?${query}`);
  }

  /** The Notifications & reports list, narrowed to one subscription state. */
  setup(query: {
    after?: string;
    search?: string;
    onlyIssues?: boolean;
    test?: boolean;
    state?: ClientState;
  }): Promise<ClientSetupPage> {
    const params = new URLSearchParams();
    if (query.test) params.set("status", "test");
    if (query.state) params.set("state", query.state);
    if (query.after) params.set("after", query.after);
    if (query.search) params.set("search", query.search);
    if (query.onlyIssues) params.set("onlyIssues", "true");
    return this.client.get<ClientSetupPage>(`/admin/clients/setup?${params}`);
  }

  /** ndid → state of every client with a subscription that the person may see. */
  async all(): Promise<Record<string, ClientState>> {
    return (await this.client.get<{ states: Record<string, ClientState> }>("/admin/clients/states")).states;
  }
}

export const clientStatesApi = new ClientStatesApi(adminClient);
