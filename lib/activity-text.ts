import { ROLE_INFO } from "@/lib/admin-roles";
import type { AuditEntry } from "@/lib/api/audit-api";
import {
  ADVANCED_PERMISSIONS,
  type AssignedProperty,
} from "@/lib/api/team-api";

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  role: "Role",
  status: "Status",
  advancedPermissions: "Permissions",
  assignedProperties: "Properties",
  hotelDescription: "Description",
  hotelEmail: "Hotel email",
  hotelPhone: "Hotel phone",
  marketingEmail: "Marketing email",
  chatbot: "Website chatbot",
  leads: "Leads",
  endDate: "End date",
  plan: "Plan",
  services: "Services",
  apps: "Apps",
  access: "Properties and access",
  password: "Password",
};

const PROPERTY_FIELD_LABELS: Record<string, string> = {
  name: "name",
  city: "city",
  state: "state",
  country: "country",
  pinCode: "PIN code",
};

/** "property 12345678 city" → "Property 12345678 city". */
function fieldLabel(field: string): string {
  const property = /^property (\S+) (\w+)$/.exec(field);
  if (property)
    return `Property ${property[1]} ${PROPERTY_FIELD_LABELS[property[2] ?? ""] ?? property[2]}`;
  return FIELD_LABELS[field] ?? field;
}

const VALUE_LABELS: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(ROLE_INFO).map(([id, { label }]) => [id, label]),
  ),
  active: "Active",
  disabled: "Disabled",
  on: "On",
  off: "Off",
  ...Object.fromEntries(
    ADVANCED_PERMISSIONS.map(({ id, label }) => [id, label]),
  ),
};

const DENIED_REASONS: Record<string, string> = {
  not_listed: "this email is not on the team",
  disabled: "this account is disabled",
  google_mismatch: "a different Google account was used",
};

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "none";
  if (Array.isArray(value)) {
    if (value.length === 0) return "none";
    return value.map(formatValue).join(", ");
  }
  if (typeof value === "object") {
    // a hotel team member's access to one property: { hid, areas }
    const access = value as { hid?: string; areas?: unknown };
    if (Array.isArray(access.areas))
      return `${access.hid} (${access.areas.length ? access.areas.join(" ") : "no areas"})`;
    const { ndid, hid } = value as AssignedProperty;
    return `${ndid} / ${hid}`;
  }
  return VALUE_LABELS[String(value)] ?? String(value);
}

/** One sentence saying what happened. */
/** Trade Directory bulk actions, as a verb */
const BULK_TEXT: Record<string, string> = {
  approve: "Approved",
  review: "Marked for review",
  hide: "Hid from clients",
  show: "Showed to clients",
  restore: "Restored (client-hidden)",
  delete: "Deleted",
};

