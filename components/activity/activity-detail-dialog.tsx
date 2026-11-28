"use client";

import { useQuery } from "@tanstack/react-query";

import { ClientSection } from "@/components/archive/client-section";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { describeAction, describeChanges } from "@/lib/activity-text";
import { auditApi, type AuditEntry } from "@/lib/api/audit-api";
import { formatDateTime } from "@/lib/format";

/** Records per collection, as client.deleted lines keep them ({ ContactUs: 40, ... }). */
function collectionCounts(entry: AuditEntry): [string, number][] {
  const raw = entry.details?.collections;
  if (!raw || typeof raw !== "object") return [];
  return Object.entries(raw as Record<string, unknown>)
    .filter((pair): pair is [string, number] => typeof pair[1] === "number")
    .sort((a, b) => b[1] - a[1]);
}

/**
 * The full story of one activity line: who, when, from where, and the client behind it
 * (ndid, every property with its hid, and the deletion when it was deleted).
 */
export function ActivityDetailDialog({
  entry,
  onClose,
}: {
  entry: AuditEntry | null;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ["activity", "detail", entry?.id],
    queryFn: () => auditApi.get(entry!.id),
    enabled: entry !== null,
  });

  const counts = entry ? collectionCounts(entry) : [];
  const changes = entry ? describeChanges(entry) : [];

  return (
    <Dialog open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        {entry && (
          <>
            <DialogHeader>
              <DialogTitle className="pr-8">{describeAction(entry)}</DialogTitle>
              <DialogDescription>
                {formatDateTime(entry.at)} · {entry.actorEmail ?? "System"} · IP{" "}
                <span className="font-mono">{entry.ip ?? "-"}</span>
              </DialogDescription>
            </DialogHeader>

            <div className="max-h-[65vh] space-y-5 overflow-y-auto pr-1">
              {detail.isPending && (
                <div className="space-y-2">
                  <Skeleton className="h-6 w-1/2" />
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-24 w-full" />
                </div>
              )}
              {detail.error && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-destructive/30 p-3 text-sm">
                  <span>Couldn&apos;t load the details.</span>
                  <Button variant="outline" size="sm" onClick={() => void detail.refetch()}>
                    Try again
                  </Button>
                </div>
              )}

              {detail.data?.client && <ClientSection client={detail.data.client} />}

              {changes.length > 0 && (
                <section className="space-y-1">
                  <h3 className="text-sm font-semibold">Changes</h3>
                  <ul className="list-disc space-y-0.5 pl-5 text-sm">
                    {changes.map((change) => (
                      <li key={change}>{change}</li>
                    ))}
                  </ul>
                </section>
              )}

              {counts.length > 0 && (
                <details className="rounded-lg border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">
                    Records archived per collection ({counts.length})
                  </summary>
                  <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
                    {counts.map(([collection, count]) => (
                      <div key={collection} className="contents">
                        <dt className="font-mono text-xs">{collection}</dt>
                        <dd className="text-right tabular-nums">{count.toLocaleString("en-IN")}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              )}

              <details className="rounded-lg border p-3 text-sm">
                <summary className="cursor-pointer font-medium">Everything recorded</summary>
                <pre className="mt-2 max-h-64 overflow-auto rounded bg-muted p-2 font-mono text-xs whitespace-pre-wrap break-all">
                  {JSON.stringify(
                    {
                      action: entry.action,
                      targetId: entry.targetId,
                      targetEmail: entry.targetEmail,
                      changes: entry.changes,
                      details: entry.details,
                    },
                    null,
                    2,
                  )}
                </pre>
              </details>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
