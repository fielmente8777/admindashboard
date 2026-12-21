"use client";

import { cn } from "cn";
import {
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  Coins,
  Eye,
  Gauge,
  Monitor,
  MousePointerClick,
  Percent,
  Smartphone,
  Tablet,
  Target,
  TrendingUp,
  Tv,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { money, type Derived, type Performance, type Totals } from "@/lib/api/google-ads-api";

const num = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(n);
const compact = (n: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

type Kpi = {
  label: string;
  icon: LucideIcon;
  hint?: string;
  value: (t: Totals, d: Derived) => number;
  format: (n: number, currency: string | null) => string;
  /** spend and costs: down is good */
  lowerIsBetter?: boolean;
  /** the four big numbers on top */
  main?: boolean;
};

const KPIS: Kpi[] = [
  { label: "Spend", icon: Wallet, value: (t) => t.cost, format: money, lowerIsBetter: true, main: true },
  { label: "Clicks", icon: MousePointerClick, value: (t) => t.clicks, format: num, main: true },
  { label: "Impressions", icon: Eye, value: (t) => t.impressions, format: num, main: true },
  { label: "Conversions", icon: BadgeCheck, value: (t) => t.conversions, format: num, main: true },
  { label: "CTR", icon: Percent, hint: "Clicks ÷ impressions", value: (_t, d) => d.ctr, format: pct },
  { label: "Avg. CPC", icon: Coins, hint: "Cost per click", value: (_t, d) => d.averageCpc, format: money, lowerIsBetter: true },
  { label: "Conv. rate", icon: Target, hint: "Conversions ÷ clicks", value: (_t, d) => d.conversionRate, format: pct },
  { label: "Cost / conv.", icon: Gauge, hint: "Spend per conversion", value: (_t, d) => d.costPerConversion, format: money, lowerIsBetter: true },
  { label: "ROAS", icon: TrendingUp, hint: "Conversion value ÷ spend", value: (_t, d) => d.roas, format: (n) => `${n.toFixed(2)}×` },
];

/** change against the previous period, green when it is good */
export function Delta({ now, before, lowerIsBetter }: { now: number; before: number | undefined; lowerIsBetter?: boolean }) {
  if (before === undefined) return null;
  if (before === 0) return now === 0 ? <span className="text-xs text-muted-foreground">no change</span> : <span className="text-xs text-muted-foreground">new</span>;
  const change = (now - before) / before;
  if (Math.abs(change) < 0.005) return <span className="text-xs text-muted-foreground">no change</span>;
  const up = change > 0;
  const good = lowerIsBetter ? !up : up;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums", good ? "text-emerald-600" : "text-red-600")}>
      <Icon className="size-3.5" aria-hidden />
      {Math.abs(change * 100).toFixed(Math.abs(change) < 0.1 ? 1 : 0)}%
    </span>
  );
}

/** The numbers, as on the hotel dashboard: four big ones, then the ratios, each vs the previous period. */
export function AdsKpis({ perf, currency }: { perf: Performance | undefined; currency: string | null }) {
  const t = perf?.summary.totals;
  const d = perf?.summary.derived;
  const prev = perf?.previous;
  const tile = (k: Kpi, big: boolean) => (
    <div key={k.label} className={cn("rounded-xl border bg-card shadow-xs", big ? "p-4" : "px-4 py-3")} title={k.hint}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <span className={cn("flex items-center justify-center rounded-md", big ? "size-6 bg-brand-orange/10 text-brand-orange" : "size-5 text-muted-foreground")}>
            <k.icon className={big ? "size-3.5" : "size-3.5"} aria-hidden />
          </span>
          {k.label}
        </span>
        {t && d && <Delta now={k.value(t, d)} before={prev ? k.value(prev.totals, prev.derived) : undefined} lowerIsBetter={k.lowerIsBetter} />}
      </div>
      <p className={cn("mt-1.5 font-bold tracking-tight text-brand-navy tabular-nums", big ? "text-2xl" : "text-lg")}>
        {t && d ? k.format(k.value(t, d), currency) : <span className="inline-block h-6 w-16 animate-pulse rounded bg-muted" />}
      </p>
    </div>
  );
  return (
    <div className="mb-4 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{KPIS.filter((k) => k.main).map((k) => tile(k, true))}</div>
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-5">{KPIS.filter((k) => !k.main).map((k) => tile(k, false))}</div>
      {prev && (
        <p className="text-xs text-muted-foreground">
          Changes are against {new Date(prev.start).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} –{" "}
          {new Date(prev.end).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, the same number of days before.
        </p>
      )}
    </div>
  );
}

const METRICS = [
  { key: "cost", label: "Spend" },
  { key: "clicks", label: "Clicks" },
  { key: "impressions", label: "Impressions" },
  { key: "conversions", label: "Conversions" },
] as const;
type MetricKey = (typeof METRICS)[number]["key"];

/** Day by day, one metric at a time (switch above the chart). */
export function AdsTrend({ perf, currency }: { perf: Performance | undefined; currency: string | null }) {
  const [metric, setMetric] = useState<MetricKey>("clicks");
  const data = useMemo(
    () =>
      (perf?.summary.series ?? []).map((p) => ({
        date: p.date,
        day: new Date(p.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
        value: p[metric],
      })),
    [perf, metric],
  );
  const label = METRICS.find((m) => m.key === metric)!.label;
  const config: ChartConfig = { value: { label, color: "var(--color-brand-orange)" } };
  const format = (n: number) => (metric === "cost" ? money(n, currency) : num(n));
  const empty = data.length === 0 || data.every((d) => !d.value);

  return (
    <section className="mb-4 rounded-xl border bg-card shadow-xs" aria-labelledby="gads-trend">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <h2 id="gads-trend" className="font-semibold">
          Day by day
        </h2>
        <div role="group" aria-label="Metric" className="flex rounded-lg bg-muted p-0.5 text-sm">
          {METRICS.map((m) => (
            <button
              key={m.key}
              type="button"
              aria-pressed={metric === m.key}
              onClick={() => setMetric(m.key)}
              className={cn("rounded-md px-3 py-1 font-medium", metric === m.key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div className="p-4">
        {!perf ? (
          <div className="h-64 animate-pulse rounded-lg bg-muted" />
        ) : empty ? (
          <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">No {label.toLowerCase()} in this period.</p>
        ) : (
          <ChartContainer config={config} className="aspect-auto h-64 w-full">
            <AreaChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
              <defs>
                <linearGradient id="gads-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.28} />
                  <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={24} tickMargin={8} />
              <YAxis
                width={56}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => (metric === "cost" ? `${compact(v)}` : compact(v))}
              />
              <ChartTooltip content={<ChartTooltipContent formatter={(v) => format(Number(v))} labelKey="day" />} />
              <Area dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} fill="url(#gads-fill)" />
            </AreaChart>
          </ChartContainer>
        )}
      </div>
    </section>
  );
}

const DEVICE: Record<string, { label: string; icon: LucideIcon }> = {
  MOBILE: { label: "Mobile", icon: Smartphone },
  DESKTOP: { label: "Desktop", icon: Monitor },
  TABLET: { label: "Tablet", icon: Tablet },
  CONNECTED_TV: { label: "TV", icon: Tv },
};

/** Where the clicks come from: one bar per device. */
export function AdsDevices({ perf }: { perf: Performance | undefined }) {
  const rows = (perf?.devices ?? []).filter((d) => d.clicks || d.impressions).sort((a, b) => b.clicks - a.clicks);
  const total = rows.reduce((n, d) => n + d.clicks, 0);
  return (
    <section className="mb-4 rounded-xl border bg-card shadow-xs" aria-labelledby="gads-devices">
      <h2 id="gads-devices" className="border-b px-4 py-3 font-semibold">
        Devices
      </h2>
      <div className="space-y-4 p-4">
        {!perf && <div className="h-40 animate-pulse rounded-lg bg-muted" />}
        {perf && rows.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No device numbers in this period.</p>}
        {rows.map((d) => {
          const meta = DEVICE[d.device] ?? { label: d.device.toLowerCase().replace(/_/g, " "), icon: Monitor };
          const share = total ? d.clicks / total : 0;
          return (
            <div key={d.device}>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2 font-medium capitalize">
                  <meta.icon className="size-4 text-muted-foreground" aria-hidden />
                  {meta.label}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {num(d.clicks)} clicks · <span className="font-semibold text-foreground">{pct(share)}</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-brand-orange" style={{ width: `${Math.max(share * 100, 1)}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">{num(d.impressions)} impressions</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
