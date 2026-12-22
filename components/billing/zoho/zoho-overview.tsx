"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowUpRight, CircleAlert } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { rupeesFromPaise } from "@/lib/api/billing-api";
import { modeLabel, STATUS_LABELS, zohoBooksApi, type AgingBucket } from "@/lib/api/zoho-books-api";

import { BarList, MonthlyChart } from "./zoho-charts";
import { CopyFreshness } from "./zoho-shell";

/** Today in India, YYYY-MM-DD */
export function indiaToday(): string {
  return new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);

export type Preset = "this_month" | "last_month" | "this_quarter" | "this_fy" | "last_fy" | "last_12" | "custom";

export const PRESETS: { value: Preset; label: string }[] = [
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "this_quarter", label: "This quarter" },
  { value: "this_fy", label: "This financial year" },
  { value: "last_fy", label: "Last financial year" },
  { value: "last_12", label: "Last 12 months" },
  { value: "custom", label: "Custom" },
];

/** The range for a preset. India's financial year runs April to March. */
export function presetRange(preset: Exclude<Preset, "custom">, today: string): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const month = m - 1;
  const fyStart = month >= 3 ? y : y - 1;
  switch (preset) {
    case "this_month":
      return { from: iso(y, month, 1), to: iso(y, month + 1, 0) };
    case "last_month":
      return { from: iso(y, month - 1, 1), to: iso(y, month, 0) };
    case "this_quarter": {
      // Indian quarters follow the financial year: Apr–Jun, Jul–Sep, Oct–Dec, Jan–Mar
      const q = Math.floor(((month + 9) % 12) / 3);
      const startMonth = (q * 3 + 3) % 12;
      const startYear = startMonth > month ? y - 1 : y;
      return { from: iso(startYear, startMonth, 1), to: iso(startYear, startMonth + 3, 0) };
    }
    case "this_fy":
      return { from: iso(fyStart, 3, 1), to: iso(fyStart + 1, 2, 31) };
    case "last_fy":
      return { from: iso(fyStart - 1, 3, 1), to: iso(fyStart, 2, 31) };
    case "last_12":
      return { from: iso(y, month - 11, 1), to: today };
  }
}

const AGING_LABELS: Record<AgingBucket, string> = {
  current: "Not due yet",
  "1-30": "1–30 days late",
  "31-60": "31–60 days late",
  "61-90": "61–90 days late",
  "90+": "Over 90 days late",
};

export function ZohoOverview({ canManage }: { canManage: boolean }) {
  const today = indiaToday();
  const [preset, setPreset] = useState<Preset>("this_fy");
  const [custom, setCustom] = useState(() => presetRange("this_month", today));
  const range = useMemo(() => (preset === "custom" ? custom : presetRange(preset, today)), [preset, custom, today]);
  const overview = useQuery({
    queryKey: ["zoho", "books", "overview", range.from, range.to],
    queryFn: () => zohoBooksApi.overview(range.from, range.to),
  });

  return (
    <div className="flex flex-col gap-6">
      <CopyFreshness canManage={canManage} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-xl border p-1" role="group" aria-label="Period">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              type="button"
              aria-pressed={preset === p.value}
              onClick={() => setPreset(p.value)}
              className={cn(
                "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                preset === p.value ? "bg-brand-navy text-white" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="flex items-center gap-2 text-sm">
            <DatePicker value={custom.from} onChange={(from) => setCustom((c) => ({ ...c, from }))} aria-label="From" className="w-40" />
            <span className="text-muted-foreground">to</span>
            <DatePicker value={custom.to} onChange={(to) => setCustom((c) => ({ ...c, to }))} aria-label="To" className="w-40" />
          </div>
        )}
        <span className="text-xs text-muted-foreground">
          {range.from} → {range.to}
        </span>
      </div>

      {overview.isError ? (
        <LoadFailed error={overview.error} onRetry={() => void overview.refetch()} />
      ) : !overview.data ? (
        <TableLoading />
      ) : (
        <Figures data={overview.data} />
      )}
    </div>
  );
}

