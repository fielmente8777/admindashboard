import type { Metadata } from "next";

import { WhatsappPricesPage } from "@/components/clients/whatsapp-prices-page";

export const metadata: Metadata = { title: "WhatsApp prices" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <WhatsappPricesPage />;
}
