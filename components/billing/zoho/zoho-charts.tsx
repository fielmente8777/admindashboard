"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { rupeesFromPaise } from "@/lib/api/billing-api";

/**
 * Series colours: the validated reference palette's first two categorical slots (blue, orange),
 * stepped for light and dark. Orange is under 3:1 on white, so every chart here also has a
 * legend, values on hover/focus and a table view (the relief rule). Text never uses them.
 */
export const SERIES_VARS =
  "[--zs-1:#257de0] [--zs-2:#f47230] dark:[--zs-1:#338ced] dark:[--zs-2:#e76624]";

const monthLabel = (key: string, style: "short" | "long") =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString("en-IN", {
    month: style,
    year: style === "long" ? "numeric" : "2-digit",
    timeZone: "UTC",
  });

/** A round axis top just above the largest value. */
function niceCeil(paise: number): number {
  const rupees = paise / 100;
  if (rupees <= 0) return 100;
  const step = 10 ** Math.floor(Math.log10(rupees));
  return Math.ceil(rupees / step) * step * 100;
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-4 text-xs text-muted-foreground">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: i.color }} />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export interface ChartSeries {
  /** the month row's field, in paise */
  key: string;
  label: string;
}

const INVOICED_COLLECTED: [ChartSeries, ChartSeries] = [
  { key: "invoicedPaise", label: "Invoiced" },
  { key: "collectedPaise", label: "Collected" },
];

/**
 * Two money series per month (invoiced vs collected, or received vs spent), 12 months. Side by
 * side from one baseline (one axis, one unit), 2px apart, 4px rounded tops; hover or focus a
 * month for both values. The first series is blue, the second orange.
 */
export function MonthlyChart<T extends { month: string }>({
  months,
  series = INVOICED_COLLECTED,
}: {
  months: T[];
  series?: [ChartSeries, ChartSeries];
}) {
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const value = (m: T, k: 0 | 1) => Number((m as Record<string, unknown>)[series[k].key] ?? 0);
  const top = niceCeil(Math.max(0, ...months.flatMap((m) => [value(m, 0), value(m, 1)])));

  return (
    <div className={SERIES_VARS}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Legend
          items={[
            { label: series[0].label, color: "var(--zs-1)" },
            { label: series[1].label, color: "var(--zs-2)" },
          ]}
        />
        <Button variant="ghost" size="xs" onClick={() => setTable((v) => !v)} aria-pressed={table}>
          {table ? "Chart" : "Table"}
        </Button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-medium">Month</th>
              <th className="py-1 text-right font-medium">{series[0].label}</th>
              <th className="py-1 text-right font-medium">{series[1].label}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month} className="border-t">
                <td className="py-1.5">{monthLabel(m.month, "long")}</td>
                <td className="py-1.5 text-right tabular-nums">{rupeesFromPaise(value(m, 0))}</td>
                <td className="py-1.5 text-right tabular-nums">{rupeesFromPaise(value(m, 1))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="flex gap-2">
          <div className="flex h-56 flex-col justify-between pb-5 text-right text-[11px] text-muted-foreground tabular-nums">
            <span>{rupeesFromPaise(top)}</span>
            <span>{rupeesFromPaise(top / 2)}</span>
            <span>₹0</span>
          </div>
          <div className="relative flex-1">
            <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[calc(100%-1.25rem)] border-b border-border">
              <div className="absolute inset-x-0 top-0 border-t border-dashed border-border/60" />
              <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-border/60" />
            </div>
            <ul className="relative flex h-56 items-stretch" aria-label={`${series[0].label} and ${series[1].label.toLowerCase()} per month`}>
              {months.map((m, i) => (
                <li key={m.month} className="flex min-w-0 flex-1 flex-col items-center">
                  <button
                    type="button"
                    className="relative flex w-full flex-1 items-end justify-center gap-0.5 rounded-md outline-none hover:bg-muted/40 focus-visible:bg-muted/60"
                    onMouseEnter={() => setActive(i)}
                    onMouseLeave={() => setActive(null)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    aria-label={`${monthLabel(m.month, "long")}: ${series[0].label.toLowerCase()} ${rupeesFromPaise(value(m, 0))}, ${series[1].label.toLowerCase()} ${rupeesFromPaise(value(m, 1))}`}
                  >
                    {[
                      { paise: value(m, 0), color: "var(--zs-1)" },
                      { paise: value(m, 1), color: "var(--zs-2)" },
                    ].map((bar, k) => (
                      <span
                        key={k}
                        className="block w-full max-w-3.5 rounded-t-[4px] transition-opacity"
                        style={{
                          height: `${(bar.paise / top) * 100}%`,
                          minHeight: bar.paise > 0 ? 2 : 0,
                          background: bar.color,
                          opacity: active === null || active === i ? 1 : 0.45,
                        }}
                      />
                    ))}
                    {active === i && (
                      <span className="absolute bottom-full z-10 mb-1 rounded-md border bg-popover px-2.5 py-1.5 text-left text-xs whitespace-nowrap text-popover-foreground shadow-md">
                        <span className="mb-0.5 block font-medium">{monthLabel(m.month, "long")}</span>
                        <span className="flex items-center gap-1.5 tabular-nums">
                          <span aria-hidden className="size-2 rounded-[2px]" style={{ background: "var(--zs-1)" }} />
                          {series[0].label} {rupeesFromPaise(value(m, 0))}
                        </span>
                        <span className="flex items-center gap-1.5 tabular-nums">
                          <span aria-hidden className="size-2 rounded-[2px]" style={{ background: "var(--zs-2)" }} />
                          {series[1].label} {rupeesFromPaise(value(m, 1))}
                        </span>
                      </span>
                    )}
                  </button>
                  <span className="h-5 truncate pt-1 text-[11px] text-muted-foreground">{monthLabel(m.month, "short")}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * A ranked list with a thin bar per row: one series, so no legend; every row is labelled with
 * its name and value in text, so the bar is only a guide (aging, payment methods).
 */
export function BarList({
  rows,
  label,
  empty = "Nothing yet.",
}: {
  rows: { key: string; name: string; paise: number; note?: string }[];
  label: string;
  empty?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.paise));
  if (!rows.some((r) => r.paise > 0)) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className={`${SERIES_VARS} flex flex-col gap-3`} aria-label={label}>
      {rows.map((r) => (
        <li key={r.key}>
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span className="truncate">
              {r.name}
              {r.note && <span className="ml-1.5 text-xs text-muted-foreground">{r.note}</span>}
            </span>
            <span className="font-medium tabular-nums">{rupeesFromPaise(r.paise)}</span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div
              className="h-2 rounded-full"
              style={{ width: `${(r.paise / max) * 100}%`, minWidth: r.paise > 0 ? 4 : 0, background: "var(--zs-1)" }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
