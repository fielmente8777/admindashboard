import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

/** gian's WhatsApp wallet of one number (rupees). gian takes from it for each billable message. */
export interface WhatsappWallet {
  balance: number;
  totalLoaded: number;
  totalUsed: number;
  currency: string;
  lowBalanceThreshold: number;
  lastRechargeAt: string | null;
}

export interface WalletAccount {
  accountId: string;
  ndid: string;
  hid: string;
  phone: string | null;
  connected: boolean;
  wallet: WhatsappWallet;
  hotelName: string | null;
  propertyName: string | null;
  /** at or below the low-balance mark */
  low: boolean;
}

export interface WalletHistoryLine {
  kind: "staff" | "payment";
  at: string;
  accountId: string | null;
  phone: string | null;
  /** positive = added, negative = taken */
  amount: number;
  balanceAfter: number | null;
  reason: string | null;
  by: string | null;
  via: "console" | "dashboard" | "online";
}

export interface ClientWallet {
  ndid: string;
  hotelName: string | null;
  accounts: WalletAccount[];
  history: WalletHistoryLine[];
}

export interface AdjustWalletBody {
  accountId: string;
  direction: "add" | "remove";
  amount: number;
  reason: string;
  idempotencyKey: string;
}

export interface AdjustWalletResult {
  adjustment: { balanceBefore: number; balanceAfter: number; amount: number; direction: "add" | "remove" };
  replayed: boolean;
  account: WalletAccount | null;
}

/**
 * /admin/whatsapp-wallet: WhatsApp balances. Seeing them needs clients.view; adding or taking
 * needs whatsapp.wallet. Admins with assigned properties see only those clients.
 */
class WhatsappWalletApi {
  constructor(private readonly client: ApiClient) {}

  async accounts(): Promise<WalletAccount[]> {
    return (await this.client.get<{ items: WalletAccount[] }>("/admin/whatsapp-wallet/accounts")).items;
  }

  ofClient(ndid: string): Promise<ClientWallet> {
    return this.client.get<ClientWallet>(`/admin/whatsapp-wallet/clients/${encodeURIComponent(ndid)}`);
  }

  adjust(ndid: string, body: AdjustWalletBody): Promise<AdjustWalletResult> {
    return this.client.post<AdjustWalletResult>(
      `/admin/whatsapp-wallet/clients/${encodeURIComponent(ndid)}/adjust`,
      body,
    );
  }
}

export const whatsappWalletApi = new WhatsappWalletApi(adminClient);

/** ₹1,234.50 (Indian grouping, paise only when there are some) */
export const rupees = (n: number) =>
  `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** one per dialog, so a retry after a network error changes the balance once */
export const walletRequestKey = () => `console-wa-${crypto.randomUUID()}`;
