"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { BarChart3, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ClientStateBadge, ClientStateBoxes } from "@/components/clients/client-state-boxes";
import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { SearchBox } from "@/components/ui/search-box";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ClientState } from "@/lib/api/client-states-api";
import { googleAdsApi } from "@/lib/api/google-ads-api";

/**
 * Every hotel property connected to Google Analytics: which Analytics property and through
 * which Google login, with the client's subscription state. Each opens
 * its report. Read only: a hotel connects or changes its own Analytics on its dashboard.
 */
export function AnalyticsConnections() {
  const [search, setSearch] = useState("");
  const [state, setState] = useState<ClientState | undefined>();
  const list = useQuery({
    queryKey: ["google-ads", "analytics", search, state],
    queryFn: () => googleAdsApi.analytics({ search: search || undefined, state }),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.items ?? [];

  return (
    <div>
      <ClientStateBoxes
        value={state}
        onChange={setState}
        counts={list.isPlaceholderData ? null : list.data?.stateCounts}
        allHint="properties with Analytics"
      />
      <div className="rounded-xl border bg-card shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <p className="flex items-center gap-2 text-sm font-medium">
            <BarChart3 className="size-4 text-muted-foreground" aria-hidden />
            Google Analytics connections
            {list.data && <span className="font-normal text-muted-foreground">{rows.length} shown</span>}
          </p>
          <SearchBox
            onSearch={setSearch}
            loading={list.isFetching}
            placeholder="Hotel, property id, Google email or ndid"
            label="Search Google Analytics connections"
            className="max-w-xs"
          />
        </div>
        {list.isPending ? (
          <div className="p-4">
            <TableLoading />
          </div>
        ) : list.error ? (
          <div className="p-4">
            <LoadFailed error={list.error} onRetry={() => void list.refetch()} />
          </div>
        ) : rows.length === 0 ? (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {search || state ? "No connection matches." : "No hotel has connected Google Analytics yet."}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Hotel</TableHead>
                <TableHead>Subscription</TableHead>
                <TableHead>Analytics property</TableHead>
                <TableHead>Google login</TableHead>
                <TableHead>
                  <span className="sr-only">Report</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.ndid ?? "-"}|${r.hid}`}>
                  <TableCell>
                    {r.ndid ? (
                      <Link href={`/clients/${encodeURIComponent(r.ndid)}`} className="font-medium text-brand-navy hover:underline">
                        {r.hotelName ?? "Unnamed hotel"}
                      </Link>
                    ) : (
                      <span className="font-medium">No client found</span>
                    )}
                    <div className="text-xs text-muted-foreground">
                      {[r.propertyName, `hid ${r.hid}`].filter(Boolean).join(" · ")}
                    </div>
                  </TableCell>
                  <TableCell>
                    <ClientStateBadge state={r.clientState} />
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.propertyId ?? "—"}</TableCell>
                  <TableCell className="text-sm">{r.googleEmail ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {r.ndid && r.propertyId && (
                      <Link
                        href={`/google-analytics/${encodeURIComponent(r.ndid)}/${encodeURIComponent(r.hid)}`}
                        className="inline-flex items-center gap-1 text-sm font-medium whitespace-nowrap text-brand-navy hover:underline"
                      >
                        See analytics <ChevronRight className="size-4" aria-hidden />
                      </Link>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
