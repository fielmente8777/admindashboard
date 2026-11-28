import type { Metadata } from "next";

import { ArchivePage } from "@/components/archive/archive-page";

export const metadata: Metadata = { title: "Archive" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <ArchivePage />;
}
