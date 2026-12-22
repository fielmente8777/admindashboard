import type { Metadata } from "next";
import { Suspense } from "react";

import { ZohoOverviewPage } from "@/components/billing/zoho/zoho-pages";

export const metadata: Metadata = { title: "Zoho Books" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  // useSearchParams (Zoho's ?zoho=connected) needs a Suspense boundary
  return (
    <Suspense>
      <ZohoOverviewPage />
    </Suspense>
  );
}
