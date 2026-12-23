"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, MinusCircle, PlusCircle, Wallet } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import {
  rupees,
  walletRequestKey,
  whatsappWalletApi,
  type WalletAccount,
  type WalletHistoryLine,
} from "@/lib/api/whatsapp-wallet-api";

const QUICK = [500, 1000, 2000, 5000];
const VIA: Record<WalletHistoryLine["via"], string> = {
  console: "Console",
  dashboard: "Dashboard",
  online: "Paid online",
};

/**
 * A client's WhatsApp balance, one wallet per WhatsApp number: what's left, and Add / Take for
 * staff with "WhatsApp balance" (whatsapp.wallet). Replaces editing the balance in the database.
 */
export function WhatsappWalletCard({ ndid }: { ndid: string }) {
  const canChange = useCan("whatsapp.wallet");
  const wallet = useQuery({ queryKey: ["whatsapp-wallet", ndid], queryFn: () => whatsappWalletApi.ofClient(ndid) });
  const [change, setChange] = useState<{ account: WalletAccount; direction: "add" | "remove" } | null>(null);

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="size-4" /> WhatsApp balance
        </CardTitle>
        <CardDescription>
          Pays for the hotel&apos;s WhatsApp messages. When it runs out, templates and campaigns stop sending.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {wallet.isPending ? (
          <TableLoading />
        ) : wallet.error ? (
          <LoadFailed error={wallet.error} onRetry={() => void wallet.refetch()} />
        ) : wallet.data.accounts.length === 0 ? (
          <p className="text-sm text-muted-foreground">No WhatsApp number is connected, so there is no balance.</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {wallet.data.accounts.map((account) => (
                <AccountTile
                  key={account.accountId}
                  account={account}
                  canChange={canChange}
                  onChange={(direction) => setChange({ account, direction })}
                />
              ))}
            </div>
            <History lines={wallet.data.history} many={wallet.data.accounts.length > 1} />
          </>
        )}
      </CardContent>
      {change && (
        <AdjustDialog ndid={ndid} account={change.account} direction={change.direction} onClose={() => setChange(null)} />
      )}
    </Card>
  );
}

function AccountTile({
  account,
  canChange,
  onChange,
}: {
  account: WalletAccount;
  canChange: boolean;
  onChange: (direction: "add" | "remove") => void;
}) {
  const { wallet } = account;
  return (
    <div className="rounded-lg border p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{account.phone ?? "WhatsApp number"}</p>
          <p className="truncate text-xs text-muted-foreground">{account.propertyName ?? `Property ${account.hid}`}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          {wallet.balance <= 0 ? (
            <Badge variant="destructive">Empty</Badge>
          ) : account.low ? (
            <Badge variant="destructive">Low</Badge>
          ) : null}
          {!account.connected && <Badge variant="outline">Disconnected</Badge>}
        </div>
      </div>
      <p className="mt-3 text-2xl font-semibold tabular-nums">{rupees(wallet.balance)}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Loaded {rupees(wallet.totalLoaded)} · used {rupees(wallet.totalUsed)} · low below {rupees(wallet.lowBalanceThreshold)}
      </p>
      {canChange && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => onChange("add")}>
            <PlusCircle className="size-4" /> Add balance
          </Button>
          <Button size="sm" variant="outline" onClick={() => onChange("remove")} disabled={wallet.balance <= 0}>
            <MinusCircle className="size-4" /> Take
          </Button>
        </div>
      )}
    </div>
  );
}

