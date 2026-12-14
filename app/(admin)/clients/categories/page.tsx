import type { Metadata } from "next";

import { BusinessCategoriesPage } from "@/components/clients/business-categories-page";

export const metadata: Metadata = { title: "Business categories" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <BusinessCategoriesPage />;
}
