"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarClock, CircleAlert, Coins, DollarSign, Plus, ShieldCheck, TriangleAlert, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ClientStateTag } from "@/components/clients/client-state-boxes";
import { Stat } from "@/components/billing/billing-overview-page";
import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader } from "@/components/layout/page-states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { aiCreditsApi, credits, inr, usd, utcDay, type Overview } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

import { AiCreditsNav, LevelBadge, NoCreditsAccess } from "./ai-credits-nav";
import { TopUpDialog } from "./ai-openai-page";
import { Button } from "@/components/ui/button";

/** The company OpenAI account and every client's credits, in one screen (credits.pricing). */
export function AiOverviewPage() {
  const canPricing = useCan("credits.pricing");
  const overview = useQuery({
    queryKey: ["ai-credits", "overview"],
    queryFn: () => aiCreditsApi.overview(),
    enabled: canPricing,
    // "out of credit" is known within minutes: keep the screen fresh while it is open
    refetchInterval: 60_000,
  });
  const [settingBalance, setSettingBalance] = useState(false);

  if (!canPricing) return <NoCreditsAccess permission="credits.pricing" />;
  const o = overview.data;

  return (
    <>
      <PageHeader title="AI credits" description="The company OpenAI account, and the credits hotels hold. Days are UTC, as OpenAI counts them." />
      <AiCreditsNav />
      {overview.isError ? (
        <LoadFailed error={overview.error} onRetry={() => void overview.refetch()} />
      ) : !o ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {!o.chargingEnabled && (
            <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              <span>AI credits are off: AI is free for every hotel and nothing is charged.</span>
              <Link href="/ai-credits/settings" className="font-medium underline">
                Change in Settings
              </Link>
            </div>
          )}
          {o.openai.outOfCredit && (
            <div role="alert" className="flex flex-wrap items-start gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-950">
              <CircleAlert className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">OpenAI is out of credit: AI replies are failing.</p>
                <p>
                  {o.openai.outOfCredit.calls} calls refused since {formatDateTime(o.openai.outOfCredit.firstAt)} (last{" "}
                  {formatDateTime(o.openai.outOfCredit.lastAt)}) · {o.openai.outOfCredit.services.join(", ")}. Recharge at{" "}
                  <a href="https://platform.openai.com/settings/organization/billing/overview" target="_blank" rel="noreferrer" className="font-medium underline">
                    OpenAI → Billing
                  </a>
                  , then set the new balance here.
                </p>
              </div>
            </div>
          )}
          <PoolNotices o={o} />

          <section aria-labelledby="pool-heading" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="pool-heading" className="text-sm font-semibold text-muted-foreground">
                OpenAI account
                {o.openai.balance && (
                  <span className="ml-2 font-normal">
                    · counting from the balance of {usd(o.openai.balance.amountUsd)} on {utcDay(o.openai.balance.on)}
                  </span>
                )}
              </h2>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" render={<Link href="/ai-credits/usage" />} nativeButton={false}>
                  Usage like OpenAI&apos;s dashboard
                </Button>
                <Button size="sm" onClick={() => setSettingBalance(true)}>
                  <Plus className="size-4" aria-hidden /> Set the balance OpenAI shows
                </Button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat
                icon={Wallet}
                label="Remaining (estimated)"
                value={usd(o.openai.remainingUsd)}
                hint={
                  o.openai.trackedSince
                    ? `${usd(o.openai.topUpsUsd)} balance & top-ups − ${usd(o.openai.spentUsd)} spent since ${utcDay(o.openai.trackedSince)}`
                    : "set the balance OpenAI shows to start"
                }
              />
              <Stat
                icon={CalendarClock}
                label="Runway"
                value={o.openai.runwayDays === null ? "—" : `${o.openai.runwayDays} days`}
                hint={
                  o.openai.remainingUsd === null
                    ? `needs the balance · spending ${usd(o.openai.avgDailyUsd)} a day`
                    : `at ${usd(o.openai.avgDailyUsd)} a day (last 7 days)`
                }
              />
              <Stat
                icon={DollarSign}
                label="Spent, last 30 days"
                value={usd(o.openai.spend.last30Usd)}
                hint={`today ${usd(o.openai.spend.todayUsd)} · 7 days ${usd(o.openai.spend.last7Usd)}`}
              />
              <Stat
                icon={ShieldCheck}
                label="Coverage"
                value={o.coverage.ratio === null ? "—" : `${o.coverage.ratio}×`}
                hint={
                  o.coverage.liabilityUsd === null
                    ? "needs active USD model prices (Pricing tab)"
                    : o.openai.remainingUsd === null
                      ? `needs the balance · hotels' credits would cost ${usd(o.coverage.liabilityUsd)}`
                      : `unused credits would cost ${usd(o.coverage.liabilityUsd)} at OpenAI`
                }
              />
            </div>
            {o.settings.usdInrRate && o.openai.remainingUsd !== null && (
              <p className="text-xs text-muted-foreground">
                ≈ {inr(o.openai.remainingUsd * o.settings.usdInrRate, 0)} remaining at ₹{o.settings.usdInrRate}/$.
              </p>
            )}
          </section>

          <section aria-labelledby="credits-heading" className="space-y-3">
            <h2 id="credits-heading" className="text-sm font-semibold text-muted-foreground">
              Hotel credits
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat icon={Coins} label="Unused credits" value={credits(o.credits.available)} hint={`${credits(o.credits.reserved)} held by running requests`} />
              <Stat icon={Coins} label="Bought, all time" value={credits(o.credits.totalPurchased)} />
              <Stat icon={Coins} label="Used, all time" value={credits(o.credits.totalUsed)} />
              <Stat icon={Wallet} label="Wallets" value={credits(o.credits.wallets)} hint={`${o.credits.suspended} suspended`} />
            </div>
          </section>

          <Card>
            <CardHeader>
              <CardTitle>Lowest wallets</CardTitle>
              <CardDescription>Below the low-balance level. Their AI stops when they reach zero.</CardDescription>
            </CardHeader>
            <CardContent>
              {o.lowWallets.length === 0 ? (
                <p className="py-4 text-center text-sm text-muted-foreground">Every wallet is above the low level.</p>
              ) : (
                <ul className="divide-y">
                  {o.lowWallets.map((w) => (
                    <li key={w.ndid} className="flex items-center justify-between gap-3 py-2.5">
                      <Link href={`/ai-credits/clients/${encodeURIComponent(w.ndid)}`} className="truncate font-medium hover:underline">
                        {w.hotelName ?? w.ndid}
                      </Link>
                      <span className="flex shrink-0 items-center gap-3">
                        <ClientStateTag ndid={w.ndid} />
                        <span className="tabular-nums text-sm">{credits(w.wallet.available)}</span>
                        <LevelBadge level={w.level} status={w.wallet.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      {settingBalance && <TopUpDialog topUp={null} kind="balance" onClose={() => setSettingBalance(false)} />}
    </>
  );
}

function PoolNotices({ o }: { o: Overview }) {
  const notices: string[] = [];
  if (!o.openai.configured) notices.push("The OpenAI admin key is not set on the server (OPENAI_ADMIN_KEY), so no cost data comes in.");
  else if (o.openai.lastSync && !o.openai.lastSync.ok)
    notices.push(`The last OpenAI sync failed (${o.openai.lastSync.error}) at ${formatDateTime(o.openai.lastSync.at)}.`);
  if (!o.openai.trackedSince)
    notices.push("Remaining, Runway and Coverage are blank until the balance is set: press “Set the balance OpenAI shows” and copy it from OpenAI's billing page (OpenAI has no API for it).");
  if (o.alerts.includes("low_pool")) notices.push(`The pool is below the ${usd(o.settings.lowPoolUsd)} alert level. Top up OpenAI.`);
  if (o.alerts.includes("low_runway")) notices.push(`At the current spend the pool lasts fewer than ${o.settings.lowRunwayDays} days.`);
  if (o.coverage.ratio !== null && o.coverage.ratio < 1) notices.push("The pool can't cover every credit hotels already hold.");
  if (!notices.length) return null;
  return (
    <div role="status" className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      {notices.map((n) => (
        <p key={n} className="flex items-start gap-2">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {n}
        </p>
      ))}
    </div>
  );
}
