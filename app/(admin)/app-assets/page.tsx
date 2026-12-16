import type { Metadata } from "next";

import { AppAssetsPage } from "@/components/app-assets/app-assets-page";

export const metadata: Metadata = { title: "App assets" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <AppAssetsPage />;
}
