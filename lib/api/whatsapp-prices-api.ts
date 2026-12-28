import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export const PRICE_CATEGORIES = ["marketing", "utility", "authentication", "authentication_international", "service"] as const;
export type PriceCategory = (typeof PRICE_CATEGORIES)[number];
export type PriceTable = Record<PriceCategory, number>;

export const CATEGORY_LABEL: Record<string, { label: string; hint: string }> = {
  marketing: { label: "Marketing", hint: "Campaigns and offers" },
  utility: { label: "Utility", hint: "Booking updates, reminders" },
  authentication: { label: "Authentication", hint: "Login codes" },
  authentication_international: { label: "Authentication (abroad)", hint: "Login codes to numbers outside India" },
  service: { label: "Service", hint: "Replies after the 1,000 free each month" },
};

export interface PriceLine {
  category: PriceCategory;
  client: number;
  meta: number;
  margin: number;
  marginPct: number | null;
}

export interface PriceSheet {
  client: PriceTable;
  meta: PriceTable;
  lines: PriceLine[];
  isDefault: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
  defaults: { client: PriceTable; meta: PriceTable };
  appliesWithinSeconds: number;
}

export interface UsageClient {
  ndid: string;
  hotelName: string | null;
  messages: number;
  charged: number;
  metaCost: number;
  margin: number;
  byType: { category: string; messages: number; charged: number; metaCost: number }[];
}

export interface PriceUsage {
  month: string;
  totals: { messages: number; charged: number; metaCost: number; margin: number };
  clients: UsageClient[];
}

/**
 * /admin/whatsapp-prices: what hotels pay per WhatsApp message (gian charges their wallet at
 * this price), Meta's cost and the margin. Seeing needs clients.view, changing needs whatsapp.wallet.
 */
class WhatsappPricesApi {
  constructor(private readonly client: ApiClient) {}

  sheet(): Promise<PriceSheet> {
    return this.client.get<PriceSheet>("/admin/whatsapp-prices");
  }

  save(body: { client?: Partial<PriceTable>; meta?: Partial<PriceTable>; note?: string }): Promise<PriceSheet> {
    return this.client.put<PriceSheet>("/admin/whatsapp-prices", body);
  }

  usage(month: string): Promise<PriceUsage> {
    return this.client.get<PriceUsage>(`/admin/whatsapp-prices/usage?month=${encodeURIComponent(month)}`);
  }
}

export const whatsappPricesApi = new WhatsappPricesApi(adminClient);

/** rupees with up to 4 decimals (Meta's ₹0.7846) */
export const price = (n: number) =>
  `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 4 })}`;
