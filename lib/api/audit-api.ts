import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export const AUDIT_ACTIONS = [
  { id: "team.member_added", label: "Staff added" },
  { id: "team.member_updated", label: "Staff changed" },
  { id: "team.saved_by_script", label: "Staff saved by script" },
  { id: "client.updated", label: "Client edited" },
  { id: "client.account_opened", label: "Client account opened" },
  { id: "client.dashboard_action", label: "Action inside a client's dashboard" },
  { id: "client.deleted", label: "Client deleted" },
  { id: "client.archive_purged", label: "Client archive deleted" },
  { id: "client.service_changed", label: "Client service switched" },
  { id: "client.notifications_changed", label: "Lead alerts changed" },
  { id: "client.team_phone_changed", label: "Team number changed" },
  { id: "client.owner_phone_filled", label: "Owner number filled" },
  { id: "client.team_member_added", label: "Hotel team member added" },
  { id: "client.team_member_updated", label: "Hotel team member changed" },
  { id: "client.team_member_removed", label: "Hotel team member removed" },
  { id: "client.team_welcome_sent", label: "Sign-in email sent" },
  { id: "client.viewer_added", label: "View-only login made" },
  { id: "client.viewer_password_reset", label: "View-only password changed" },
  { id: "client.viewer_access_changed", label: "View-only access changed" },
  { id: "client.viewer_enabled", label: "View-only login switched on" },
  { id: "client.viewer_disabled", label: "View-only login switched off" },
  { id: "client.viewer_removed", label: "View-only login removed" },
  { id: "subscription.paused", label: "Subscription paused" },
  { id: "subscription.resumed", label: "Subscription resumed" },
  { id: "subscription.renewed", label: "Subscription renewed" },
  { id: "subscription.expired", label: "Subscription expired" },
  { id: "subscription.plan_changed", label: "Plan changed" },
  { id: "subscription.apps_changed", label: "Apps changed" },
  { id: "client.integration_disconnected", label: "App disconnected" },
  { id: "client.exotel_keys_saved", label: "Exotel keys saved" },
  { id: "client.meta_sign_in_link", label: "Meta sign-in link made" },
  { id: "client.campaign_sender_changed", label: "Campaign sender changed" },
  { id: "client.business_category_changed", label: "Business category changed" },
  { id: "business_category.created", label: "Business category added" },
  { id: "business_category.updated", label: "Business category changed" },
  { id: "meta_page.linked", label: "Meta page linked" },
  { id: "meta_page.unlinked", label: "Meta page unlinked" },
  { id: "meta_pages.synced", label: "Meta pages synced" },
  { id: "google_ads.account_linked", label: "Google Ads account linked" },
  { id: "google_ads.account_unlinked", label: "Google Ads account unlinked" },
  { id: "google_ads.connect_started", label: "Google Ads sign-in started" },
  { id: "google_ads.accounts_checked", label: "Google Ads accounts checked" },
  { id: "google_ads.disconnected", label: "Google Ads sign-in disconnected" },
  { id: "google_ads.legacy_imported", label: "Google Ads sign-in imported" },
  { id: "google_ads.legacy_turned_off", label: "Old Google Ads sign-in switched off" },
  { id: "google_ads.sync_requested", label: "Google Ads sync asked" },
  { id: "google_ads.status_changed", label: "Google Ads paused / switched on" },
  { id: "google_ads.budget_changed", label: "Google Ads budget changed" },
  { id: "google_ads.campaign_created", label: "Google Ads campaign created" },
  { id: "google_ads.lead_webhook_connected", label: "Google lead form connected" },
  { id: "google_ads.old_copy_removed", label: "Old Google Ads copy removed" },
  { id: "credits.granted", label: "AI credits added" },
  { id: "credits.deducted", label: "AI credits removed" },
  { id: "credits.bulk_granted", label: "AI credits given in bulk" },
  { id: "whatsapp.wallet_added", label: "WhatsApp balance added" },
  { id: "whatsapp.wallet_removed", label: "WhatsApp balance taken" },
  { id: "whatsapp.prices_changed", label: "WhatsApp prices changed" },
  { id: "credits.wallet_suspended", label: "AI suspended" },
  { id: "credits.wallet_resumed", label: "AI resumed" },
  { id: "credits.pricing_changed", label: "AI price changed" },
  { id: "credits.package_changed", label: "AI package changed" },
  { id: "credits.settings_changed", label: "AI credit settings changed" },
  { id: "credits.openai_topup_added", label: "OpenAI top-up recorded" },
  { id: "credits.openai_topup_edited", label: "OpenAI top-up corrected" },
  { id: "credits.payment_link_created", label: "AI payment link made" },
  { id: "credits.payment_link_sent", label: "AI payment link sent" },
  { id: "credits.payment_link_cancelled", label: "AI payment link cancelled" },
  { id: "trade_directory.partner_added", label: "Trade partner added" },
  { id: "trade_directory.partner_edited", label: "Trade partner edited" },
  { id: "trade_directory.partner_status_changed", label: "Trade partner shown / hidden" },
  { id: "trade_directory.partner_deleted", label: "Trade partner deleted" },
  { id: "trade_directory.partner_merged", label: "Trade partners merged" },
  { id: "trade_directory.partners_bulk_changed", label: "Trade partners changed in bulk" },
  { id: "trade_directory.partners_exported", label: "Trade partners exported" },
  { id: "trade_directory.category_added", label: "Trade category added" },
  { id: "trade_directory.category_edited", label: "Trade category edited" },
  { id: "trade_directory.import_started", label: "Trade Directory import" },
  { id: "trade_directory.access_decided", label: "Trade Directory access decided" },
  { id: "trade_directory.access_categories_changed", label: "Trade Directory categories changed" },
  { id: "trade_directory.outreach_cancelled", label: "Trade outreach stopped" },
  { id: "email_checks.settings_changed", label: "Mailbox check settings changed" },
  { id: "app_asset.added", label: "App asset added" },
  { id: "app_asset.file_replaced", label: "App asset file replaced" },
  { id: "app_asset.updated", label: "App asset renamed" },
  { id: "app_asset.deleted", label: "App asset deleted" },
  { id: "client.booking_engine_changed", label: "Booking engine settings changed" },
  { id: "client.grm_request_changed", label: "Guest request status changed" },
  { id: "client.products_changed", label: "Products record changed" },
  { id: "booking_engine.listing_changed", label: "Hotel search shown / hidden" },
  { id: "billing.payment_provider_changed", label: "Where hotels pay changed" },
  { id: "zoho.connect_started", label: "Zoho Books connect started" },
  { id: "zoho.disconnected", label: "Zoho Books disconnected" },
  { id: "zoho.tax_changed", label: "Zoho GST tax changed" },
  { id: "zoho.customer_linked", label: "Zoho customer linked" },
  { id: "zoho.customer_unlinked", label: "Zoho customer unlinked" },
  { id: "zoho.invoice_created", label: "Zoho invoice made" },
  { id: "zoho.invoice_applied", label: "Zoho invoice applied to a plan" },
  { id: "zoho.invoice_ignored", label: "Zoho invoice set aside" },
  { id: "zoho.invoice_reminded", label: "Zoho payment reminder sent" },
  { id: "zoho.invoice_marked_sent", label: "Zoho invoice marked sent" },
  { id: "zoho.invoice_voided", label: "Zoho invoice voided" },
  { id: "zoho.invoice_written_off", label: "Zoho invoice written off" },
  { id: "zoho.payment_recorded", label: "Zoho payment recorded" },
  { id: "zoho.books_refreshed", label: "Zoho Books read again" },
  { id: "zoho.credit_note_created", label: "Zoho credit note made" },
  { id: "zoho.credit_note_applied", label: "Zoho credit used on an invoice" },
  { id: "zoho.credit_note_refunded", label: "Zoho credit refunded" },
  { id: "zoho.credit_note_voided", label: "Zoho credit note voided" },
  { id: "zoho.recurring_stopped", label: "Zoho recurring invoice stopped" },
  { id: "zoho.recurring_resumed", label: "Zoho recurring invoice resumed" },
  { id: "zoho.expense_added", label: "Zoho expense added" },
  { id: "zoho.expense_deleted", label: "Zoho expense deleted" },
  { id: "login.success", label: "Signed in" },
  { id: "login.denied", label: "Sign-in refused" },
  { id: "login.code_sent", label: "Sign-in code sent" },
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number]["id"];

