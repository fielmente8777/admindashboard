"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Activity,
  ArrowLeft,
  Clock,
  Eye,
  FileText,
  LogOut,
  MessageCircle,
  MousePointerClick,
  Phone,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ClientStateTag } from "@/components/clients/client-state-boxes";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { googleAdsApi, type AnalyticsDay, type AnalyticsReports } from "@/lib/api/google-ads-api";

import { Delta } from "./ads-analytics";

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

/** today in India minus `offset` days, "YYYY-MM-DD" */
const day = (offset: number) => new Date(Date.now() + 330 * 60_000 - offset * 86_400_000).toISOString().slice(0, 10);
const num = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(n);
const compact = (n: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const shortDay = (date: string) => new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const time = (seconds: number) => {
  const s = Math.round(seconds);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};

interface Totals {
  users: number;
  newUsers: number;
  sessions: number;
  pageViews: number;
  events: number;
  duration: number;
  bounce: number;
}

/**
 * The period's numbers from its days, summed the way the hotel's own page sums them (a visitor who
 * comes back on another day counts again). Time and bounce rate are averaged over sessions.
 */
function totalsOf(days: AnalyticsDay[]): Totals {
  const sum = (pick: (d: AnalyticsDay) => number) => days.reduce((n, d) => n + pick(d), 0);
  const sessions = sum((d) => d.sessions);
  return {
    users: sum((d) => d.users),
    newUsers: sum((d) => d.newUsers),
    sessions,
    pageViews: sum((d) => d.pageViews),
    events: sum((d) => d.eventCount),
    duration: sessions ? sum((d) => d.avgSessionDuration * d.sessions) / sessions : 0,
    bounce: sessions ? sum((d) => d.bounceRate * d.sessions) / sessions : 0,
  };
}

interface Kpi {
  key: keyof Totals;
  label: string;
  hint: string;
  icon: LucideIcon;
  format: (n: number) => string;
  lowerIsBetter?: boolean;
  main?: boolean;
}

const KPIS: Kpi[] = [
  { key: "users", label: "Visitors", hint: "Each day's visitors added up", icon: Users, format: num, main: true },
  { key: "sessions", label: "Visits", hint: "Sessions", icon: MousePointerClick, format: num, main: true },
  { key: "pageViews", label: "Page views", hint: "Pages opened", icon: Eye, format: num, main: true },
  { key: "newUsers", label: "New visitors", hint: "First time on the website", icon: UserPlus, format: num, main: true },
  { key: "duration", label: "Average visit", hint: "Time per session", icon: Clock, format: time },
  { key: "bounce", label: "Bounce rate", hint: "Visits that left without doing anything", icon: LogOut, format: pct, lowerIsBetter: true },
  { key: "events", label: "Events", hint: "Everything Google recorded", icon: Activity, format: num },
];

/** One property's Google Analytics, as the hotel sees it on its own dashboard. Read only. */
export function AnalyticsReportPage() {
  const params = useParams<{ ndid: string; hid: string }>();
  // the router gives the raw path segment
  const ndid = decodeURIComponent(params.ndid);
  const hid = decodeURIComponent(params.hid);
  const [days, setDays] = useState(30);
  const range = { startDate: day(days - 1), endDate: day(0) };
  const report = useQuery({
    queryKey: ["google-ads", "analytics", "report", ndid, hid, range.startDate, range.endDate],
    queryFn: () => googleAdsApi.analyticsReports(ndid, hid, range),
    placeholderData: keepPreviousData,
    staleTime: 10 * 60_000, // the server keeps Google's answer this long
    retry: false,
  });
  const c = report.data?.connection;
  const r = report.data?.reports;

  return (
    <>
      <Link href="/google-analytics" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> All Google Analytics connections
      </Link>
      <PageHeader
        title={c?.hotelName ?? "Google Analytics"}
        description={
          c
            ? [c.propertyName, c.propertyId && `Analytics property ${c.propertyId}`, c.googleEmail && `through ${c.googleEmail}`]
                .filter(Boolean)
                .join(" · ")
            : "The hotel's website visitors, read from its own Google Analytics."
        }
        action={
          <Switcher
            label="Period"
            options={RANGES.map((x) => ({ key: x.days, label: x.label }))}
            value={days}
            onChange={setDays}
          />
        }
      />
      <div className="-mt-3 mb-4 flex flex-wrap items-center gap-3 text-sm">
        <ClientStateTag ndid={ndid} />
        <Link href={`/clients/${encodeURIComponent(ndid)}`} className="text-brand-navy hover:underline">
          Open client
        </Link>
      </div>

      {report.isPending ? (
        <TableLoading />
      ) : report.error ? (
        <LoadFailed error={report.error} onRetry={() => void report.refetch()} />
      ) : r ? (
        <div className={cn("space-y-4", report.isPlaceholderData && "opacity-60")} aria-busy={report.isPlaceholderData}>
          <Kpis reports={r} />
          <Trend days={r.overview} />
          <GuestActions reports={r} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Bars
              title="How visitors found the website"
              unit="visits"
              rows={r.trafficSources?.channels.map((x) => ({ label: x.channel, value: x.sessions }))}
            />
            <Bars
              title="Top sources"
              unit="visits"
              rows={r.trafficSources?.sources.map((x) => ({ label: [x.source, x.medium].filter(Boolean).join(" / "), value: x.sessions }))}
            />
            <Bars title="Devices" unit="visitors" rows={r.devices?.devices.map((x) => ({ label: x.name, value: x.value }))} />
            <Bars title="Browsers" unit="visitors" rows={r.devices?.browsers.map((x) => ({ label: x.name, value: x.value }))} />
            <Bars title="Countries" unit="visitors" rows={r.geo?.countries.map((x) => ({ label: x.country, value: x.users }))} />
            <Bars
              title="Cities"
              unit="visitors"
              rows={r.geo?.cities.map((x) => ({ label: [x.city, x.country].filter(Boolean).join(", "), value: x.users }))}
            />
          </div>
          <Pages pages={r.pages} />
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Searches search={r.search} />
            <Bars title="Website events" unit="times" rows={r.conversions?.events.map((x) => ({ label: x.eventName, value: x.eventCount }))} />
          </div>
        </div>
      ) : null}
    </>
  );
}

function Switcher<K extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-muted p-0.5 text-sm">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={cn(
            "rounded-md px-3 py-1 font-medium",
            value === o.key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Kpis({ reports }: { reports: AnalyticsReports }) {
  const now = totalsOf(reports.overview);
  // no days before = nothing to compare with (new property, or Google didn't answer)
  const before = reports.previousOverview.length ? totalsOf(reports.previousOverview) : undefined;
  const tile = ({ key, label, hint, icon: Icon, format, lowerIsBetter }: Kpi, big: boolean) => (
    <div key={key} className={cn("rounded-xl border bg-card shadow-xs", big ? "p-4" : "px-4 py-3")} title={hint}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Icon className="size-3.5" aria-hidden /> {label}
        </span>
        <Delta now={now[key]} before={before?.[key]} lowerIsBetter={lowerIsBetter} />
      </div>
      <p className={cn("mt-1.5 font-bold tracking-tight text-brand-navy tabular-nums", big ? "text-2xl" : "text-lg")}>{format(now[key])}</p>
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{KPIS.filter((k) => k.main).map((k) => tile(k, true))}</div>
      <div className="grid gap-3 sm:grid-cols-3">{KPIS.filter((k) => !k.main).map((k) => tile(k, false))}</div>
      <p className="text-xs text-muted-foreground">
        {shortDay(reports.range.startDate)} – {shortDay(reports.range.endDate)}
        {before && `, compared with ${shortDay(reports.previousRange.startDate)} – ${shortDay(reports.previousRange.endDate)}`}. Google can
        take a day or two to finish the latest numbers.
      </p>
    </div>
  );
}

const METRICS = [
  { key: "users", label: "Visitors" },
  { key: "sessions", label: "Visits" },
  { key: "pageViews", label: "Page views" },
] as const;

/** Day by day, one metric at a time (switch above the chart). */
function Trend({ days }: { days: AnalyticsDay[] }) {
  const [metric, setMetric] = useState<(typeof METRICS)[number]["key"]>("users");
  const data = useMemo(() => days.map((d) => ({ day: shortDay(d.date), value: d[metric] })), [days, metric]);
  const label = METRICS.find((m) => m.key === metric)!.label;
  const config: ChartConfig = { value: { label, color: "var(--color-brand-orange)" } };

  return (
    <Panel title="Day by day" action={<Switcher label="Metric" options={METRICS} value={metric} onChange={setMetric} />}>
      {data.every((d) => !d.value) ? (
        <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">No {label.toLowerCase()} in this period.</p>
      ) : (
        <ChartContainer config={config} className="aspect-auto h-64 w-full">
          <AreaChart data={data} margin={{ left: 4, right: 8, top: 8 }}>
            <defs>
              <linearGradient id="ga-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={24} tickMargin={8} />
            <YAxis width={48} tickLine={false} axisLine={false} allowDecimals={false} tickFormatter={compact} />
            <ChartTooltip content={<ChartTooltipContent formatter={(v) => `${num(Number(v))} ${label.toLowerCase()}`} labelKey="day" />} />
            <Area dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} fill="url(#ga-fill)" />
          </AreaChart>
        </ChartContainer>
      )}
    </Panel>
  );
}

