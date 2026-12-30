"use client";

import { cn } from "cn";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { inr, usd, utcDay, type ChargePhase, type CostSource, type DayRow, type MonthRow } from "@/lib/api/ai-credits-api";

import { AI_SERVICES } from "./ai-settings-page";
import { ChartFrame, Column, DayTable, dayLabel, Empty, niceCeil } from "./ai-usage-page";

// Shared pieces of the AI money screens (Profit, Adoption, the client panel): ₹ with $ under it,
// free trial vs paid use, the per-day chart and the month table.

export const PERIODS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
];
const MAX_DAYS = 732;
const DAY_MS = 86_400_000;

/** The console's validated categorical slots 1 and 2 (blue, orange). */
export const CHARGED = "#257de0";
export const COST = "#f47230";

export const count = new Intl.NumberFormat("en-IN");
export const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
export const serviceLabel = (key: string) => AI_SERVICES.find((s) => s.key === key)?.label ?? key.replaceAll("_", " ");
const PROVIDERS: Record<string, string> = { openai: "OpenAI", anthropic: "Anthropic", sarvam: "Sarvam", groq: "Groq", google: "Google" };
export const providerLabel = (p: string) => PROVIDERS[p] ?? p;
export const pct = (n: number | null) => (n === null ? "—" : `${n}%`);
export const margin = (m: number) => `×${Math.round(m * 1000) / 1000}`;

/** "2026-12" → "Dec 2026" */
export const monthLabel = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });

/** Days from the charging day to today (UTC), for the "Since charging started" tab; null when it's not set or in the future. */
export function daysSince(chargingFrom: string | null, now = new Date()): number | null {
  if (!chargingFrom) return null;
  const start = Date.parse(`${chargingFrom}T00:00:00Z`);
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (Number.isNaN(start) || start > today) return null;
  return Math.min(MAX_DAYS, Math.floor((today - start) / DAY_MS) + 1);
}

export function PeriodTabs({
  days,
  setDays,
  chargingFrom = null,
}: {
  days: number;
  setDays: (d: number) => void;
  /** adds a "Since charging started" tab */
  chargingFrom?: string | null;
}) {
  const since = daysSince(chargingFrom);
  const tabs = [...PERIODS, ...(since ? [{ days: since, label: "Since charging started" }] : [])];
  return (
    <div role="tablist" aria-label="Period" className="flex flex-wrap rounded-lg bg-muted p-0.5 text-sm">
      {tabs.map((p) => (
        <button
          key={p.label}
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
  );
}

/** ₹ first, the same amount in $ under it (OpenAI bills in dollars). */
export function Money({ inr: rupees, usd: dollars, digits = 0, className }: { inr: number; usd?: number | null; digits?: number; className?: string }) {
  return (
    <span className={cn("inline-flex flex-col items-end leading-tight", className)}>
      <span className="tabular-nums">{inr(rupees, digits)}</span>
      {dollars !== undefined && dollars !== null && (
        <span className="text-[11px] font-normal text-muted-foreground tabular-nums">{usd(dollars, dollars < 1 && dollars > 0 ? 3 : 2)}</span>
      )}
    </span>
  );
}

/** Profit in words as well as colour: a loss says "loss". */
export function ProfitText({ value, digits = 0 }: { value: number; digits?: number }) {
  if (value < 0) return <span className="font-medium text-red-700">{inr(value, digits)} loss</span>;
  return <span className="font-medium text-emerald-700">{inr(value, digits)}</span>;
}

export const PHASE_TEXT: Record<ChargePhase | "mixed", string> = {
  free: "Free trial",
  charging: "Charging",
  mixed: "Charging started",
};

export function PhaseBadge({ phase }: { phase: ChargePhase | "mixed" }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        phase === "free" && "border-slate-300 bg-slate-50 text-slate-700",
        phase === "charging" && "border-sky-300 bg-sky-50 text-sky-800",
        phase === "mixed" && "border-violet-300 bg-violet-50 text-violet-800",
      )}
    >
      {PHASE_TEXT[phase]}
    </Badge>
  );
}

export const SOURCE_TEXT: Record<CostSource, string> = {
  bill: "Share of OpenAI's bill",
  estimate: "Estimate: today's bill not synced yet",
  price: "Eazotel's own price",
  none: "Not priced",
};