export interface AuditEntry {
  id: string;
  action: AuditAction;
  actorEmail: string | null;
  targetId: string | null;
  targetEmail: string | null;
  changes: Record<string, { from: unknown; to: unknown }> | null;
  details: Record<string, unknown> | null;
  ip: string | null;
  at: string;
}

export interface AuditPage {
  items: AuditEntry[];
  nextCursor: string | null;
}

export interface AuditFilters {
  action?: AuditAction;
  email?: string;
}

export interface AuditClientProperty {
  hid: string;
  name: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
}

/**
 * The client a line is about, looked up when the line is opened.
 * live = exists today; deleted = found in the deletion archive; unknown = only what the line recorded.
 */
export interface AuditClient {
  ndid: string;
  status: "live" | "deleted" | "unknown";
  hotelName: string | null;
  hotelEmail: string | null;
  properties: AuditClientProperty[];
  deletion: {
    deletionId: string | null;
    deletedAt: string | null;
    by: string | null;
    reason: string | null;
    /** records removed from the live collections and copied to the archive */
    total: number;
    /** copies still kept in the archive (deleted_client_records); 0 once deleted for good */
    archived: number;
    archivePurgedAt: string | null;
    archivePurgedBy: string | null;
  } | null;
}

export interface AuditDetail {
  entry: AuditEntry;
  /** null when the line isn't about a client (staff, sign-ins, settings) */
  client: AuditClient | null;
}

/** gian-new's /api/v1/admin/audit-log endpoint. Super admins only. */
export class AuditApi {
  constructor(private readonly client: ApiClient) {}

  list({
    action,
    email,
    before,
    limit,
  }: AuditFilters & { before?: string; limit?: number }): Promise<AuditPage> {
    const query = new URLSearchParams();
    if (action) query.set("action", action);
    if (email) query.set("email", email);
    if (before) query.set("before", before);
    if (limit) query.set("limit", String(limit));
    return this.client.get<AuditPage>(`/admin/audit-log?${query}`);
  }

  /** One line with the client behind it: ndid, properties (hids), deletion. */
  get(id: string): Promise<AuditDetail> {
    return this.client.get<AuditDetail>(`/admin/audit-log/${encodeURIComponent(id)}`);
  }
}

export const auditApi = new AuditApi(adminClient);
