import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export interface ClientProperty {
  hid: string;
  name: string | null;
}

export interface AccessArea {
  id: string;
  label: string;
}

export type WelcomeEmailStatus = "queued" | "sending" | "sent" | "failed";

export interface WelcomeEmailState {
  status: WelcomeEmailStatus;
  requestedAt: string;
  requestedBy: string | null;
  sentAt: string | null;
  error: string | null;
  sends: number;
}

export interface MemberLocation {
  hid: string;
  /** null when the property no longer exists or isn't yours */
  name: string | null;
  areas: string[];
}

export interface HotelTeamMember {
  id: string;
  name: string | null;
  email: string;
  phone: string | null;
  role: string | null;
  /** the account holder (the oldest admin) */
  isOwner: boolean;
  /** admins see every property; they are managed in the hotel's own dashboard */
  isAdmin: boolean;
  isActive: boolean;
  /** nexon's text, "2026-11-30 10:15:30.123456" (UTC) */
  createdAt: string | null;
  locations: MemberLocation[];
  /** front_desk = only front desk and reservations on every property: the cheaper user */
  kind: "full" | "front_desk";
  welcomeEmail: WelcomeEmailState | null;
}

/** -1 = unlimited */
export interface SeatCount {
  allowed: number;
  used: number;
}

/** Users the plan pays for next to users on the team. The hotel's dashboard holds them to it; staff are not. */
export interface TeamSeats {
  /** false: trial, no plan bought on the plans page, or ended */
  enforced: boolean;
  planName: string | null;
  full: SeatCount;
  frontDesk: SeatCount;
  /** rupees per month for one more */
  extraUserPrice: number;
  frontDeskUserPrice: number;
}

export interface ClientTeamPage {
  ndid: string;
  hotelName: string | null;
  /** the properties you can give access to */
  properties: ClientProperty[];
  areas: AccessArea[];
  /** a member with only these areas is a front-desk user */
  frontDeskAreas: string[];
  maxRows: number;
  members: HotelTeamMember[];
  seats: TeamSeats;
}

export interface LocationInput {
  hid: string;
  areas: string[];
}

export interface NewMemberRow {
  name: string;
  email: string;
  phone: string;
  password: string;
  locations: LocationInput[];
}

export type RowField = "name" | "email" | "phone" | "password" | "locations";

export interface RowProblem {
  row: number;
  field: RowField;
  message: string;
}

/**
 * queued = goes out in a moment; already_queued = already waiting; already_sent = went out before;
 * cooldown = sent a minute ago; busy = the server has many emails waiting, try again shortly.
 */
export type WelcomeOutcome = "queued" | "already_queued" | "already_sent" | "cooldown" | "busy";

export interface AddMembersResult {
  rejected: boolean;
  problems: RowProblem[];
  created: { row: number; id: string; email: string; welcomeEmail: WelcomeOutcome | "off" }[];
  failed: { row: number; email: string; message: string }[];
}

export interface MemberChanges {
  name?: string;
  phone?: string;
  password?: string;
  locations?: LocationInput[];
}

export type ActivityWho = "all" | "staff" | "hotel";

export type ClientActivityItem =
  | {
      kind: "staff";
      id: string;
      action: string;
      actorEmail: string | null;
      targetEmail: string | null;
      changes: Record<string, { from: unknown; to: unknown }> | null;
      details: Record<string, unknown> | null;
      at: string;
    }
  | {
      kind: "hotel";
      id: string;
      hid: string | null;
      action: string;
      actor: { kind: "staff" | "member" | "system"; id: string | null; email: string | null; name: string | null };
      source: "admin" | "dashboard" | "server";
      summary: string | null;
      details: Record<string, unknown> | null;
      at: string;
    };

export interface ClientActivityPage {
  items: ClientActivityItem[];
  nextCursor: string | null;
}

export const WELCOME_OUTCOME_TEXT: Record<WelcomeOutcome, string> = {
  queued: "Sign-in email on its way",
  already_queued: "The sign-in email is already on its way",
  already_sent: "The sign-in email was already sent",
  cooldown: "It was sent a moment ago. Try again in 2 minutes.",
  busy: "Many emails are waiting. Try again in a minute.",
};

/** /admin/clients/:ndid/team and /activity: a client's dashboard logins, and what happened in the account. */
class ClientTeamApi {
  constructor(private readonly client: ApiClient) {}

  page(ndid: string): Promise<ClientTeamPage> {
    return this.client.get(`/admin/clients/${encodeURIComponent(ndid)}/team`);
  }

  add(ndid: string, rows: NewMemberRow[], options: { sendWelcome: boolean; checkOnly?: boolean }): Promise<AddMembersResult> {
    return this.client.post(`/admin/clients/${encodeURIComponent(ndid)}/team`, {
      rows,
      sendWelcome: options.sendWelcome,
      checkOnly: options.checkOnly ?? false,
    });
  }

  update(ndid: string, userId: string, changes: MemberChanges): Promise<HotelTeamMember> {
    return this.client.patch(`/admin/clients/${encodeURIComponent(ndid)}/team/${userId}`, changes);
  }

  remove(ndid: string, userId: string): Promise<{ removed: boolean }> {
    return this.client.delete(`/admin/clients/${encodeURIComponent(ndid)}/team/${userId}`);
  }

  async sendWelcome(ndid: string, userId: string, resend: boolean): Promise<WelcomeOutcome> {
    const { outcome } = await this.client.post<{ outcome: WelcomeOutcome }>(
      `/admin/clients/${encodeURIComponent(ndid)}/team/${userId}/welcome-email`,
      { resend },
    );
    return outcome;
  }

  activity(ndid: string, options: { who: ActivityWho; before?: string; limit?: number }): Promise<ClientActivityPage> {
    const query = new URLSearchParams({ who: options.who, limit: String(options.limit ?? 40) });
    if (options.before) query.set("before", options.before);
    return this.client.get(`/admin/clients/${encodeURIComponent(ndid)}/activity?${query}`);
  }
}

export const clientTeamApi = new ClientTeamApi(adminClient);
