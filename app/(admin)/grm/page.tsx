import type { Metadata } from "next";

import { GrmPage } from "@/components/grm/grm-page";

export const metadata: Metadata = { title: "Guest requests" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <GrmPage />;
}
