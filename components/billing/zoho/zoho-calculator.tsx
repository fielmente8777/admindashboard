"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Copy, FilePlus2 } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";

import { LoadFailed } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { billingApi, exactRupees } from "@/lib/api/billing-api";
import { zohoBooksApi, type Quote } from "@/lib/api/zoho-books-api";

import { ClientPicker } from "../client-picker";
import { NewInvoiceDialog, NO_USERS, PlanFields, UserFields, type Client, type Users } from "../zoho-page";

const KIND_TEXT: Record<Quote["kind"], string> = {
  new: "New subscription, starting today",
  renew: "Renewal: starts when the current period ends",
  change: "Plan change: the unused part of the current period is taken off",
  addon: "Add-ons on the current plan",
};

/**
 * Billing → Zoho Books → Calculator: the exact price the hotel's plans page would charge
 * (gian-new's own checkout quote: cycle discount, offer, plan-change credit, GST), for a client
 * or for a new hotel. Nothing is saved; "Invoice this in Zoho" makes the invoice.
 */
export function ZohoCalculator({ canManage, connected }: { canManage: boolean; connected: boolean }) {
  const [client, setClient] = useState<Client | null>(null);
  const [planId, setPlanId] = useState("");
  const [months, setMonths] = useState(12);
  const [users, setUsers] = useState<Users>(NO_USERS);
  const [offer, setOffer] = useState("");
  const [invoicing, setInvoicing] = useState(false);
  const choice = useDeferredValue({
    ndid: client?.ndid ?? null,
    planId,
    cycleMonths: months,
    addonCodes: [] as string[],
    seats: users.seats,
    frontDeskSeats: users.frontDeskSeats,
    offerCode: offer.trim() || null,
  });
  const quote = useQuery({
    queryKey: ["zoho", "books", "quote", choice],
    queryFn: () => zohoBooksApi.quote(choice),
    enabled: Boolean(choice.planId),
    placeholderData: (previous) => previous,
  });
  const q = quote.data;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>What to price</CardTitle>
            <CardDescription>The same price the hotel sees on its plans page.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Field>
              <FieldLabel>Client</FieldLabel>
              <ClientPicker value={client} onChange={setClient} />
              <FieldDescription>
                {client ? (
                  <button type="button" className="text-brand-navy hover:underline" onClick={() => setClient(null)}>
                    Price it for a new hotel instead
                  </button>
                ) : (
                  "Empty: a new hotel. With a client, their renewal date, plan-change credit and offers count."
                )}
              </FieldDescription>
            </Field>
            <PlanFields planId={planId} months={months} onPlan={setPlanId} onMonths={setMonths} />
            <UserFields users={users} onChange={setUsers} />
            <Field>
              <FieldLabel htmlFor="calc-offer">Offer code</FieldLabel>
              <Input id="calc-offer" value={offer} onChange={(e) => setOffer(e.target.value.toUpperCase())} placeholder="Optional" maxLength={40} />
            </Field>
          </CardContent>
        </Card>
        <GstCalculator />
      </div>

      <Card className="h-fit lg:sticky lg:top-4">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>Price</CardTitle>
            <CardDescription>{q ? KIND_TEXT[q.kind] : "Pick a plan to see the price."}</CardDescription>
          </div>
          {q && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(breakdownText(q, client)).then(() => toast.success("Price copied"))}>
                <Copy data-icon="inline-start" aria-hidden />
                Copy
              </Button>
              {canManage && connected && client && !q.offerError && (
                <Button size="sm" onClick={() => setInvoicing(true)}>
                  <FilePlus2 data-icon="inline-start" aria-hidden />
                  Invoice this in Zoho
                </Button>
              )}
            </div>
          )}
        </CardHeader>
        <CardContent>
          {!planId ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Pick a plan and a period.</p>
          ) : quote.isError ? (
            <LoadFailed error={quote.error} onRetry={() => void quote.refetch()} />
          ) : !q ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <Breakdown q={q} stale={quote.isFetching} />
          )}
        </CardContent>
      </Card>

      {invoicing && client && (
        <NewInvoiceDialog onClose={() => setInvoicing(false)} start={{ client, planId, months, users }} />
      )}
    </div>
  );
}

function Row({ label, value, minus, strong }: { label: string; value: number; minus?: boolean; strong?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4 py-1.5 text-sm", strong && "text-base font-semibold")}>
      <span>{label}</span>
      <span className="tabular-nums">
        {minus && value > 0 ? "− " : ""}
        {exactRupees(value)}
      </span>
    </div>
  );
}

