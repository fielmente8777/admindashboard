import type { Metadata } from "next";

import { EngineListingPage } from "@/components/records/engine-listing-page";

export const metadata: Metadata = { title: "Hotel search" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <EngineListingPage />;
}
