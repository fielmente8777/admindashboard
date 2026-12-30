import type { Metadata } from "next";

import { AiProfitPage } from "@/components/ai-credits/ai-profit-page";

export const metadata: Metadata = { title: "AI profit" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <AiProfitPage />;
}
