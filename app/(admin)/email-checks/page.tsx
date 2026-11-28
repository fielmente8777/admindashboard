import type { Metadata } from "next";

import { EmailChecksPage } from "@/components/email-checks/email-checks-page";

export const metadata: Metadata = { title: "Email checks" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <EmailChecksPage />;
}
