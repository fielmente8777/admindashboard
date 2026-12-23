import type { AdminRole } from "@/lib/api/auth-api";
import type { AdvancedPermission } from "@/lib/api/team-api";

export interface RoleInfo {
  label: string;
  description: string;
  /** Every permission, so there is nothing to tick. */
  allPermissions: boolean;
  /** Sees every client, so no properties are picked. */
  allClients: boolean;
  /** Ticked for them when this role is picked; still editable. */
  preset: AdvancedPermission[];
}

/**
 * Same list and order as gian-new's ADMIN_ROLES / ADMIN_ROLE_INFO. The tech role is only shown
 * to the tech team: gian-new hides tech members from everyone else.
 */
export const ADMIN_ROLES: AdminRole[] = [
  "tech",
  "super_admin",
  "accounts",
  "manager",
  "account_manager",
  "admin",
];

export const ROLE_INFO: Record<AdminRole, RoleInfo> = {
  tech: {
    label: "Tech team",
    description: "Every permission and every client.",
    allPermissions: true,
    allClients: true,
    preset: [],
  },
  super_admin: {
    label: "Super admin",
    description: "Everything, including the team and the activity log.",
    allPermissions: true,
    allClients: true,
    preset: [],
  },
  accounts: {
    label: "Accounts",
    description:
      "Money: billing, Zoho Books, payments and webhooks, subscriptions and credits. Every client.",
    allPermissions: false,
    allClients: true,
    preset: [
      "billing.view",
      "billing.manage",
      "subscriptions.manage",
      "credits.manage",
      "credits.pricing",
      "whatsapp.wallet",
    ],
  },
  manager: {
    label: "Manager",
    description:
      "Runs every client: their team, apps, pages, ads and subscriptions. Sees billing.",
    allPermissions: false,
    allClients: true,
    preset: [
      "clients.open_account",
      "clients.team",
      "clients.integrations",
      "clients.trash",
      "subscriptions.manage",
      "credits.manage",
      "whatsapp.wallet",
      "billing.view",
      "meta_pages.manage",
      "google_ads.manage",
    ],
  },
  account_manager: {
    label: "Account manager",
    description:
      "Looks after their own clients only (the properties given to them).",
    allPermissions: false,
    allClients: false,
    preset: ["clients.open_account", "clients.team", "clients.integrations"],
  },
  admin: {
    label: "Admin",
    description:
      "Base access, plus what is ticked, on the properties given to them.",
    allPermissions: false,
    allClients: false,
    preset: [],
  },
};

export function roleLabel(role: string | null | undefined): string {
  return (role && ROLE_INFO[role as AdminRole]?.label) || "Admin";
}

/** Tech and super admins: every permission, protected access. */
export function isTopRole(role: string | null | undefined): boolean {
  return Boolean(role && ROLE_INFO[role as AdminRole]?.allPermissions);
}
