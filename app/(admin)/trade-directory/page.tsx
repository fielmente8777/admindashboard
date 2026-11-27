import type { Metadata } from "next";

import { TradeDirectoryPage } from "@/components/trade-directory/trade-directory-page";

export const metadata: Metadata = { title: "Trade Directory" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <TradeDirectoryPage />;
}
