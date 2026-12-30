"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, Coins, Copy, Gift, IndianRupee, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Stat } from "@/components/billing/billing-overview-page";
import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aiCreditsApi, inr, usd, utcDay, type PhaseRow, type ProfitView } from "@/lib/api/ai-credits-api";

import { AiCreditsNav, NoCreditsAccess } from "./ai-credits-nav";
import { Empty, Notice } from "./ai-usage-page";
import { ClientAiSheet } from "./client-ai-sheet";
import {
  count,
  DailyChart,
  margin,
  Money,
  MonthTable,
  PeriodTabs,
  pct,
  PhaseBadge,
  ProfitText,
  range,
  serviceLabel,
} from "./insight-parts";
import { RatesBar } from "./rates-bar";

/**
 * What AI earns us, in words a manager can follow: OpenAI's bill in $ and ₹, the free trial
 * (AI given to hotels before charging started) kept apart from paid use, what hotels were charged,
 * the profit of paid use, and the cash received. Per month, per day, per client and per feature;
 * a client opens in a side panel.
 */
export function AiProfitPage() {
  const canPricing = useCan("credits.pricing");
  const [days, setDays] = useState(30);
  const [open, setOpen] = useState<{ ndid: string; hotelName: string | null } | null>(null);
  const q = useQuery({
    queryKey: ["ai-credits", "profit", days],
    queryFn: () => aiCreditsApi.profit(days),
    enabled: canPricing,
    placeholderData: keepPreviousData,
  });
  if (!canPricing) return <NoCreditsAccess permission="credits.pricing" />;
  const p = q.data;
  const charging = p?.phases.charging ?? null;
  const free = p?.phases.free ?? null;

  return (
    <>
      <PageHeader
        title="AI credits"
        description="What AI costs us, what hotels are charged and the profit. The free trial is kept apart from paid use. Days are UTC."
      />
      <AiCreditsNav />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <PeriodTabs days={days} setDays={setDays} chargingFrom={p?.chargingFrom ?? null} />
        {p && <p className="text-xs text-muted-foreground">{range(p.from, p.to)}</p>}
      </div>

      {q.isError ? (
        <LoadFailed error={q.error} onRetry={() => void q.refetch()} />
      ) : !p ? (
        <TableLoading />
      ) : (
        <div className={cn("space-y-6", q.isPlaceholderData && "opacity-60 transition-opacity")}>
          <RatesBar rates={p} />

          {!p.chargingFrom && (
            <div role="status" className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">
              <b>AI has been free for hotels so far.</b> What it cost us is the free trial, given to let hotels try AI. It
              isn&apos;t a loss on sales. When hotels start paying, set that day with &ldquo;Change rate or day&rdquo; above:
              the profit of paid use is then counted from that day, apart from the trial.
            </div>
          )}
          {p.pricingMode === "flat" && charging && charging.profit < 0 && (
            <Notice>
              Since charging started, hotels paid a flat price per use that is below what the AI costs us. Switch to cost
              + margin in{" "}
              <Link href="/ai-credits/pricing" className="font-medium underline">
                Pricing &amp; packages
              </Link>{" "}
              so every use costs the hotel more than it costs us.
            </Notice>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Stat
              icon={Coins}
              label="AI cost to us"
              value={inr(p.totals.cost, 0)}
              hint={`${usd(p.totals.costUsd)} · OpenAI bill ${usd(p.totals.billedUsd)}`}
            />
            <Stat icon={Wallet} label="Charged to wallets" value={inr(p.totals.charged, 0)} hint={`${count.format(p.totals.uses)} AI uses`} />
            {charging ? (
              <Stat
                icon={charging.profit < 0 ? TrendingDown : TrendingUp}
                label="Profit on paid use"
                value={<ProfitText value={charging.profit} />}
                hint={`since ${utcDay(charging.from)} · margin ${pct(charging.marginPct)}`}
              />
            ) : (
              <Stat icon={Gift} label="Free trial cost" value={inr(free?.cost ?? 0, 0)} hint="AI given free to hotels" />
            )}
            <Stat
              icon={IndianRupee}
              label="Money received"
              value={inr(p.totals.paid, 0)}
              hint={`${count.format(p.totals.recharges)} recharges, before GST`}
            />
            <Stat icon={Gift} label="Free credits given" value={inr(p.totals.freeCredits, 0)} hint="added by staff" />
          </div>

          <Summary p={p} />

          {p.chargingFrom && (free || charging) && (
            <div className="grid gap-3 md:grid-cols-2">
              <PhaseCard row={free} p={p} />
              <PhaseCard row={charging} p={p} />
            </div>
          )}

          <Card>
            <CardHeader>
              <CardTitle>By month</CardTitle>
              <CardDescription>
                What the AI cost us in ₹ (and $), what hotels were charged, and what the same use is worth at{" "}
                {margin(p.marginMultiplier)}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MonthTable monthly={p.monthly} marginMultiplier={p.marginMultiplier} showPhases={Boolean(p.chargingFrom)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Per day</CardTitle>
              <CardDescription>What hotels&apos; wallets were charged next to what the AI cost us, in ₹</CardDescription>
            </CardHeader>
            <CardContent>
              <DailyChart daily={p.daily} showPhases={Boolean(p.chargingFrom)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>By client</CardTitle>
              <CardDescription>Highest AI cost first. Open a client to see its features, models, tokens and days.</CardDescription>
            </CardHeader>
            <CardContent>
              {p.clients.length === 0 ? (
                <Empty>No AI use in this period.</Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Client</TableHead>
                      <TableHead className="text-right">AI cost to us</TableHead>
                      {p.chargingFrom && <TableHead className="text-right">Free trial</TableHead>}
                      <TableHead className="text-right">Charged</TableHead>
                      <TableHead className="text-right">{p.chargingFrom ? "Profit on paid use" : "Profit"}</TableHead>
                      <TableHead className="text-right">At {margin(p.marginMultiplier)}</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {p.clients.map((c) => (
                      <TableRow
                        key={c.ndid}
                        className="cursor-pointer"
                        onClick={() => setOpen({ ndid: c.ndid, hotelName: c.hotelName })}
                      >
                        <TableCell className="max-w-60 truncate font-medium">
                          <button
                            type="button"
                            className="text-left hover:underline"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpen({ ndid: c.ndid, hotelName: c.hotelName });
                            }}
                          >
                            {c.hotelName ?? c.ndid}
                          </button>
                          {c.freeCredits > 0 && (
                            <span className="ml-2 text-xs font-normal text-muted-foreground">{inr(c.freeCredits, 0)} free credits</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Money inr={c.cost} usd={c.costUsd} />
                        </TableCell>
                        {p.chargingFrom && <TableCell className="text-right tabular-nums text-muted-foreground">{inr(c.freeCost, 0)}</TableCell>}
                        <TableCell className="text-right tabular-nums">{inr(c.charged, 0)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {p.chargingFrom ? (
                            c.chargingProfit === null ? (
                              <span className="text-muted-foreground">—</span>
                            ) : (
                              <ProfitText value={c.chargingProfit} />
                            )
                          ) : (
                            <span className="text-muted-foreground">free trial</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{inr(c.atMargin, 0)}</TableCell>
                        <TableCell className="text-right tabular-nums">{c.paid > 0 ? inr(c.paid, 0) : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>By feature</CardTitle>
                <CardDescription>Which AI features cost the most</CardDescription>
              </CardHeader>
              <CardContent>
                {p.services.length === 0 ? (
                  <Empty>No AI use in this period.</Empty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Feature</TableHead>
                        <TableHead className="text-right">Clients</TableHead>
                        <TableHead className="text-right">AI cost to us</TableHead>
                        <TableHead className="text-right">Charged</TableHead>
                        <TableHead className="text-right">At {margin(p.marginMultiplier)}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {p.services.map((s) => (
                        <TableRow key={s.service}>
                          <TableCell className="font-medium">{serviceLabel(s.service)}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.clients}</TableCell>
                          <TableCell className="text-right">
                            <Money inr={s.cost} usd={s.costUsd} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{inr(s.charged, 0)}</TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">{inr(s.atMargin, 0)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Packages sold</CardTitle>
                <CardDescription>Recharges paid in this period, before GST (payment links included)</CardDescription>
              </CardHeader>
              <CardContent>
                {p.packages.length === 0 ? (
                  <Empty>No recharge paid in this period.</Empty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Package</TableHead>
                        <TableHead className="text-right">Sold</TableHead>
                        <TableHead className="text-right">Received</TableHead>
                        <TableHead className="text-right">Credits given</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {p.packages.map((k) => (
                        <TableRow key={k.packageName}>
                          <TableCell className="font-medium">{k.packageName}</TableCell>
                          <TableCell className="text-right tabular-nums">{k.count}</TableCell>
                          <TableCell className="text-right tabular-nums">{inr(k.paid, 0)}</TableCell>
                          <TableCell className="text-right tabular-nums">{inr(k.credits, 0)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
      <ClientAiSheet client={open} days={days} onClose={() => setOpen(null)} />
    </>
  );
}

/** The period as lines a manager can read top to bottom, and copy. */
function Summary({ p }: { p: ProfitView }) {
  const [copied, setCopied] = useState(false);
  const free = p.phases.free;
  const charging = p.phases.charging;
  const rate = `₹${p.usdInrRate}/$${p.rateAssumed ? ", a typical rate: none set yet" : ""}`;
  const lines: { label: string; value: string; note?: string; strong?: boolean; indent?: boolean }[] = [
    { label: "OpenAI's bill", value: `${usd(p.totals.billedUsd)} = ${inr(p.totals.billed, 0)}`, note: rate },
    ...(p.totals.otherProviders > 0 ? [{ label: "Other AI providers", value: inr(p.totals.otherProviders, 0), note: "Sarvam, Anthropic… at our price" }] : []),
    ...(p.totals.estimated > 0
      ? [{ label: "Calls OpenAI hasn't billed yet", value: inr(p.totals.estimated, 0), note: "estimated: the bill syncs every 6 hours" }]
      : []),
    { label: "Total AI cost to us", value: `${inr(p.totals.cost, 0)} (${usd(p.totals.costUsd)})`, strong: true },
    ...(p.chargingFrom && free
      ? [{ label: `Free trial, ${range(free.from, free.to)}`, value: inr(free.cost, 0), note: "AI given free to hotels to try it", indent: true }]
      : []),
    ...(p.chargingFrom && charging
      ? [{ label: `Paid use, ${range(charging.from, charging.to)}`, value: inr(charging.cost, 0), indent: true }]
      : []),
    ...(p.totals.unattributed > 0
      ? [{ label: "Not linked to a client", value: inr(p.totals.unattributed, 0), note: "tests and background jobs", indent: true }]
      : []),
    {
      label: "Charged to hotels' wallets",
      value: inr(p.totals.charged, 0),
      note: `${count.format(p.totals.uses)} AI uses${p.totals.freeCredits > 0 ? ` · ${inr(p.totals.freeCredits, 0)} of free credits given by staff` : ""}`,
    },
    ...(charging
      ? [
          {
            label: "Profit on paid use",
            value: `${charging.profit < 0 ? "−" : ""}${inr(Math.abs(charging.profit), 0)}${charging.profit < 0 ? " (below cost)" : ""}`,
            note: `charged ${inr(charging.charged, 0)} − AI cost ${inr(charging.cost, 0)}`,
            strong: true,
          },
        ]
      : [{ label: "Profit", value: "Not charging yet", note: "everything above is the free trial", strong: true }]),
    {
      label: "Cash received",
      value: inr(p.totals.paid, 0),
      note: `${count.format(p.totals.recharges)} recharges, before GST${p.totals.gstCollected > 0 ? ` · ${inr(p.totals.gstCollected, 0)} GST on top` : ""}`,
    },
    {
      label: `All this use at ${margin(p.marginMultiplier)}`,
      value: inr(p.totals.atMargin, 0),
      note: "what cost + margin would charge for it",
    },
  ];
  const text = [
    `AI money, ${range(p.from, p.to)} (UTC)`,
    p.chargingFrom ? `Hotels pay for AI since ${utcDay(p.chargingFrom)}.` : "AI is still free for hotels (free trial).",
    ...lines.map((l) => `${l.indent ? "  - " : ""}${l.label}: ${l.value}${l.note ? ` (${l.note})` : ""}`),
  ].join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success("Summary copied");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy: select the text instead");
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Summary</CardTitle>
          <CardDescription>
            {p.chargingFrom
              ? `Hotels pay for AI since ${utcDay(p.chargingFrom)}. Before that, AI was a free trial.`
              : "AI is still free for hotels, so this period is the free trial."}
          </CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => void copy()}>
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy for my manager
        </Button>
      </CardHeader>
      <CardContent>
        <dl className="divide-y rounded-lg border">
          {lines.map((l) => (
            <div key={l.label} className={cn("flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 px-4 py-2.5", l.indent && "bg-muted/30 pl-8")}>
              <dt className={cn("text-sm", l.strong ? "font-semibold" : "text-muted-foreground", l.indent && "text-xs")}>
                {l.label}
                {l.note && <span className="ml-2 text-xs font-normal text-muted-foreground">{l.note}</span>}
              </dt>
              <dd className={cn("tabular-nums", l.strong ? "text-base font-bold text-brand-navy" : "text-sm font-medium", l.indent && "text-xs")}>
                {l.value}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function PhaseCard({ row, p }: { row: PhaseRow | null; p: ProfitView }) {
  if (!row) {
    return (
      <div className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
        {p.chargingFrom && p.chargingFrom > p.to.slice(0, 10)
          ? `Charging starts ${utcDay(p.chargingFrom)}, after this period.`
          : "No free-trial day in this period."}
      </div>
    );
  }
  const paid = row.phase === "charging";
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <PhaseBadge phase={row.phase} />
          <span className="text-sm font-medium">{paid ? "Paid use" : "AI given free"}</span>
        </span>
        <span className="text-xs text-muted-foreground">{range(row.from, row.to)}</span>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted-foreground">AI cost to us</dt>
          <dd className="font-semibold">
            <Money inr={row.cost} usd={row.costUsd} className="items-start" />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Charged</dt>
          <dd className="font-semibold tabular-nums">{inr(row.charged, 0)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{paid ? "Profit" : `Worth at ${margin(p.marginMultiplier)}`}</dt>
          <dd className="font-semibold tabular-nums">{paid ? <ProfitText value={row.profit} /> : inr(row.atMargin, 0)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Clients</dt>
          <dd className="font-semibold tabular-nums">{row.clients}</dd>
        </div>
      </dl>
    </div>
  );
}
