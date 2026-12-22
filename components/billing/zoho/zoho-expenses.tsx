"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { CircleAlert, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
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
import { SearchBox } from "@/components/ui/search-box";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { exactRupees } from "@/lib/api/billing-api";
import { zohoBooksExtrasApi, type BooksExpense, type ExpenseQuery } from "@/lib/api/zoho-books-extras-api";
import { useAuthStore } from "@/stores/auth-store";

import { BarList, MonthlyChart } from "./zoho-charts";
import { paiseFrom, ReasonDialog, SectionNote, useZohoDone } from "./zoho-extras-ui";
import { DateRange, Pager } from "./zoho-lists";
import { indiaToday, presetRange, PRESETS, type Preset, SmallTile, Tile } from "./zoho-overview";
import { CopyFreshness } from "./zoho-shell";

const PAGE_SIZE = 25;

/** Billing → Zoho Books → Expenses: what the company spends, against what it receives. */
export function ZohoExpenses({ canManage }: { canManage: boolean }) {
  const seesEveryClient = useAuthStore((s) => s.user?.allProperties ?? false);
  if (!seesEveryClient)
    return (
      <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
        Expenses are the company&apos;s own spending, so only staff who see every client can open them.
      </p>
    );
  return <Expenses canManage={canManage} />;
}

