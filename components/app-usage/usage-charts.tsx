"use client";

import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import type { AppUsage } from "@/lib/api/app-usage-api";
import { cn } from "@/lib/utils";

export const num = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(n);

/** 4500 → "1 h 15 min" */
export function duration(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const minutes = Math.round(s / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${num(Math.floor(minutes / 60))} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

const day = (date: string) =>
  new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export function Panel({
  id,
  title,
  note,
  action,
  children,
}: {
  id: string;
  title: string;
  note?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card shadow-xs" aria-labelledby={id}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div>
          <h2 id={id} className="font-semibold">
            {title}
          </h2>
          {note && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>
        {action}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** One number, against the same number of days before. */
export function Stat({
  label,
  value,
  now,
  before,
}: {
  label: string;
  value: string;
  now: number;
  before: number;
}) {
  const change = before ? (now - before) / before : null;
  const flat = change !== null && Math.abs(change) < 0.005;
  const Icon = (change ?? 0) > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="rounded-xl border bg-card p-4 shadow-xs">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold tracking-tight text-brand-navy">{value}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
        {change === null ? (
          now ? "Nothing to compare with yet" : "None yet"
        ) : flat ? (
          "Same as the period before"
        ) : (
          <>
            <span
              className={cn(
                "inline-flex items-center font-semibold",
                change > 0 ? "text-emerald-700" : "text-red-700",
              )}
            >
              <Icon className="size-3.5" aria-hidden />
              {change > 0 ? "Up" : "Down"} {Math.round(Math.abs(change) * 100)}%
            </span>
            on the period before
          </>
        )}
      </p>
    </div>
  );
}

const DAILY: ChartConfig = { users: { label: "Users", color: "var(--color-brand-orange)" } };

/** People who used the app, day by day. */
export function UsersPerDay({ daily }: { daily: AppUsage["daily"] }) {
  const [table, setTable] = useState(false);
  const data = daily.map((d) => ({ ...d, day: day(d.date) }));
  const empty = daily.every((d) => !d.users);
  return (
    <Panel
      id="usage-daily"
      title="Users per day"
      note="People who opened the app"
      action={
        !empty && (
          <Button size="sm" variant="outline" aria-pressed={table} onClick={() => setTable(!table)}>
            {table ? "Show the chart" : "Show as a table"}
          </Button>
        )
      }
    >
      {empty ? (
        <Nothing />
      ) : table ? (
        <div className="max-h-64 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-card text-left text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Day</th>
                <th className="py-1 text-right font-medium">Users</th>
                <th className="py-1 text-right font-medium">Opens</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[...data].reverse().map((d) => (
                <tr key={d.date} className="border-t">
                  <td className="py-1">{d.day}</td>
                  <td className="py-1 text-right">{num(d.users)}</td>
                  <td className="py-1 text-right">{num(d.sessions)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ChartContainer config={DAILY} className="aspect-auto h-64 w-full">
          <AreaChart data={data} margin={{ left: 0, right: 12, top: 8 }} accessibilityLayer>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="day" tickLine={false} axisLine={false} minTickGap={28} tickMargin={8} />
            <YAxis width={40} tickLine={false} axisLine={false} allowDecimals={false} />
            <ChartTooltip content={<ChartTooltipContent labelKey="day" />} />
            <Area
              dataKey="users"
              type="linear"
              stroke="var(--color-users)"
              strokeWidth={2}
              fill="var(--color-users)"
              fillOpacity={0.1}
              activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </Panel>
  );
}

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** under the name, e.g. "12 people" */
  detail?: string;
}

/** Biggest first, the number at the end of each row: longer bar = more. */
export function BarList({ rows, first = 10, unit }: { rows: BarRow[]; first?: number; unit: string }) {
  const [all, setAll] = useState(false);
  const max = Math.max(...rows.map((r) => r.value), 1);
  if (!rows.length) return <Nothing />;
  return (
    <>
      <ol className="space-y-3">
        {(all ? rows : rows.slice(0, first)).map((r) => (
          <li key={r.key} title={`${r.label}: ${num(r.value)} ${unit}${r.detail ? `, ${r.detail}` : ""}`}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
              <span className={cn("min-w-0 truncate font-medium", !r.value && "text-muted-foreground")}>{r.label}</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {r.detail && <span className="mr-2">{r.detail}</span>}
                <span className="text-sm font-semibold text-foreground tabular-nums">{num(r.value)}</span>
              </span>
            </div>
            <div className="h-2 rounded-r bg-muted">
              {r.value > 0 && (
                <div
                  className="h-full rounded-r bg-brand-orange"
                  style={{ width: `${Math.max((r.value / max) * 100, 0.5)}%` }}
                />
              )}
            </div>
          </li>
        ))}
      </ol>
      {rows.length > first && (
        <Button size="sm" variant="outline" className="mt-4" onClick={() => setAll(!all)}>
          {all ? "Show less" : `Show all ${rows.length}`}
        </Button>
      )}
    </>
  );
}

export function Nothing({ children = "Nothing in this period yet." }: { children?: ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>;
}
