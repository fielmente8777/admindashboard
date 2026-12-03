"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Trash2 } from "lucide-react";
import { useState } from "react";

import {
  LoadFailed,
  NoAccess,
  PageHeader,
  TableLoading,
} from "@/components/layout/page-states";
import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection } from "@/components/bulk/bulk";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AuditClient } from "@/lib/api/audit-api";
import {
  clientDeletionsApi,
  type ArchiveFilter,
  type ArchivedDeletion,
} from "@/lib/api/client-deletions-api";
import { formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";

import { ClientSection } from "./client-section";

const FILTERS: { value: ArchiveFilter; label: string }[] = [
  { value: "stored", label: "Still in the archive" },
  { value: "purged", label: "Deleted for good" },
  { value: "all", label: "All deletions" },
];

/** What each collection holds, in words. Unknown ones show their name only. */
const COLLECTION_LABEL: Record<string, string> = {
  ContactUs: "Leads",
  Contact: "Contacts",
  metaleads: "Facebook / Instagram leads",
  whatsappleads: "WhatsApp leads",
  "whatsapp-conversations": "WhatsApp chats",
  whatsappmessages: "WhatsApp messages",
  hotelwhatsappaccounts: "WhatsApp number",
  Newsletters: "Email list",
  emailcampaigns: "Email campaigns",
  emailcampaignrecipients: "Email campaign recipients",
  emailrecipientbatchitems: "Email send lists",
  Zucks_profile: "Hotel profile",
  Zucks_users: "Logins (users)",
  Zucks_hotellinks: "Hotel links",
  Zucks_otp_storage: "Login codes",
  subscriptions: "Subscription",
  BookingEngineData: "Booking engine",
  WebsiteData: "Website content",
  OTADetails: "OTA details",
  Eazbot: "Chatbot",
  Chat: "Chatbot chats",
  calls: "Calls",
  auth_credentials: "Passwords",
  auth_refresh_tokens: "Sign-in sessions",
};

function asClient(d: ArchivedDeletion): AuditClient {
  return {
    ndid: d.ndid,
    status: "deleted",
    hotelName: d.hotelName,
    hotelEmail: d.hotelEmail,
    properties: d.properties,
    deletion: {
      deletionId: d.deletionId,
      deletedAt: d.deletedAt,
      by: d.by,
      reason: d.reason,
      total: d.total,
      archived: d.archived,
      archivePurgedAt: d.archivePurgedAt,
      archivePurgedBy: d.archivePurgedBy,
    },
  };
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
    </div>
  );
}

function InArchive({ d }: { d: ArchivedDeletion }) {
  if (d.archived > 0)
    return (
      <Badge variant="outline" className="border-amber-500/50 text-amber-700 dark:text-amber-400">
        {d.archived.toLocaleString("en-IN")} records stored
      </Badge>
    );
  return (
    <Badge variant="secondary">
      Deleted for good{d.archivePurgedAt ? ` · ${formatDateTime(d.archivePurgedAt)}` : ""}
    </Badge>
  );
}

