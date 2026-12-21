import type { Metadata } from "next";

import { AnalyticsReportPage } from "@/components/google-ads/analytics-report-page";

export const metadata: Metadata = { title: "Google Analytics report" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <AnalyticsReportPage />;
}
