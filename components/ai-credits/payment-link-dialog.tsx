"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, Copy, ExternalLink, LoaderCircle, Mail, MessageCircle, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { aiCreditsApi, inr, type PaymentLink, type PaymentLinkChannel } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

const EXPIRY = [3, 7, 15, 30];
const rupees = (paise: number) => inr(paise / 100, paise % 100 ? 2 : 0);

/** What the link buys, in the words the hotel sees. */
export const linkWhat = (l: Pick<PaymentLink, "packageId" | "packageName" | "credits">) =>
  l.packageId ? `${l.packageName} package (${inr(l.credits, 0)} of AI credits)` : `${inr(l.credits, 0)} of AI credits`;

/** The message for "Share on WhatsApp": staff send it from their own WhatsApp. */
export const shareText = (l: PaymentLink) =>
  [
    `Hello ${l.hotelName ?? ""},`.replace(" ,", ","),
    `Here is your payment link to recharge your Eazotel AI wallet with ${linkWhat(l)}: ${rupees(l.totalPaise)} (GST included).`,
    `Pay here: ${l.url}`,
    `The link works until ${formatDateTime(l.expiresAt)}. The credits are added as soon as you pay.`,
  ].join("\n");

export const waShareUrl = (l: PaymentLink, phone?: string) =>
  `https://wa.me/${(phone ?? "").replace(/[^\d]/g, "")}?text=${encodeURIComponent(shareText(l))}`;

/**
 * Make an AI wallet payment link for one client (a package or any amount, + GST), then send it:
 * email or WhatsApp from Eazotel, copy it, or share it from staff's own WhatsApp.
 * `ndid` given: that client; left out: pick one first.
 */
