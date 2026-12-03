import type { Metadata } from "next";

import { GoogleAdsPage } from "@/components/google-ads/google-ads-page";

export const metadata: Metadata = { title: "Google Ads" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <GoogleAdsPage />;
}
