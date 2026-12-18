import type { Metadata } from "next";

import { AiUsagePage } from "@/components/ai-credits/ai-usage-page";

export const metadata: Metadata = { title: "AI usage" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <AiUsagePage />;
}
