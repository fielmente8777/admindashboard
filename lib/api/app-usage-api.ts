import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export type UsageDays = 7 | 28 | 90;

export interface UsageTotals {
  users: number;
  newUsers: number;
  sessions: number;
  /** time on screen, all users together */
  seconds: number;
}

export interface AppUsage {
  configured: true;
  days: number;
  totals: UsageTotals;
  previous: UsageTotals;
  daily: { date: string; users: number; sessions: number }[];
  pages: { name: string; views: number; users: number; seconds: number }[];
  features: { event: string; label: string; count: number; users: number }[];
  versions: { version: string; users: number }[];
  /** null: "user_type" is not registered in Google Analytics yet */
  userTypes: { type: string; users: number }[] | null;
}

export interface LiveUsage {
  configured: true;
  users: number;
  pages: { name: string; users: number }[];
}

/** The server has no Google Analytics settings yet */
export interface NotConfigured {
  configured: false;
}

/** gian-new /api/v1/admin/app-usage (permission app_usage.view, every admin). */
export class AppUsageApi {
  constructor(private readonly client: ApiClient) {}

  /** whole days, up to yesterday */
  usage(days: UsageDays): Promise<AppUsage | NotConfigured> {
    return this.client.get(`/admin/app-usage?days=${days}`);
  }

  /** the last 30 minutes */
  live(): Promise<LiveUsage | NotConfigured> {
    return this.client.get("/admin/app-usage/live");
  }
}

export const appUsageApi = new AppUsageApi(adminClient);