export function describeAction(entry: AuditEntry): string {
  const target = entry.targetEmail ?? "someone";
  switch (entry.action) {
    case "team.member_added":
      return `Added ${target} as ${formatValue(entry.details?.role)}`;
    case "team.member_updated":
      return `Changed ${target}`;
    case "team.saved_by_script":
      return `${target} saved as ${formatValue(entry.details?.role)} by the command-line script`;
    case "login.success":
      return "Signed in";
    case "login.code_sent":
      return "Asked for a sign-in code";
    case "client.account_opened":
      return `Opened the dashboard of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")} as ${target}`;
    case "client.dashboard_action": {
      // what they did inside the hotel dashboard after opening it (the dashboard reports it)
      const hotel = String(entry.details?.hotelName ?? entry.targetId ?? "a client");
      const what = entry.details?.summary ?? entry.details?.label ?? "Made a change";
      return `In ${hotel}'s dashboard: ${String(what)}`;
    }
    case "subscription.paused":
    case "subscription.resumed":
    case "subscription.renewed":
    case "subscription.expired":
    case "subscription.plan_changed":
    case "subscription.apps_changed": {
      const verb = {
        "subscription.paused": "Paused",
        "subscription.resumed": "Resumed",
        "subscription.renewed": "Renewed",
        "subscription.expired": "Expired",
        "subscription.plan_changed": "Changed the plan of",
        "subscription.apps_changed": "Changed the apps of",
      }[entry.action];
      const hotel = String(
        entry.details?.hotelName ?? entry.targetId ?? "a client",
      );
      const why = entry.details?.reason ?? entry.details?.note;
      const emailed = Number(entry.details?.emailedLeads ?? 0);
      return `${verb} the subscription of ${hotel}${why ? ` (${String(why)})` : ""}${
        emailed ? `; ${emailed} waiting leads emailed` : ""
      }`
        .replace(
          "Changed the plan of the subscription of",
          "Changed the plan of",
        )
        .replace(
          "Changed the apps of the subscription of",
          "Changed the apps of",
        );
    }
    case "client.service_changed": {
      const turned =
        Object.values(entry.changes ?? {})[0]?.to === "off" ? "off" : "on";
      const service =
        entry.details?.service === "chatbot" ? "the website chatbot" : "leads";
      const released = Number(entry.details?.releasedLeads ?? 0);
      return `Turned ${service} ${turned} for ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}${
        released ? ` (${released} held leads released)` : ""
      }`;
    }
    case "client.team_phone_changed": {
      const to = Object.values(entry.changes ?? {})[0]?.to;
      const who = String(entry.details?.member ?? entry.targetEmail ?? "a team member");
      const hotel = String(entry.details?.hotelName ?? entry.targetId ?? "a client");
      const lists = Number(entry.details?.alertListsAdded ?? 0);
      const what = entry.changes && Object.keys(entry.changes).length
        ? to ? `Set ${who}'s WhatsApp number to ${String(to)}` : `Removed ${who}'s WhatsApp number`
        : `Added ${who}'s number to the lead alerts`;
      return `${what} at ${hotel}${lists ? ` (on ${lists} alert lists)` : ""}`;
    }
    case "client.team_member_added": {
      const hotel = String(entry.details?.hotelName ?? entry.targetId ?? "a client");
      const name = entry.details?.name ? `${String(entry.details.name)} (${target})` : target;
      const bulk = Number(entry.details?.bulk ?? 0);
      const emailed = entry.details?.welcomeEmail === "queued" ? ", sign-in email sent" : "";
      return `Added ${name} to the team of ${hotel}${bulk ? ` (bulk add of ${bulk})` : ""}${emailed}`;
    }
    case "client.team_member_updated":
      return `Changed ${target} on the team of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}`;
    case "client.team_member_removed":
      return `Removed ${target} from the team of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}`;
    case "client.viewer_added":
      return `Made the view-only login ${target} for ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}`;
    case "client.viewer_password_reset":
      return entry.details?.typedPassword
        ? `Set a new password (typed) for the view-only login ${target}`
        : `Made a new password for the view-only login ${target}`;
    case "client.viewer_access_changed":
      return `Changed what the view-only login ${target} can see (properties: ${String(entry.details?.properties ?? "all")}; areas: ${String(entry.details?.areas ?? "all")})`;
    case "client.viewer_enabled":
      return `Switched on the view-only login ${target}`;
    case "client.viewer_disabled":
      return `Switched off the view-only login ${target}`;
    case "client.viewer_removed":
      return `Removed the view-only login ${target} of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}`;
    case "client.team_welcome_sent":
      return `${entry.details?.resend ? "Resent" : "Sent"} the dashboard sign-in email to ${target}`;
    case "client.owner_phone_filled":
      return `Gave the account holder of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")} the hotel phone ${String(
        Object.values(entry.changes ?? {})[0]?.to ?? "",
      )}${entry.details?.script ? " (backfill script)" : ""}`;
    case "client.notifications_changed": {
      const property = entry.details?.property ?? entry.details?.hid;
      return `Changed the lead alerts of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}${
        property ? ` (${String(property)})` : ""
      }`;
    }
    case "client.deleted":
      return `Deleted client ${String(entry.details?.hotelName ?? entry.targetId ?? "")} (${Number(entry.details?.records ?? 0).toLocaleString("en-IN")} records archived)${
        entry.details?.reason ? `: ${String(entry.details.reason)}` : ""
      }`;
    case "client.archive_purged":
      return `Deleted the archive of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")} for good (${Number(
        entry.details?.records ?? 0,
      ).toLocaleString("en-IN")} archived records)`;
    case "client.updated":
      return `Edited client ${String(entry.details?.hotelName ?? entry.targetId ?? "")}`.trim();
    case "meta_page.linked": {
      const to = entry.changes?.link?.to as AssignedProperty | undefined;
      return `Sent the leads of Meta page ${String(entry.details?.pageName ?? entry.details?.pageId ?? "")} to ${
        to ? `${to.ndid} / ${to.hid}` : "a client"
      }`;
    }
    case "client.integration_disconnected":
      return `Disconnected ${String(entry.details?.app ?? "an app")} from property ${String(entry.details?.hid ?? "")}${
        Array.isArray(entry.details?.pages) && entry.details.pages.length ? ` (${entry.details.pages.join(", ")})` : ""
      }`;
    case "client.exotel_keys_saved":
      return `Saved Exotel keys (number ${String(entry.details?.virtualNumber ?? "")}) for property ${String(entry.details?.hid ?? "")}`;
    case "client.campaign_sender_changed": {
      const to = (entry.changes?.fromEmail as { to?: unknown } | undefined)?.to;
      return to
        ? `Campaign emails now come from ${String(to)} (property ${String(entry.details?.hid ?? "")})`
        : `Changed the campaign sender name for property ${String(entry.details?.hid ?? "")}`;
    }
    case "client.meta_sign_in_link":
      return `Made a Sign in with Meta link for property ${String(entry.details?.hid ?? "")}`;
    case "client.business_category_changed":
      return `Set the business category to ${String(entry.details?.category ?? "none")}`;
    case "business_category.created":
      return `Added the business category ${String(entry.details?.name ?? "")}`;
    case "business_category.updated":
      return `Changed the business category ${String(entry.details?.name ?? entry.targetId ?? "")}`;
    case "meta_page.unlinked":
      return `Unlinked Meta page ${String(entry.details?.pageName ?? entry.details?.pageId ?? "")}: its leads reach no client`;
    case "meta_pages.synced": {
      const added = Array.isArray(entry.details?.added)
        ? entry.details.added.length
        : 0;
      return `Synced Meta pages (${Number(entry.details?.returned ?? 0)} from Meta, ${added} new)`;
    }
    case "google_ads.account_linked": {
      const to = entry.changes?.link?.to as AssignedProperty | undefined;
      return `Linked Google Ads account ${String(entry.details?.accountName ?? entry.details?.customerId ?? "")} to ${
        to ? `${to.ndid} / ${to.hid}` : "a client"
      }`;
    }
    case "google_ads.account_unlinked":
      return `Unlinked Google Ads account ${String(entry.details?.accountName ?? entry.details?.customerId ?? "")}`;
    case "google_ads.connect_started":
      return "Started connecting Eazotel's Google login for Google Ads";
    case "google_ads.accounts_checked":
      return `Checked a Google sign-in's Google Ads accounts (${Number(entry.details?.accounts ?? 0)} found)`;
    case "google_ads.disconnected":
      return "Disconnected a Google Ads sign-in";
    case "google_ads.legacy_imported":
      return `Imported ${String(entry.details?.googleEmail ?? "a saved Google login")} as Eazotel's Google Ads sign-in`;
    case "google_ads.legacy_turned_off":
      return "Switched off an old Google Ads sign-in in a hotel";
    case "google_ads.sync_requested":
      return `Asked for a Google Ads sync of ${String(entry.details?.customerId ?? "an account")}`;
    case "google_ads.status_changed":
      return `${entry.details?.status === "PAUSED" ? "Paused" : "Switched on"} Google Ads ${String(entry.details?.level ?? "item")} ${String(
        (entry.details?.ids as string[] | undefined)?.join(", ") ?? "",
      )}`;
    case "google_ads.budget_changed":
      return `Changed a Google Ads daily budget to ${String(entry.details?.dailyBudget ?? "")}`;
    case "google_ads.campaign_created":
      return `Created Google Ads campaign ${String(entry.details?.name ?? "")} (paused)`;
    case "google_ads.lead_webhook_connected":
      return entry.details?.connected
        ? "Connected a Google lead form to the dashboard"
        : "Tried to connect a Google lead form (to be added by hand)";
    case "google_ads.old_copy_removed":
      return `Removed an old copy of Google Ads account ${String(entry.details?.customerId ?? "")} from a hotel`;
    case "login.denied":
      return `Sign-in refused: ${DENIED_REASONS[String(entry.details?.reason)] ?? "not allowed"}`;
    case "credits.granted":
    case "credits.deducted": {
      const hotel = String(entry.details?.hotelName ?? entry.targetId ?? "a client");
      const amount = Number(entry.details?.amount ?? 0).toLocaleString("en-IN");
      const why = entry.details?.reason ? ` (${String(entry.details.reason)})` : "";
      return entry.action === "credits.granted"
        ? `Added ${amount} AI credits to ${hotel}${why}`
        : `Removed ${amount} AI credits from ${hotel}${why}`;
    }
    case "whatsapp.wallet_added":
    case "whatsapp.wallet_removed": {
      const hotel = String(entry.details?.hotelName ?? entry.targetId ?? "a client");
      const amount = `₹${Number(entry.details?.amount ?? 0).toLocaleString("en-IN")}`;
      const number = entry.details?.phone ? ` (${String(entry.details.phone)})` : "";
      const why = entry.details?.reason ? `: ${String(entry.details.reason)}` : "";
      const where = entry.details?.via === "dashboard" ? " from the dashboard" : "";
      return entry.action === "whatsapp.wallet_added"
        ? `Added ${amount} WhatsApp balance to ${hotel}${number}${where}${why}`
        : `Took ${amount} WhatsApp balance from ${hotel}${number}${where}${why}`;
    }
    case "whatsapp.prices_changed": {
      const changed = Object.entries((entry.changes ?? {}) as Record<string, { from?: unknown; to?: unknown }>)
        .map(([key, v]) => `${key.replace("client.", "").replace("meta.", "Meta ")} ₹${String(v?.from)} → ₹${String(v?.to)}`)
        .join(", ");
      return `Changed WhatsApp prices${changed ? `: ${changed}` : ""}${entry.details?.note ? ` (${String(entry.details.note)})` : ""}`;
    }
    case "credits.bulk_granted": {
      const granted = Array.isArray(entry.details?.granted) ? entry.details.granted.length : 0;
      return `Gave ${Number(entry.details?.amount ?? 0).toLocaleString("en-IN")} AI credits to ${granted} clients${
        entry.details?.reason ? ` (${String(entry.details.reason)})` : ""
      }`;
    }
    case "credits.wallet_suspended":
    case "credits.wallet_resumed":
      return `${entry.action === "credits.wallet_suspended" ? "Suspended" : "Resumed"} AI for ${String(
        entry.details?.hotelName ?? entry.targetId ?? "a client",
      )}${entry.details?.reason ? ` (${String(entry.details.reason)})` : ""}`;
    case "credits.pricing_changed":
      return entry.details?.created
        ? `Priced AI model ${String(entry.details.created)}`
        : `Changed the AI price of ${String(entry.details?.pricing ?? "a model")}`;
    case "credits.package_changed":
      return entry.details?.created
        ? `Added AI credit package ${String(entry.details?.name ?? "")}`.trim()
        : `Changed AI credit package ${String(entry.details?.name ?? "")}`.trim();
    case "credits.settings_changed":
      return "Changed AI credit settings";
    case "credits.openai_topup_added":
      return `Recorded an OpenAI top-up of $${Number(entry.details?.amountUsd ?? 0).toFixed(2)}`;
    case "credits.openai_topup_edited":
      return "Corrected an OpenAI top-up";
    case "credits.payment_link_created": {
      const total = Number(entry.details?.totalPaise ?? 0) / 100;
      return `Made an AI wallet payment link for ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}: ${String(
        entry.details?.packageName ?? "",
      )}, ₹${total.toLocaleString("en-IN")} with GST`;
    }
    case "credits.payment_link_sent": {
      const sent = Array.isArray(entry.details?.sent) ? (entry.details.sent as string[]) : [];
      const how = entry.details?.channel === "whatsapp" ? "WhatsApp" : "email";
      return `Sent an AI wallet payment link by ${how}${sent.length ? ` to ${sent.join(", ")}` : " (not delivered)"}`;
    }
    case "credits.payment_link_cancelled":
      return `Cancelled an AI wallet payment link for ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}`;
    case "trade_directory.partner_added":
      return `Added a Trade Directory contact (${String(entry.details?.result ?? "inserted")})`;
    case "trade_directory.partner_edited":
      return `Edited Trade Directory contact ${String(entry.details?.company ?? "")}`.trim();
    case "trade_directory.partner_status_changed":
      return `Set Trade Directory contact ${String(entry.details?.company ?? "")} to ${String(entry.changes?.status?.to ?? "")}`;
    case "trade_directory.partner_deleted":
      return entry.details?.count !== undefined
        ? `Deleted ${Number(entry.details.count).toLocaleString("en-IN")} Trade Directory contacts`
        : `Deleted Trade Directory contact ${String(entry.details?.company ?? "")}`.trim();
    case "trade_directory.partner_merged":
      return `Merged Trade Directory contact ${String(entry.details?.merged ?? "")} into ${String(entry.details?.into ?? "")}`;
    case "trade_directory.partners_bulk_changed":
      return `${BULK_TEXT[String(entry.details?.action ?? "")] ?? "Changed"} ${Number(entry.details?.count ?? 0).toLocaleString("en-IN")} Trade Directory contacts`;
    case "trade_directory.partners_exported":
      return `Exported ${Number(entry.details?.count ?? 0).toLocaleString("en-IN")} Trade Directory contacts`;
    case "trade_directory.category_added":
      return `Added the Trade Directory category ${String(entry.details?.label ?? entry.targetId ?? "")}`;
    case "trade_directory.category_edited":
      return `Edited the Trade Directory category ${String(entry.details?.label ?? entry.targetId ?? "")}`;
    case "trade_directory.import_started":
      return `Started a Trade Directory ${String(entry.details?.kind ?? "")} import ${String(entry.details?.fileName ?? entry.details?.url ?? "")}`.trim();
    case "trade_directory.access_decided":
      return `Trade Directory access for ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}: ${String(entry.changes?.access?.to ?? "")}`;
    case "trade_directory.access_categories_changed": {
      const to = entry.changes?.categories?.to;
      return `Trade Directory categories for ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}: ${Array.isArray(to) ? to.join(", ") : "every category"}`;
    }
    case "trade_directory.outreach_cancelled":
      return `Stopped a Trade Directory campaign of ${String(entry.targetId ?? "a client")}`;
    case "client.booking_engine_changed":
      return `Changed the booking engine settings of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}${entry.details?.property ? ` (${String(entry.details.property)})` : ""}`;
    case "client.grm_request_changed":
      return `Marked a guest request ${String(entry.details?.status ?? "")} for ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}${entry.details?.room ? ` (room ${String(entry.details.room)})` : ""}`;
    case "client.products_changed": {
      const added = (entry.details?.added as string[] | undefined) ?? [];
      const removed = (entry.details?.removed as string[] | undefined) ?? [];
      const parts = [added.length ? `ticked ${added.join(", ")}` : "", removed.length ? `unticked ${removed.join(", ")}` : ""].filter(Boolean);
      return `Products record of ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}: ${parts.join("; ") || "note changed"}`;
    }
    case "booking_engine.listing_changed": {
      const to = String(entry.changes?.mode?.to ?? "");
      const what = to === "show" ? "always shown" : to === "hide" ? "always hidden" : "back to the default";
      return `${String(entry.details?.hotelName ?? entry.targetId ?? "A property")} in the booking engine hotel search: ${what}`;
    }
    case "app_asset.added":
      return `Added the app asset ${assetName(entry)}`;
    case "app_asset.file_replaced":
      return `Replaced the file of the app asset ${assetName(entry)}`;
    case "app_asset.updated":
      return `Edited the app asset ${assetName(entry)}`;
    case "app_asset.deleted":
      return `Deleted the app asset ${assetName(entry)}`;
    case "billing.payment_provider_changed":
      return `Hotels now pay by ${entry.details?.to === "zoho" ? "Zoho Books invoice" : "Razorpay"}`;
    case "zoho.connect_started":
      return "Started connecting Zoho Books";
    case "zoho.disconnected":
      return "Disconnected Zoho Books";
    case "zoho.tax_changed":
      return `Zoho invoice GST: ${formatValue(entry.details?.from)} → ${formatValue(entry.details?.to)}`;
    case "zoho.customer_linked":
      return `Linked Zoho customer ${String(entry.details?.zohoCustomer ?? "")} to ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}${entry.details?.created ? " (made in Zoho)" : ""}`;
    case "zoho.customer_unlinked":
      return `Unlinked Zoho customer ${String(entry.details?.zohoCustomer ?? "")} from ${String(entry.details?.hotelName ?? entry.targetId ?? "a client")}`;
    case "zoho.invoice_created":
      return `Made Zoho invoice ${String(entry.details?.invoice ?? "")} for ${zohoMoney(entry.details?.totalPaise)}`;
    case "zoho.invoice_applied":
      return `Applied Zoho invoice ${String(entry.details?.invoice ?? "")} to a plan (${String(entry.details?.months ?? "?")} months)`;
    case "zoho.invoice_ignored":
      return `Set Zoho invoice ${String(entry.details?.invoice ?? "")} aside: not a plan`;
    case "zoho.invoice_reminded":
      return `Sent Zoho's payment reminder for ${String(entry.details?.invoice ?? "")} to ${formatValue(entry.details?.to)}`;
    case "zoho.invoice_marked_sent":
      return `Marked Zoho invoice ${String(entry.details?.invoice ?? "")} as sent`;
    case "zoho.invoice_voided":
      return `Voided Zoho invoice ${String(entry.details?.invoice ?? "")} (${zohoMoney(entry.details?.totalPaise)}): ${String(entry.details?.reason ?? "")}`;
    case "zoho.invoice_written_off":
      return `Wrote off ${zohoMoney(entry.details?.amountPaise)} on Zoho invoice ${String(entry.details?.invoice ?? "")}: ${String(entry.details?.reason ?? "")}`;
    case "zoho.payment_recorded":
      return `Recorded ${zohoMoney(entry.details?.amountPaise)} received for Zoho invoice ${String(entry.details?.invoice ?? "")}${entry.details?.reference ? ` (ref ${String(entry.details.reference)})` : ""}`;
    case "zoho.books_refreshed":
      return entry.details?.kind === "full" ? "Read all of Zoho Books again" : "Refreshed Zoho Books";
    case "zoho.credit_note_created":
      return `Made Zoho credit note ${String(entry.details?.creditNote ?? "")} for ${zohoMoney(entry.details?.totalPaise)}`;
    case "zoho.credit_note_applied":
      return `Used ${zohoMoney(entry.details?.amountPaise)} of credit note ${String(entry.details?.creditNote ?? "")} on invoice ${String(entry.details?.invoice ?? "")}`;
    case "zoho.credit_note_refunded":
      return `Refunded ${zohoMoney(entry.details?.amountPaise)} from credit note ${String(entry.details?.creditNote ?? "")}${entry.details?.reference ? ` (ref ${String(entry.details.reference)})` : ""}`;
    case "zoho.credit_note_voided":
      return `Voided credit note ${String(entry.details?.creditNote ?? "")} (${zohoMoney(entry.details?.totalPaise)}): ${String(entry.details?.reason ?? "")}`;
    case "zoho.recurring_stopped":
      return `Stopped recurring invoice "${String(entry.details?.recurring ?? "")}": ${String(entry.details?.reason ?? "")}`;
    case "zoho.recurring_resumed":
      return `Resumed recurring invoice "${String(entry.details?.recurring ?? "")}"`;
    case "zoho.expense_added":
      return `Added a ${zohoMoney(entry.details?.amountPaise)} expense (${String(entry.details?.category ?? "")}) in Zoho`;
    case "zoho.expense_deleted":
      return `Deleted a ${zohoMoney(entry.details?.amountPaise)} expense (${String(entry.details?.category ?? "")}) in Zoho: ${String(entry.details?.reason ?? "")}`;
    case "email_checks.settings_changed": {
      const switched = entry.changes?.enabled?.to;
      return switched === true
        ? "Turned the paid mailbox check on"
        : switched === false
          ? "Turned the paid mailbox check off"
          : "Changed the mailbox check daily limits";
    }
  }
}

function zohoMoney(paise: unknown): string {
  return typeof paise === "number"
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100)
    : "an amount";
}

function assetName(entry: AuditEntry): string {
  return String(entry.details?.name ?? entry.targetId ?? "");
}

/** Each changed field as "Role: Admin → Super admin". */
export function describeChanges(entry: AuditEntry): string[] {
  return Object.entries(entry.changes ?? {}).map(
    ([field, { from, to }]) =>
      `${fieldLabel(field)}: ${formatValue(from)} → ${formatValue(to)}`,
  );
}