/** What visitors did that a hotel cares about, from the website's own events. */
function GuestActions({ reports }: { reports: AnalyticsReports }) {
  const actions = reports.conversions?.guestActions;
  if (!actions) return null;
  const items = [
    { label: "WhatsApp clicks", value: actions.whatsapp, icon: MessageCircle },
    { label: "Call clicks", value: actions.call, icon: Phone },
    { label: "Forms and enquiries", value: actions.form, icon: FileText },
  ];
  return (
    <Panel title="Enquiries from the website">
      <dl className="grid gap-4 sm:grid-cols-3">
        {items.map(({ label, value, icon: Icon }) => (
          <div key={label}>
            <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Icon className="size-3.5" aria-hidden /> {label}
            </dt>
            <dd className="mt-1 text-xl font-bold text-brand-navy tabular-nums">{num(value)}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border bg-card shadow-xs" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Nothing({ failed }: { failed: boolean }) {
  return (
    <p className="py-6 text-center text-sm text-muted-foreground">
      {failed ? "Google didn't send this part. Try again in a few minutes." : "Nothing in this period."}
    </p>
  );
}

const SHOWN = 8;

/** The biggest rows of one breakdown: name, number, and share of every row Google listed. */
function Bars({ title, unit, rows }: { title: string; unit: string; rows: { label: string; value: number }[] | undefined }) {
  const sorted = (rows ?? []).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const total = sorted.reduce((n, x) => n + x.value, 0);
  return (
    <Panel title={title}>
      {sorted.length === 0 ? (
        <Nothing failed={!rows} />
      ) : (
        <ul className="space-y-3">
          {sorted.slice(0, SHOWN).map((x, i) => (
            <li key={`${x.label}${i}`}>
              <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                <span className="truncate font-medium" title={x.label}>
                  {x.label || "(not set)"}
                </span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {num(x.value)} {unit} · <span className="font-semibold text-foreground">{pct(x.value / total)}</span>
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-brand-orange" style={{ width: `${Math.max((x.value / total) * 100, 1)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Pages({ pages }: { pages: AnalyticsReports["pages"] }) {
  return (
    <Panel title="Most visited pages">
      {!pages?.length ? (
        <Nothing failed={!pages} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Page</TableHead>
              <TableHead className="text-right">Views</TableHead>
              <TableHead className="text-right">Visitors</TableHead>
              <TableHead className="text-right">Average time</TableHead>
              <TableHead className="text-right">Bounce rate</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pages.map((p, i) => (
              <TableRow key={`${p.fullUrl}${i}`}>
                <TableCell className="max-w-md">
                  <a href={p.fullUrl} target="_blank" rel="noreferrer" className="block truncate font-medium text-brand-navy hover:underline">
                    {p.pageName || p.pagePath}
                  </a>
                  <span className="block truncate text-xs text-muted-foreground">{p.pagePath}</span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{num(p.views)}</TableCell>
                <TableCell className="text-right tabular-nums">{num(p.users)}</TableCell>
                <TableCell className="text-right tabular-nums">{time(p.avgDuration)}</TableCell>
                <TableCell className="text-right tabular-nums">{pct(p.bounceRate)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function Searches({ search }: { search: AnalyticsReports["search"] }) {
  return (
    <Panel title="Google searches">
      {!search ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Google gave no search words: this hotel&apos;s Google login may not have Search Console for the website.
        </p>
      ) : search.queries.length === 0 ? (
        <Nothing failed={false} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Search</TableHead>
              <TableHead className="text-right">Clicks</TableHead>
              <TableHead className="text-right">Shown</TableHead>
              <TableHead className="text-right">Position</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {search.queries.slice(0, 15).map((q) => (
              <TableRow key={q.keyword}>
                <TableCell className="max-w-56 truncate" title={q.keyword}>
                  {q.keyword}
                </TableCell>
                <TableCell className="text-right tabular-nums">{num(q.clicks)}</TableCell>
                <TableCell className="text-right tabular-nums">{num(q.impressions)}</TableCell>
                <TableCell className="text-right tabular-nums">{num(q.position)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