export function PaymentLinkDialog({
  ndid: givenNdid,
  hotelName: givenName,
  link: existing,
  onClose,
}: {
  ndid?: string;
  hotelName?: string | null;
  /** an open link to send again */
  link?: PaymentLink;
  onClose: () => void;
}) {
  const [link, setLink] = useState<PaymentLink | null>(existing ?? null);
  const [client, setClient] = useState<{ ndid: string; name: string | null } | null>(
    givenNdid ? { ndid: givenNdid, name: givenName ?? null } : existing ? { ndid: existing.ndid, name: existing.hotelName } : null,
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{link ? "Send the payment link" : "New AI wallet payment link"}</DialogTitle>
          <DialogDescription>
            {client ? (client.name ?? client.ndid) : "Pick the client"}
            {link
              ? ` · ${linkWhat(link)} · ${rupees(link.totalPaise)} with GST`
              : ". The hotel pays on Razorpay's page, no login needed; the credits, GST invoice and receipt follow by themselves."}
          </DialogDescription>
        </DialogHeader>
        {!client ? (
          <ClientPicker onPick={setClient} />
        ) : !link ? (
          <CreateStep ndid={client.ndid} onCreated={setLink} onCancel={onClose} />
        ) : (
          <SendStep link={link} onSent={setLink} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ClientPicker({ onPick }: { onPick: (c: { ndid: string; name: string | null }) => void }) {
  const [search, setSearch] = useState("");
  const found = useQuery({
    queryKey: ["ai-credits", "link-client-search", search],
    queryFn: () => aiCreditsApi.clients({ search, limit: 8 }),
    enabled: search.trim().length >= 2,
  });
  return (
    <div className="space-y-3">
      <Field>
        <FieldLabel htmlFor="link-client">Client</FieldLabel>
        <Input
          id="link-client"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Hotel name, email or ndid"
        />
      </Field>
      {found.isFetching && <LoaderCircle className="size-4 animate-spin text-muted-foreground" />}
      <ul className="max-h-64 divide-y overflow-y-auto rounded-md border empty:hidden">
        {(found.data?.items ?? []).map((c) => (
          <li key={c.ndid}>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
              onClick={() => onPick({ ndid: c.ndid, name: c.hotelName })}
            >
              <span className="truncate font-medium">{c.hotelName ?? c.ndid}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{inr(c.wallet.available, 0)} in wallet</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CreateStep({ ndid, onCreated, onCancel }: { ndid: string; onCreated: (l: PaymentLink) => void; onCancel: () => void }) {
  const queryClient = useQueryClient();
  const packages = useQuery({ queryKey: ["ai-credits", "packages"], queryFn: () => aiCreditsApi.packages() });
  const sellable = useMemo(
    () => (packages.data ?? []).filter((p) => p.status === "active" && p.currency === "INR").sort((a, b) => a.sortOrder - b.sortOrder || a.price - b.price),
    [packages.data],
  );
  const [choice, setChoice] = useState<string>("custom");
  const [amount, setAmount] = useState(1000);
  const [days, setDays] = useState(7);
  const [note, setNote] = useState("");
  const pack = sellable.find((p) => p.id === choice);

  const create = useMutation({
    mutationFn: () =>
      aiCreditsApi.createPaymentLink({
        ndid,
        ...(pack ? { packageId: pack.id } : { amount }),
        expiresInDays: days,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (l) => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits", "payment-links"] });
      toast.success("Payment link made");
      onCreated(l);
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">What it buys</legend>
        {sellable.map((p) => (
          <Option key={p.id} checked={choice === p.id} onSelect={() => setChoice(p.id)}>
            <span className="font-medium">{p.name}</span>
            <span className="text-muted-foreground"> · adds {inr(p.credits, 0)} to the wallet</span>
            {p.credits > p.price * 1.5 && (
              <Badge className="ml-2 bg-amber-50 text-amber-800">gives {Math.round(p.credits / p.price)}× its price</Badge>
            )}
            <span className="float-right tabular-nums">{inr(p.price, 0)} + GST</span>
          </Option>
        ))}
        <Option checked={choice === "custom"} onSelect={() => setChoice("custom")}>
          <span className="font-medium">Any amount</span>
          <span className="text-muted-foreground"> · added to the wallet ₹ for ₹</span>
        </Option>
        {choice === "custom" && (
          <Field>
            <FieldLabel htmlFor="link-amount">Amount (₹, before GST)</FieldLabel>
            <Input id="link-amount" type="number" min={1} step={1} value={amount} onChange={(e) => setAmount(Math.floor(Number(e.target.value)))} required />
          </Field>
        )}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="link-days">Works for</FieldLabel>
          <select
            id="link-days"
            className="h-9 rounded-md border bg-background px-3 text-sm"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {EXPIRY.map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="link-note">Note in the email (optional)</FieldLabel>
          <Input id="link-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="As discussed on the call" />
        </Field>
      </div>
      <FieldDescription>GST is added on top. The exact total shows once the link is made.</FieldDescription>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={create.isPending || (choice === "custom" && !(amount >= 1))}>
          {create.isPending && <LoaderCircle className="size-4 animate-spin" />}
          Make the link
        </Button>
      </DialogFooter>
    </form>
  );
}

function Option({ checked, onSelect, children }: { checked: boolean; onSelect: () => void; children: React.ReactNode }) {
  return (
    <label
      className={cn(
        "block cursor-pointer rounded-lg border px-3 py-2 text-sm transition",
        checked ? "border-brand-navy bg-muted/60" : "hover:bg-muted/40",
      )}
    >
      <input type="radio" className="sr-only" checked={checked} onChange={onSelect} />
      {checked && <Check className="mr-1.5 inline size-4 text-brand-navy" aria-hidden />}
      {children}
    </label>
  );
}

function SendStep({ link, onSent, onClose }: { link: PaymentLink; onSent: (l: PaymentLink) => void; onClose: () => void }) {
  const queryClient = useQueryClient();
  const contacts = useQuery({ queryKey: ["ai-credits", "link-contacts", link.ndid], queryFn: () => aiCreditsApi.linkContacts(link.ndid) });
  const status = useQuery({ queryKey: ["ai-credits", "payment-links", "status"], queryFn: () => aiCreditsApi.paymentLinks({ limit: 1 }) });
  const [emails, setEmails] = useState<string>("");
  const [phones, setPhones] = useState<string>("");
  const [copied, setCopied] = useState(false);
  // fill the boxes once the hotel's contacts arrive
  const [filled, setFilled] = useState(false);
  if (contacts.data && !filled) {
    setFilled(true);
    setEmails(contacts.data.emails.join(", "));
    setPhones(contacts.data.phones.join(", "));
  }
  const list = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);

  const send = useMutation({
    mutationFn: (channel: PaymentLinkChannel) =>
      aiCreditsApi.sendPaymentLink(link.id, { channel, to: list(channel === "email" ? emails : phones) }),
    onSuccess: ({ results, link: after }) => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits", "payment-links"] });
      onSent(after);
      const ok = results.filter((r) => r.ok);
      const bad = results.filter((r) => !r.ok);
      if (ok.length) toast.success(`Sent to ${ok.map((r) => r.to).join(", ")}`);
      for (const r of bad) toast.error(`${r.to}: ${r.error ?? "not sent"}`);
    },
    onError: (e) => toast.error(e.message),
  });
  const whatsappReady = status.data?.whatsappReady ?? false;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
        <a href={link.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-mono text-sm hover:underline">
          {link.url}
        </a>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void navigator.clipboard.writeText(link.url).then(() => {
              setCopied(true);
              toast.success("Link copied");
            })
          }
        >
          {copied ? <Check className="size-4" /> : <Copy className="size-4" />} Copy
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {rupees(link.taxablePaise)} + GST {link.gstPercent}% {rupees(link.gstPaise)} = {rupees(link.totalPaise)} · works until{" "}
        {formatDateTime(link.expiresAt)}
      </p>

      <Field>
        <FieldLabel htmlFor="link-emails">Email to</FieldLabel>
        <div className="flex gap-2">
          <Input id="link-emails" value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="desk@hotel.com, owner@hotel.com" />
          <Button onClick={() => send.mutate("email")} disabled={send.isPending || !list(emails).length}>
            <Mail className="size-4" aria-hidden /> Send
          </Button>
        </div>
      </Field>

      <Field>
        <FieldLabel htmlFor="link-phones">WhatsApp to</FieldLabel>
        <div className="flex gap-2">
          <Input id="link-phones" value={phones} onChange={(e) => setPhones(e.target.value)} placeholder="+91 98765 43210" />
          <Button
            onClick={() => send.mutate("whatsapp")}
            disabled={send.isPending || !whatsappReady || !list(phones).length}
            title={whatsappReady ? "From the Eazotel WhatsApp number" : "WhatsApp from Eazotel is not set up on the server"}
          >
            <Send className="size-4" aria-hidden /> From Eazotel
          </Button>
          <Button variant="outline" render={<a href={waShareUrl(link, list(phones)[0])} target="_blank" rel="noreferrer" />} nativeButton={false}>
            <MessageCircle className="size-4" aria-hidden /> Share
          </Button>
        </div>
        <FieldDescription>
          &ldquo;From Eazotel&rdquo; sends the approved template ai_credit_payment_link from the Eazotel number. &ldquo;Share&rdquo; opens
          WhatsApp on this computer or phone with the message ready.
        </FieldDescription>
      </Field>

      {link.sends.length > 0 && (
        <ul className="space-y-1 text-xs text-muted-foreground" aria-label="Sent so far">
          {link.sends.map((s, i) => (
            <li key={i}>
              {s.ok ? "Sent" : "Not sent"} by {s.channel === "email" ? "email" : "WhatsApp"} to {s.to} · {formatDateTime(s.at)}
              {s.error && ` · ${s.error}`}
            </li>
          ))}
        </ul>
      )}

      <DialogFooter>
        <Button variant="outline" render={<a href={link.url} target="_blank" rel="noreferrer" />} nativeButton={false}>
          <ExternalLink className="size-4" aria-hidden /> Open the pay page
        </Button>
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </div>
  );
}
