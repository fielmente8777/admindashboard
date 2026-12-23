import type { Metadata } from "next";

import { WhatsappBalancesPage } from "@/components/clients/whatsapp-balances-page";

export const metadata: Metadata = { title: "WhatsApp balance" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <WhatsappBalancesPage />;
}
