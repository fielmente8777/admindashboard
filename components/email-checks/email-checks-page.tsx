"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ClientStateBadge, useClientStates } from "@/components/clients/client-state-boxes";

import { NoCreditsAccess } from "@/components/ai-credits/ai-credits-nav";
import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  emailChecksApi,
  formatUsd,
  type EmailChecks,
  type EmailChecksChanges,
  type MailboxCheckUsage,
} from "@/lib/api/email-checks-api";
import { formatDateTime } from "@/lib/format";

const KEY = ["email-checks"];
const count = new Intl.NumberFormat("en-IN");

/**
 * Email checks: gian's paid "Check mailboxes". Amazon asks whether each address on a hotel's list
 * still has a mailbox, without sending anything, for US$0.01 an address. Switched on or off
 * here (gian reads it within 30 s), with daily limits and what it has cost.
 */
export function EmailChecksPage() {
  const can = useCan("email_checks.manage");
  const data = useQuery({ queryKey: KEY, queryFn: () => emailChecksApi.get(), enabled: can });
  if (!can) return <NoCreditsAccess permission="email_checks.manage" />;
  return (
    <>
      <PageHeader
        title="Email checks"
        description="The paid mailbox check hotels can run on their lists before sending, and what it costs."
      />
      {data.isError ? (
        <LoadFailed error={data.error} onRetry={() => void data.refetch()} />
      ) : !data.data ? (
        <TableLoading />
      ) : (
        <div className="space-y-6">
          <MailboxSwitch data={data.data} />
          <Usage data={data.data} />
          <Limits data={data.data} />
          <Runs data={data.data} />
        </div>
      )}
    </>
  );
}

function useSave(onDone?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (changes: EmailChecksChanges) => emailChecksApi.save(changes),
    onSuccess: (saved, changes) => {
      queryClient.setQueryData(KEY, saved);
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(
        changes.enabled === undefined
          ? "Daily limits saved."
          : saved.mailboxCheck.enabled
            ? "Mailbox check is on. Hotels can now run it (gian picks this up within 30 seconds)."
            : "Mailbox check is off. Nothing more is charged.",
      );
      onDone?.();
    },
    onError: (error) => toast.error(error.message),
  });
}

