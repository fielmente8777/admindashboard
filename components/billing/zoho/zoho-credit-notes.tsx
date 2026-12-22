"use client";

import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Ban, HandCoins, LoaderCircle, MoreHorizontal, Plus, ReceiptText, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SearchBox } from "@/components/ui/search-box";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { exactRupees } from "@/lib/api/billing-api";
import { zohoApi } from "@/lib/api/zoho-api";
import { MODE_LABELS, PAYMENT_MODES, zohoBooksApi, type PaymentMode } from "@/lib/api/zoho-books-api";
import {
  CREDIT_NOTE_FILTERS,
  CREDIT_STATUS_LABELS,
  zohoBooksExtrasApi,
  type BooksCreditNote,
  type CreditNoteFilter,
  type CreditNoteQuery,
} from "@/lib/api/zoho-books-extras-api";

import { CustomerPicker, paiseFrom, Pills, ReasonDialog, SectionNote, useZohoDone, type PickedCustomer } from "./zoho-extras-ui";
import { ClientLine, DateRange, Pager } from "./zoho-lists";
import { indiaToday, SmallTile, Tile } from "./zoho-overview";
import { CopyFreshness } from "./zoho-shell";

const PAGE_SIZE = 25;

const FILTER_LABELS: Record<CreditNoteFilter, string> = {
  all: "All",
  open: "Credit left",
  closed: "Used up",
  draft: "Drafts",
  void: "Void",
};

const STYLE: Record<string, string> = {
  open: "border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-300",
  closed: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300",
  draft: "border-border bg-muted text-muted-foreground",
  void: "border-border bg-muted text-muted-foreground line-through",
};

function CreditBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={cn("font-medium", STYLE[status])}>
      {CREDIT_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

/** Billing → Zoho Books → Credit notes: money owed back to customers, and what was done with it. */
export function ZohoCreditNotes({ canManage }: { canManage: boolean }) {
  const [q, setQ] = useState<CreditNoteQuery>({ status: "all", search: "", from: "", to: "", page: 1, pageSize: PAGE_SIZE });
  const [creating, setCreating] = useState(false);
  const set = (changes: Partial<CreditNoteQuery>) => setQ((old) => ({ ...old, page: 1, ...changes }));
  const notes = useQuery({
    queryKey: ["zoho", "books", "credit-notes", q],
    queryFn: () => zohoBooksExtrasApi.creditNotes(q),
    placeholderData: keepPreviousData,
  });
  const s = notes.data?.summary;

  return (
    <div className="flex flex-col gap-4">
      <CopyFreshness canManage={canManage} />
      <SectionNote section="credit_notes" noun="credit notes" />
      {s && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile
            label="Credit still owed"
            value={s.openBalancePaise}
            note={`${s.openCount} credit note${s.openCount === 1 ? "" : "s"} with credit left to use or refund`}
            accent
          />
          <Tile label="Credited in all" value={s.issuedPaise} note={`${s.issuedCount} issued`} />
          <SmallTile label="Drafts" value={String(s.draftCount)} />
          <SmallTile label="Void" value={String(s.voidCount)} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Pills options={CREDIT_NOTE_FILTERS} value={q.status} labels={FILTER_LABELS} onChange={(status) => set({ status })} label="Which credit notes" />
        <SearchBox onSearch={(search) => set({ search })} placeholder="Number, customer or reference" size="sm" className="w-64" loading={notes.isFetching} />
        <DateRange from={q.from} to={q.to} onChange={(from, to) => set({ from, to })} />
        {canManage && (
          <Button size="sm" className="ml-auto" onClick={() => setCreating(true)}>
            <Plus data-icon="inline-start" aria-hidden />
            New credit note
          </Button>
        )}
      </div>

      <Card>
        <CardContent>
          {notes.isError ? (
            <LoadFailed error={notes.error} onRetry={() => void notes.refetch()} />
          ) : !notes.data ? (
            <TableLoading />
          ) : notes.data.items.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">No credit notes match.</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Credit note</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Credit left</TableHead>
                    <TableHead className="w-10">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {notes.data.items.map((n) => (
                    <TableRow key={n.creditNoteId}>
                      <TableCell className="text-sm whitespace-nowrap tabular-nums">{n.date}</TableCell>
                      <TableCell className="text-sm">
                        <span className="font-medium">{n.number}</span>
                        {n.referenceNumber && <span className="block text-xs text-muted-foreground">{n.referenceNumber}</span>}
                      </TableCell>
                      <TableCell className="max-w-56 text-sm whitespace-normal">
                        {n.customerName}
                        <ClientLine client={n.client} />
                      </TableCell>
                      <TableCell>
                        <CreditBadge status={n.status} />
                      </TableCell>
                      <TableCell className="text-right text-sm whitespace-nowrap tabular-nums">{exactRupees(n.totalPaise)}</TableCell>
                      <TableCell className={cn("text-right text-sm whitespace-nowrap tabular-nums", n.balancePaise > 0 && "font-medium")}>
                        {n.balancePaise > 0 ? exactRupees(n.balancePaise) : "—"}
                      </TableCell>
                      <TableCell>{canManage && <CreditNoteActions note={n} />}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Pager page={q.page} pageSize={q.pageSize} total={notes.data.total} onPage={(page) => setQ((o) => ({ ...o, page }))} />
            </>
          )}
        </CardContent>
      </Card>
      {creating && <NewCreditNoteDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

type Asking = "apply" | "refund" | "void" | null;

function CreditNoteActions({ note }: { note: BooksCreditNote }) {
  const [asking, setAsking] = useState<Asking>(null);
  const hasCredit = note.balancePaise > 0 && !["void", "draft"].includes(note.status);
  const untouched = note.status !== "void" && note.balancePaise === note.totalPaise;
  if (!hasCredit && !untouched) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${note.number}`} />}>
          <MoreHorizontal aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {hasCredit && (
            <>
              <DropdownMenuItem onClick={() => setAsking("apply")}>
                <ReceiptText aria-hidden />
                Use on an invoice
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setAsking("refund")}>
                <Undo2 aria-hidden />
                Refund to the customer
              </DropdownMenuItem>
            </>
          )}
          {untouched && (
            <>
              {hasCredit && <DropdownMenuSeparator />}
              <DropdownMenuItem variant="destructive" onClick={() => setAsking("void")}>
                <Ban aria-hidden />
                Void credit note
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {asking === "apply" && <ApplyDialog note={note} onClose={() => setAsking(null)} />}
      {asking === "refund" && <RefundDialog note={note} onClose={() => setAsking(null)} />}
      {asking === "void" && (
        <ReasonDialog
          title={`Void ${note.number}?`}
          description={`${note.customerName} won't have this ${exactRupees(note.totalPaise)} credit any more. It can't be undone here: you'd make a new credit note.`}
          placeholder="Made twice, wrong customer…"
          confirm="Void credit note"
          destructive
          run={(reason) => zohoBooksExtrasApi.voidCreditNote(note.creditNoteId, reason)}
          done={`${note.number} is void`}
          onClose={() => setAsking(null)}
        />
      )}
    </>
  );
}

/** The customer's invoices that still have money due (to use credit on). */
function useOpenInvoices(customerId: string | null) {
  return useQuery({
    queryKey: ["zoho", "books", "invoices", "open-for", customerId],
    queryFn: () =>
      zohoBooksApi.invoices({
        status: "unpaid",
        search: "",
        from: "",
        to: "",
        sort: "due_date",
        order: "asc",
        page: 1,
        pageSize: 50,
        customerId: customerId!,
      }),
    enabled: Boolean(customerId),
  });
}

function ApplyDialog({ note, onClose }: { note: BooksCreditNote; onClose: () => void }) {
  const invoices = useOpenInvoices(note.customerId);
  const [invoiceId, setInvoiceId] = useState("");
  const [amount, setAmount] = useState("");
  const invoice = invoices.data?.items.find((i) => i.invoiceId === invoiceId);
  const max = invoice ? Math.min(note.balancePaise, invoice.balancePaise) : note.balancePaise;
  const amountPaise = paiseFrom(amount);
  const valid = Boolean(invoice) && Number.isFinite(amountPaise) && amountPaise >= 100 && amountPaise <= max;
  const run = useMutation({
    mutationFn: () => zohoBooksExtrasApi.applyCreditNote(note.creditNoteId, invoiceId, amountPaise),
    ...useZohoDone(onClose, `${exactRupees(amountPaise)} of ${note.number} used on ${invoice?.number ?? "the invoice"}`),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Use {note.number} on an invoice</DialogTitle>
          <DialogDescription>
            {exactRupees(note.balancePaise)} of credit is left. It pays an invoice of {note.customerName}; a plan invoice that becomes
            paid renews the plan.
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel>Invoice</FieldLabel>
          {invoices.isPending ? (
            <p className="text-sm text-muted-foreground">Loading their invoices…</p>
          ) : (invoices.data?.items.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">{note.customerName} has no invoice with money due.</p>
          ) : (
            <Select
              items={invoices.data!.items.map((i) => ({ value: i.invoiceId, label: `${i.number} · ${exactRupees(i.balancePaise)} due` }))}
              value={invoiceId}
              onValueChange={(v) => {
                const picked = invoices.data!.items.find((i) => i.invoiceId === v);
                setInvoiceId(String(v ?? ""));
                if (picked) setAmount(String(Math.min(note.balancePaise, picked.balancePaise) / 100));
              }}
            >
              <SelectTrigger className="w-full" aria-label="Invoice">
                <SelectValue placeholder="Pick an invoice" />
              </SelectTrigger>
              <SelectContent>
                {invoices.data!.items.map((i) => (
                  <SelectItem key={i.invoiceId} value={i.invoiceId}>
                    {i.number} · {exactRupees(i.balancePaise)} due{i.dueDate ? ` by ${i.dueDate}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="cn-amount">Amount (₹)</FieldLabel>
          <Input id="cn-amount" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={!invoice} />
          {invoice && amountPaise > max && (
            <FieldDescription className="text-destructive">At most {exactRupees(max)}.</FieldDescription>
          )}
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid || run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            Use {valid ? exactRupees(amountPaise) : "credit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RefundDialog({ note, onClose }: { note: BooksCreditNote; onClose: () => void }) {
  const today = indiaToday();
  const accounts = useQuery({ queryKey: ["zoho", "books", "refund-accounts"], queryFn: () => zohoBooksExtrasApi.refundAccounts(), staleTime: 5 * 60_000 });
  const [amount, setAmount] = useState(String(note.balancePaise / 100));
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<PaymentMode>("banktransfer");
  const [fromAccountId, setFrom] = useState("");
  const [reference, setReference] = useState("");
  const [noteText, setNoteText] = useState("");
  const amountPaise = paiseFrom(amount);
  const valid = Number.isFinite(amountPaise) && amountPaise >= 100 && amountPaise <= note.balancePaise && date <= today && Boolean(fromAccountId);
  const run = useMutation({
    mutationFn: () =>
      zohoBooksExtrasApi.refundCreditNote(note.creditNoteId, {
        amountPaise,
        date,
        mode,
        fromAccountId,
        referenceNumber: reference.trim(),
        note: noteText.trim(),
      }),
    ...useZohoDone(onClose, `${exactRupees(amountPaise)} refund recorded on ${note.number}`),
  });
  const paidThrough = accounts.data?.paidThrough ?? [];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Refund {note.number}</DialogTitle>
          <DialogDescription>
            Records money paid back to {note.customerName} in Zoho. Send the money from the bank yourself; this only books it.{" "}
            {exactRupees(note.balancePaise)} of credit is left.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="rf-amount">Amount (₹)</FieldLabel>
            <Input id="rf-amount" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            {amountPaise > note.balancePaise && <FieldDescription className="text-destructive">More than the credit left.</FieldDescription>}
          </Field>
          <Field>
            <FieldLabel>Paid on</FieldLabel>
            <DatePicker value={date} onChange={setDate} aria-label="Paid on" />
            {date > today && <FieldDescription className="text-destructive">Not in the future.</FieldDescription>}
          </Field>
          <Field>
            <FieldLabel>Paid from</FieldLabel>
            <Select items={paidThrough.map((a) => ({ value: a.accountId, label: a.name }))} value={fromAccountId} onValueChange={(v) => setFrom(String(v ?? ""))}>
              <SelectTrigger className="w-full" aria-label="Paid from account">
                <SelectValue placeholder={accounts.isPending ? "Loading…" : "Bank or cash account"} />
              </SelectTrigger>
              <SelectContent>
                {paidThrough.map((a) => (
                  <SelectItem key={a.accountId} value={a.accountId}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {accounts.isError && <FieldDescription className="text-destructive">{accounts.error.message}</FieldDescription>}
          </Field>
          <Field>
            <FieldLabel>How</FieldLabel>
            <Select items={PAYMENT_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))} value={mode} onValueChange={(v) => v && setMode(v as PaymentMode)}>
              <SelectTrigger className="w-full" aria-label="Refund method">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_MODES.map((m) => (
                  <SelectItem key={m} value={m}>
                    {MODE_LABELS[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="rf-ref">Reference</FieldLabel>
            <Input id="rf-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={50} placeholder="UTR, cheque no." />
          </Field>
          <Field>
            <FieldLabel htmlFor="rf-note">Note in Zoho</FieldLabel>
            <Input id="rf-note" value={noteText} onChange={(e) => setNoteText(e.target.value)} maxLength={500} placeholder="Optional" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid || run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            <HandCoins data-icon="inline-start" aria-hidden />
            Record refund
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface Line {
  description: string;
  amount: string;
}

/**
 * A new credit note. From an invoice's menu it starts with that customer and invoice, and can
 * use the credit on it straight away.
 */
export function NewCreditNoteDialog({
  onClose,
  start,
}: {
  onClose: () => void;
  start?: { customer: PickedCustomer; invoiceId: string; invoiceNumber: string; amountPaise: number };
}) {
  const today = indiaToday();
  const [customer, setCustomer] = useState<PickedCustomer | null>(start?.customer ?? null);
  const [date, setDate] = useState(today);
  const [reference, setReference] = useState(start ? `For ${start.invoiceNumber}` : "");
  const [lines, setLines] = useState<Line[]>([{ description: "", amount: start ? String(start.amountPaise / 100) : "" }]);
  const [taxId, setTaxId] = useState("");
  const [notes, setNotes] = useState("");
  const [apply, setApply] = useState(Boolean(start));
  const [applyTo, setApplyTo] = useState(start?.invoiceId ?? "");
  const taxes = useQuery({ queryKey: ["zoho", "taxes"], queryFn: () => zohoApi.taxes(), staleTime: 5 * 60_000 });
  const invoices = useOpenInvoices(customer?.contactId ?? null);

  const parsed = lines.map((l) => ({ description: l.description.trim(), amountPaise: paiseFrom(l.amount) }));
  const linesOk = parsed.every((l) => l.description.length >= 2 && Number.isFinite(l.amountPaise) && l.amountPaise >= 100);
  const subtotal = parsed.reduce((s, l) => s + (Number.isFinite(l.amountPaise) ? l.amountPaise : 0), 0);
  const tax = taxes.data?.find((t) => t.id === taxId);
  const total = Math.round(subtotal * (1 + (tax?.percentage ?? 0) / 100));
  const valid = Boolean(customer) && linesOk && date <= today && (!apply || Boolean(applyTo));

  const run = useMutation({
    mutationFn: () =>
      zohoBooksExtrasApi.createCreditNote({
        customerId: customer!.contactId,
        date,
        referenceNumber: reference.trim(),
        lines: parsed,
        taxId: taxId || null,
        notes: notes.trim(),
        applyToInvoiceId: apply ? applyTo : null,
      }),
    ...useZohoDone(onClose, (result) => {
      const r = result as Awaited<ReturnType<typeof zohoBooksExtrasApi.createCreditNote>>;
      if (r.applyError) {
        toast.warning(`${r.creditNote.number} was made, but using it on the invoice didn't work: ${r.applyError}`);
        return `${r.creditNote.number} made`;
      }
      return r.applied
        ? `${r.creditNote.number} made, ${exactRupees(r.applied.amountPaise)} used on ${r.applied.invoice?.number ?? "the invoice"}`
        : `${r.creditNote.number} made for ${exactRupees(r.creditNote.totalPaise)}`;
    }),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>New credit note</DialogTitle>
          <DialogDescription>
            Money {customer?.name ?? "a customer"} is owed back: a refund, a downgrade, a discount after the invoice. Use it on an invoice or
            refund it later.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 flex min-h-0 flex-col gap-4 overflow-y-auto px-1">
          <Field>
            <FieldLabel>Customer</FieldLabel>
            {start ? (
              <p className="rounded-lg border px-3 py-2 text-sm">{start.customer.name}</p>
            ) : (
              <CustomerPicker
                value={customer}
                onChange={(c) => {
                  setCustomer(c);
                  setApplyTo("");
                }}
              />
            )}
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>Date</FieldLabel>
              <DatePicker value={date} onChange={setDate} aria-label="Credit note date" />
              {date > today && <FieldDescription className="text-destructive">Not in the future.</FieldDescription>}
            </Field>
            <Field>
              <FieldLabel htmlFor="cn-ref">Reference</FieldLabel>
              <Input id="cn-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={50} placeholder="Optional" />
            </Field>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">What the credit is for</legend>
            {lines.map((line, i) => (
              <div key={i} className="flex items-start gap-2">
                <Input
                  value={line.description}
                  onChange={(e) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, description: e.target.value } : l)))}
                  maxLength={500}
                  placeholder="Refund for unused months"
                  aria-label={`Line ${i + 1} reason`}
                  className="flex-1"
                />
                <Input
                  type="number"
                  min={1}
                  step="0.01"
                  value={line.amount}
                  onChange={(e) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, amount: e.target.value } : l)))}
                  placeholder="₹"
                  aria-label={`Line ${i + 1} amount in rupees`}
                  className="w-32"
                />
                {lines.length > 1 && (
                  <Button size="icon" variant="ghost" onClick={() => setLines((ls) => ls.filter((_, k) => k !== i))} aria-label={`Remove line ${i + 1}`}>
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </div>
            ))}
            {lines.length < 20 && (
              <Button size="sm" variant="ghost" className="self-start" onClick={() => setLines((ls) => [...ls, { description: "", amount: "" }])}>
                <Plus data-icon="inline-start" aria-hidden />
                Add a line
              </Button>
            )}
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel>GST</FieldLabel>
              <Select
                items={[{ value: "", label: "No GST" }, ...(taxes.data ?? []).map((t) => ({ value: t.id, label: `${t.name} (${t.percentage}%)` }))]}
                value={taxId}
                onValueChange={(v) => setTaxId(String(v ?? ""))}
              >
                <SelectTrigger className="w-full" aria-label="GST">
                  <SelectValue placeholder="No GST" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">No GST</SelectItem>
                  {(taxes.data ?? []).map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} ({t.percentage}%)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>Added on top. Credit for a GST invoice usually carries the same GST.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="cn-notes">Note on the credit note</FieldLabel>
              <Input id="cn-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Optional" />
            </Field>
          </div>

          {customer && (
            <div className="flex flex-col gap-2 rounded-xl border p-3">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox checked={apply} onCheckedChange={(v) => setApply(v === true)} />
                Use it on an invoice straight away
              </label>
              {apply &&
                (start ? (
                  <p className="text-xs text-muted-foreground">On {start.invoiceNumber}, as much as is due.</p>
                ) : invoices.isPending ? (
                  <p className="text-xs text-muted-foreground">Loading their invoices…</p>
                ) : (invoices.data?.items.length ?? 0) === 0 ? (
                  <p className="text-xs text-muted-foreground">{customer.name} has no invoice with money due.</p>
                ) : (
                  <Select
                    items={invoices.data!.items.map((i) => ({ value: i.invoiceId, label: `${i.number} · ${exactRupees(i.balancePaise)} due` }))}
                    value={applyTo}
                    onValueChange={(v) => setApplyTo(String(v ?? ""))}
                  >
                    <SelectTrigger className="w-full" aria-label="Invoice to use it on">
                      <SelectValue placeholder="Pick an invoice" />
                    </SelectTrigger>
                    <SelectContent>
                      {invoices.data!.items.map((i) => (
                        <SelectItem key={i.invoiceId} value={i.invoiceId}>
                          {i.number} · {exactRupees(i.balancePaise)} due
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ))}
            </div>
          )}
        </div>
        <DialogFooter className="items-center">
          <span className="mr-auto text-sm text-muted-foreground tabular-nums">
            Total {exactRupees(total)}
            {tax ? ` incl. ${tax.percentage}% GST` : ""}
          </span>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid || run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            Make credit note
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
