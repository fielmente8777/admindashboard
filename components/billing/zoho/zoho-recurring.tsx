"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { LoaderCircle, Pause, Play } from "lucide-react";
import { useState } from "react";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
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
import { SearchBox } from "@/components/ui/search-box";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { exactRupees } from "@/lib/api/billing-api";
import {
  everyText,
  RECURRING_FILTERS,
  RECURRING_STATUS_LABELS,
  zohoBooksExtrasApi,
  type BooksRecurring,
  type RecurringFilter,
  type RecurringQuery,
} from "@/lib/api/zoho-books-extras-api";

import { Pills, ReasonDialog, SectionNote, useZohoDone } from "./zoho-extras-ui";
import { ClientLine, Pager } from "./zoho-lists";
import { SmallTile, Tile } from "./zoho-overview";
import { CopyFreshness } from "./zoho-shell";

const PAGE_SIZE = 25;

const FILTER_LABELS: Record<RecurringFilter, string> = {
  all: "All",
  active: "Active",
  stopped: "Stopped",
  expired: "Ended",
};

const STYLE: Record<string, string> = {
  active: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300",
  stopped: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300",
  expired: "border-border bg-muted text-muted-foreground",
};

/**
 * Billing → Zoho Books → Recurring: the invoices Zoho makes by itself on a schedule. New ones are
 * set up in Zoho Books; here they can be followed, stopped and resumed.
 */
export function ZohoRecurring({ canManage }: { canManage: boolean }) {
  const [q, setQ] = useState<RecurringQuery>({ status: "all", search: "", page: 1, pageSize: PAGE_SIZE });
  const set = (changes: Partial<RecurringQuery>) => setQ((old) => ({ ...old, page: 1, ...changes }));
  const list = useQuery({
    queryKey: ["zoho", "books", "recurring", q],
    queryFn: () => zohoBooksExtrasApi.recurring(q),
    placeholderData: keepPreviousData,
  });
  const s = list.data?.summary;

  return (
    <div className="flex flex-col gap-4">
      <CopyFreshness canManage={canManage} />
      <SectionNote section="recurring" noun="recurring invoices" />
      {s && (
        <div className="grid gap-3 lg:grid-cols-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2">
            <Tile label="Billed in an average month" value={s.monthlyPaise} note={`${s.active} active recurring invoice${s.active === 1 ? "" : "s"}`} accent />
            <Tile label="Going out in the next 30 days" value={s.next30Days.paise} note={`${s.next30Days.count} invoice${s.next30Days.count === 1 ? "" : "s"}`} />
            <SmallTile label="Stopped" value={String(s.stopped)} />
            <SmallTile label="Ended" value={String(s.expired)} />
          </div>
          <Card size="sm">
            <CardHeader>
              <CardTitle>Goes out next</CardTitle>
              <CardDescription>Zoho makes and sends these by itself.</CardDescription>
            </CardHeader>
            <CardContent>
              {s.upcoming.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing scheduled.</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {s.upcoming.map((r) => (
                    <li key={r.recurringId} className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate">
                        <span className="tabular-nums text-muted-foreground">{r.nextInvoiceDate}</span> · {r.customerName}
                      </span>
                      <span className="font-medium tabular-nums">{exactRupees(r.totalPaise)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Pills options={RECURRING_FILTERS} value={q.status} labels={FILTER_LABELS} onChange={(status) => set({ status })} label="Which recurring invoices" />
        <SearchBox onSearch={(search) => set({ search })} placeholder="Name or customer" size="sm" className="w-64" loading={list.isFetching} />
        <span className="ml-auto text-xs text-muted-foreground">New recurring invoices are set up in Zoho Books.</span>
      </div>

      <Card>
        <CardContent>
          {list.isError ? (
            <LoadFailed error={list.error} onRetry={() => void list.refetch()} />
          ) : !list.data ? (
            <TableLoading />
          ) : list.data.items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No recurring invoices match.</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>How often</TableHead>
                    <TableHead>Next invoice</TableHead>
                    <TableHead>Last sent</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Each invoice</TableHead>
                    <TableHead className="w-24">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.data.items.map((r) => (
                    <TableRow key={r.recurringId} className={cn(r.status !== "active" && "text-muted-foreground")}>
                      <TableCell className="max-w-48 text-sm font-medium whitespace-normal">{r.name || "—"}</TableCell>
                      <TableCell className="max-w-56 text-sm whitespace-normal">
                        {r.customerName}
                        <ClientLine client={r.client} />
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {everyText(r.frequency, r.repeatEvery)}
                        {r.endDate && <span className="block text-xs text-muted-foreground">until {r.endDate}</span>}
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">{r.status === "active" ? r.nextInvoiceDate || "—" : "—"}</TableCell>
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">{r.lastSentDate || "—"}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn("font-medium", STYLE[r.status])}>
                          {RECURRING_STATUS_LABELS[r.status] ?? r.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right text-sm whitespace-nowrap tabular-nums">{exactRupees(r.totalPaise)}</TableCell>
                      <TableCell className="text-right">{canManage && <RecurringAction profile={r} />}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pager page={q.page} pageSize={q.pageSize} total={list.data.total} onPage={(page) => setQ((o) => ({ ...o, page }))} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function RecurringAction({ profile }: { profile: BooksRecurring }) {
  const [asking, setAsking] = useState(false);
  if (profile.status !== "active" && profile.status !== "stopped") return null;
  const stopping = profile.status === "active";
  return (
    <>
      <Button size="xs" variant="outline" onClick={() => setAsking(true)}>
        {stopping ? <Pause data-icon="inline-start" aria-hidden /> : <Play data-icon="inline-start" aria-hidden />}
        {stopping ? "Stop" : "Resume"}
      </Button>
      {asking &&
        (stopping ? (
          <ReasonDialog
            title={`Stop "${profile.name}"?`}
            description={`Zoho stops making ${exactRupees(profile.totalPaise)} invoices for ${profile.customerName} (${everyText(profile.frequency, profile.repeatEvery).toLowerCase()}). Invoices already sent stay. You can resume it later.`}
            placeholder="Client cancelled, moved to a plan…"
            confirm="Stop it"
            destructive
            run={(reason) => zohoBooksExtrasApi.stopRecurring(profile.recurringId, reason)}
            done={`"${profile.name}" is stopped`}
            onClose={() => setAsking(false)}
          />
        ) : (
          <ResumeDialog profile={profile} onClose={() => setAsking(false)} />
        ))}
    </>
  );
}

function ResumeDialog({ profile, onClose }: { profile: BooksRecurring; onClose: () => void }) {
  const run = useMutation({
    mutationFn: () => zohoBooksExtrasApi.resumeRecurring(profile.recurringId),
    ...useZohoDone(onClose, `"${profile.name}" is active again`),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Resume &ldquo;{profile.name}&rdquo;?</DialogTitle>
          <DialogDescription>
            Zoho starts making {exactRupees(profile.totalPaise)} invoices for {profile.customerName} again,{" "}
            {everyText(profile.frequency, profile.repeatEvery).toLowerCase()}. Zoho decides the next date.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            Resume
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
