"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Building2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";

import { Highlight, SearchBox } from "@/components/ui/search-box";
import { clientStatesApi } from "@/lib/api/client-states-api";
import type { ClientSummary } from "@/lib/api/clients-api";

import { ClientStateBadge } from "./client-state-boxes";

const SUGGESTIONS = 6;

/**
 * The console's search box for hotels: the list below follows the typing, and a dropdown
 * suggests matching hotels (name, domain or email, and subscription state). ↑ ↓ and Enter,
 * or a click, open one. Words may come in any order ("antilla villa").
 *   onSearch(term)  the list's search, called while typing
 *   onPick(ndid)    what a picked hotel does; opens its client page when left out
 */
export function ClientSearchBox({
  kind = "clients",
  onSearch,
  onPick,
  placeholder = "Search hotels: name, domain, email or ndid",
  className,
}: {
  kind?: "clients" | "test";
  onSearch: (term: string) => void;
  onPick?: (ndid: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const search = useCallback(
    (next: string) => {
      setTerm(next);
      onSearch(next);
    },
    [onSearch],
  );

  const suggestions = useQuery({
    queryKey: ["clients", "suggest", kind, term],
    queryFn: () => clientStatesApi.list({ search: term, limit: SUGGESTIONS, kind }),
    enabled: term.length > 0,
    staleTime: 30_000,
    // keep the last matches on screen while the next ones load, so the list does not flicker
    placeholderData: keepPreviousData,
  });
  const states = suggestions.data?.states ?? {};

  return (
    <SearchBox<ClientSummary>
      onSearch={search}
      placeholder={placeholder}
      label="Search clients"
      className={cn("mb-4 max-w-xl", className)}
      suggestions={{
        items: term ? (suggestions.data?.items ?? []) : [],
        loading: suggestions.isFetching,
        ready: suggestions.isSuccess && !suggestions.isPlaceholderData,
        keyOf: (client) => client.ndid,
        onPick: (client) =>
          onPick ? onPick(client.ndid) : router.push(`/clients/${encodeURIComponent(client.ndid)}`),
        emptyText: "No hotel matches",
        footer: "↑ ↓ to choose · Enter to open · the list below already shows every match",
        render: (client, words) => (
          <span className="flex items-center gap-3">
            <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-muted-foreground">
                <Highlight text={client.hotelName ?? "Unnamed hotel"} words={words} />
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                <Highlight
                  text={[client.domain, client.hotelEmail].filter(Boolean).join(" · ") || client.ndid}
                  words={words}
                />
              </span>
            </span>
            <ClientStateBadge state={states[client.ndid]} className="shrink-0" />
          </span>
        ),
      }}
    />
  );
}
