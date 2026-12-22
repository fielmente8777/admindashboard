"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { SearchBox } from "@/components/ui/search-box";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { exactRupees, rupeesFromPaise } from "@/lib/api/billing-api";
import {
  INVOICE_FILTERS,
  modeLabel,
  STATUS_LABELS,
  zohoBooksApi,
  type BooksClient,
  type InvoiceFilter,
  type InvoiceQuery,
  type InvoiceSort,
  type PaymentQuery,
} from "@/lib/api/zoho-books-api";

import { InvoiceActions } from "./zoho-invoice-actions";
import { CopyFreshness } from "./zoho-shell";

const PAGE_SIZE = 25;

/** Status colours carry meaning, so each also says its name in text. */
const STATUS_STYLE: Record<string, string> = {
  paid: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300",
  overdue: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-300",
  partially_paid: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300",
  draft: "border-border bg-muted text-muted-foreground",
  void: "border-border bg-muted text-muted-foreground line-through",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={cn("font-medium", STATUS_STYLE[status])}>
      {STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

export function ClientLine({ client }: { client: BooksClient }) {
  return client ? (
    <Link href={`/clients/${client.ndid}`} className="block text-xs text-brand-navy hover:underline">
      {client.hotelName ?? client.ndid}
    </Link>
  ) : (
    <span className="block text-xs text-muted-foreground">not linked</span>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between gap-2 pt-3 text-xs text-muted-foreground">
      <span>
        {total === 0 ? "None" : `${((page - 1) * pageSize + 1).toLocaleString("en-IN")}–${Math.min(page * pageSize, total).toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")}`}
      </span>
      <span className="flex items-center gap-1">
        <Button size="icon-sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft aria-hidden />
        </Button>
        <span className="px-1 tabular-nums">
          {page} / {pages}
        </span>
        <Button size="icon-sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight aria-hidden />
        </Button>
      </span>
    </div>
  );
}

export function DateRange({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  return (
    <div className="flex items-center gap-1.5 text-sm">
      <DatePicker value={from} onChange={(v) => onChange(v, to)} placeholder="From" aria-label="Dated from" className="w-36" />
      <span className="text-muted-foreground">–</span>
      <DatePicker value={to} onChange={(v) => onChange(from, v)} placeholder="To" aria-label="Dated to" className="w-36" />
      {(from || to) && (
        <Button size="icon-sm" variant="ghost" onClick={() => onChange("", "")} aria-label="Clear dates">
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}

const FILTER_LABELS: Record<InvoiceFilter, string> = {
  all: "All",
  unpaid: "Still due",
  overdue: "Overdue",
  partially_paid: "Partly paid",
  paid: "Paid",
  draft: "Drafts",
  void: "Void",
};

/** Billing → Zoho Books → Invoices: every invoice, filtered, with the actions on each. */
export function ZohoInvoices({ canManage }: { canManage: boolean }) {
  const params = useSearchParams();
  const startStatus = params.get("status");
  const [q, setQ] = useState<InvoiceQuery>({
    status: INVOICE_FILTERS.includes(startStatus as InvoiceFilter) ? (startStatus as InvoiceFilter) : "all",
    search: "",
    from: "",
    to: "",
    sort: "date",
    order: "desc",
    page: 1,
    pageSize: PAGE_SIZE,
  });
  const set = (changes: Partial<InvoiceQuery>) => setQ((old) => ({ ...old, page: 1, ...changes }));
  const invoices = useQuery({
    queryKey: ["zoho", "books", "invoices", q],
    queryFn: () => zohoBooksApi.invoices(q),
    placeholderData: keepPreviousData,
  });
  const sortBy = (sort: InvoiceSort) =>
    set({ sort, order: q.sort === sort && q.order === "desc" ? "asc" : "desc" });

  return (
    <div className="flex flex-col gap-4">
      <CopyFreshness canManage={canManage} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-xl border p-1" role="group" aria-label="Which invoices">
          {INVOICE_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={q.status === f}
              onClick={() => set({ status: f })}
              className={cn(
                "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
                q.status === f ? "bg-brand-navy text-white" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {FILTER_LABELS[f]}
            </button>
          ))}
        </div>
        <SearchBox
          onSearch={(search) => set({ search })}
          placeholder="Invoice number, customer or reference"
          size="sm"
          className="w-72"
          loading={invoices.isFetching}
        />
        <DateRange from={q.from} to={q.to} onChange={(from, to) => set({ from, to })} />
      </div>

      <Card>
        <CardContent>
          {invoices.isError ? (
            <LoadFailed error={invoices.error} onRetry={() => void invoices.refetch()} />
          ) : !invoices.data ? (
            <TableLoading />
          ) : invoices.data.items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No invoices match.</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <SortHead label="Date" sort="date" q={q} onSort={sortBy} />
                    <TableHead>Invoice</TableHead>
                    <SortHead label="Customer" sort="customer" q={q} onSort={sortBy} />
                    <TableHead>Status</TableHead>
                    <SortHead label="Due" sort="due_date" q={q} onSort={sortBy} />
                    <SortHead label="Total" sort="total" q={q} onSort={sortBy} right />
                    <SortHead label="Still due" sort="balance" q={q} onSort={sortBy} right />
                    <TableHead className="w-10">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.data.items.map((inv) => (
                    <TableRow key={inv.invoiceId}>
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">{inv.date}</TableCell>
                      <TableCell className="text-sm">
                        {inv.invoiceUrl ? (
                          <a href={inv.invoiceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-navy hover:underline">
                            {inv.number} <ExternalLink className="size-3" aria-hidden />
                          </a>
                        ) : (
                          <span className="font-medium">{inv.number}</span>
                        )}
                        {inv.referenceNumber && <span className="block text-xs text-muted-foreground">{inv.referenceNumber}</span>}
                      </TableCell>
                      <TableCell className="max-w-56 text-sm whitespace-normal">
                        {inv.customerName}
                        <ClientLine client={inv.client} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={inv.displayStatus} />
                        {inv.remindersSent > 0 && (
                          <span className="mt-0.5 block text-[11px] text-muted-foreground">
                            {inv.remindersSent} reminder{inv.remindersSent === 1 ? "" : "s"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">{inv.dueDate || "—"}</TableCell>
                      <TableCell className="text-right text-sm whitespace-nowrap tabular-nums">{exactRupees(inv.totalPaise)}</TableCell>
                      <TableCell className={cn("text-right text-sm whitespace-nowrap tabular-nums", inv.balancePaise > 0 && "font-medium")}>
                        {inv.balancePaise > 0 ? exactRupees(inv.balancePaise) : "—"}
                        {inv.writeOffPaise > 0 && (
                          <span className="block text-[11px] font-normal text-muted-foreground">{rupeesFromPaise(inv.writeOffPaise)} written off</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <InvoiceActions invoice={inv} canManage={canManage} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pager page={q.page} pageSize={q.pageSize} total={invoices.data.total} onPage={(page) => setQ((o) => ({ ...o, page }))} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SortHead({
  label,
  sort,
  q,
  onSort,
  right,
}: {
  label: string;
  sort: InvoiceSort;
  q: InvoiceQuery;
  onSort: (s: InvoiceSort) => void;
  right?: boolean;
}) {
  const active = q.sort === sort;
  const Arrow = q.order === "asc" ? ArrowUp : ArrowDown;
  return (
    <TableHead className={cn(right && "text-right")} aria-sort={active ? (q.order === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(sort)} className={cn("inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground")}>
        {label}
        {active && <Arrow className="size-3" aria-hidden />}
      </button>
    </TableHead>
  );
}

/** Billing → Zoho Books → Payments: every customer payment, by date. */
export function ZohoPayments({ canManage }: { canManage: boolean }) {
  const [q, setQ] = useState<PaymentQuery>({ mode: "", search: "", from: "", to: "", page: 1, pageSize: PAGE_SIZE });
  const set = (changes: Partial<PaymentQuery>) => setQ((old) => ({ ...old, page: 1, ...changes }));
  const payments = useQuery({
    queryKey: ["zoho", "books", "payments", q],
    queryFn: () => zohoBooksApi.payments(q),
    placeholderData: keepPreviousData,
  });
  const modes = payments.data?.modes ?? [];
  const pageTotal = (payments.data?.items ?? []).reduce((s, p) => s + p.amountPaise, 0);

  return (
    <div className="flex flex-col gap-4">
      <CopyFreshness canManage={canManage} />
      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={[{ value: "", label: "Every method" }, ...modes.map((m) => ({ value: m, label: modeLabel(m) }))]}
          value={q.mode}
          onValueChange={(v) => set({ mode: v ? String(v) : "" })}
        >
          <SelectTrigger className="w-44" aria-label="Payment method">
            <SelectValue placeholder="Every method" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Every method</SelectItem>
            {modes.map((m) => (
              <SelectItem key={m} value={m}>
                {modeLabel(m)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <SearchBox
          onSearch={(search) => set({ search })}
          placeholder="Customer, payment or invoice number, reference"
          size="sm"
          className="w-80"
          loading={payments.isFetching}
        />
        <DateRange from={q.from} to={q.to} onChange={(from, to) => set({ from, to })} />
      </div>
      <Card>
        <CardContent>
          {payments.isError ? (
            <LoadFailed error={payments.error} onRetry={() => void payments.refetch()} />
          ) : !payments.data ? (
            <TableLoading />
          ) : payments.data.items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No payments match.</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Payment</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>For invoices</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.data.items.map((p) => (
                    <TableRow key={p.paymentId}>
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">{p.date}</TableCell>
                      <TableCell className="text-sm">
                        <span className="font-medium">{p.number}</span>
                        {p.referenceNumber && <span className="block text-xs text-muted-foreground">{p.referenceNumber}</span>}
                      </TableCell>
                      <TableCell className="max-w-56 text-sm whitespace-normal">
                        {p.customerName}
                        <ClientLine client={p.client} />
                      </TableCell>
                      <TableCell className="text-sm">{modeLabel(p.mode)}</TableCell>
                      <TableCell className="max-w-48 text-xs whitespace-normal text-muted-foreground">
                        {p.invoiceNumbers || "—"}
                        {p.unusedPaise > 0 && <span className="block text-amber-700 dark:text-amber-400">{exactRupees(p.unusedPaise)} not applied yet</span>}
                      </TableCell>
                      <TableCell className="text-right text-sm font-medium whitespace-nowrap tabular-nums">{exactRupees(p.amountPaise)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="flex justify-end border-t pt-2 text-sm">
                <span className="text-muted-foreground">This page:&nbsp;</span>
                <span className="font-medium tabular-nums">{exactRupees(pageTotal)}</span>
              </div>
              <Pager page={q.page} pageSize={q.pageSize} total={payments.data.total} onPage={(page) => setQ((o) => ({ ...o, page }))} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
