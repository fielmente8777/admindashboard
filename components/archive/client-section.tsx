"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CircleAlert,
  CircleCheck,
  ClipboardCopy,
  Copy,
  LoaderCircle,
  Search,
  Trash2,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AuditClient } from "@/lib/api/audit-api";
import { clientDeletionsApi } from "@/lib/api/client-deletions-api";
import { formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";

// The client behind an activity line or an archive row: ndid and hids (copyable), the deletion,
// and whether its data is really gone (live collections, archive). Shared by the activity
// popup and the Archive page.

const STATUS: Record<
  AuditClient["status"],
  { label: string; variant: "secondary" | "destructive" | "outline" }
> = {
  live: { label: "Active client", variant: "secondary" },
  deleted: { label: "Deleted", variant: "destructive" },
  unknown: { label: "Not found", variant: "outline" },
};

function copy(text: string, what: string) {
  void navigator.clipboard
    .writeText(text)
    .then(() => toast.success(`${what} copied`))
    .catch(() => toast.error("Couldn't copy. Select the text and press Ctrl+C."));
}

function CopyButton({ text, what }: { text: string; what: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      aria-label={`Copy ${what}`}
      onClick={() => copy(text, what)}
    >
      <Copy aria-hidden />
    </Button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] items-start gap-2 py-1">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-break-word">{children}</dd>
    </div>
  );
}

function Mono({ value, what }: { value: string; what: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <code className="font-mono text-xs break-all">{value}</code>
      <CopyButton text={value} what={what} />
    </span>
  );
}

function place(p: { city: string | null; state: string | null; country: string | null }) {
  return [p.city, p.state, p.country].filter(Boolean).join(", ") || "-";
}

/** ndid and every hid as plain text, to paste into a database search. */
function idsText(client: AuditClient) {
  const hids = client.properties.map((p) => p.hid);
  return [
    `Hotel: ${client.hotelName ?? "-"}`,
    `ndid: ${client.ndid}`,
    `hid: ${hids.length ? hids.join(", ") : "-"}`,
  ].join("\n");
}

export function ClientSection({ client }: { client: AuditClient }) {
  const status = STATUS[client.status];
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-semibold">
          {client.hotelName ?? "Client"}{" "}
          <Badge variant={status.variant} className="ml-1 align-middle">
            {status.label}
          </Badge>
        </h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => copy(idsText(client), "ndid and hids")}
        >
          <ClipboardCopy data-icon="inline-start" aria-hidden />
          Copy ndid and hids
        </Button>
      </div>

      <dl className="text-sm">
        <Field label="ndid">
          <Mono value={client.ndid} what="ndid" />
        </Field>
        <Field label="Email">{client.hotelEmail ?? "-"}</Field>
        {client.deletion && (
          <>
            <Field label="Deleted on">
              {client.deletion.deletedAt ? formatDateTime(client.deletion.deletedAt) : "-"}
            </Field>
            <Field label="Deleted by">{client.deletion.by ?? "-"}</Field>
            <Field label="Reason">{client.deletion.reason ?? "-"}</Field>
            <Field label="Records removed">
              {client.deletion.total.toLocaleString("en-IN")} (from the live collections)
            </Field>
            {client.deletion.deletionId && (
              <Field label="Deletion id">
                <Mono value={client.deletion.deletionId} what="deletion id" />
              </Field>
            )}
          </>
        )}
      </dl>

      <div className="rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">hid</th>
              <th className="px-3 py-2 font-medium">Property</th>
              <th className="px-3 py-2 font-medium">Place</th>
            </tr>
          </thead>
          <tbody>
            {client.properties.map((p) => (
              <tr key={p.hid} className="border-t">
                <td className="px-3 py-1.5 whitespace-nowrap">
                  <Mono value={p.hid} what="hid" />
                </td>
                <td className="px-3 py-1.5">{p.name ?? "-"}</td>
                <td className="px-3 py-1.5">{place(p)}</td>
              </tr>
            ))}
            {client.properties.length === 0 && (
              <tr className="border-t">
                <td colSpan={3} className="px-3 py-3 text-center text-muted-foreground">
                  No properties recorded
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {client.status === "unknown" && (
        <p className="text-xs text-muted-foreground">
          This client isn&apos;t in the database or the deletion archive any more; this is what the
          activity line itself recorded.
        </p>
      )}
      {client.status === "deleted" && client.deletion && <ArchivePanel client={client} />}
    </section>
  );
}

function StatusLine({
  ok,
  label,
  children,
}: {
  ok: boolean;
  label: string;
  children: ReactNode;
}) {
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <div className="flex items-start gap-2">
      <Icon
        className={ok ? "mt-0.5 size-4 shrink-0 text-emerald-600" : "mt-0.5 size-4 shrink-0 text-amber-600"}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <span className="font-medium">{label}: </span>
        {children}
      </div>
    </div>
  );
}

