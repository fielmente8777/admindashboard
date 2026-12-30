import type { Metadata } from "next";

import { AiPaymentLinksPage } from "@/components/ai-credits/ai-payment-links-page";

export const metadata: Metadata = { title: "AI payment links" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <AiPaymentLinksPage />;
}
