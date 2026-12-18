"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { CalendarClock, CircleCheck, CircleDashed, CirclePause, CircleSlash, Layers, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { clientStatesApi, type ClientState, type ClientStateCounts } from "@/lib/api/client-states-api";

interface StateBox {
  state: ClientState | undefined;
  label: string;
  hint: string;
  icon: LucideIcon;
  tone: string;
}

/** The same boxes as the Subscriptions screen, plus "No subscription" where a list has such clients. */
export const STATE_BOXES: StateBox[] = [
  { state: undefined, label: "All clients", hint: "every client", icon: Layers, tone: "text-brand-navy bg-brand-navy/10" },
  { state: "active", label: "Active", hint: "more than 7 days left", icon: CircleCheck, tone: "text-emerald-700 bg-emerald-50" },
  { state: "ending", label: "Ending soon", hint: "within 7 days", icon: CalendarClock, tone: "text-orange-700 bg-orange-50" },
  { state: "ended", label: "Ended", hint: "not renewed", icon: CircleSlash, tone: "text-slate-600 bg-slate-100" },
  { state: "stopped", label: "Paused or expired", hint: "stopped by staff", icon: CirclePause, tone: "text-red-700 bg-red-50" },
  { state: "none", label: "No subscription", hint: "never subscribed", icon: CircleDashed, tone: "text-slate-500 bg-slate-100" },
];

export const CLIENT_STATE_LABELS: Record<ClientState, string> = {
  active: "Active",
  ending: "Ending soon",
  ended: "Ended",
  stopped: "Paused or expired",
  none: "No subscription",
};

const TONES: Record<ClientState, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  ending: "bg-orange-50 text-orange-700 ring-orange-600/20",
  ended: "bg-slate-100 text-slate-600 ring-slate-500/20",
  stopped: "bg-red-50 text-red-700 ring-red-600/20",
  none: "bg-background text-muted-foreground ring-border",
};

const DOTS: Record<ClientState, string> = {
  active: "bg-emerald-500",
  ending: "bg-orange-500",
  ended: "bg-slate-400",
  stopped: "bg-red-500",
  none: "bg-slate-300",
};

/** A client's subscription state as a small pill (dot + words, never colour alone). */
export function ClientStateBadge({ state, className }: { state: ClientState | null | undefined; className?: string }) {
  if (!state) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset",
        TONES[state],
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", DOTS[state])} aria-hidden />
      {CLIENT_STATE_LABELS[state]}
    </span>
  );
}

/**
 * The state boxes above a client list: each shows how many clients are in that state and,
 * clicked, shows only those (clicked again, or "All clients", shows every one).
 *   counts      null while loading
 *   withNone    adds the "No subscription" box (lists of every client, not only subscribers)
 *   allHint     the first box's small text, e.g. "every subscription"
 */
export function ClientStateBoxes({
  value,
  onChange,
  counts,
  withNone = true,
  allHint,
  className,
}: {
  value: ClientState | undefined;
  onChange: (state: ClientState | undefined) => void;
  counts: Partial<ClientStateCounts> | null | undefined;
  withNone?: boolean;
  allHint?: string;
  className?: string;
}) {
  const boxes = withNone ? STATE_BOXES : STATE_BOXES.filter((b) => b.state !== "none");
  return (
    // one row whenever the page is wide enough (each box at least 9.5rem), else they wrap
    <div
      className={cn("mb-5 grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-2.5", className)}
      role="group"
      aria-label="Filter by subscription state"
    >
      {boxes.map(({ state, label, hint, icon: Icon, tone }) => {
        const selected = value === state;
        const count = counts ? (counts[state ?? "all"] ?? 0) : null;
        return (
          <button
            key={label}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(selected && state ? undefined : state)}
            className={cn(
              "group rounded-xl border bg-card px-3.5 py-3 text-left shadow-xs transition hover:border-brand-navy/30 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              selected && "border-brand-navy ring-1 ring-brand-navy",
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-medium text-muted-foreground" title={label}>
                {label}
              </span>
              <span className={cn("shrink-0 rounded-lg p-1", tone)}>
                <Icon className="size-3.5" aria-hidden />
              </span>
            </span>
            <span className="mt-1 block text-2xl font-bold tracking-tight text-brand-navy tabular-nums">
              {count ?? <span className="inline-block h-7 w-10 animate-pulse rounded bg-muted" />}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {state === undefined && allHint ? allHint : hint}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The boxes' numbers for a server-paged client list: the Clients list's own counts (same
 * search, same Clients/Test kind), read with a one-row request.
 */
export function useClientStateCounts({ kind = "clients", search = "" }: { kind?: "clients" | "test"; search?: string }) {
  const query = useQuery({
    queryKey: ["clients", "state-counts", kind, search],
    queryFn: () => clientStatesApi.list({ kind, search, limit: 1 }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  return query.isPlaceholderData ? null : (query.data?.stateCounts ?? null);
}

/**
 * For screens that load all their clients at once and filter in the browser: each client's
 * state (ndid → state, "none" when not subscribed), and counts over a list of ndids.
 */
export function useClientStates() {
  const query = useQuery({
    queryKey: ["clients", "states"],
    queryFn: () => clientStatesApi.all(),
    staleTime: 60_000,
  });
  const states = query.data;
  const stateOf = (ndid: string): ClientState | undefined => (states ? (states[ndid] ?? "none") : undefined);
  /** counts over these clients (each ndid once) */
  const countsFor = (ndids: string[]): ClientStateCounts | null => {
    if (!states) return null;
    const counts: ClientStateCounts = { all: 0, active: 0, ending: 0, ended: 0, stopped: 0, none: 0 };
    for (const ndid of new Set(ndids)) {
      counts.all += 1;
      counts[states[ndid] ?? "none"] += 1;
    }
    return counts;
  };
  return { stateOf, countsFor, isLoading: query.isPending };
}

/**
 * The state boxes for a screen that has all its rows loaded: the picked state, `keep` to filter
 * rows by their client's ndid, and `boxes` to draw them with counts over the given clients.
 *   const states = useClientStateFilter();
 *   const shown = rows.filter((r) => states.keep(r.ndid));
 *   {states.boxes(rows.map((r) => r.ndid))}
 */
export function useClientStateFilter() {
  const [state, setState] = useState<ClientState | undefined>();
  const { stateOf, countsFor } = useClientStates();
  const keep = (ndid: string | null | undefined) => !state || (!!ndid && stateOf(ndid) === state);
  const boxes = (ndids: string[] | null, props: { allHint?: string; withNone?: boolean; className?: string } = {}) => (
    <ClientStateBoxes value={state} onChange={setState} counts={ndids ? countsFor(ndids) : null} {...props} />
  );
  return { state, setState, keep, stateOf, boxes };
}

/** One client's subscription state as a pill, looked up by ndid (one shared request per page). */
export function ClientStateTag({ ndid, className }: { ndid: string; className?: string }) {
  const { stateOf } = useClientStates();
  return <ClientStateBadge state={stateOf(ndid)} className={className} />;
}
