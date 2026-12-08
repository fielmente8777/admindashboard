import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

/** A product staff can tick on the Products screen. `app` = the add-on app code it matches. */
export interface ProductDef {
  key: string;
  label: string;
  app: string | null;
}

/** One client on the Products screen. */
export interface ClientProductsRow {
  ndid: string;
  hotelName: string | null;
  properties: { hid: string; name: string | null }[];
  plan: string | null;
  /** ACTIVE, TRIAL, EXPIRED, CANCELLED; null = no subscription */
  status: string | null;
  /** add-on app codes on the subscription that have not ended */
  paidApps: string[];
  /** what staff ticked */
  products: string[];
  note: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface ClientProductsPage {
  products: ProductDef[];
  clients: ClientProductsRow[];
}

export type ListingMode = "auto" | "show" | "hide";

/** A property with a booking engine, and whether guests can find it in the hotel search. */
export interface ListingRow {
  ndid: string;
  hid: string;
  name: string;
  city: string;
  photo?: string;
  /** has rooms, so it can be found at all */
  bookable: boolean;
  /** the account holder logs in with an @eazotel.com / @fielmente.com address */
  testAccount: boolean;
  mode: ListingMode;
  /** what guests get today */
  listed: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

/** gian-new /admin/client-products (record only) and /admin/booking-engine/listing. */
class RecordsApi {
  constructor(private readonly client: ApiClient) {}

  products(kind: "clients" | "test"): Promise<ClientProductsPage> {
    return this.client.get(`/admin/client-products?kind=${kind}`);
  }

  /** The whole list of products the client uses (unticked = left out), and a note. */
  saveProducts(ndid: string, products: string[], note: string): Promise<{ products: string[]; note: string; updatedAt: string; updatedBy: string }> {
    return this.client.put(`/admin/client-products/${encodeURIComponent(ndid)}`, { products, note });
  }

  async listing(): Promise<ListingRow[]> {
    return (await this.client.get<{ properties: ListingRow[] }>("/admin/booking-engine/listing")).properties;
  }

  setListing(ndid: string, hid: string, mode: ListingMode): Promise<ListingRow> {
    return this.client.put(`/admin/booking-engine/listing/${encodeURIComponent(ndid)}/${encodeURIComponent(hid)}`, { mode });
  }
}

export const recordsApi = new RecordsApi(adminClient);