/** Two bars a day, charged (blue) and cost (orange), on one ₹ axis; a strip under them marks free-trial days. */
export function DailyChart({ daily, showPhases }: { daily: DayRow[]; showPhases: boolean }) {
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const max = niceCeil(Math.max(0, ...daily.map((d) => Math.max(d.charged, d.cost))));
  const shown = active === null ? null : daily[active];
  if (!daily.some((d) => d.charged > 0 || d.cost > 0)) return <Empty>Nothing charged or spent in this period.</Empty>;
  const text = (d: DayRow) =>
    `${dayLabel(d.date)}: charged ${inr(d.charged, 0)} · cost ${inr(d.cost, 0)} (${usd(d.costUsd)})${showPhases ? ` · ${PHASE_TEXT[d.phase]}` : ""}`;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Series">
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: CHARGED }} aria-hidden /> Charged to wallets
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: COST }} aria-hidden /> AI cost to us
          </li>
          {showPhases && (
            <li className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm border border-slate-300 bg-slate-100" aria-hidden /> shaded days: free trial
            </li>
          )}
        </ul>
        <Button variant="ghost" size="sm" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? "Chart" : "Table"}
        </Button>
      </div>
      {table ? (
        <DayTable
          rows={daily.map((d) => ({
            date: d.date,
            value: `${inr(d.charged, 0)} charged · ${inr(d.cost, 0)} (${usd(d.costUsd)}) cost${showPhases ? ` · ${PHASE_TEXT[d.phase]}` : ""}`,
          }))}
          label="Charged · cost"
        />
      ) : (
        <ChartFrame top={inr(max, 0)} middle={inr(max / 2, 0)} bottom="₹0" caption={shown ? text(shown) : null}>
            {daily.map((d, i) => (
              <Column key={d.date} index={i} active={active} setActive={setActive} label={text(d)} count={daily.length}>
                {showPhases && d.phase === "free" && <span aria-hidden className="absolute inset-0 bg-slate-100" />}
                <span className="relative flex h-full w-full max-w-8 items-end justify-center gap-[2px]">
                  {[
                    { v: d.charged, c: CHARGED },
                    { v: d.cost, c: COST },
                  ].map(({ v, c }) => (
                    <span
                      key={c}
                      className="block w-1/2 rounded-t-[4px]"
                      style={{ height: `${(v / max) * 100}%`, minHeight: v > 0 ? 2 : 0, background: c }}
                    />
                  ))}
                </span>
              </Column>
            ))}
        </ChartFrame>
      )}
    </div>
  );
}

/** Month by month: free trial or charging, what the AI cost (₹ and $), what was charged and the profit. */
export function MonthTable({ monthly, marginMultiplier, showPhases }: { monthly: MonthRow[]; marginMultiplier: number; showPhases: boolean }) {
  const rows = monthly.filter((m) => m.cost > 0 || m.charged > 0 || m.calls > 0);
  if (!rows.length) return <Empty>No AI use in this period.</Empty>;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Month</TableHead>
          {showPhases && <TableHead>Status</TableHead>}
          <TableHead className="text-right">AI cost to us</TableHead>
          <TableHead className="text-right">Charged</TableHead>
          <TableHead className="text-right">Profit</TableHead>
          <TableHead className="text-right">At {margin(marginMultiplier)}</TableHead>
          <TableHead className="text-right">Clients</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((m) => (
          <TableRow key={m.month}>
            <TableCell className="font-medium">{monthLabel(m.month)}</TableCell>
            {showPhases && (
              <TableCell>
                <PhaseBadge phase={m.phase} />
              </TableCell>
            )}
            <TableCell className="text-right">
              <Money inr={m.cost} usd={m.costUsd} />
            </TableCell>
            <TableCell className="text-right tabular-nums">{inr(m.charged, 0)}</TableCell>
            <TableCell className="text-right tabular-nums">
              <ProfitText value={m.profit} />
            </TableCell>
            <TableCell className="text-right tabular-nums text-muted-foreground">{inr(m.atMargin, 0)}</TableCell>
            <TableCell className="text-right tabular-nums">{m.clients}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** "30 Nov 2026 – 29 Dec 2026" */
export const range = (from: string, to: string) => (from.slice(0, 10) === to.slice(0, 10) ? utcDay(from) : `${utcDay(from)} – ${utcDay(to)}`);
