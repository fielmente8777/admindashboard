"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Activity, ArrowDownToLine, ArrowUpFromLine, Cpu, DollarSign, KeyRound, TriangleAlert } from "lucide-react";
import { useState } from "react";

import { Stat } from "@/components/billing/billing-overview-page";
import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aiCreditsApi, inr, usd, utcDay, type FailureRow, type OpenAiUsage, type ServiceUsageRow } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

import { AiCreditsNav, NoCreditsAccess } from "./ai-credits-nav";
import { AI_SERVICES } from "./ai-settings-page";

const PERIODS = [
  { days: 1, label: "Today" },
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

/** The validated categorical slots, in fixed order (blue, orange, aqua, yellow); the rest is "Other". */
const SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600"];
const OTHER = "#9c9c9c";
const BAR = "#257de0";

const count = new Intl.NumberFormat("en-IN");
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const serviceLabel = (key: string) => AI_SERVICES.find((s) => s.key === key)?.label ?? key.replaceAll("_", " ");
const PROVIDERS: Record<string, string> = { openai: "OpenAI", anthropic: "Anthropic", sarvam: "Sarvam", groq: "Groq", google: "Google" };
const providerLabel = (p: string) => PROVIDERS[p] ?? p;

/** "sk-proj-*********…*****-y4A" or "**********y4A" → "sk-…y4A": enough to tell keys apart. */
function shortKey(redacted: string): string {
  const head = redacted.match(/^[^*]+/)?.[0] ?? "";
  const tail = redacted.match(/[^*]+$/)?.[0] ?? "";
  if (!head && !tail) return redacted.slice(-6);
  return `${head ? head.split("-")[0] : "sk"}-…${tail.slice(-4)}`;
}

/** What a failure means, in words, for the errors we know. */
function failureText(f: Pick<FailureRow, "errorType" | "httpStatus">): string {
  switch (f.errorType) {
    case "credit_balance_exhausted":
    case "insufficient_quota":
      return "Out of credit: recharge the account";
    case "model_not_found":
      return "The model name is wrong or not open to this key";
    case "rate_limit_exceeded":
      return "Too many requests at once";
    case "invalid_api_key":
      return "The API key is wrong or deleted";
    case "context_length_exceeded":
      return "The message was too long for the model";
    default:
      if (f.httpStatus === 401) return "The API key was refused";
      if (f.httpStatus === 429) return "Refused: limit or credit";
      if (f.httpStatus && f.httpStatus >= 500) return "The provider had a problem";
      return f.errorType ?? "Unknown";
  }
}

/**
 * AI usage, laid out like OpenAI's own usage dashboard: spend per day by model, requests and
 * tokens, every API key and project; then what OpenAI can't show: which Eazotel feature made
 * the calls (every provider) and why calls failed.
 */
export function AiUsagePage() {
  const canPricing = useCan("credits.pricing");
  const [days, setDays] = useState(30);
  const usage = useQuery({
    queryKey: ["ai-credits", "usage", days],
    queryFn: () => aiCreditsApi.usage(days),
    enabled: canPricing,
    placeholderData: keepPreviousData,
  });
  if (!canPricing) return <NoCreditsAccess permission="credits.pricing" />;
  const u = usage.data;

  return (
    <>
      <PageHeader
        title="AI credits"
        description="Usage like OpenAI's dashboard: spend, requests and tokens per day, each API key and project, and where Eazotel uses AI. Days are UTC."
      />
      <AiCreditsNav />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Period" className="flex rounded-lg bg-muted p-0.5 text-sm">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              role="tab"
              aria-selected={days === p.days}
              onClick={() => setDays(p.days)}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium transition",
                days === p.days ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        {u && (
          <p className="text-xs text-muted-foreground">
            {utcDay(u.from)} – {utcDay(u.to)} · spend synced from OpenAI every 6 hours; requests and keys read live
          </p>
        )}
      </div>

      {usage.isError ? (
        <LoadFailed error={usage.error} onRetry={() => void usage.refetch()} />
      ) : !u ? (
        <TableLoading />
      ) : (
        <div className={cn("space-y-6", usage.isPlaceholderData && "opacity-60 transition-opacity")}>
          {!u.configured && (
            <Notice>
              The OpenAI admin key (OPENAI_ADMIN_KEY) is not set on the server: only Eazotel&apos;s own records are shown.
            </Notice>
          )}
          {u.usageError && (
            <Notice>
              OpenAI&apos;s usage could not be read ({u.usageError}). Spend still comes from the last cost sync.
            </Notice>
          )}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Stat icon={DollarSign} label="Total spend" value={usd(u.totals.spendUsd)} hint="what OpenAI charged" />
            <Stat icon={Activity} label="Requests" value={count.format(u.totals.requests)} hint="to OpenAI's models" />
            <Stat
              icon={ArrowDownToLine}
              label="Input tokens"
              value={compact.format(u.totals.inputTokens)}
              hint={`${compact.format(u.totals.cachedTokens)} cached`}
            />
            <Stat icon={ArrowUpFromLine} label="Output tokens" value={compact.format(u.totals.outputTokens)} />
            <Stat
              icon={Cpu}
              label="Eazotel AI calls"
              value={count.format(u.totals.calls)}
              hint={`${count.format(u.totals.failedCalls)} failed · every provider`}
            />
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Spend per day</CardTitle>
                <CardDescription>By model, in USD</CardDescription>
              </CardHeader>
              <CardContent>
                <SpendChart usage={u} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Requests per day</CardTitle>
                <CardDescription>Calls OpenAI answered or refused</CardDescription>
              </CardHeader>
              <CardContent>
                <RequestsChart usage={u} />
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="size-4" aria-hidden /> API keys
              </CardTitle>
              <CardDescription>
                Every key of the OpenAI organization (only masked values: OpenAI never shows a whole key again), with what
                each used in the period.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {u.apiKeys.length === 0 ? (
                <Empty>No API key found{u.configured ? "" : " (needs the admin key)"}.</Empty>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {u.apiKeys.map((k) => {
                    const used = k.requests > 0;
                    const share = u.totals.requests ? Math.round((k.requests / u.totals.requests) * 100) : 0;
                    return (
                      <li key={k.id} className="grid gap-x-6 gap-y-2 px-4 py-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.3fr)] sm:items-center">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 font-medium">
                            <span className="truncate">{k.name}</span>
                            <Badge
                              variant="outline"
                              className={used ? "border-emerald-500/40 text-emerald-700" : "text-muted-foreground"}
                            >
                              {used ? "in use" : "idle"}
                            </Badge>
                          </p>
                          <p className="font-mono text-xs text-muted-foreground" title={k.redactedValue}>
                            {shortKey(k.redactedValue)}
                          </p>
                        </div>
                        <div className="min-w-0 text-sm">
                          <p className="truncate">{k.project}</p>
                          <p className="truncate text-xs text-muted-foreground">{k.owner ? `by ${k.owner}` : "—"}</p>
                        </div>
                        <div className="text-sm">
                          <p className="text-xs text-muted-foreground">Last used</p>
                          <p>{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "never"}</p>
                        </div>
                        <div className="text-sm sm:text-right">
                          <p className="tabular-nums">
                            <span className="font-semibold">{count.format(k.requests)}</span> requests
                            {used && <span className="text-muted-foreground"> · {share}%</span>}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {compact.format(k.inputTokens)} in · {compact.format(k.outputTokens)} out
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Where Eazotel uses AI</CardTitle>
              <CardDescription>
                Each feature, the provider and model it called (OpenAI, Anthropic, Sarvam, Groq…). Cost is the real cost
                to us: for OpenAI, each row&apos;s share of OpenAI&apos;s daily bill by tokens
                {u.rates ? `, in ₹ at ₹${u.rates.usdInrRate}/$${u.rates.rateAssumed ? " (a typical rate: set yours on the Profit tab)" : ""}` : ""}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {u.services.length === 0 ? (
                <Empty>No AI call in this period.</Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Feature · provider · model</TableHead>
                      <TableHead className="text-right">Calls</TableHead>
                      <TableHead className="text-right">Failed</TableHead>
                      <TableHead className="text-right">Tokens in / out</TableHead>
                      <TableHead className="text-right">Cost to us</TableHead>
                      <TableHead>Last call</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {u.services.map((s) => (
                      <TableRow key={`${s.service}|${s.provider}|${s.model}`}>
                        <TableCell className="max-w-72 whitespace-normal">
                          <p className="font-medium">{serviceLabel(s.service)}</p>
                          <p className="text-xs text-muted-foreground">
                            {providerLabel(s.provider)} · <span className="font-mono">{s.model}</span>
                          </p>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{count.format(s.calls)}</TableCell>
                        <TableCell className={cn("text-right tabular-nums", s.failed > 0 && "font-medium text-red-700")}>
                          {count.format(s.failed)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {compact.format(s.inputTokens)} / {compact.format(s.outputTokens)}
                        </TableCell>
                        <TableCell className="text-right">
                          <RealCost row={s} />
                        </TableCell>
                        <TableCell className="text-sm">{formatDateTime(s.lastAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Why calls failed</CardTitle>
              <CardDescription>Every provider, most frequent first.</CardDescription>
            </CardHeader>
            <CardContent>
              {u.failures.length === 0 ? (
                <Empty>No failed call in this period.</Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>What it means</TableHead>
                      <TableHead>Feature · provider · model</TableHead>
                      <TableHead className="text-right">Calls</TableHead>
                      <TableHead>From – to</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {u.failures.map((f) => (
                      <TableRow key={`${f.provider}|${f.service}|${f.model}|${f.httpStatus}|${f.errorType}`}>
                        <TableCell className="max-w-64 whitespace-normal">
                          <p className="font-medium">{failureText(f)}</p>
                          <p className="font-mono text-xs text-muted-foreground">
                            {f.httpStatus ?? "—"} {f.errorType ?? ""}
                          </p>
                        </TableCell>
                        <TableCell className="max-w-64 whitespace-normal">
                          <p className="text-sm">{serviceLabel(f.service)}</p>
                          <p className="text-xs text-muted-foreground">
                            {providerLabel(f.provider)} · <span className="font-mono">{f.model}</span>
                          </p>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{count.format(f.count)}</TableCell>
                        <TableCell className="text-sm whitespace-normal">
                          {formatDateTime(f.firstAt)}
                          <span className="block text-xs text-muted-foreground">to {formatDateTime(f.lastAt)}</span>
                        </TableCell>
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
                <CardTitle>Models</CardTitle>
                <CardDescription>OpenAI&apos;s spend and requests per model</CardDescription>
              </CardHeader>
              <CardContent>
                {u.models.length === 0 ? (
                  <Empty>No model used in this period.</Empty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Model</TableHead>
                        <TableHead className="text-right">Spend</TableHead>
                        <TableHead className="text-right">Requests</TableHead>
                        <TableHead className="text-right">Tokens in / out</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {u.models.map((m) => (
                        <TableRow key={m.model}>
                          <TableCell className="font-mono text-xs">{m.model}</TableCell>
                          <TableCell className="text-right tabular-nums">{usd(m.spendUsd)}</TableCell>
                          <TableCell className="text-right tabular-nums">{count.format(m.requests)}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {compact.format(m.inputTokens)} / {compact.format(m.outputTokens)}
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
                <CardTitle>Projects</CardTitle>
                <CardDescription>OpenAI projects: each key belongs to one</CardDescription>
              </CardHeader>
              <CardContent>
                {u.projects.length === 0 ? (
                  <Empty>No project found.</Empty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Project</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Spend</TableHead>
                        <TableHead className="text-right">Requests</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {u.projects.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell>
                            <span className="font-medium">{p.name}</span>
                            <span className="block font-mono text-[11px] text-muted-foreground">{p.id}</span>
                          </TableCell>
                          <TableCell className="text-sm">{p.status}</TableCell>
                          <TableCell className="text-right tabular-nums">{usd(p.spendUsd)}</TableCell>
                          <TableCell className="text-right tabular-nums">{count.format(p.requests)}</TableCell>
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
    </>
  );
}

const SOURCE_HINT = {
  bill: "share of OpenAI's bill",
  estimate: "estimate: bill not synced yet",
  price: "Eazotel's own price",
  none: "",
} as const;

/** The row's real cost in ₹ with $ under it, and where the number comes from. */
function RealCost({ row }: { row: ServiceUsageRow }) {
  const source = row.costSource ?? (row.costUsd > 0 ? "price" : "none");
  const dollars = row.realCostUsd ?? row.costUsd;
  if (source === "none") return <span className="text-xs text-muted-foreground">Not priced</span>;
  return (
    <span className="inline-flex flex-col items-end leading-tight" title={SOURCE_HINT[source]}>
      {row.realCostInr !== undefined ? (
        <>
          <span className="tabular-nums">{inr(row.realCostInr, 0)}</span>
          <span className="text-[11px] text-muted-foreground tabular-nums">{usd(dollars, dollars > 0 && dollars < 1 ? 3 : 2)}</span>
        </>
      ) : (
        <span className="tabular-nums">{usd(dollars)}</span>
      )}
      <span className={source === "estimate" || row.estimated ? "text-[11px] text-amber-700" : "text-[11px] text-muted-foreground"}>
        {row.estimated && source === "bill" ? "partly estimated" : SOURCE_HINT[source]}
      </span>
    </span>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> <span>{children}</span>
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

export const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** A round top for the y-axis: 1, 2 or 5 × a power of ten. */
export function niceCeil(n: number): number {
  if (n <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= n)!;
}

/**
 * Spend per day, stacked by model: the 4 biggest models in fixed colours, the rest as Other.
 * A legend names them; hover or focus shows the day's numbers; "Table" shows them all.
 */
function SpendChart({ usage }: { usage: OpenAiUsage }) {
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const top = usage.models
    .filter((m) => m.spendUsd > 0)
    .slice(0, SERIES.length)
    .map((m) => m.model);
  const series = [...top.map((model, i) => ({ model, color: SERIES[i]! })), { model: "Other", color: OTHER }];
  const days = usage.daily.map((d) => {
    const parts = top.map((m) => d.spendByModel[m] ?? 0);
    return { date: d.date, total: d.spendUsd, parts: [...parts, Math.max(0, d.spendUsd - parts.reduce((a, b) => a + b, 0))] };
  });
  const max = niceCeil(Math.max(0, ...days.map((d) => d.total)));
  const shown = active === null ? null : days[active];

  if (!days.some((d) => d.total > 0)) return <Empty>No spend in this period.</Empty>;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Models">
          {series
            .filter((s) => s.model !== "Other" || days.some((d) => d.parts.at(-1)! > 0.00005))
            .map((s) => (
              <li key={s.model} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
                <span className="font-mono">{s.model}</span>
              </li>
            ))}
        </ul>
        <Button variant="ghost" size="sm" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? "Chart" : "Table"}
        </Button>
      </div>
      {table ? (
        <DayTable rows={days.map((d) => ({ date: d.date, value: usd(d.total) }))} label="Spend" />
      ) : (
        <ChartFrame top={usd(max)} middle={usd(max / 2)} bottom="$0" caption={shown ? `${dayLabel(shown.date)}: ${usd(shown.total)}` : null}>
          {days.map((d, i) => (
            <Column key={d.date} index={i} active={active} setActive={setActive} label={`${dayLabel(d.date)}: ${usd(d.total)}`} count={days.length}>
              <span className="flex w-full max-w-6 flex-col-reverse gap-[2px]" style={{ height: `${(d.total / max) * 100}%` }}>
                {d.parts.map((v, s) =>
                  v > 0 ? (
                    <span
                      key={s}
                      className="block w-full first:rounded-b-none last:rounded-t-[4px]"
                      style={{ flexGrow: v, minHeight: 1, background: series[s]!.color }}
                    />
                  ) : null,
                )}
              </span>
            </Column>
          ))}
        </ChartFrame>
      )}
      {shown && !table && (
        <ul className="mt-2 grid gap-x-4 text-xs sm:grid-cols-2">
          {series.map((s, i) =>
            shown.parts[i]! > 0 ? (
              <li key={s.model} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
                  <span className="font-mono">{s.model}</span>
                </span>
                <span className="tabular-nums">{usd(shown.parts[i]!)}</span>
              </li>
            ) : null,
          )}
        </ul>
      )}
    </div>
  );
}

/** Requests per day: one series, so no legend. */
function RequestsChart({ usage }: { usage: OpenAiUsage }) {
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const max = niceCeil(Math.max(0, ...usage.daily.map((d) => d.requests)));
  const shown = active === null ? null : usage.daily[active];
  if (!usage.daily.some((d) => d.requests > 0))
    return <Empty>{usage.configured ? "No request in this period." : "Needs the OpenAI admin key."}</Empty>;
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button variant="ghost" size="sm" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? "Chart" : "Table"}
        </Button>
      </div>
      {table ? (
        <DayTable rows={usage.daily.map((d) => ({ date: d.date, value: count.format(d.requests) }))} label="Requests" />
      ) : (
        <ChartFrame
          top={compact.format(max)}
          middle={compact.format(max / 2)}
          bottom="0"
          caption={
            shown
              ? `${dayLabel(shown.date)}: ${count.format(shown.requests)} requests · ${compact.format(shown.inputTokens)} in / ${compact.format(shown.outputTokens)} out`
              : null
          }
        >
          {usage.daily.map((d, i) => (
            <Column
              key={d.date}
              index={i}
              active={active}
              setActive={setActive}
              label={`${dayLabel(d.date)}: ${count.format(d.requests)} requests`}
              count={usage.daily.length}
            >
              <span
                className="block w-full max-w-6 rounded-t-[4px]"
                style={{ height: `${(d.requests / max) * 100}%`, minHeight: d.requests > 0 ? 2 : 0, background: BAR }}
              />
            </Column>
          ))}
        </ChartFrame>
      )}
    </div>
  );
}

export function ChartFrame({
  top,
  middle,
  bottom,
  caption,
  children,
}: {
  top: string;
  middle: string;
  bottom: string;
  caption: string | null;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex gap-2">
        <div className="flex h-48 flex-col justify-between pb-5 text-right text-[11px] text-muted-foreground tabular-nums">
          <span>{top}</span>
          <span>{middle}</span>
          <span>{bottom}</span>
        </div>
        <div className="relative flex-1">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[calc(100%-1.25rem)] border-b border-border">
            <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border/70" />
          </div>
          <ul className="relative flex h-48 items-stretch gap-px">{children}</ul>
        </div>
      </div>
      <p className="mt-1 h-4 text-xs text-muted-foreground" aria-live="polite">
        {caption ?? "Hover a day for its numbers"}
      </p>
    </div>
  );
}

export function Column({
  index,
  active,
  setActive,
  label,
  count: total,
  children,
}: {
  index: number;
  active: number | null;
  setActive: (i: number | null) => void;
  label: string;
  count: number;
  children: React.ReactNode;
}) {
  // a date under the first, middle and last column only
  const labelled = index === 0 || index === total - 1 || index === Math.floor((total - 1) / 2);
  return (
    <li className="flex flex-1 flex-col items-center">
      <button
        type="button"
        className="relative flex h-[calc(100%-1.25rem)] w-full items-end justify-center outline-none focus-visible:bg-muted/60"
        onMouseEnter={() => setActive(index)}
        onMouseLeave={() => setActive(null)}
        onFocus={() => setActive(index)}
        onBlur={() => setActive(null)}
        aria-label={label}
        style={{ opacity: active === null || active === index ? 1 : 0.55 }}
      >
        {children}
      </button>
      <span className="h-5 pt-1 text-[10px] whitespace-nowrap text-muted-foreground">{labelled ? label.split(":")[0] : ""}</span>
    </li>
  );
}

export function DayTable({ rows, label }: { rows: { date: string; value: string }[]; label: string }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="py-1 font-medium">Day (UTC)</th>
          <th className="py-1 text-right font-medium">{label}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.date} className="border-t">
            <td className="py-1.5">{utcDay(r.date)}</td>
            <td className="py-1.5 text-right tabular-nums">{r.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
