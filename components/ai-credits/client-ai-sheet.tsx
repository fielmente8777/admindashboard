"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowUpRight, Coins, Gift, Link2, Sparkles, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aiCreditsApi, inr, utcDay, type ClientInsight, type PhaseRow } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

import { Empty } from "./ai-usage-page";
import {
  compact,
  count,
  DailyChart,
  margin,
  Money,
  MonthTable,
  PeriodTabs,
  pct,
  PhaseBadge,
  ProfitText,
  providerLabel,
  range,
  serviceLabel,
  SOURCE_TEXT,
} from "./insight-parts";
import { PaymentLinkDialog } from "./payment-link-dialog";

/**
 * One client's AI in a side panel, opened from the Profit and Adoption lists: what its AI use cost
 * us (₹ and $), what its wallet was charged, the free trial apart from paid use, what the same use
 * is worth at the margin, and every feature and model with its tokens.
 */
export function ClientAiSheet({
  client,
  days: startDays,
  onClose,
}: {
  client: { ndid: string; hotelName: string | null } | null;
  days: number;
  onClose: () => void;
}) {
  return (
    <Sheet open={Boolean(client)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-4xl">
        {client && <ClientAiPanel key={client.ndid} client={client} startDays={startDays} />}
      </SheetContent>
    </Sheet>
  );
}

function ClientAiPanel({ client, startDays }: { client: { ndid: string; hotelName: string | null }; startDays: number }) {
  const canManage = useCan("credits.manage");
  const [days, setDays] = useState(startDays);
  const [paying, setPaying] = useState(false);
  const q = useQuery({
    queryKey: ["ai-credits", "client-insight", client.ndid, days],
    queryFn: () => aiCreditsApi.clientInsight(client.ndid, days),
    placeholderData: keepPreviousData,
  });
  const c = q.data;
  const name = c?.hotelName ?? client.hotelName ?? client.ndid;

  return (
    <>
      <SheetHeader className="border-b pb-4">
        <SheetTitle className="pr-8 text-lg">{name}</SheetTitle>
        <SheetDescription className="flex flex-wrap gap-x-3 gap-y-1">
          <span className="font-mono">{client.ndid}</span>
          {c?.firstAt && <span>Using AI since {utcDay(c.firstAt)}</span>}
          {c?.lastAt && <span>Last used {formatDateTime(c.lastAt)}</span>}
        </SheetDescription>
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <Button size="sm" variant="outline" render={<Link href={`/ai-credits/clients/${encodeURIComponent(client.ndid)}`} />} nativeButton={false}>
            <Wallet className="size-3.5" /> Wallet and history <ArrowUpRight className="size-3.5" />
          </Button>
          {canManage && (
            <Button size="sm" onClick={() => setPaying(true)}>
              <Link2 className="size-3.5" /> Send a payment link
            </Button>
          )}
        </div>
      </SheetHeader>

      <div className="space-y-5 px-4 pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PeriodTabs days={days} setDays={setDays} chargingFrom={c?.chargingFrom ?? null} />
          {c && <p className="text-xs text-muted-foreground">{range(c.from, c.to)} · ₹{c.usdInrRate}/$</p>}
        </div>

        {q.isError ? (
          <LoadFailed error={q.error} onRetry={() => void q.refetch()} />
        ) : !c ? (
          <TableLoading />
        ) : (
          <div className={cn("space-y-5", q.isPlaceholderData && "opacity-60 transition-opacity")}>
            <Headline c={c} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Tile icon={Coins} label="AI cost to us">
                <Money inr={c.totals.cost} usd={c.totals.costUsd} className="items-start" />
              </Tile>
              <Tile icon={Wallet} label="Charged to wallet" hint={`${count.format(c.totals.uses)} AI uses`}>
                {inr(c.totals.charged, 0)}
              </Tile>
              <Tile
                icon={c.totals.profit < 0 ? TrendingDown : TrendingUp}
                label="Profit (charged − cost)"
                hint={c.totals.marginPct === null ? "nothing charged" : `margin ${pct(c.totals.marginPct)}`}
              >
                <ProfitText value={c.totals.profit} />
              </Tile>
              <Tile icon={Sparkles} label={`Worth at ${margin(c.marginMultiplier)}`} hint="what cost + margin would charge">
                {inr(c.totals.atMargin, 0)}
              </Tile>
            </div>

            {c.chargingFrom && (
              <div className="grid gap-3 sm:grid-cols-2">
                <PhaseCard row={c.phases.free} marginMultiplier={c.marginMultiplier} />
                <PhaseCard row={c.phases.charging} marginMultiplier={c.marginMultiplier} />
              </div>
            )}

            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl border bg-muted/30 p-4 text-sm sm:grid-cols-4">
              <Fact label="AI calls" value={count.format(c.totals.calls)} hint={c.totals.failed ? `${count.format(c.totals.failed)} failed` : undefined} />
              <Fact
                label="Tokens"
                value={compact.format(c.totals.tokens)}
                hint={`${compact.format(c.totals.inputTokens)} in · ${compact.format(c.totals.outputTokens)} out`}
              />
              <Fact label="Recharges paid" value={inr(c.totals.paid, 0)} hint={`${c.totals.recharges} · before GST`} />
              <Fact label="Free credits given" value={inr(c.totals.freeCredits, 0)} hint="by staff" />
            </dl>

            <Card>
              <CardHeader>
                <CardTitle>Per day</CardTitle>
                <CardDescription>Charged next to what the AI cost us, in ₹</CardDescription>
              </CardHeader>
              <CardContent>
                <DailyChart daily={c.daily} showPhases={Boolean(c.chargingFrom)} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>By feature</CardTitle>
                <CardDescription>What each AI feature cost us and was charged</CardDescription>
              </CardHeader>
              <CardContent>
                {c.services.length === 0 ? (
                  <Empty>No AI use in this period.</Empty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Feature</TableHead>
                        <TableHead className="text-right">Uses</TableHead>
                        <TableHead className="text-right">AI cost to us</TableHead>
                        <TableHead className="text-right">Charged</TableHead>
                        <TableHead className="text-right">Profit</TableHead>
                        <TableHead className="text-right">At {margin(c.marginMultiplier)}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {c.services.map((s) => (
                        <TableRow key={s.service}>
                          <TableCell className="font-medium">{serviceLabel(s.service)}</TableCell>
                          <TableCell className="text-right tabular-nums">{count.format(s.uses || s.calls)}</TableCell>
                          <TableCell className="text-right">
                            <Money inr={s.cost} usd={s.costUsd} />
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{inr(s.charged, 0)}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            <ProfitText value={s.profit} />
                          </TableCell>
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
                <CardTitle>Models and tokens</CardTitle>
                <CardDescription>
                  Every model the client&apos;s AI called. OpenAI&apos;s cost is the client&apos;s share of each day&apos;s bill, by tokens.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {c.models.length === 0 ? (
                  <Empty>No AI call in this period.</Empty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Feature · provider · model</TableHead>
                        <TableHead className="text-right">Calls</TableHead>
                        <TableHead className="text-right">Failed</TableHead>
                        <TableHead className="text-right">Tokens in / out</TableHead>
                        <TableHead className="text-right">Cost</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {c.models.map((m) => (
                        <TableRow key={`${m.service}|${m.provider}|${m.model}`}>
                          <TableCell className="max-w-72 whitespace-normal">
                            <p className="font-medium">{serviceLabel(m.service)}</p>
                            <p className="text-xs text-muted-foreground">
                              {providerLabel(m.provider)} · <span className="font-mono">{m.model}</span>
                            </p>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{count.format(m.calls)}</TableCell>
                          <TableCell className={cn("text-right tabular-nums", m.failed > 0 && "font-medium text-red-700")}>
                            {count.format(m.failed)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {compact.format(m.inputTokens)} / {compact.format(m.outputTokens)}
                          </TableCell>
                          <TableCell className="text-right">
                            {m.source === "none" ? (
                              <span className="text-xs text-muted-foreground">Not priced</span>
                            ) : (
                              <span title={SOURCE_TEXT[m.source]}>
                                <Money inr={m.cost} usd={m.costUsd} />
                                {m.estimated && <span className="block text-[11px] text-amber-700">partly estimated</span>}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>By month</CardTitle>
              </CardHeader>
              <CardContent>
                <MonthTable monthly={c.monthly} marginMultiplier={c.marginMultiplier} showPhases={Boolean(c.chargingFrom)} />
              </CardContent>
            </Card>
          </div>
        )}
      </div>
      {paying && <PaymentLinkDialog ndid={client.ndid} hotelName={name} onClose={() => setPaying(false)} />}
    </>
  );
}

/** One sentence that says what happened, so nobody has to add numbers up. */
function Headline({ c }: { c: ClientInsight }) {
  const free = c.phases.free;
  const paid = c.phases.charging;
  if (c.totals.calls === 0 && c.totals.charged === 0) return <p className="text-sm text-muted-foreground">No AI use in this period.</p>;
  return (
    <p className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">
      {!c.chargingFrom ? (
        <>
          AI has been free for this client so far: it cost us <b>{inr(c.totals.cost, 0)}</b> ({`$${c.totals.costUsd.toFixed(2)}`}) and
          was charged <b>{inr(c.totals.charged, 0)}</b> from free credits. At {margin(c.marginMultiplier)} the same use would be{" "}
          <b>{inr(c.totals.atMargin, 0)}</b>.
        </>
      ) : (
        <>
          {free && free.cost > 0 && (
            <>
              Free trial: <b>{inr(free.cost, 0)}</b> of AI given free.{" "}
            </>
          )}
          {paid ? (
            <>
              Since {utcDay(c.chargingFrom)}: charged <b>{inr(paid.charged, 0)}</b> for <b>{inr(paid.cost, 0)}</b> of AI,{" "}
              {paid.profit >= 0 ? (
                <>
                  <b>{inr(paid.profit, 0)}</b> profit.
                </>
              ) : (
                <>
                  <b>{inr(-paid.profit, 0)}</b> below cost.
                </>
              )}
            </>
          ) : (
            <>Charging starts {utcDay(c.chargingFrom)}, after this period.</>
          )}
        </>
      )}
    </p>
  );
}

function PhaseCard({ row, marginMultiplier }: { row: PhaseRow | null; marginMultiplier: number }) {
  if (!row) return null;
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <PhaseBadge phase={row.phase} />
        <span className="text-xs text-muted-foreground">{range(row.from, row.to)}</span>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-sm">
        <Fact label="AI cost" value={inr(row.cost, 0)} hint={`$${row.costUsd.toFixed(2)}`} />
        <Fact label="Charged" value={inr(row.charged, 0)} />
        {row.phase === "free" ? (
          <Fact label={`Worth at ${margin(marginMultiplier)}`} value={inr(row.atMargin, 0)} hint="given free" />
        ) : (
          <Fact label="Profit" value={<ProfitText value={row.profit} />} hint={row.marginPct === null ? undefined : `margin ${pct(row.marginPct)}`} />
        )}
      </dl>
    </div>
  );
}

function Tile({ icon: Icon, label, hint, children }: { icon: typeof Gift; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" aria-hidden /> {label}
      </p>
      <div className="mt-1.5 text-xl font-bold tracking-tight text-brand-navy">{children}</div>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Fact({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string | undefined }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
      {hint && <dd className="text-[11px] text-muted-foreground">{hint}</dd>}
    </div>
  );
}

