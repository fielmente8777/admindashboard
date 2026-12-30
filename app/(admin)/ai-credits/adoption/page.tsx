import type { Metadata } from "next";

import { AiAdoptionPage } from "@/components/ai-credits/ai-adoption-page";

export const metadata: Metadata = { title: "AI adoption" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <AiAdoptionPage />;
}
