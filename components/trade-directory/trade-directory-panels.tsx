"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, Loader2, Square, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { tradeDirectoryApi, type AccessStatus, type Campaign } from "@/lib/api/trade-directory-api";

import { useConfirmAction } from "./confirm-action";
import { ImportCountsView } from "./import-counts";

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
  { id: undefined, label: "All" },
];

/** Clients who asked to use Eazotel's directory: approve, reject or revoke. */
export function AccessPanel() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AccessStatus | undefined>("pending");
  const access = useQuery({ queryKey: ["trade-directory", "access", status ?? "all"], queryFn: () => tradeDirectoryApi.access(status) });
  const decide = useMutation({
    mutationFn: ({ ndid, value }: { ndid: string; value: "approved" | "rejected" | "revoked" }) => tradeDirectoryApi.decide(ndid, value),
    onSuccess: (r) => {
      toast.success(`${r.hotelName ?? r.ndid}: ${r.status}`);
      queryClient.invalidateQueries({ queryKey: ["trade-directory", "access"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const { confirm, dialog: confirmDialog } = useConfirmAction();

  /** approve / reject / revoke a hotel's access, after asking */
  const askDecide = async (a: { ndid: string; hotelName: string | null }, value: "approved" | "rejected" | "revoked") => {
    const hotel = a.hotelName ?? a.ndid;
    const text = {
      approved: { title: `Give ${hotel} access to the directory?`, description: "They can browse Eazotel's directory (contacts masked) and send campaigns to it.", button: "Approve", destructive: false },
      rejected: { title: `Reject ${hotel}'s request?`, description: "They can't see Eazotel's directory. They can send a new request later.", button: "Reject", destructive: true },
      revoked: { title: `Turn off ${hotel}'s access?`, description: "Eazotel's directory disappears from their dashboard at once, and they can't include it in new campaigns.", button: "Revoke", destructive: true },
    }[value];
    if (await confirm({ title: text.title, description: text.description, confirmText: text.button, destructive: text.destructive }))
      decide.mutate({ ndid: a.ndid, value });
  };

  return (
    <div className="space-y-3">
      {confirmDialog}
      <div role="tablist" aria-label="Requests" className="flex w-fit rounded-lg bg-muted p-0.5 text-sm">
        {ACCESS_TABS.map((t) => (
          <button
            key={t.label}
            type="button"
            role="tab"
            aria-selected={status === t.id}
            onClick={() => setStatus(t.id)}
            className={cn("rounded-md px-3 py-1.5 font-medium", status === t.id ? "bg-background shadow-sm" : "text-muted-foreground")}
          >
            {t.label}
          </button>
        ))}
      </div>
      {access.isPending && <TableLoading />}
      {access.error && <LoadFailed error={access.error} onRetry={() => access.refetch()} />}
      {access.data && (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead>Asked</TableHead>
                <TableHead>Note</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Decide</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {access.data.items.map((a) => (
                <TableRow key={a.ndid}>
                  <TableCell>
                    <div className="font-medium">{a.hotelName ?? a.ndid}</div>
                    <div className="text-xs text-muted-foreground">
                      {a.ndid} · {a.requestedBy}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap">{when(a.requestedAt)}</TableCell>
                  <TableCell className="max-w-64 text-sm">{a.note ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={a.status === "approved" ? "default" : "outline"}>{a.status}</Badge>
                    {a.decidedBy && <div className="mt-1 text-xs text-muted-foreground">by {a.decidedBy}</div>}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      {a.status !== "approved" && (
                        <Button size="sm" onClick={() => askDecide(a, "approved")} disabled={decide.isPending}>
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
                          Revoke
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {!access.data.items.length && (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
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