function Figures({ data }: { data: NonNullable<Awaited<ReturnType<typeof zohoBooksApi.overview>>> }) {
  const t = data.totals;
  return (
    <>
      {data.truncated && (
        <p className="flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <CircleAlert className="size-4" aria-hidden /> More than 20,000 rows: the figures cover the newest only.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Collected" value={t.collectedPaise} note={`${t.paymentCount} payments in the period`} accent />
        <Tile label="Invoiced" value={t.invoicedPaise} note={`${t.invoiceCount} invoices, drafts and void left out`} />
        <Tile
          label="Still due"
          value={t.outstandingPaise}
          note={`${t.openCount} open invoices, as of today`}
          href="/billing/zoho/invoices?status=unpaid"
        />
        <Tile
          label="Overdue"
          value={t.overduePaise}
          note={`${t.overdueCount} past their due date`}
          href="/billing/zoho/invoices?status=overdue"
          warn={t.overdueCount > 0}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SmallTile label={`GST in invoiced (${t.gstPercent}%, worked out)`} value={rupeesFromPaise(t.gstEstimatePaise)} />
        <SmallTile label="Average collected a month (last 3 months)" value={rupeesFromPaise(t.avgMonthlyCollectedPaise)} />
        <SmallTile label="Collected ÷ invoiced" value={`${t.collectionRatePercent.toLocaleString("en-IN")}%`} />
        <SmallTile
          label="Written off · received, not yet applied"
          value={`${rupeesFromPaise(t.writtenOffPaise)} · ${rupeesFromPaise(t.unusedPaise)}`}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Invoiced and collected, month by month</CardTitle>
          <CardDescription>The 12 months up to the end of the period.</CardDescription>
        </CardHeader>
        <CardContent>
          <MonthlyChart months={data.monthly} />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>What is due, by how late</CardTitle>
            <CardDescription>Every open invoice, as of today.</CardDescription>
          </CardHeader>
          <CardContent>
            <BarList
              label="Money due by how late it is"
              empty="Nothing is due. Every sent invoice is paid."
              rows={data.aging.map((a) => ({
                key: a.bucket,
                name: AGING_LABELS[a.bucket],
                paise: a.paise,
                note: a.count ? `${a.count} invoice${a.count === 1 ? "" : "s"}` : undefined,
              }))}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>How customers paid</CardTitle>
            <CardDescription>Payments in the period, by method.</CardDescription>
          </CardHeader>
          <CardContent>
            <BarList
              label="Payments by method"
              empty="No payments in this period."
              rows={data.paymentModes.map((m) => ({
                key: m.mode,
                name: modeLabel(m.mode),
                paise: m.paise,
                note: `${m.count} payment${m.count === 1 ? "" : "s"}`,
              }))}
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Top customers</CardTitle>
            <CardDescription>By what was invoiced in the period; still due is as of today.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(data.statusCounts).map(([status, count]) => (
              <span key={status} className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
                {STATUS_LABELS[status] ?? status} <span className="font-medium text-foreground tabular-nums">{count}</span>
              </span>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {data.topCustomers.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No invoices in this period.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead className="text-right">Invoices</TableHead>
                  <TableHead className="text-right">Invoiced</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Still due</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.topCustomers.map((c) => (
                  <TableRow key={c.customerId || c.name}>
                    <TableCell className="text-sm">
                      <span className="font-medium">{c.name}</span>
                      {c.client ? (
                        <Link href={`/clients/${c.client.ndid}`} className="block text-xs text-brand-navy hover:underline">
                          {c.client.hotelName ?? c.client.ndid}
                        </Link>
                      ) : (
                        <span className="block text-xs text-muted-foreground">not linked to a client</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c.invoiceCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{rupeesFromPaise(c.invoicedPaise)}</TableCell>
                    <TableCell className="text-right tabular-nums">{rupeesFromPaise(c.paidPaise)}</TableCell>
                    <TableCell className={cn("text-right tabular-nums", c.outstandingPaise > 0 && "font-medium")}>
                      {rupeesFromPaise(c.outstandingPaise)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  );
}

/** A headline number: the hero of the dashboard, no chart needed. */
export function Tile({
  label,
  value,
  note,
  href,
  accent,
  warn,
}: {
  label: string;
  value: number;
  note: string;
  href?: string;
  accent?: boolean;
  warn?: boolean;
}) {
  const body = (
    <Card className={cn("h-full transition-colors", href && "hover:border-brand-navy/40", accent && "border-brand-navy/30")}>
      <CardContent className="flex h-full flex-col gap-1 py-1">
        <span className="flex items-center justify-between text-xs font-medium text-muted-foreground">
          {label}
          {href && <ArrowUpRight className="size-3.5" aria-hidden />}
        </span>
        <span className="text-2xl font-semibold tracking-tight tabular-nums">{rupeesFromPaise(value)}</span>
        <span className={cn("text-xs text-muted-foreground", warn && "flex items-center gap-1 text-amber-700 dark:text-amber-400")}>
          {warn && <CircleAlert className="size-3.5" aria-hidden />}
          {note}
        </span>
      </CardContent>
    </Card>
  );
  return href ? (
    <Link href={href} className="block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      {body}
    </Link>
  ) : (
    body
  );
}

export function SmallTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-base font-semibold tabular-nums">{value}</div>
    </div>
  );
}
