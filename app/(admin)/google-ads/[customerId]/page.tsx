import type { Metadata } from "next";

import { AccountPage } from "@/components/google-ads/account-page";

export const metadata: Metadata = { title: "Google Ads account" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <AccountPage />;
}