const normalize = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * "Archived" explained, and whether the client's data is really gone: nothing left in the live
 * collections (checked on demand), and the archive's copies still stored or deleted for good.
 */
function ArchivePanel({ client }: { client: AuditClient }) {
  const deletion = client.deletion!;
  const deletionId = deletion.deletionId;
  const canDelete = useAuthStore((state) => state.user?.permissions.includes("clients.delete"));
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const expected = client.hotelName?.trim() || client.ndid;

  const check = useMutation({
    mutationFn: () => clientDeletionsApi.leftovers(deletionId!),
    onError: (error) => toast.error(error.message),
  });
  const purge = useMutation({
    mutationFn: () => clientDeletionsApi.purgeArchive(deletionId!, typed),
    onSuccess: ({ removed }) => {
      toast.success(`Archive deleted for good: ${removed.toLocaleString("en-IN")} records removed`);
      setConfirming(false);
      setTyped("");
      check.reset();
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      void queryClient.invalidateQueries({ queryKey: ["archive"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const stillStored = deletion.archived > 0;
  const live = check.data?.live;

  return (
    <div className="space-y-3 rounded-lg border p-3 text-sm">
      <h4 className="font-semibold">Is this client&apos;s data completely deleted?</h4>
      <p className="text-muted-foreground">
        Deleting a client does two things. Its records are <strong>removed from the live
        collections</strong>, so the dashboard and apps no longer see it. And a{" "}
        <strong>copy of every record is kept in the archive</strong> (
        <code className="font-mono text-xs">deleted_client_records</code>, in the same database), so a
        mistake can be undone. While that archive is kept, the client&apos;s data (leads, contacts,
        chats, settings) is <strong>still stored in the database</strong>.
      </p>

      <div className="space-y-2">
        <StatusLine ok={!live || live.total === 0} label="Live collections">
          {deletion.total.toLocaleString("en-IN")} records removed.{" "}
          {live &&
            (live.total === 0 ? (
              <span className="text-emerald-700 dark:text-emerald-400">
                Checked every collection: nothing left under this ndid.
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400">
                Still found {live.total.toLocaleString("en-IN")} records:{" "}
                {live.collections.map((c) => `${c.collection} (${c.count})`).join(", ")}
              </span>
            ))}
          {deletionId && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="ml-1"
              disabled={check.isPending}
              onClick={() => check.mutate()}
            >
              {check.isPending ? (
                <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />
              ) : (
                <Search data-icon="inline-start" aria-hidden />
              )}
              {check.isPending ? "Checking every collection…" : "Check what's left"}
            </Button>
          )}
        </StatusLine>

        <StatusLine ok={!stillStored} label="Archive">
          {stillStored ? (
            <span className="text-amber-700 dark:text-amber-400">
              {deletion.archived.toLocaleString("en-IN")} records still stored in the database.
            </span>
          ) : deletion.archivePurgedAt ? (
            <span className="text-emerald-700 dark:text-emerald-400">
              Deleted for good on {formatDateTime(deletion.archivePurgedAt)}
              {deletion.archivePurgedBy ? ` by ${deletion.archivePurgedBy}` : ""}.
            </span>
          ) : (
            <span className="text-emerald-700 dark:text-emerald-400">Nothing stored.</span>
          )}
        </StatusLine>
      </div>

      {!stillStored && (
        <p className="text-xs text-muted-foreground">
          Nothing of this client&apos;s data is left in the database. Kept as proof only: this
          activity line and a one-line summary (hotel name, ndid, hids, who deleted it, when, and
          how many records).
        </p>
      )}

      {stillStored && deletionId && canDelete && !confirming && (
        <Button type="button" variant="destructive" size="sm" onClick={() => setConfirming(true)}>
          <Trash2 data-icon="inline-start" aria-hidden />
          Delete archive permanently
        </Button>
      )}

      {stillStored && deletionId && canDelete && confirming && (
        <div className="space-y-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
          <p>
            This deletes the {deletion.archived.toLocaleString("en-IN")} archived records for good.{" "}
            <strong>The client can&apos;t be restored after this.</strong> Type{" "}
            <strong>{expected}</strong> to confirm.
          </p>
          <Input
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder={expected}
            aria-label="Type the hotel's name to confirm"
            autoFocus
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={normalize(typed) !== normalize(expected) || purge.isPending}
              onClick={() => purge.mutate()}
            >
              {purge.isPending && (
                <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />
              )}
              Delete permanently
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={purge.isPending}
              onClick={() => {
                setConfirming(false);
                setTyped("");
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {stillStored && !canDelete && (
        <p className="text-xs text-muted-foreground">
          Only someone who can delete clients can delete the archive.
        </p>
      )}
    </div>
  );
}
