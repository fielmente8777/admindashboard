import type { Metadata } from "next";

import { ProductsPage } from "@/components/records/products-page";

export const metadata: Metadata = { title: "Products" };

// Shown only after the browser confirms the session, like every page behind AuthGuard.
export const instant = false;

export default function Page() {
  return <ProductsPage />;
}
