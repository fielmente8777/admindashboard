import type { Metadata } from "next";
import { Suspense } from "react";

import { ZohoRecurringPage } from "@/components/billing/zoho/zoho-pages";

export const metadata: Metadata = { title: "Zoho Books recurring invoices" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  // useSearchParams (Zoho's ?zoho=connected, ?status=) needs a Suspense boundary
  return (
    <Suspense>
      <ZohoRecurringPage />
    </Suspense>
  );
}
