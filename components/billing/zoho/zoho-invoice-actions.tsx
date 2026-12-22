"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban, BellRing, Copy, ExternalLink, FileCheck2, HandCoins, LoaderCircle, MoreHorizontal, ReceiptText, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
import { DatePicker } from "@/components/ui/date-picker";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { exactRupees } from "@/lib/api/billing-api";
import { MODE_LABELS, PAYMENT_MODES, zohoBooksApi, type BooksInvoice, type PaymentMode } from "@/lib/api/zoho-books-api";

import { NewCreditNoteDialog } from "./zoho-credit-notes";
import { indiaToday } from "./zoho-overview";

type Asking = "remind" | "mark_sent" | "void" | "write_off" | "payment" | "credit" | null;

const isOpen = (i: BooksInvoice) => i.balancePaise > 0 && !["draft", "void"].includes(i.status);

/**
 * The ⋯ menu on an invoice row. Every action that touches money opens a dialog first (never a
 * browser pop-up); gian-new checks Zoho's latest state again before acting, and logs it.
 */
export function InvoiceActions({ invoice, canManage }: { invoice: BooksInvoice; canManage: boolean }) {
  const [asking, setAsking] = useState<Asking>(null);
  const open = isOpen(invoice);
  const untouched = invoice.balancePaise === invoice.totalPaise;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${invoice.number}`} />}>
          <MoreHorizontal aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {invoice.invoiceUrl && (
            <>
              <DropdownMenuItem onClick={() => window.open(invoice.invoiceUrl!, "_blank", "noopener")}>
                <ExternalLink aria-hidden />
                Open the customer&apos;s page
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => void navigator.clipboard.writeText(invoice.invoiceUrl!).then(() => toast.success("Payment link copied"))}
              >
                <Copy aria-hidden />
                Copy payment link
              </DropdownMenuItem>
            </>
          )}
          {canManage && (
            <>
              {invoice.invoiceUrl && <DropdownMenuSeparator />}
              {invoice.status === "draft" && (
                <DropdownMenuItem onClick={() => setAsking("mark_sent")}>
                  <Send aria-hidden />
                  Mark as sent
                </DropdownMenuItem>
              )}
              {open && (
                <>
                  <DropdownMenuItem onClick={() => setAsking("remind")}>
                    <BellRing aria-hidden />
                    Send payment reminder
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setAsking("payment")}>
                    <HandCoins aria-hidden />
                    Record a payment
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setAsking("credit")}>
                    <ReceiptText aria-hidden />
                    Make a credit note
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setAsking("write_off")}>
                    <FileCheck2 aria-hidden />
                    Write off what is due
                  </DropdownMenuItem>
                </>
              )}
              {invoice.status !== "void" && untouched && (
                <DropdownMenuItem variant="destructive" onClick={() => setAsking("void")}>
                  <Ban aria-hidden />
                  Void invoice
                </DropdownMenuItem>
              )}
            </>
          )}
          {!invoice.invoiceUrl && !canManage && (
            <DropdownMenuItem disabled>Nothing to do here</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {asking === "remind" && <ConfirmDialog invoice={invoice} kind="remind" onClose={() => setAsking(null)} />}
      {asking === "mark_sent" && <ConfirmDialog invoice={invoice} kind="mark_sent" onClose={() => setAsking(null)} />}
      {asking === "void" && <ReasonDialog invoice={invoice} kind="void" onClose={() => setAsking(null)} />}
      {asking === "write_off" && <ReasonDialog invoice={invoice} kind="write_off" onClose={() => setAsking(null)} />}
      {asking === "payment" && <PaymentDialog invoice={invoice} onClose={() => setAsking(null)} />}
      {asking === "credit" && (
        <NewCreditNoteDialog
          onClose={() => setAsking(null)}
          start={{
            customer: { contactId: invoice.customerId, name: invoice.customerName },
            invoiceId: invoice.invoiceId,
            invoiceNumber: invoice.number,
            amountPaise: invoice.balancePaise,
          }}
        />
      )}
    </>
  );
}

function useDone(onClose: () => void, message: string) {
  const queryClient = useQueryClient();
  return {
    onSuccess: () => {
      // invoices, payments, figures, and the plan renewals list
      void queryClient.invalidateQueries({ queryKey: ["zoho"] });
      toast.success(message);
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  };
}

function ConfirmDialog({ invoice, kind, onClose }: { invoice: BooksInvoice; kind: "remind" | "mark_sent"; onClose: () => void }) {
  const run = useMutation({
    mutationFn: () => (kind === "remind" ? zohoBooksApi.remind(invoice.invoiceId) : zohoBooksApi.markSent(invoice.invoiceId)),
    ...useDone(onClose, kind === "remind" ? "Reminder sent by Zoho" : "Marked as sent"),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{kind === "remind" ? `Remind ${invoice.customerName}?` : `Mark ${invoice.number} as sent?`}</DialogTitle>
          <DialogDescription>
            {kind === "remind"
              ? `Zoho emails its payment reminder for ${invoice.number} (${exactRupees(invoice.balancePaise)} due) to the customer's contacts in Zoho, with the reminder text set in Zoho. One reminder per invoice every 12 hours from here.`
              : "Zoho stops treating it as a draft: it counts as invoiced and can be paid. Nothing is emailed."}
          </DialogDescription>
        </DialogHeader>
        {kind === "remind" && invoice.remindersSent > 0 && (
          <p className="text-sm text-muted-foreground">
            Zoho has sent {invoice.remindersSent} reminder{invoice.remindersSent === 1 ? "" : "s"} for it
            {invoice.lastReminderSentDate ? `, the last on ${invoice.lastReminderSentDate}` : ""}.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            {kind === "remind" ? "Send reminder" : "Mark as sent"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReasonDialog({ invoice, kind, onClose }: { invoice: BooksInvoice; kind: "void" | "write_off"; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const run = useMutation({
    mutationFn: () =>
      kind === "void" ? zohoBooksApi.void(invoice.invoiceId, reason) : zohoBooksApi.writeOff(invoice.invoiceId, reason),
    ...useDone(onClose, kind === "void" ? `${invoice.number} is void` : `${exactRupees(invoice.balancePaise)} written off`),
  });
  const ok = reason.trim().length >= 3;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {kind === "void" ? `Void ${invoice.number}?` : `Write off ${exactRupees(invoice.balancePaise)} on ${invoice.number}?`}
          </DialogTitle>
          <DialogDescription>
            {kind === "void"
              ? `${invoice.customerName} won't owe its ${exactRupees(invoice.totalPaise)} any more and it leaves the figures. Its payment link stops working. Zoho can't undo a void here: you'd make a new invoice.`
              : `The customer won't be asked for this money again; Zoho books it as bad debt. It can be undone in Zoho Books.`}
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="zb-reason">Why</FieldLabel>
          <Input
            id="zb-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder={kind === "void" ? "Made by mistake, wrong plan…" : "Hotel closed, agreed discount…"}
            autoFocus
          />
          <FieldDescription>Saved in the activity log with your name.</FieldDescription>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={kind === "void" ? "destructive" : "default"} disabled={!ok || run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            {kind === "void" ? "Void invoice" : "Write off"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentDialog({ invoice, onClose }: { invoice: BooksInvoice; onClose: () => void }) {
  const today = indiaToday();
  const [amount, setAmount] = useState(String(invoice.balancePaise / 100));
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<PaymentMode>("banktransfer");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const amountPaise = Math.round(Number(amount) * 100);
  const valid = Number.isFinite(amountPaise) && amountPaise >= 100 && amountPaise <= invoice.balancePaise && date <= today;
  const run = useMutation({
    mutationFn: () =>
      zohoBooksApi.recordPayment(invoice.invoiceId, { amountPaise, date, mode, referenceNumber: reference.trim(), note: note.trim() }),
    ...useDone(
      onClose,
      amountPaise === invoice.balancePaise ? `${invoice.number} is paid. A plan invoice renews the plan by itself.` : "Payment recorded",
    ),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Record a payment for {invoice.number}</DialogTitle>
          <DialogDescription>
            Money {invoice.customerName} paid outside Zoho&apos;s payment page (bank transfer, UPI, cheque, cash).{" "}
            {exactRupees(invoice.balancePaise)} is still due.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="zb-amount">Amount (₹)</FieldLabel>
            <Input id="zb-amount" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
            {amountPaise > invoice.balancePaise && <FieldDescription className="text-destructive">More than what is due.</FieldDescription>}
          </Field>
          <Field>
            <FieldLabel>Received on</FieldLabel>
            <DatePicker value={date} onChange={setDate} aria-label="Received on" />
            {date > today && <FieldDescription className="text-destructive">Not in the future.</FieldDescription>}
          </Field>
          <Field>
            <FieldLabel>How</FieldLabel>
            <Select
              items={PAYMENT_MODES.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
              value={mode}
              onValueChange={(v) => v && setMode(v as PaymentMode)}
            >
              <SelectTrigger className="w-full" aria-label="Payment method">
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
            <FieldDescription>UPI: pick Bank transfer and put the UPI reference below.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="zb-ref">Reference</FieldLabel>
            <Input id="zb-ref" value={reference} onChange={(e) => setReference(e.target.value)} maxLength={50} placeholder="UTR, cheque no." />
          </Field>
        </div>
        <Field>
          <FieldLabel htmlFor="zb-note">Note in Zoho</FieldLabel>
          <Input id="zb-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Optional" />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!valid || run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            Record {Number.isFinite(amountPaise) && amountPaise > 0 ? exactRupees(amountPaise) : "payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
