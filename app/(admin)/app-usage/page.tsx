import type { Metadata } from "next";

import { AppUsagePage } from "@/components/app-usage/app-usage-page";

export const metadata: Metadata = { title: "App usage" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <AppUsagePage />;
}
