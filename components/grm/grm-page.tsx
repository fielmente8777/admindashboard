"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { useCan } from "@/components/billing/billing-nav";
import { ClientStateBadge, useClientStateFilter } from "@/components/clients/client-state-boxes";
import { LoadFailed, NoAccess, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { grmApi } from "@/lib/api/grm-api";

/** Every property using GRM (guest requests from the room QR site), open requests first. */
export function GrmPage() {
  const can = useCan("clients.view");
  return can ? <Overview /> : <NoAccess />;
}

function Overview() {
  const summary = useQuery({ queryKey: ["grm", "summary"], queryFn: () => grmApi.summary(), refetchInterval: 60_000 });
  const states = useClientStateFilter();
  const all = summary.data ?? [];
  const rows = all.filter((r) => states.keep(r.ndid));
  const open = all.reduce((n, r) => n + r.pending + r.inProgress, 0);

  return (
    <>
      <PageHeader
        title="Guest requests (GRM)"
        description={
          summary.data
            ? `${all.length} ${all.length === 1 ? "property uses" : "properties use"} GRM · ${open} open ${open === 1 ? "request" : "requests"}. Open a hotel to see and handle its requests.`
            : "Requests and emergency alerts guests send from the QR code in their room."
        }
      />
      {states.boxes(summary.data ? all.map((r) => r.ndid) : null, { allHint: "clients using GRM" })}
      {summary.isPending && <TableLoading />}
      {summary.error && <LoadFailed error={summary.error} onRetry={() => void summary.refetch()} />}
      {summary.data && rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {states.state ? "No GRM client is in this state." : "No guest has sent a request yet."}
        </p>
      )}
      {rows.length > 0 && (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Hotel</TableHead>
                <TableHead className="text-right">Open</TableHead>
                <TableHead className="text-right">Done</TableHead>
                <TableHead className="text-right">All</TableHead>
                <TableHead>Last request</TableHead>
                <TableHead className="text-right">Emergency alerts</TableHead>
                <TableHead>Last alert</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.ndid}|${r.hid}`}>
                  <TableCell>
                    <Link href={`/clients/${encodeURIComponent(r.ndid)}?tab=grm&hid=${encodeURIComponent(r.hid)}`} className="font-medium hover:underline">
                      {r.hotelName ?? "Unknown client"}
                    </Link>
                    <ClientStateBadge state={states.stateOf(r.ndid)} className="ml-2" />
                    <p className="text-xs text-muted-foreground">{r.property ?? r.hid}</p>
                  </TableCell>
                  <TableCell className="text-right">
                    {r.pending + r.inProgress > 0 ? (
                      <Badge variant="destructive">
                        {r.pending} pending{r.inProgress ? ` · ${r.inProgress} in progress` : ""}
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">0</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{r.completed}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.requests}</TableCell>
                  <TableCell className="text-sm">{r.lastRequestAt ? formatDateTime(r.lastRequestAt) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.emergencies}</TableCell>
                  <TableCell className="text-sm">{r.lastEmergencyAt ? formatDateTime(r.lastEmergencyAt) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
