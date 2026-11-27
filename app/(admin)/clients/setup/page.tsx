import type { Metadata } from "next";

import { SetupPage } from "@/components/clients/setup-page";

export const metadata: Metadata = { title: "Reports & alerts setup" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <SetupPage />;
}