function MailboxSwitch({ data }: { data: EmailChecks }) {
  const { enabled, savedHere, pricePerCheckUsd, updatedAt, updatedBy } = data.mailboxCheck;
  const [asking, setAsking] = useState(false);
  const save = useSave(() => setAsking(false));
  const next = !enabled;

  return (
    <Card className={enabled ? "border-emerald-300" : undefined}>
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            Check mailboxes (Amazon)
            <Badge variant={enabled ? "default" : "secondary"}>{enabled ? "On" : "Off"}</Badge>
          </CardTitle>
          <CardDescription>
            {enabled
              ? `On. In a list check, hotels see "Check mailboxes" for addresses no email reached in the last 60 days. Amazon charges ${formatUsd(pricePerCheckUsd)} an address; addresses delivered to lately or checked in the last 90 days are free.`
              : "Off. Hotels still get every free check (typos, dead domains, earlier bounces, Amazon's bounce list). Nothing is charged."}
          </CardDescription>
          <p className="text-xs text-muted-foreground">
            {savedHere
              ? updatedAt
                ? `Changed ${formatDateTime(updatedAt)}${updatedBy ? ` by ${updatedBy}` : ""}.`
                : null
              : "Not saved here yet: gian follows its MAILBOX_CHECK server setting until you change something on this page."}
          </p>
        </div>
        <Switch checked={enabled} disabled={save.isPending} onCheckedChange={() => setAsking(true)} aria-label="Check mailboxes" />
      </CardHeader>

      <Dialog open={asking} onOpenChange={(open) => !save.isPending && setAsking(open)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{next ? "Turn the mailbox check on?" : "Turn the mailbox check off?"}</DialogTitle>
            <DialogDescription>
              {next
                ? `Hotels can then ask Amazon to check their lists, at ${formatUsd(pricePerCheckUsd)} an address paid by Eazotel, up to ${count.format(data.mailboxCheck.dailyMaxPerClient)} addresses per hotel and ${count.format(data.mailboxCheck.dailyMaxTotal)} in total a day.`
                : "Hotels can no longer start a mailbox check. A check already running finishes; what was checked stays."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={save.isPending} onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button variant={next ? "default" : "destructive"} disabled={save.isPending} onClick={() => save.mutate({ enabled: next })}>
              {save.isPending && <LoaderCircle className="animate-spin" aria-hidden />}
              {next ? "Turn on" : "Turn off"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function UsageCard({ title, usage }: { title: string; usage: MailboxCheckUsage }) {
  return (
    <Card>
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{formatUsd(usage.costUsd)}</CardTitle>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {count.format(usage.checked)} addresses checked · {count.format(usage.missing)} don&apos;t exist · {count.format(usage.runs)}{" "}
        {usage.runs === 1 ? "run" : "runs"}
      </CardContent>
    </Card>
  );
}

function Usage({ data }: { data: EmailChecks }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <UsageCard title="Last 24 hours" usage={data.usage.today} />
      <UsageCard title="This month" usage={data.usage.month} />
    </div>
  );
}

function Limits({ data }: { data: EmailChecks }) {
  const [perClient, setPerClient] = useState(String(data.mailboxCheck.dailyMaxPerClient));
  const [total, setTotal] = useState(String(data.mailboxCheck.dailyMaxTotal));
  const save = useSave();
  const price = data.mailboxCheck.pricePerCheckUsd;
  const valid = (value: string) => /^\d{1,7}$/.test(value.trim());
  const changed =
    Number(perClient) !== data.mailboxCheck.dailyMaxPerClient || Number(total) !== data.mailboxCheck.dailyMaxTotal;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Daily limits</CardTitle>
        <CardDescription>The most Eazotel can spend on mailbox checks in any 24 hours. A check over the limit waits for the next day.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="per-client">Per hotel</FieldLabel>
            <Input id="per-client" inputMode="numeric" value={perClient} onChange={(e) => setPerClient(e.target.value)} />
            <FieldDescription>
              {valid(perClient) ? `Addresses, at most ${formatUsd(Number(perClient) * price)} a day per hotel.` : "A whole number, 0 or more."}
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="total">All hotels together</FieldLabel>
            <Input id="total" inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value)} />
            <FieldDescription>
              {valid(total) ? `Addresses, at most ${formatUsd(Number(total) * price)} a day in total.` : "A whole number, 0 or more."}
            </FieldDescription>
          </Field>
        </div>
        <Button
          disabled={!changed || !valid(perClient) || !valid(total) || save.isPending}
          onClick={() => save.mutate({ dailyMaxPerClient: Number(perClient), dailyMaxTotal: Number(total) })}
        >
          {save.isPending && <LoaderCircle className="animate-spin" aria-hidden />}
          Save limits
        </Button>
      </CardContent>
    </Card>
  );
}

const STATUS: Record<string, string> = { running: "Running", done: "Done", failed: "Stopped" };

function Runs({ data }: { data: EmailChecks }) {
  const { stateOf } = useClientStates();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Latest checks</CardTitle>
        <CardDescription>The 10 most recent runs, all hotels.</CardDescription>
      </CardHeader>
      <CardContent>
        {data.runs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No mailbox check has run yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hotel</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Checked</TableHead>
                  <TableHead className="text-right">Don&apos;t exist</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.runs.map((run) => (
                  <TableRow key={`${run.ndid}-${run.startedAt}`}>
                    <TableCell className="max-w-64">
                      <span className="block truncate">{run.hotelName || run.ndid}</span>
                      <ClientStateBadge state={stateOf(run.ndid)} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDateTime(run.startedAt)}</TableCell>
                    <TableCell>{STATUS[run.status] ?? run.status}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {count.format(run.checked)}
                      {run.total > run.checked ? ` of ${count.format(run.total)}` : ""}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{count.format(run.missing)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatUsd(run.costUsd)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
