import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

/** gian's paid "Check mailboxes": Amazon asks whether each address still has a mailbox. */
export interface MailboxCheckSettings {
  enabled: boolean;
  /** false = never saved here: gian follows its MAILBOX_CHECK server setting (off by default) */
  savedHere: boolean;
  dailyMaxPerClient: number;
  dailyMaxTotal: number;
  pricePerCheckUsd: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface MailboxCheckUsage {
  checked: number;
  /** mailboxes that don't exist */
  missing: number;
  runs: number;
  costUsd: number;
}

export interface MailboxCheckRun {
  ndid: string;
  hotelName: string | null;
  status: string;
  checked: number;
  total: number;
  missing: number;
  costUsd: number;
  startedAt: string;
}

export interface EmailChecks {
  mailboxCheck: MailboxCheckSettings;
  /** today = the last 24 hours; month = since the 1st (UTC) */
  usage: { today: MailboxCheckUsage; month: MailboxCheckUsage };
  runs: MailboxCheckRun[];
}

export type EmailChecksChanges = Partial<Pick<MailboxCheckSettings, "enabled" | "dailyMaxPerClient" | "dailyMaxTotal">>;

/** /admin/email-checks (permission email_checks.manage) */
export class EmailChecksApi {
  constructor(private readonly client: ApiClient) {}

  get(): Promise<EmailChecks> {
    return this.client.get("/admin/email-checks");
  }

  save(changes: EmailChecksChanges): Promise<EmailChecks> {
    return this.client.put("/admin/email-checks", changes);
  }
}

export const emailChecksApi = new EmailChecksApi(adminClient);

export const formatUsd = (usd: number) => `US$${usd.toFixed(2)}`;