function History({ lines, many }: { lines: WalletHistoryLine[]; many: boolean }) {
  if (lines.length === 0) {
    return <p className="text-sm text-muted-foreground">No staff changes or online recharges yet.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>When</TableHead>
            {many && <TableHead>Number</TableHead>}
            <TableHead className="text-right">Amount</TableHead>
            <TableHead className="text-right">Balance after</TableHead>
            <TableHead>Why</TableHead>
            <TableHead>By</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.map((line, i) => (
            <TableRow key={`${line.at}-${i}`}>
              <TableCell className="whitespace-nowrap">{formatDateTime(line.at)}</TableCell>
              {many && <TableCell className="whitespace-nowrap">{line.phone ?? "—"}</TableCell>}
              <TableCell
                className={`text-right font-medium tabular-nums ${line.amount < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"}`}
              >
                {line.amount < 0 ? "−" : "+"}
                {rupees(Math.abs(line.amount))}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {line.balanceAfter === null ? "—" : rupees(line.balanceAfter)}
              </TableCell>
              <TableCell className="max-w-64 truncate" title={line.reason ?? undefined}>
                {line.reason ?? "—"}
              </TableCell>
              <TableCell className="whitespace-nowrap text-muted-foreground">
                {line.by ?? VIA[line.via]}
                {line.by && <span className="ml-1 text-xs">({VIA[line.via]})</span>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function AdjustDialog({
  ndid,
  account,
  direction,
  onClose,
}: {
  ndid: string;
  account: WalletAccount;
  direction: "add" | "remove";
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const adding = direction === "add";
  const [amount, setAmount] = useState(adding ? 1000 : 0);
  const [reason, setReason] = useState("");
  // one key per dialog: a retry after a network error changes the balance once
  const [key] = useState(walletRequestKey);
  const balance = account.wallet.balance;
  const after = Math.round((adding ? balance + amount : balance - amount) * 100) / 100;
  const tooMuch = !adding && amount > balance;
  const valid = amount > 0 && amount <= 100_000 && !tooMuch && reason.trim().length >= 3;

  const save = useMutation({
    mutationFn: () =>
      whatsappWalletApi.adjust(ndid, { accountId: account.accountId, direction, amount, reason: reason.trim(), idempotencyKey: key }),
    onSuccess: (r) => {
      void queryClient.invalidateQueries({ queryKey: ["whatsapp-wallet"] });
      toast.success(
        r.replayed
          ? "Already saved: nothing changed again"
          : `${adding ? "Added" : "Took"} ${rupees(amount)}. Balance now ${rupees(r.adjustment.balanceAfter)}`,
      );
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{adding ? "Add WhatsApp balance" : "Take WhatsApp balance"}</DialogTitle>
          <DialogDescription>
            {account.phone ?? "This number"}
            {account.propertyName ? ` (${account.propertyName})` : ""} has {rupees(balance)}.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) save.mutate();
          }}
        >
          <Field>
            <FieldLabel htmlFor="wa-amount">Amount (₹)</FieldLabel>
            <Input
              id="wa-amount"
              type="number"
              inputMode="decimal"
              min={0.01}
              max={adding ? 100_000 : balance}
              step={0.01}
              value={amount || ""}
              onChange={(e) => setAmount(Number(e.target.value))}
              aria-invalid={tooMuch}
              required
            />
            {adding ? (
              <div className="flex flex-wrap gap-1.5">
                {QUICK.map((q) => (
                  <Button key={q} type="button" size="xs" variant={amount === q ? "default" : "outline"} onClick={() => setAmount(q)}>
                    {rupees(q)}
                  </Button>
                ))}
              </div>
            ) : (
              <Button type="button" size="xs" variant="outline" className="w-fit" onClick={() => setAmount(balance)}>
                All of it ({rupees(balance)})
              </Button>
            )}
            <FieldDescription className={tooMuch ? "text-destructive" : undefined}>
              {tooMuch
                ? "More than the balance: it can't go below ₹0."
                : amount > 0
                  ? `Balance after: ${rupees(after)}`
                  : "At most ₹1,00,000 in one change."}
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="wa-reason">Why</FieldLabel>
            <Input
              id="wa-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={adding ? "Paid by bank transfer, invoice 1042" : "Added by mistake"}
              minLength={3}
              maxLength={300}
              required
            />
            <FieldDescription>Saved with your name in the history and the activity log.</FieldDescription>
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant={adding ? "default" : "destructive"} disabled={save.isPending || !valid}>
              {save.isPending && <LoaderCircle className="size-4 animate-spin" />}
              {adding ? `Add ${rupees(amount || 0)}` : `Take ${rupees(amount || 0)}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