/** One deletion: the client (ids, check what's left, delete for good) and what the archive holds. */
function ArchiveDetailDialog({ deletionId, onClose }: { deletionId: string | null; onClose: () => void }) {
  // the "all" list, so the row stays (now deleted for good) after its archive is purged
  const all = useQuery({
    queryKey: ["archive", "all"],
    queryFn: () => clientDeletionsApi.list("all"),
    enabled: deletionId !== null,
  });
  const d = all.data?.items.find((i) => i.deletionId === deletionId) ?? null;

  return (
    <Dialog open={deletionId !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="pr-8">{d?.hotelName ?? d?.ndid ?? "Deleted client"}</DialogTitle>
          <DialogDescription>
            {d
              ? `Deleted ${d.deletedAt ? formatDateTime(d.deletedAt) : ""}${d.by ? ` by ${d.by}` : ""}`
              : "Loading…"}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] space-y-5 overflow-y-auto pr-1">
          {all.isPending && <Skeleton className="h-40 w-full" />}
          {all.error && <p className="text-sm text-destructive">{all.error.message}</p>}
          {d && (
            <>
              <ClientSection client={asClient(d)} />

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">What the archive holds</h3>
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">Data</th>
                        <th className="px-3 py-2 text-right font-medium">Removed when deleted</th>
                        <th className="px-3 py-2 text-right font-medium">Still in the archive</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.collections.map((c) => (
                        <tr key={c.collection} className="border-t">
                          <td className="px-3 py-1.5">
                            {COLLECTION_LABEL[c.collection] ?? c.collection}
                            {COLLECTION_LABEL[c.collection] && (
                              <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                                {c.collection}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {c.atDeletion.toLocaleString("en-IN")}
                          </td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {c.archived.toLocaleString("en-IN")}
                          </td>
                        </tr>
                      ))}
                      {d.collections.length === 0 && (
                        <tr className="border-t">
                          <td colSpan={3} className="px-3 py-3 text-center text-muted-foreground">
                            No records were found for this client
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Deleted clients and what of them is still kept. Deleting a client removes its records from
 * the live collections but keeps a copy of each in the archive (deleted_client_records), so a
 * mistake can be undone; that copy is still client data in the database until it is deleted
 * for good, from here or from the activity popup.
 */
export function ArchivePage() {
  const canView = useAuthStore((state) => state.user?.permissions.includes("clients.delete"));
  const [filter, setFilter] = useState<ArchiveFilter>("stored");
  const [opened, setOpened] = useState<string | null>(null);
  const picked = useSelection<ArchivedDeletion>(50);

  const list = useQuery({
    queryKey: ["archive", filter],
    queryFn: () => clientDeletionsApi.list(filter),
    enabled: canView,
  });

  if (!canView) return <NoAccess />;

  const items = list.data?.items ?? [];
  const totals = list.data?.totals;

  return (
    <>
      <PageHeader
        title="Archive"
        description="Deleted clients whose data is still kept as a copy in the database (deleted_client_records), so a delete can be undone. Delete the archive to remove it for good."
      />

      {totals && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Tile
            label="Clients still in the archive"
            value={totals.stored.toLocaleString("en-IN")}
            hint="their data is still in the database"
          />
          <Tile
            label="Records stored"
            value={totals.archivedRecords.toLocaleString("en-IN")}
            hint="leads, contacts, chats and more"
          />
          <Tile
            label="Deleted for good"
            value={totals.purged.toLocaleString("en-IN")}
            hint={`of ${totals.deletions.toLocaleString("en-IN")} deleted clients`}
          />
        </div>
      )}

      <div className="mb-4">
        <Select
          items={FILTERS}
          value={filter}
          onValueChange={(value) => value && setFilter(value as ArchiveFilter)}
        >
          <SelectTrigger className="w-56" aria-label="Show">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FILTERS.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {list.isPending && <TableLoading />}
      {list.error && <LoadFailed error={list.error} onRetry={() => void list.refetch()} />}

      {list.data && items.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {filter === "stored"
            ? "Nothing in the archive: no deleted client's data is kept in the database."
            : "No deleted clients here."}
        </p>
      )}

      {items.length > 0 && (
        <BulkBar
          selection={picked}
          noun="deleted client"
          name={(d) => `${d.hotelName ?? d.ndid} (${d.archived.toLocaleString("en-IN")} archived records)`}
          actions={[
            {
              id: "purge",
              label: "Delete archive for good",
              icon: Trash2,
              destructive: true,
              title: "Delete the archived copies for good",
              explain:
                "The copies kept after these clients were deleted are removed from the database. Nobody can restore these clients afterwards.",
              typeToConfirm: `DELETE ${picked.size}`,
              skip: (d) => (!d.deletionId ? "no deletion id" : d.archivePurgedAt || d.archived === 0 ? "nothing archived" : null),
              run: (d) => clientDeletionsApi.purgeArchive(d.deletionId!, d.hotelName?.trim() || d.ndid),
              refresh: [["archive"]],
            },
          ]}
        />
      )}
      {items.length > 0 && (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <SelectAllCheckbox
                    selection={picked}
                    rows={items
                      .filter((d) => d.deletionId && !d.archivePurgedAt && d.archived > 0)
                      .map((d) => ({ key: d.deletionId!, item: d }))}
                    label="Select the archived clients shown"
                  />
                </TableHead>
                <TableHead>Deleted on</TableHead>
                <TableHead>Hotel</TableHead>
                <TableHead>ndid · hids</TableHead>
                <TableHead>Deleted by</TableHead>
                <TableHead className="text-right">Removed</TableHead>
                <TableHead>In the archive</TableHead>
                <TableHead>
                  <span className="sr-only">Details</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((d) => (
                <TableRow
                  key={d.deletionId ?? d.ndid}
                  className="cursor-pointer"
                  onClick={() => d.deletionId && setOpened(d.deletionId)}
                  data-state={d.deletionId && picked.has(d.deletionId) ? "selected" : undefined}
                >
                  <TableCell className="align-top" onClick={(event) => event.stopPropagation()}>
                    {d.deletionId && !d.archivePurgedAt && d.archived > 0 && (
                      <RowCheckbox selection={picked} rowKey={d.deletionId} item={d} label={d.hotelName ?? d.ndid} />
                    )}
                  </TableCell>
                  <TableCell className="align-top text-sm whitespace-nowrap">
                    {d.deletedAt ? formatDateTime(d.deletedAt) : "-"}
                  </TableCell>
                  <TableCell className="align-top text-sm whitespace-normal">
                    <div className="font-medium">{d.hotelName ?? "-"}</div>
                    {d.hotelEmail && <div className="text-xs text-muted-foreground">{d.hotelEmail}</div>}
                  </TableCell>
                  <TableCell className="align-top text-xs whitespace-normal">
                    <code className="font-mono break-all">{d.ndid}</code>
                    <div className="mt-0.5 font-mono text-muted-foreground">
                      {d.properties.length ? d.properties.map((p) => p.hid).join(", ") : "no hid recorded"}
                    </div>
                  </TableCell>
                  <TableCell className="align-top text-sm whitespace-normal">
                    {d.by ?? "-"}
                    {d.reason && <div className="text-xs text-muted-foreground">“{d.reason}”</div>}
                  </TableCell>
                  <TableCell className="text-right align-top text-sm tabular-nums">
                    {d.total.toLocaleString("en-IN")}
                  </TableCell>
                  <TableCell className="align-top">
                    <InArchive d={d} />
                  </TableCell>
                  <TableCell className="w-0 text-right align-top">
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={!d.deletionId}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (d.deletionId) setOpened(d.deletionId);
                      }}
                    >
                      Details
                      <ChevronRight data-icon="inline-end" aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ArchiveDetailDialog deletionId={opened} onClose={() => setOpened(null)} />
    </>
  );
}
