"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Activity, Coins, Sparkles, UserPlus, Users, Wallet } from "lucide-react";
import { useMemo, useState } from "react";

import { Stat } from "@/components/billing/billing-overview-page";
import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aiCreditsApi, inr, usd, utcDay, type AdoptionView } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

import { AiCreditsNav, NoCreditsAccess } from "./ai-credits-nav";
import { ChartFrame, Column, DayTable, dayLabel, Empty, niceCeil } from "./ai-usage-page";
import { ClientAiSheet } from "./client-ai-sheet";
import { compact, count, margin, Money, PeriodTabs, range, serviceLabel } from "./insight-parts";
import { RatesBar } from "./rates-bar";

const BAR = "#257de0";

/** Who uses AI: how many clients, which features, every client using it, and clients active per day. */
export function AiAdoptionPage() {
  const canPricing = useCan("credits.pricing");
  const [days, setDays] = useState(30);
  const [search, setSearch] = useState("");
  const [feature, setFeature] = useState<string | null>(null);
  const [open, setOpen] = useState<{ ndid: string; hotelName: string | null } | null>(null);
  const q = useQuery({
    queryKey: ["ai-credits", "adoption", days],
    queryFn: () => aiCreditsApi.adoption(days),
    enabled: canPricing,
    placeholderData: keepPreviousData,
  });
  const a = q.data;
  const clients = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (a?.clients ?? []).filter(
      (c) =>
        (!feature || c.services.includes(feature)) &&
        (!term || (c.hotelName ?? "").toLowerCase().includes(term) || c.ndid.toLowerCase().includes(term)),
    );
  }, [a, search, feature]);
  if (!canPricing) return <NoCreditsAccess permission="credits.pricing" />;

  return (
    <>
      <PageHeader
        title="AI credits"
        description="Which clients use AI, with which features, and what each one's AI costs us. Open a client for every detail. Days are UTC."
      />
      <AiCreditsNav />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <PeriodTabs days={days} setDays={setDays} chargingFrom={a?.chargingFrom ?? null} />
        {a && <p className="text-xs text-muted-foreground">{range(a.from, a.to)} · an AI call is one request to an AI model</p>}
      </div>

      {q.isError ? (
        <LoadFailed error={q.error} onRetry={() => void q.refetch()} />
      ) : !a ? (
        <TableLoading />
      ) : (
        <div className={cn("space-y-6", q.isPlaceholderData && "opacity-60 transition-opacity")}>
          <RatesBar rates={a} />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <Stat
              icon={Users}
              label="Clients using AI"
              value={`${count.format(a.totals.usingAi)} of ${count.format(a.totals.clients)}`}
              hint={a.totals.adoptionPct === null ? undefined : `${a.totals.adoptionPct}% of all clients`}
            />
            <Stat icon={Activity} label="Active in the last 7 days" value={count.format(a.totals.active7)} />
            <Stat
              icon={Coins}
              label="Their AI cost to us"
              value={inr(a.totals.cost, 0)}
              hint={`${usd(a.totals.costUsd)} · charged ${inr(a.totals.charged, 0)}`}
            />
            <Stat icon={UserPlus} label="Started using AI" value={count.format(a.totals.newInPeriod)} hint="first AI call in this period" />
            <Stat icon={Wallet} label="Paid a recharge" value={count.format(a.totals.paying)} hint="in this period" />
            <Stat
              icon={Sparkles}
              label="AI calls"
              value={count.format(a.totals.calls)}
              hint={`${count.format(a.totals.failed)} failed`}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>By feature</CardTitle>
                <CardDescription>Pick a feature to see only the clients using it</CardDescription>
              </CardHeader>
              <CardContent>
                {a.features.length === 0 ? (
                  <Empty>No AI use in this period.</Empty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Feature</TableHead>
                        <TableHead className="text-right">Clients</TableHead>
                        <TableHead className="text-right">Calls</TableHead>
                        <TableHead className="text-right">Failed</TableHead>
                        <TableHead className="text-right">AI cost</TableHead>
                        <TableHead>Last used</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {a.features.map((f) => (
                        <TableRow key={f.service} data-state={feature === f.service ? "selected" : undefined}>
                          <TableCell className="font-medium">
                            <button
                              type="button"
                              className="text-left hover:underline"
                              aria-pressed={feature === f.service}
                              onClick={() => setFeature(feature === f.service ? null : f.service)}
                            >
                              {serviceLabel(f.service)}
                            </button>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{f.clients}</TableCell>
                          <TableCell className="text-right tabular-nums">{count.format(f.calls)}</TableCell>
                          <TableCell className="text-right tabular-nums">{count.format(f.failed)}</TableCell>
                          <TableCell className="text-right">
                            <Money inr={f.cost} usd={f.costUsd} />
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{f.lastAt ? formatDateTime(f.lastAt) : "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Clients using AI per day</CardTitle>
                <CardDescription>How many clients made at least one AI call</CardDescription>
              </CardHeader>
              <CardContent>
                <ActiveChart daily={a.daily} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Clients</CardTitle>
                <CardDescription>
                  {feature ? `Using ${serviceLabel(feature)}` : "Every client that used AI"} · highest AI cost first · open one for
                  every detail
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {feature && (
                  <Button size="sm" variant="ghost" onClick={() => setFeature(null)}>
                    Show all features
                  </Button>
                )}
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search a client"
                  aria-label="Search a client"
                  className="h-8 w-56"
                />
              </div>
            </CardHeader>
            <CardContent>
              {clients.length === 0 ? (
                <Empty>No client matches.</Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Client</TableHead>
                      <TableHead>Features</TableHead>
                      <TableHead className="text-right">Calls</TableHead>
                      <TableHead className="text-right">Tokens</TableHead>
                      <TableHead className="text-right">AI cost to us</TableHead>
                      <TableHead className="text-right">Charged</TableHead>
                      <TableHead className="text-right">At {margin(a.marginMultiplier)}</TableHead>
                      <TableHead>Since · last used</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {clients.map((c) => (
                      <TableRow key={c.ndid} className="cursor-pointer" onClick={() => setOpen({ ndid: c.ndid, hotelName: c.hotelName })}>
                        <TableCell className="max-w-56 truncate font-medium">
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
                        </TableCell>
                        <TableCell>
                          <span className="flex flex-wrap gap-1">
                            {c.services.map((s) => (
                              <Badge key={s} variant="secondary" className="font-normal">
                                {serviceLabel(s)}
                              </Badge>
                            ))}
                          </span>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {count.format(c.calls)}
                          {c.failed > 0 && <span className="block text-[11px] text-red-700">{count.format(c.failed)} failed</span>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{compact.format(c.tokens)}</TableCell>
                        <TableCell className="text-right">
                          <Money inr={c.cost} usd={c.costUsd} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{inr(c.charged, 0)}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{inr(c.atMargin, 0)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {c.firstAt ? utcDay(c.firstAt) : "—"}
                          <span className="block">{c.lastAt ? formatDateTime(c.lastAt) : "—"}</span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
      <ClientAiSheet client={open} days={days} onClose={() => setOpen(null)} />
    </>
  );
}

/** One series, so no legend; hover numbers and a table view. */
function ActiveChart({ daily }: { daily: AdoptionView["daily"] }) {
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  if (!daily.length) return <Empty>No AI use in this period.</Empty>;
  const max = niceCeil(Math.max(1, ...daily.map((d) => d.clients)));
  const shown = active === null ? null : daily[active];
  const text = (d: AdoptionView["daily"][number]) => `${dayLabel(d.date)}: ${d.clients} clients · ${count.format(d.calls)} calls`;
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? "Chart" : "Table"}
        </Button>
      </div>
      {table ? (
        <DayTable rows={daily.map((d) => ({ date: d.date, value: `${d.clients} clients · ${count.format(d.calls)} calls` }))} label="Clients · calls" />
      ) : (
        <ChartFrame top={String(max)} middle={String(max / 2)} bottom="0" caption={shown ? text(shown) : null}>
          {daily.map((d, i) => (
            <Column key={d.date} index={i} active={active} setActive={setActive} label={text(d)} count={daily.length}>
              <span
                className="block w-full max-w-6 rounded-t-[4px]"
                style={{ height: `${(d.clients / max) * 100}%`, minHeight: d.clients > 0 ? 2 : 0, background: BAR }}
              />
            </Column>
          ))}
        </ChartFrame>
      )}
    </div>
  );
}