function Expenses({ canManage }: { canManage: boolean }) {
  const today = indiaToday();
  const [preset, setPreset] = useState<Preset>("this_fy");
  const [custom, setCustom] = useState(() => presetRange("this_month", today));
  const range = useMemo(() => (preset === "custom" ? custom : presetRange(preset, today)), [preset, custom, today]);
  const [adding, setAdding] = useState(false);
  const summary = useQuery({
    queryKey: ["zoho", "books", "expense-summary", range.from, range.to],
    queryFn: () => zohoBooksExtrasApi.expenseSummary(range.from, range.to),
  });
  const s = summary.data;

  return (
    <div className="flex flex-col gap-6">
      <CopyFreshness canManage={canManage} />
      <SectionNote section="expenses" noun="expenses" />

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
        {canManage && (
          <Button size="sm" className="ml-auto" onClick={() => setAdding(true)}>
            <Plus data-icon="inline-start" aria-hidden />
            Add expense
          </Button>
        )}
      </div>

      {summary.isError ? (
        <LoadFailed error={summary.error} onRetry={() => void summary.refetch()} />
      ) : !s ? (
        <TableLoading />
      ) : (
        <>
          {s.truncated && (
            <p className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400">
              <CircleAlert className="size-3.5" aria-hidden />
              Over 20,000 rows: the oldest are left out of these figures.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile label="Spent" value={s.totalPaise} note={`${s.count} expense${s.count === 1 ? "" : "s"}`} accent />
            <Tile label="Received from customers" value={s.collectedPaise} note="Payments recorded in Zoho" />
            <Tile
              label="Received − spent"
              value={s.netPaise}
              note={s.netPaise < 0 ? "More went out than came in" : "Before tax and salaries outside Zoho"}
              warn={s.netPaise < 0}
            />
            <SmallTile label="Biggest category" value={s.byCategory[0] ? `${s.byCategory[0].name} · ${exactRupees(s.byCategory[0].paise)}` : "—"} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Received and spent, by month</CardTitle>
                <CardDescription>The 12 months up to {range.to.slice(0, 7)}.</CardDescription>
              </CardHeader>
              <CardContent>
                <MonthlyChart
                  months={s.monthly}
                  series={[
                    { key: "collectedPaise", label: "Received" },
                    { key: "expensesPaise", label: "Spent" },
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Where it went</CardTitle>
                <CardDescription>Spent in the period, by category.</CardDescription>
              </CardHeader>
              <CardContent>
                <BarList
                  label="Spending by category"
                  rows={s.byCategory.map((c) => ({ key: c.name, name: c.name, paise: c.paise, note: `${c.count}×` }))}
                  empty="No expenses in this period."
                />
              </CardContent>
            </Card>
          </div>
        </>
      )}

      <ExpenseList canManage={canManage} />
      {adding && <AddExpenseDialog onClose={() => setAdding(false)} />}
    </div>
  );
}

function ExpenseList({ canManage }: { canManage: boolean }) {
  const [q, setQ] = useState<ExpenseQuery>({ category: "", search: "", from: "", to: "", page: 1, pageSize: PAGE_SIZE });
  const set = (changes: Partial<ExpenseQuery>) => setQ((old) => ({ ...old, page: 1, ...changes }));
  const list = useQuery({
    queryKey: ["zoho", "books", "expenses", q],
    queryFn: () => zohoBooksExtrasApi.expenses(q),
    placeholderData: keepPreviousData,
  });
  const categories = list.data?.categories ?? [];
  const pageTotal = (list.data?.items ?? []).reduce((sum, e) => sum + e.totalPaise, 0);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          items={[{ value: "", label: "Every category" }, ...categories.map((c) => ({ value: c, label: c }))]}
          value={q.category}
          onValueChange={(v) => set({ category: v ? String(v) : "" })}
        >
          <SelectTrigger className="w-52" aria-label="Category">
            <SelectValue placeholder="Every category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Every category</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <SearchBox onSearch={(search) => set({ search })} placeholder="Description, vendor or reference" size="sm" className="w-72" loading={list.isFetching} />
        <DateRange from={q.from} to={q.to} onChange={(from, to) => set({ from, to })} />
      </div>
      <Card>
        <CardContent>
          {list.isError ? (
            <LoadFailed error={list.error} onRetry={() => void list.refetch()} />
          ) : !list.data ? (
            <TableLoading />
          ) : list.data.items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No expenses match.</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>What for</TableHead>
                    <TableHead>Paid from</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead className="w-10">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.data.items.map((e) => (
                    <TableRow key={e.expenseId}>
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">{e.date}</TableCell>
                      <TableCell className="text-sm">{e.accountName || "—"}</TableCell>
                      <TableCell className="max-w-72 text-sm whitespace-normal">
                        {e.description || e.vendorName || "—"}
                        {(e.referenceNumber || e.customerName) && (
                          <span className="block text-xs text-muted-foreground">
                            {[e.referenceNumber && `ref ${e.referenceNumber}`, e.customerName && `for ${e.customerName}`].filter(Boolean).join(" · ")}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{e.paidThroughAccountName || "—"}</TableCell>
                      <TableCell className="text-right text-sm font-medium whitespace-nowrap tabular-nums">{exactRupees(e.totalPaise)}</TableCell>
                      <TableCell>{canManage && e.status !== "invoiced" && <DeleteExpense expense={e} />}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="flex justify-end border-t pt-2 text-sm">
                <span className="text-muted-foreground">This page:&nbsp;</span>
                <span className="font-medium tabular-nums">{exactRupees(pageTotal)}</span>
              </div>
              <Pager page={q.page} pageSize={q.pageSize} total={list.data.total} onPage={(page) => setQ((o) => ({ ...o, page }))} />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function DeleteExpense({ expense }: { expense: BooksExpense }) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <Button size="icon-sm" variant="ghost" onClick={() => setAsking(true)} aria-label={`Delete the ${exactRupees(expense.totalPaise)} expense of ${expense.date}`}>
        <Trash2 aria-hidden />
      </Button>
      {asking && (
        <ReasonDialog
          title={`Delete this ${exactRupees(expense.totalPaise)} expense?`}
          description={`${expense.accountName || "Expense"} on ${expense.date}${expense.description ? `: ${expense.description}` : ""}. It is deleted in Zoho Books too, and can't be brought back here.`}
          placeholder="Entered twice, wrong amount…"
          confirm="Delete expense"
          destructive
          run={(reason) => zohoBooksExtrasApi.deleteExpense(expense.expenseId, reason)}
          done="Expense deleted"
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}

function AddExpenseDialog({ onClose }: { onClose: () => void }) {
  const today = indiaToday();
  const options = useQuery({ queryKey: ["zoho", "books", "expense-options"], queryFn: () => zohoBooksExtrasApi.expenseOptions(), staleTime: 5 * 60_000 });
  const [accountId, setAccountId] = useState("");
  const [paidFrom, setPaidFrom] = useState("");
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [taxId, setTaxId] = useState("");
  const [inclusive, setInclusive] = useState(true);
  const [reference, setReference] = useState("");
  const [description, setDescription] = useState("");
  const amountPaise = paiseFrom(amount);
  const valid = Boolean(accountId && paidFrom) && Number.isFinite(amountPaise) && amountPaise >= 100 && date <= today;
  const run = useMutation({
    mutationFn: () =>
      zohoBooksExtrasApi.createExpense({
        accountId,
        paidThroughAccountId: paidFrom,
        date,
        amountPaise,
        taxId: taxId || null,
        isInclusiveTax: inclusive,
        referenceNumber: reference.trim(),
        description: description.trim(),
      }),
    ...useZohoDone(onClose, `${exactRupees(amountPaise)} expense added to Zoho`),
  });
  const o = options.data;
  const pick = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    items: { value: string; label: string }[],
    placeholder: string,
  ) => (
    <Select items={items} value={value} onValueChange={(v) => onChange(String(v ?? ""))}>
      <SelectTrigger className="w-full" aria-label={label}>
        <SelectValue placeholder={options.isPending ? "Loading…" : placeholder} />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add an expense</DialogTitle>
          <DialogDescription>Booked in Zoho Books with its category and the account it was paid from.</DialogDescription>
        </DialogHeader>
        {options.isError ? (
          <LoadFailed error={options.error} onRetry={() => void options.refetch()} />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel>Category</FieldLabel>
                {pick("Expense category", accountId, setAccountId, (o?.expense ?? []).map((a) => ({ value: a.accountId, label: a.name })), "Pick a category")}
              </Field>
              <Field>
                <FieldLabel>Paid from</FieldLabel>
                {pick("Paid from account", paidFrom, setPaidFrom, (o?.paidThrough ?? []).map((a) => ({ value: a.accountId, label: a.name })), "Bank, cash or card")}
              </Field>
              <Field>
                <FieldLabel htmlFor="ex-amount">Amount (₹)</FieldLabel>
                <Input id="ex-amount" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel>Date</FieldLabel>
                <DatePicker value={date} onChange={setDate} aria-label="Expense date" />
                {date > today && <FieldDescription className="text-destructive">Not in the future.</FieldDescription>}
              </Field>
              <Field>
                <FieldLabel>GST</FieldLabel>
                {pick(
                  "GST",
                  taxId,
                  setTaxId,
                  [{ value: "", label: "No GST" }, ...(o?.taxes ?? []).map((t) => ({ value: t.id, label: `${t.name} (${t.percentage}%)` }))],
                  "No GST",
                )}
                {taxId && (
                  <label className="mt-1 flex items-center gap-2 text-xs">
                    <Checkbox checked={inclusive} onCheckedChange={(v) => setInclusive(v === true)} />
                    The amount already includes GST
                  </label>
                )}
              </Field>
              <Field>
                <FieldLabel htmlFor="ex-ref">Reference</FieldLabel>
                <Input id="ex-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} placeholder="Bill or receipt no." />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="ex-desc">What for</FieldLabel>
              <Input id="ex-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={100} placeholder="Google Ads top-up, office rent…" />
              <FieldDescription>Zoho keeps up to 100 characters.</FieldDescription>
            </Field>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid || run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            Add {valid ? exactRupees(amountPaise) : "expense"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
