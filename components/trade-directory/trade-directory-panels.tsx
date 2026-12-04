"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Ban, Check, KeyRound, Loader2, Pencil, Square, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection } from "@/components/bulk/bulk";
import { ClientPickerList } from "@/components/clients/client-picker";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ClientSummary } from "@/lib/api/clients-api";
import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  tradeDirectoryApi,
  type AccessDecision,
  type AccessRecord,
  type AccessStatus,
  type Campaign,
  type Segment,
} from "@/lib/api/trade-directory-api";

import { AccessCategoriesDialog } from "./access-categories-dialog";

import { useConfirmAction } from "./confirm-action";
import { ImportCountsView } from "./import-counts";
import { useCategories } from "./use-categories";

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";

/** Recent imports into every list, with their counts. */
export function ImportsPanel() {
  const imports = useQuery({ queryKey: ["trade-directory", "imports"], queryFn: () => tradeDirectoryApi.imports(), refetchInterval: 5000 });
  if (imports.isPending) return <TableLoading />;
  if (imports.error) return <LoadFailed error={imports.error} onRetry={() => imports.refetch()} />;
  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Started</TableHead>
            <TableHead>Into</TableHead>
            <TableHead>From</TableHead>
            <TableHead>Result</TableHead>
            <TableHead>By</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {imports.data.map((j) => (
            <TableRow key={j.id}>
              <TableCell className="text-sm whitespace-nowrap">{when(j.startedAt)}</TableCell>
              <TableCell className="text-sm">{j.pool.scope === "shared" ? "Eazotel directory" : `Client ${j.pool.ownerNdid}`}</TableCell>
              <TableCell className="max-w-64 truncate text-sm">{j.fileName ?? j.url ?? j.kind}</TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Badge variant={j.status === "failed" ? "destructive" : "outline"}>
                    {j.status === "running" && <Loader2 className="animate-spin" aria-hidden />}
                    {j.status}
                  </Badge>
                  <ImportCountsView counts={j.counts} compact />
                </div>
                {j.error && <p className="mt-1 text-xs text-destructive">{j.error}</p>}
              </TableCell>
              <TableCell className="text-xs">{j.createdBy.kind === "admin" ? j.createdBy.email : `Client ${j.createdBy.ndid}`}</TableCell>
            </TableRow>
          ))}
          {!imports.data.length && (
            <TableRow>
              <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                No imports yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

const ACCESS_TABS: { id: AccessStatus | undefined; label: string }[] = [
  { id: "pending", label: "Waiting" },
  { id: "approved", label: "Approved" },
  { id: "revoked", label: "Revoked" },
  { id: undefined, label: "All" },
];

type AccessRow = AccessRecord;

/**
 * Clients who asked to use Eazotel's directory: approve (with the categories they may see),
 * reject, revoke, change their categories; tick many to revoke or approve them together.
 */
export function AccessPanel() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AccessStatus | undefined>("pending");
  const access = useQuery({ queryKey: ["trade-directory", "access", status ?? "all"], queryFn: () => tradeDirectoryApi.access(status) });
  const { categories, label: categoryLabel } = useCategories();
  const selection = useSelection<AccessRow>(500);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["trade-directory", "access"] });

  const decide = useMutation({
    mutationFn: ({ ndid, value, segments, note }: { ndid: string; value: AccessDecision; segments?: Segment[] | null; note?: string }) =>
      tradeDirectoryApi.decide(ndid, value, segments, note),
    onSuccess: (r) => {
      toast.success(`${r.hotelName ?? r.ndid}: ${r.status}`);
      setPicking(null);
      refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const setCategories = useMutation({
    mutationFn: ({ ndid, segments }: { ndid: string; segments: Segment[] | null }) => tradeDirectoryApi.setAccessCategories(ndid, segments),
    onSuccess: (r) => {
      toast.success(`${r.hotelName ?? r.ndid}: categories saved`);
      setPicking(null);
      refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  /** the categories dialog: approving a client, or changing what an approved one sees */
  const [picking, setPicking] = useState<{ row: AccessRow; mode: "approve" | "edit"; given?: boolean } | null>(null);
  /** "Give access": pick a client first (one that never asked, too) */
  const [choosing, setChoosing] = useState(false);

  /** reject / revoke a hotel's access, after asking */
  const askDecide = async (a: AccessRow, value: "rejected" | "revoked") => {
    const hotel = a.hotelName ?? a.ndid;
    const text = {
      rejected: { title: `Reject ${hotel}'s request?`, description: "They can't see Eazotel's directory. They can send a new request later.", button: "Reject" },
      revoked: { title: `Turn off ${hotel}'s access?`, description: "Eazotel's directory disappears from their dashboard at once, and they can't include it in new campaigns.", button: "Revoke" },
    }[value];
    if (await confirm({ title: text.title, description: text.description, confirmText: text.button, destructive: true }))
      decide.mutate({ ndid: a.ndid, value });
  };

  const name = (a: AccessRow) => a.hotelName ?? a.ndid;
  const bulk = (value: AccessDecision) => async (items: AccessRow[]) => {
    const r = await tradeDirectoryApi.decideMany(items.map((i) => i.ndid), value);
    toast.success(`${r.changed} changed${r.skipped ? `, ${r.skipped} already so` : ""}`);
  };
  const rows = (access.data?.items ?? []).map((a) => ({ key: a.ndid, item: a }));

  return (
    <div className="space-y-3">
      {confirmDialog}
      {picking && (
        <AccessCategoriesDialog
          hotel={name(picking.row)}
          initial={picking.row.segments}
          mode={picking.mode}
          askNote={picking.given}
          busy={decide.isPending || setCategories.isPending}
          onClose={() => setPicking(null)}
          onSave={(segments, note) =>
            picking.mode === "approve"
              ? decide.mutate({ ndid: picking.row.ndid, value: "approved", segments, note })
              : setCategories.mutate({ ndid: picking.row.ndid, segments })
          }
        />
      )}
      {choosing && (
        <GiveAccessDialog
          onClose={() => setChoosing(false)}
          onPick={async (c) => {
            setChoosing(false);
            // start from what it has (a revoked client keeps its old categories)
            const current = await tradeDirectoryApi.accessOf(c.ndid).catch(() => null);
            if (current?.status === "approved") {
              toast.info(`${c.hotelName ?? c.ndid} already has access. Change its categories in the table.`);
              setStatus("approved");
              return;
            }
            setPicking({
              row: current ?? ({ ndid: c.ndid, hotelName: c.hotelName, segments: null } as AccessRow),
              mode: "approve",
              given: current?.status !== "pending",
            });
          }}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Requests" className="flex w-fit rounded-lg bg-muted p-0.5 text-sm">
          {ACCESS_TABS.map((t) => (
            <button
              key={t.label}
              type="button"
              role="tab"
              aria-selected={status === t.id}
              onClick={() => {
                setStatus(t.id);
                selection.clear();
              }}
              className={cn("rounded-md px-3 py-1.5 font-medium", status === t.id ? "bg-background shadow-sm" : "text-muted-foreground")}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Button onClick={() => setChoosing(true)}>
          <KeyRound aria-hidden /> Give access
        </Button>
      </div>
      <BulkBar
        selection={selection}
        noun="client"
        name={name}
        actions={[
          {
            id: "revoke",
            label: "Revoke access",
            icon: Ban,
            destructive: true,
            title: "Revoke access",
            explain: "Eazotel's directory disappears from their dashboards at once, and they can't use it in new campaigns. Their own contacts stay.",
            skip: (a) => (a.status === "approved" ? null : "has no access"),
            run: async () => undefined,
            runAll: bulk("revoked"),
            refresh: [["trade-directory", "access"]],
          },
          {
            id: "approve",
            label: "Approve",
            icon: Check,
            title: "Approve access",
            explain: "They can browse Eazotel's directory (contacts masked). Categories each one had before are kept; new ones get every category — change it per client after.",
            skip: (a) => (a.status === "approved" ? "already approved" : null),
            run: async () => undefined,
            runAll: bulk("approved"),
            refresh: [["trade-directory", "access"]],
          },
          {
            id: "reject",
            label: "Reject",
            icon: X,
            destructive: true,
            title: "Reject requests",
            explain: "They can't see Eazotel's directory. They can send a new request later.",
            skip: (a) => (a.status === "pending" ? null : "not waiting"),
            run: async () => undefined,
            runAll: bulk("rejected"),
            refresh: [["trade-directory", "access"]],
          },
        ]}
      />
      {access.isPending && <TableLoading />}
      {access.error && <LoadFailed error={access.error} onRetry={() => access.refetch()} />}
      {access.data && (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <SelectAllCheckbox selection={selection} rows={rows} label="Select all clients shown" />
                </TableHead>
                <TableHead>Client</TableHead>
                <TableHead>Asked</TableHead>
                <TableHead>Note</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Can see</TableHead>
                <TableHead className="text-right">Decide</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {access.data.items.map((a) => (
                <TableRow key={a.ndid}>
                  <TableCell>
                    <RowCheckbox selection={selection} rowKey={a.ndid} item={a} label={name(a)} />
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{name(a)}</div>
                    <div className="text-xs text-muted-foreground">
                      {a.ndid} · {a.requestedBy}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap">
                    {a.requestedAt ? when(a.requestedAt) : <span className="text-muted-foreground">Given by staff</span>}
                  </TableCell>
                  <TableCell className="max-w-64 text-sm">{a.note ?? a.staffNote ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={a.status === "approved" ? "default" : "outline"}>{a.status}</Badge>
                    {a.decidedBy && <div className="mt-1 text-xs text-muted-foreground">by {a.decidedBy}</div>}
                  </TableCell>
                  <TableCell>
                    {a.status === "approved" ? (
                      <CanSeeButton segments={a.segments} total={categories.length} label={categoryLabel} onClick={() => setPicking({ row: a, mode: "edit" })} />
                    ) : (
                      <span className="text-sm text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      {a.status !== "approved" && (
                        <Button size="sm" onClick={() => setPicking({ row: a, mode: "approve" })} disabled={decide.isPending}>
                          <Check aria-hidden /> Approve
                        </Button>
                      )}
                      {a.status === "pending" && (
                        <Button size="sm" variant="outline" onClick={() => askDecide(a, "rejected")}>
                          <X aria-hidden /> Reject
                        </Button>
                      )}
                      {a.status === "approved" && (
                        <Button size="sm" variant="outline" onClick={() => askDecide(a, "revoked")}>
                          <Ban aria-hidden /> Revoke
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!access.data.items.length && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                    Nothing here.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/** "Give access": choose any client, even one that never asked (its POC or manager asked us). */
function GiveAccessDialog({ onPick, onClose }: { onPick: (c: ClientSummary) => void; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="p-4 pb-3">
          <DialogTitle>Give a client access</DialogTitle>
          <DialogDescription>Pick the hotel. Next you choose which categories they see.</DialogDescription>
        </DialogHeader>
        <ClientPickerList onPick={onPick} className="border-t" />
      </DialogContent>
    </Dialog>
  );
}

/**
 * What an approved client may see, in one line: "Every category", or the first two categories
 * and "+N" (the full list on hover). Click to change it.
 */
function CanSeeButton({
  segments,
  total,
  label,
  onClick,
}: {
  segments: Segment[] | null;
  total: number;
  label: (key: string) => string;
  onClick: () => void;
}) {
  const every = !segments || (total > 0 && segments.length >= total);
  const names = (segments ?? []).map(label);
  const shown = names.slice(0, 2);
  const more = names.length - shown.length;
  return (
    <button
      type="button"
      onClick={onClick}
      title={every ? "Every category. Click to change." : `${names.join(", ")}. Click to change.`}
      className="group inline-flex max-w-72 items-center gap-1.5 rounded-md border border-transparent px-2 py-1 text-left text-sm whitespace-nowrap hover:border-border hover:bg-muted"
    >
      {every ? (
        <span>Every category</span>
      ) : (
        <>
          {shown.map((n) => (
            <Badge key={n} variant="outline" className="shrink-0">
              {n}
            </Badge>
          ))}
          {more > 0 && (
            <Badge variant="secondary" className="shrink-0">
              +{more}
            </Badge>
          )}
        </>
      )}
      <Pencil className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
    </button>
  );
}

const STATUS_TONE: Record<Campaign["status"], string> = {
  queued: "",
  running: "border-sky-500/40 text-sky-700",
  paused: "border-amber-500/40 text-amber-700",
  done: "border-emerald-500/40 text-emerald-700",
  cancelled: "text-muted-foreground",
  failed: "border-red-500/40 text-red-600",
};

/** Every client's outreach campaigns; staff can stop one (unsent credits go back). */
export function OutreachPanel() {
  const queryClient = useQueryClient();
  const campaigns = useQuery({ queryKey: ["trade-directory", "outreach"], queryFn: () => tradeDirectoryApi.outreach(), refetchInterval: 10_000 });
  const stop = useMutation({
    mutationFn: (id: string) => tradeDirectoryApi.cancelOutreach(id),
    onSuccess: () => {
      toast.success("Campaign stopped");
      queryClient.invalidateQueries({ queryKey: ["trade-directory", "outreach"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const askStop = async (c: Campaign) => {
    const ok = await confirm({
      title: "Stop this campaign?",
      description: `${c.sent} of ${c.recipients} are sent. The rest are not sent, and their credits go back to the client. A stopped campaign can't be restarted.`,
      confirmText: "Stop campaign",
      destructive: true,
    });
    if (ok) stop.mutate(c.id);
  };
  if (campaigns.isPending) return <TableLoading />;
  if (campaigns.error) return <LoadFailed error={campaigns.error} onRetry={() => campaigns.refetch()} />;
  return (
    <div className="overflow-x-auto rounded-xl border">
      {confirmDialog}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Created</TableHead>
            <TableHead>Client</TableHead>
            <TableHead>Channel</TableHead>
            <TableHead>Progress</TableHead>
            <TableHead>Credits</TableHead>
            <TableHead>Status</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {campaigns.data.map((c) => (
            <TableRow key={c.id}>
              <TableCell className="text-sm whitespace-nowrap">{when(c.createdAt)}</TableCell>
              <TableCell className="text-sm">
                {c.ndid}
                <div className="text-xs text-muted-foreground">{c.createdBy.email}</div>
              </TableCell>
              <TableCell className="text-sm">
                {c.channel}
                <div className="max-w-56 truncate text-xs text-muted-foreground">{c.subject ?? c.template}</div>
              </TableCell>
              <TableCell className="text-sm tabular-nums">
                {c.sent}/{c.recipients} sent · {c.failed} failed · {c.skipped} skipped
              </TableCell>
              <TableCell className="text-sm tabular-nums">
                {c.creditsCharged}
                {c.creditsRefunded > 0 && <span className="text-xs text-muted-foreground"> (−{c.creditsRefunded} back)</span>}
              </TableCell>
              <TableCell>
                <Badge variant="outline" className={STATUS_TONE[c.status]}>
                  {c.status}
                </Badge>
                {c.lastError && <div className="mt-1 max-w-56 text-xs text-destructive">{c.lastError}</div>}
              </TableCell>
              <TableCell>
                {["queued", "running", "paused"].includes(c.status) && (
                  <Button size="sm" variant="outline" onClick={() => askStop(c)} disabled={stop.isPending}>
                    <Square aria-hidden /> Stop
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
          {!campaigns.data.length && (
            <TableRow>
              <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                No outreach yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
