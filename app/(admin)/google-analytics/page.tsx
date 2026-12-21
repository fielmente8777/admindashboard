import type { Metadata } from "next";

import { AnalyticsConnections } from "@/components/google-ads/analytics-connections";
import { PageHeader } from "@/components/layout/page-states";

export const metadata: Metadata = { title: "Google Analytics" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return (
    <>
      <PageHeader
        title="Google Analytics"
        description="Every hotel website connected to Google Analytics. Open one to see its visitors, pages, sources and enquiries."
      />
      <AnalyticsConnections />
    </>
  );
}
