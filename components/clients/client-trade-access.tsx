"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Ban, BookUser, Check, Clock, KeyRound, Pencil, ShieldOff, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { AccessCategoriesDialog } from "@/components/trade-directory/access-categories-dialog";
import { useConfirmAction } from "@/components/trade-directory/confirm-action";
import { useCategories } from "@/components/trade-directory/use-categories";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Client } from "@/lib/api/clients-api";
import { tradeDirectoryApi, type AccessDecision, type AccessRecord, type Segment } from "@/lib/api/trade-directory-api";
import { formatDateTime } from "@/lib/format";

const STATE: Record<AccessRecord["status"], { label: string; tone: string; icon: typeof Check; text: string }> = {
  none: {
    label: "No access",
    tone: "bg-muted text-muted-foreground",
    icon: KeyRound,
    text: "They haven't asked. You can still give access, e.g. when their POC or manager asks.",
  },
  pending: { label: "Waiting for you", tone: "bg-amber-100 text-amber-800", icon: Clock, text: "They asked from their dashboard." },
  approved: { label: "Has access", tone: "bg-emerald-100 text-emerald-800", icon: Check, text: "They can browse the directory (contacts masked) and send campaigns to it." },
  rejected: { label: "Rejected", tone: "bg-red-100 text-red-800", icon: X, text: "They can send a new request from their dashboard." },
  revoked: { label: "Access off", tone: "bg-red-100 text-red-800", icon: ShieldOff, text: "Turned off by staff. Give access again at any time." },
};

/**
 * The client page's "Trade data" tab: whether this hotel can use Eazotel's Trade Directory, and
 * which categories. Staff can give access without a request (their POC or manager asked), change
 * the categories, or turn it off. Same endpoints as the Trade Directory screen, so the same
 * activity log.
 */
export function ClientTradeAccess({ client }: { client: Pick<Client, "ndid" | "hotelName"> }) {
  const canManage = useCan("trade_directory.manage");
  const queryClient = useQueryClient();
  const { categories, label } = useCategories();
  const [picking, setPicking] = useState<"approve" | "edit" | null>(null);
  const { confirm, dialog } = useConfirmAction();
  const access = useQuery({
    queryKey: ["trade-directory", "access", "one", client.ndid],
    queryFn: () => tradeDirectoryApi.accessOf(client.ndid),
    enabled: canManage,
  });
  const hotel = client.hotelName ?? "this hotel";

  const done = (message: string) => {
    toast.success(message);
    setPicking(null);
    void queryClient.invalidateQueries({ queryKey: ["trade-directory", "access"] });
    void queryClient.invalidateQueries({ queryKey: ["activity"] });
  };
  const decide = useMutation({
    mutationFn: (v: { status: AccessDecision; segments?: Segment[] | null; note?: string }) =>
      tradeDirectoryApi.decide(client.ndid, v.status, v.segments, v.note),
    onSuccess: (r) => done(r.status === "approved" ? `${hotel} has access now` : r.status === "revoked" ? "Access turned off" : "Request rejected"),
    onError: (e: Error) => toast.error(e.message),
  });
  const setCategories = useMutation({
    mutationFn: (segments: Segment[] | null) => tradeDirectoryApi.setAccessCategories(client.ndid, segments),
    onSuccess: () => done("Categories saved"),
    onError: (e: Error) => toast.error(e.message),
  });

  if (!canManage) {
    return (
      <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Trade Directory access needs the &quot;Trade Directory&quot; permission.
      </p>
    );
  }

  const a = access.data;
  const state = a ? STATE[a.status] : null;
  const every = a ? !a.segments || (categories.length > 0 && a.segments.length >= categories.length) : true;

  return (
    <Card className="mb-4">
      {dialog}
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <span className="flex size-7 items-center justify-center rounded-lg bg-brand-orange/10 text-brand-orange">
                <BookUser className="size-4" aria-hidden />
              </span>
              Trade Directory
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Eazotel&apos;s list of travel agents, MICE, wedding planners and more. Choose what this hotel may browse and send campaigns to.
            </p>
          </div>
          <Link href="/trade-directory?tab=access" className="text-sm text-muted-foreground hover:text-foreground hover:underline">
            All access →
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        {access.isPending && <Skeleton className="h-28 w-full" />}
        {access.error && <p className="text-sm text-destructive">{access.error.message}</p>}
        {a && state && (
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
            {/* where it stands */}
            <div className="rounded-xl border p-4">
              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold", state.tone)}>
                <state.icon className="size-3.5" aria-hidden />
                {state.label}
              </span>
              <p className="mt-2 text-sm text-muted-foreground">{state.text}</p>
              <dl className="mt-3 space-y-1 text-xs text-muted-foreground">
                {a.requestedAt && (
                  <div>
                    <dt className="inline">Asked </dt>
                    <dd className="inline">
                      {formatDateTime(a.requestedAt)}
                      {a.requestedBy ? ` by ${a.requestedBy}` : ""}
                    </dd>
                  </div>
                )}
                {a.note && <div>“{a.note}”</div>}
                {a.decidedBy && a.decidedAt && (
                  <div>
                    <dt className="inline">{a.requestedBy ? "Decided " : "Given by staff "}</dt>
                    <dd className="inline">
                      {formatDateTime(a.decidedAt)} by {a.decidedBy}
                    </dd>
                  </div>
                )}
                {a.staffNote && <div>Note: {a.staffNote}</div>}
              </dl>
            </div>

            {/* what they can see, and the buttons */}
            <div className="flex flex-col justify-between gap-4 rounded-xl border p-4">
              <div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Can see</p>
                {a.status !== "approved" ? (
                  <p className="mt-1.5 text-sm text-muted-foreground">Nothing from the directory.</p>
                ) : every ? (
                  <p className="mt-1.5 text-sm font-medium">Every category</p>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {a.segments!.map((s) => (
                      <Badge key={s} variant="outline">
                        {label(s)}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {a.status === "approved" ? (
                  <>
                    <Button variant="outline" onClick={() => setPicking("edit")}>
                      <Pencil aria-hidden /> Change categories
                    </Button>
                    <Button
                      variant="outline"
                      className="text-destructive hover:text-destructive"
                      disabled={decide.isPending}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: `Turn off ${hotel}'s access?`,
                            description: "The directory disappears from their dashboard at once, and they can't use it in new campaigns. Their own contacts stay.",
                            confirmText: "Turn off",
                            destructive: true,
                          })
                        )
                          decide.mutate({ status: "revoked" });
                      }}
                    >
                      <Ban aria-hidden /> Turn off access
                    </Button>
                  </>
                ) : (
                  <>
                    <Button onClick={() => setPicking("approve")}>
                      <KeyRound aria-hidden /> {a.status === "pending" ? "Approve" : "Give access"}
                    </Button>
                    {a.status === "pending" && (
                      <Button variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ status: "rejected" })}>
                        <X aria-hidden /> Reject
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </CardContent>

      {picking && a && (
        <AccessCategoriesDialog
          hotel={hotel}
          initial={picking === "edit" ? a.segments : (a.segments ?? null)}
          mode={picking}
          askNote={picking === "approve" && a.status !== "pending"}
          busy={decide.isPending || setCategories.isPending}
          onClose={() => setPicking(null)}
          onSave={(segments, note) =>
            picking === "approve" ? decide.mutate({ status: "approved", segments, note }) : setCategories.mutate(segments)
          }
        />
      )}
    </Card>
  );
}