function Breakdown({ q, stale }: { q: Quote; stale: boolean }) {
  return (
    <div className={cn("transition-opacity", stale && "opacity-60")} aria-busy={stale}>
      <div className="mb-3 rounded-xl bg-muted/60 p-4">
        <div className="text-xs text-muted-foreground">Total with GST</div>
        <div className="text-3xl font-semibold tracking-tight tabular-nums">{exactRupees(q.totalPaise)}</div>
        <div className="mt-1 text-xs text-muted-foreground">
          {q.plan.name} · {q.cycleLabel} · {new Date(q.periodStart).toLocaleDateString("en-IN")} → {new Date(q.periodEnd).toLocaleDateString("en-IN")}
          {q.bonusDays > 0 && ` (+${q.bonusDays} days from credit)`}
        </div>
      </div>
      <div className="divide-y">
        <div className="pb-1">
          {q.lines.map((l) => (
            <div key={`${l.kind}-${l.code}`} className="flex justify-between gap-4 py-1 text-sm text-muted-foreground">
              <span>{l.label}</span>
              <span className="tabular-nums">{exactRupees(l.monthlyPaise)} / month</span>
            </div>
          ))}
        </div>
        <div className="py-1">
          <Row label={`${exactRupees(q.monthlyPaise)} × ${q.cycleMonths} months`} value={q.grossPaise} />
          {q.cycleDiscountPaise > 0 && <Row label={`Period discount (${q.cycleDiscountPercent}%)`} value={q.cycleDiscountPaise} minus />}
          {q.offer && <Row label={`Offer ${q.offer.code}`} value={q.offer.discountPaise} minus />}
          {q.creditPaise > 0 && <Row label="Credit for the unused current period" value={q.creditPaise} minus />}
        </div>
        <div className="py-1">
          <Row label="Before GST" value={q.taxablePaise} />
          <Row label={`GST ${q.gstPercent}%`} value={q.gstPaise} />
          <Row label="Total" value={q.totalPaise} strong />
        </div>
        <div className="pt-2 text-xs text-muted-foreground">
          {q.users.full < 0 ? "Unlimited users" : `${q.users.full} full user${q.users.full === 1 ? "" : "s"}`}
          {q.users.frontDesk > 0 && `, ${q.users.frontDesk} front-desk`}. Each renewal after this: {exactRupees(q.renewalPaise)}.
        </div>
      </div>
      {q.offerError && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Offer not applied: {q.offerError}</p>}
    </div>
  );
}

function breakdownText(q: Quote, client: Client | null): string {
  return [
    `${client?.hotelName ?? "New hotel"}: ${q.plan.name}, ${q.cycleLabel}`,
    `${exactRupees(q.monthlyPaise)} × ${q.cycleMonths} = ${exactRupees(q.grossPaise)}`,
    q.cycleDiscountPaise ? `Period discount ${q.cycleDiscountPercent}%: −${exactRupees(q.cycleDiscountPaise)}` : null,
    q.offer ? `Offer ${q.offer.code}: −${exactRupees(q.offer.discountPaise)}` : null,
    q.creditPaise ? `Credit: −${exactRupees(q.creditPaise)}` : null,
    `Before GST: ${exactRupees(q.taxablePaise)}`,
    `GST ${q.gstPercent}%: ${exactRupees(q.gstPaise)}`,
    `Total: ${exactRupees(q.totalPaise)}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Add GST to a price, or take it out of a total, at the billing GST rate. */
function GstCalculator() {
  const catalogue = useQuery({ queryKey: ["billing", "catalogue"], queryFn: () => billingApi.catalogue() });
  const rate = catalogue.data?.settings.gstPercent ?? 18;
  const [amount, setAmount] = useState("");
  const [includes, setIncludes] = useState(false);
  const value = Number(amount);
  const paise = Number.isFinite(value) && value > 0 ? Math.round(value * 100) : 0;
  const base = includes ? Math.round((paise * 100) / (100 + rate)) : paise;
  const gst = includes ? paise - base : Math.round((paise * rate) / 100);
  return (
    <Card>
      <CardHeader>
        <CardTitle>GST calculator</CardTitle>
        <CardDescription>At {rate}%, the billing GST rate.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field className="w-44">
            <FieldLabel htmlFor="gst-amount">Amount (₹)</FieldLabel>
            <Input id="gst-amount" type="number" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </Field>
          <div className="flex gap-1 rounded-lg border p-1" role="group" aria-label="The amount is">
            {[
              { v: false, label: "before GST" },
              { v: true, label: "with GST" },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                aria-pressed={includes === o.v}
                onClick={() => setIncludes(o.v)}
                className={cn("rounded-md px-2.5 py-1 text-xs font-medium", includes === o.v ? "bg-brand-navy text-white" : "text-muted-foreground hover:bg-muted")}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 text-sm">
          {[
            { label: "Before GST", value: base },
            { label: `GST ${rate}%`, value: gst },
            { label: "Total", value: base + gst },
          ].map((c) => (
            <div key={c.label} className="rounded-lg bg-muted/60 px-3 py-2">
              <div className="text-xs text-muted-foreground">{c.label}</div>
              <div className="font-semibold tabular-nums">{exactRupees(c.value)}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
