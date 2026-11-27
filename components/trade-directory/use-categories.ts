"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import { tradeDirectoryApi, type Category } from "@/lib/api/trade-directory-api";

/**
 * The Trade Directory categories from the server (built-ins, ones staff added, ones the import
 * AI created), with a label lookup. Cached for a minute and shared by every screen.
 */
export function useCategories() {
  const query = useQuery({
    queryKey: ["trade-directory", "categories"],
    queryFn: () => tradeDirectoryApi.categories(),
    staleTime: 60_000,
  });
  const list: Category[] = useMemo(() => query.data ?? [], [query.data]);
  const label = useCallback(
    (key: string) => list.find((c) => c.key === key)?.label ?? key.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()),
    [list],
  );
  const color = useCallback((key: string) => list.find((c) => c.key === key)?.color ?? "#64748b", [list]);
  return { categories: list, label, color, loading: query.isLoading, refetch: query.refetch };
}
