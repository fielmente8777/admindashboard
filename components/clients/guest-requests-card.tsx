"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, MapPin } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ClientProperty } from "@/lib/api/clients-api";
import { grmApi, REQUEST_STATUSES, type GuestRequest, type RequestStatus } from "@/lib/api/grm-api";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";

const TONE: Record<RequestStatus, "destructive" | "secondary" | "default" | "outline"> = {
  Pending: "destructive",
  "In Progress": "default",
  Completed: "secondary",
  Cancelled: "outline",
};

/** the link a room's QR code opens */
export function grmSiteLink(ndid: string, hid: string): string {
  return `${env.grmSiteUrl}/home/?id=${encodeURIComponent(ndid)}&hid=${encodeURIComponent(hid)}`;
}

/**
 * A client's GRM: the requests and emergency alerts guests sent from their room's QR code,
 * the same lists the hotel sees. Staff with edit access can move a request on for the hotel.
 */
export function GuestRequestsCard({ ndid, hotelName, properties }: { ndid: string; hotelName: string | null; properties: ClientProperty[] }) {
  const canEdit = useAuthStore((state) => state.user?.permissions.includes("clients.edit")) ?? false;
  const fromLink = useSearchParams().get("hid");
  const [chosen, setChosen] = useState<string | null>(fromLink);
  const [status, setStatus] = useState<RequestStatus | null>(null);
  const hid = (properties.find((p) => p.hid === chosen) ?? properties[0])?.hid ?? null;
  const queryClient = useQueryClient();

  const requests = useQuery({
    queryKey: ["clients", "grm", ndid, hid, status],
    queryFn: () => grmApi.requests(ndid, hid!, status ?? undefined),
    enabled: !!hid,
    refetchInterval: 60_000,
  });
  const alerts = useQuery({
    queryKey: ["clients", "grm-alerts", ndid, hid],
    queryFn: () => grmApi.emergencies(ndid, hid!),
    enabled: !!hid,
    refetchInterval: 60_000,
  });
  const change = useMutation({
    mutationFn: ({ request, next }: { request: GuestRequest; next: RequestStatus }) => grmApi.setStatus(ndid, hid!, request.requestId, next),
    onSuccess: (saved) => {
      toast.success(`Room ${saved.roomNumber}: ${saved.status}`);
      void queryClient.invalidateQueries({ queryKey: ["clients", "grm", ndid, hid] });
      void queryClient.invalidateQueries({ queryKey: ["grm", "summary"] });
    },
    onError: (error) => toast.error(error.message),
  });
  const items = properties.map((p) => ({ value: p.hid, label: p.name ?? `${hotelName ?? "Property"} (${p.hid})` }));

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>Guest requests</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {properties.length > 1 && hid && (
              <Select items={items} value={hid} onValueChange={(v) => v && setChosen(v)}>
                <SelectTrigger className="w-64" aria-label="Property">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {items.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {hid && (
              <Button variant="outline" size="sm" onClick={() => window.open(grmSiteLink(ndid, hid), "_blank", "noopener")}>
                <ExternalLink /> Guest site (QR link)
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {properties.length === 0 && <p className="text-sm text-muted-foreground">This client has no properties.</p>}
          {hid && (
            <div role="group" aria-label="Status" className="flex flex-wrap gap-1">
              {[null, ...REQUEST_STATUSES].map((s) => (
                <Button key={s ?? "all"} size="sm" variant={status === s ? "default" : "outline"} aria-pressed={status === s} onClick={() => setStatus(s)}>
                  {s ?? "All"}
                </Button>
              ))}
            </div>
          )}
          {requests.isPending && hid && <Skeleton className="h-40 w-full" />}
          {requests.error && (
            <p className="text-sm text-destructive">
              {requests.error.message}{" "}
              <Button variant="link" size="sm" onClick={() => void requests.refetch()}>
                Try again
              </Button>
            </p>
          )}
          {requests.data && requests.data.length === 0 && (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              {status ? `No ${status.toLowerCase()} requests.` : "No guest has sent a request from this property yet."}
            </p>
          )}
          {requests.data && requests.data.length > 0 && (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Guest</TableHead>
                    <TableHead>Room</TableHead>
                    <TableHead>Asked for</TableHead>
                    <TableHead>Sent</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.data.map((r) => (
                    <TableRow key={r.requestId}>
                      <TableCell>
                        <p className="font-medium">{r.guestName || "Guest"}</p>
                        <p className="text-xs text-muted-foreground">{r.guestPhoneNumber}</p>
                      </TableCell>
                      <TableCell>
                        <p className="tabular-nums">{r.roomNumber || "—"}</p>
                        {r.roomType && <p className="text-xs text-muted-foreground">{r.roomType}</p>}
                      </TableCell>
                      <TableCell className="max-w-80 whitespace-normal text-sm">
                        {r.requestedItems.map((i) => `${i.item} × ${i.quantity}`).join(", ")}
                        {r.specialRequest && <p className="text-muted-foreground">{r.specialRequest}</p>}
                      </TableCell>
                      <TableCell className="text-sm">{formatDateTime(r.createdAt)}</TableCell>
                      <TableCell>
                        {canEdit ? (
                          <Select
                            items={REQUEST_STATUSES.map((s) => ({ value: s, label: s }))}
                            value={r.status}
                            onValueChange={(next) => next && next !== r.status && change.mutate({ request: r, next: next as RequestStatus })}
                          >
                            <SelectTrigger className="w-36" aria-label={`Status of room ${r.roomNumber}'s request`} disabled={change.isPending}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {REQUEST_STATUSES.map((s) => (
                                <SelectItem key={s} value={s}>
                                  {s}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Badge variant={TONE[r.status]}>{r.status}</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {requests.data && requests.data.length === 200 && <p className="text-xs text-muted-foreground">Showing the newest 200.</p>}
        </CardContent>
      </Card>

      {hid && (
        <Card>
          <CardHeader>
            <CardTitle>Emergency alerts</CardTitle>
          </CardHeader>
          <CardContent>
            {alerts.isPending && <Skeleton className="h-20 w-full" />}
            {alerts.error && <p className="text-sm text-destructive">{alerts.error.message}</p>}
            {alerts.data && alerts.data.length === 0 && <p className="text-sm text-muted-foreground">No emergency alerts.</p>}
            {alerts.data && alerts.data.length > 0 && (
              <ul className="divide-y rounded-lg border">
                {alerts.data.map((a) => (
                  <li key={a.requestId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                    <div>
                      <p className="font-medium">
                        {a.guestName || "Guest"} · Room {a.roomNumber || "—"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {a.guestPhoneNumber} · {formatDateTime(a.createdAt)}
                      </p>
                    </div>
                    {/^https:\/\/www\.google\.com\/maps/.test(a.request) ? (
                      <Button variant="outline" size="sm" onClick={() => window.open(a.request, "_blank", "noopener")}>
                        <MapPin /> Location
                      </Button>
                    ) : (
                      <p className="max-w-96 text-muted-foreground">{a.request}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
