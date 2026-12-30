"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Copy, Link2, LoaderCircle, Plus, RefreshCw, Send, XCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aiCreditsApi, inr, type PaymentLink, type PaymentLinkStatus } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

import { AiCreditsNav, NoCreditsAccess } from "./ai-credits-nav";
import { Notice } from "./ai-usage-page";
import { linkWhat, PaymentLinkDialog } from "./payment-link-dialog";

const FILTERS: { value: PaymentLinkStatus | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "created", label: "Open" },
  { value: "paid", label: "Paid" },
  { value: "expired", label: "Expired" },
  { value: "cancelled", label: "Cancelled" },
];

export function LinkStatusBadge({ link }: { link: Pick<PaymentLink, "status" | "expiresAt"> }) {
  if (link.status === "paid") return <Badge className="bg-emerald-50 text-emerald-700">Paid</Badge>;
  if (link.status === "cancelled") return <Badge variant="secondary">Cancelled</Badge>;
  if (link.status === "expired" || new Date(link.expiresAt) < new Date()) return <Badge variant="secondary">Expired</Badge>;
  return <Badge className="bg-blue-50 text-blue-700">Open</Badge>;
}

/**
 * AI wallet payment links: make one for a client (a package or any amount, + GST) and send it by
 * email or WhatsApp. A paid link adds the credits by itself; "Check payment" asks Razorpay when
 * the webhook was missed.
 */
export function AiPaymentLinksPage({ ndid }: { ndid?: string } = {}) {
  const canManage = useCan("credits.manage");
  const [status, setStatus] = useState<PaymentLinkStatus | null>(null);
  const [making, setMaking] = useState(false);
  const [sending, setSending] = useState<PaymentLink | null>(null);
  const [cancelling, setCancelling] = useState<PaymentLink | null>(null);
  const queryClient = useQueryClient();

  const links = useInfiniteQuery({
    queryKey: ["ai-credits", "payment-links", ndid ?? "all", status],
    queryFn: ({ pageParam }) => aiCreditsApi.paymentLinks({ ndid, status: status ?? undefined, before: pageParam, limit: 25 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: canManage,
  });
  const check = useMutation({
    mutationFn: (id: string) => aiCreditsApi.refreshPaymentLink(id),
    onSuccess: (l) => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
      if (l.status === "paid") toast.success(`Paid: ${inr(l.credits, 0)} added to ${l.hotelName ?? l.ndid}'s wallet`);
      else toast.info(l.status === "created" ? "Not paid yet" : `The link is ${l.status}`);
    },
    onError: (e) => toast.error(e.message),
  });

  if (!canManage) return <NoCreditsAccess permission="credits.manage" />;
  const first = links.data?.pages[0];
  const items = links.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <>
      {!ndid && (
        <>
          <PageHeader
            title="AI credits"
            description="Payment links: the hotel pays on Razorpay's page (no login), and the credits, GST invoice and receipt follow by themselves."
            action={
              <Button onClick={() => setMaking(true)} disabled={first ? !first.configured : false}>
                <Plus className="size-4" aria-hidden /> New payment link
              </Button>
            }
          />
          <AiCreditsNav />
        </>
      )}
      {first && !first.configured && <Notice>Razorpay keys are not set on the server, so payment links can&apos;t be made.</Notice>}
      {first && !first.whatsappReady && (
        <Notice>WhatsApp from the Eazotel number is not set up on the server: send by email, or use Share on WhatsApp.</Notice>
      )}

      <div className="my-4 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Status" className="flex rounded-lg bg-muted p-0.5 text-sm">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              role="tab"
              aria-selected={status === f.value}
              onClick={() => setStatus(f.value)}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium transition",
                status === f.value ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        {ndid && (
          <Button size="sm" onClick={() => setMaking(true)} disabled={first ? !first.configured : false}>
            <Plus className="size-4" aria-hidden /> New payment link
          </Button>
        )}
      </div>

      {links.isError ? (
        <LoadFailed error={links.error} onRetry={() => void links.refetch()} />
      ) : !links.data ? (
        <TableLoading />
      ) : items.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center text-sm text-muted-foreground">
            <Link2 className="size-6" aria-hidden />
            No payment link yet.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="pt-4">
            <Table>
              <TableHeader>
                <TableRow>
                  {!ndid && <TableHead>Client</TableHead>}
                  <TableHead>What it buys</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Made</TableHead>
                  <TableHead>Sent</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((l) => {
                  const open = l.status === "created";
                  return (
                    <TableRow key={l.id}>
                      {!ndid && (
                        <TableCell className="max-w-48 truncate font-medium">
                          <Link href={`/ai-credits/clients/${encodeURIComponent(l.ndid)}`} className="hover:underline">
                            {l.hotelName ?? l.ndid}
                          </Link>
                        </TableCell>
                      )}
                      <TableCell className="text-sm">{linkWhat(l)}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(l.totalPaise / 100, l.totalPaise % 100 ? 2 : 0)}</TableCell>
                      <TableCell>
                        <LinkStatusBadge link={l} />
                        {l.paidAt && <p className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(l.paidAt)}</p>}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(l.createdAt)}
                        <br />
                        {l.createdBy}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {l.sends.filter((s) => s.ok).length
                          ? l.sends
                              .filter((s) => s.ok)
                              .map((s) => (s.channel === "email" ? "Email" : "WhatsApp"))
                              .filter((v, i, a) => a.indexOf(v) === i)
                              .join(", ")
                          : "Not sent"}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1">
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="Copy the link"
                            title="Copy the link"
                            onClick={() => void navigator.clipboard.writeText(l.url).then(() => toast.success("Link copied"))}
                          >
                            <Copy className="size-4" />
                          </Button>
                          {open && (
                            <>
                              <Button size="icon-sm" variant="ghost" aria-label="Send" title="Send" onClick={() => setSending(l)}>
                                <Send className="size-4" />
                              </Button>
                              <Button
                                size="icon-sm"
                                variant="ghost"
                                aria-label="Check payment"
                                title="Check payment with Razorpay"
                                disabled={check.isPending}
                                onClick={() => check.mutate(l.id)}
                              >
                                {check.isPending && check.variables === l.id ? (
                                  <LoaderCircle className="size-4 animate-spin" />
                                ) : (
                                  <RefreshCw className="size-4" />
                                )}
                              </Button>
                              <Button size="icon-sm" variant="ghost" aria-label="Cancel the link" title="Cancel the link" onClick={() => setCancelling(l)}>
                                <XCircle className="size-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            {links.hasNextPage && (
              <div className="mt-3 flex justify-center">
                <Button variant="outline" size="sm" onClick={() => void links.fetchNextPage()} disabled={links.isFetchingNextPage}>
                  Show more
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {making && <PaymentLinkDialog ndid={ndid} onClose={() => setMaking(false)} />}
      {sending && <PaymentLinkDialog link={sending} onClose={() => setSending(null)} />}
      {cancelling && <CancelDialog link={cancelling} onClose={() => setCancelling(null)} />}
    </>
  );
}

function CancelDialog({ link, onClose }: { link: PaymentLink; onClose: () => void }) {
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => aiCreditsApi.cancelPaymentLink(link.id),
    onSuccess: (l) => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
      toast.success(l.status === "paid" ? "It was paid just now: the credits were added instead" : "Payment link cancelled");
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancel this payment link?</DialogTitle>
          <DialogDescription>
            {link.hotelName ?? link.ndid} · {linkWhat(link)}. The pay page stops working. If the hotel already paid, the
            credits are added instead.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="destructive" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
            {cancel.isPending && <LoaderCircle className="size-4 animate-spin" />}
            Cancel the link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
