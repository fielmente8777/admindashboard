"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Building2, ChevronDown, History, LoaderCircle, LogIn, MousePointerClick, ShieldUser, UserCog } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { describeAction, describeChanges } from "@/lib/activity-text";
import type { AuditEntry } from "@/lib/api/audit-api";
import { clientTeamApi, type ActivityWho, type ClientActivityItem } from "@/lib/api/client-team-api";

const WHO: { id: ActivityWho; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "staff", label: "Eazotel staff" },
  { id: "hotel", label: "Hotel team" },
];

/** What the hotel's own users did, in words (the dashboard sends these after an action worked). */
const HOTEL_ACTIONS: Record<string, string> = {
  "member.signed_in": "Signed in to the dashboard",
  "member.signed_out": "Signed out",
  "team.member_added": "Added a team member",
  "team.member_updated": "Changed a team member",
  "team.member_removed": "Removed a team member",
  "team.welcome_email_requested": "Sent a sign-in email",
};

const day = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short" });

/** "team.member_added" -> "Team member added" */
function humanize(action: string): string {
  const words = action.replace(/[._]/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** "welcomeEmail" -> "Welcome email" */
const keyLabel = (key: string) => {
  const words = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** A line's details as readable [label, value] pairs. Empty values (null, "", []) are left out. */
function detailRows(details: Record<string, unknown> | null): [string, string][] {
  if (!details) return [];
  const show = (value: unknown): string => {
    if (value === null || value === undefined || value === "") return "";
    if (Array.isArray(value)) return value.map(show).filter(Boolean).join(", ");
    if (typeof value === "object") {
      const o = value as Record<string, unknown>;
      // a property's access: { hid, areas }
      if ("hid" in o && Array.isArray(o.areas)) return `${String(o.hid)} (${(o.areas as unknown[]).join(", ") || "no areas"})`;
      return Object.entries(o)
        .map(([k, v]) => (show(v) ? `${keyLabel(k)} ${show(v)}` : ""))
        .filter(Boolean)
        .join(", ");
    }
    if (typeof value === "boolean") return value ? "Yes" : "No";
    return String(value);
  };
  return Object.entries(details)
    .map(([key, value]) => [keyLabel(key), show(value)] as [string, string])
    .filter(([, value]) => value !== "");
}

function hotelText(item: Extract<ClientActivityItem, { kind: "hotel" }>): string {
  if (item.summary) return item.summary;
  if (item.action === "dashboard.action") {
    const label = item.details?.label ?? item.details?.endpoint;
    return label ? `Saved: ${String(label)}` : "Made a change";
  }
  return HOTEL_ACTIONS[item.action] ?? item.action;
}

function who(item: ClientActivityItem): string {
  if (item.kind === "staff") return item.actorEmail ?? "Eazotel staff";
  const a = item.actor;
  const name = a.name ? `${a.name} · ${a.email ?? ""}` : (a.email ?? "Someone");
  return a.kind === "staff" ? `${a.email ?? "Eazotel staff"} (Eazotel staff in the dashboard)` : name;
}

/**
 * Everything that happened in this client's account, newest first: changes Eazotel staff made
 * here (the audit log) and what the hotel's own team did in their dashboard. Grouped by day.
 */
export function ClientActivity({ ndid, compact = false }: { ndid: string; compact?: boolean }) {
  const [filter, setFilter] = useState<ActivityWho>("all");
  const [open, setOpen] = useState<string | null>(null);
  const activity = useInfiniteQuery({
    queryKey: ["clients", "activity", ndid, filter, compact],
    queryFn: ({ pageParam }) =>
      clientTeamApi.activity(ndid, { who: filter, limit: compact ? 6 : 40, ...(pageParam ? { before: pageParam } : {}) }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (compact ? undefined : (last.nextCursor ?? undefined)),
  });

  const items = activity.data?.pages.flatMap((p) => p.items) ?? [];
  const groups: { day: string; items: ClientActivityItem[] }[] = [];
  for (const item of items) {
    const label = day.format(new Date(item.at));
    const last = groups.at(-1);
    if (last?.day === label) last.items.push(item);
    else groups.push({ day: label, items: [item] });
  }

  return (
    <Card className="mb-4">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2">
          <History className="size-4.5 text-brand-orange" aria-hidden />
          {compact ? "Recent activity" : "Activity"}
        </CardTitle>
        {!compact && (
          <div className="inline-flex rounded-lg bg-muted p-0.5" role="tablist" aria-label="Show activity of">
            {WHO.map((w) => (
              <button
                key={w.id}
                type="button"
                role="tab"
                aria-selected={filter === w.id}
                onClick={() => setFilter(w.id)}
                className={cn(
                  "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                  filter === w.id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {w.label}
              </button>
            ))}
          </div>
        )}
      </CardHeader>
      <CardContent>
        {activity.isPending && <Skeleton className="h-32 w-full" />}
        {activity.error && <p className="text-sm text-destructive">{activity.error.message}</p>}
        {activity.data && items.length === 0 && (
          <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            Nothing recorded yet.
            {filter !== "staff" && " The hotel team's actions show here once the dashboard update is live."}
          </p>
        )}

        <div className="space-y-5">
          {groups.map((group) => (
            <section key={group.day}>
              {!compact && (
                <h3 className="sticky top-0 mb-2 bg-card py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {group.day}
                </h3>
              )}
              <ol className="relative space-y-1 border-l pl-5">
                {group.items.map((item) => {
                  const staffEntry = item.kind === "staff" ? (item as unknown as AuditEntry) : null;
                  const text =
                    (staffEntry ? describeAction(staffEntry) : hotelText(item as Extract<ClientActivityItem, { kind: "hotel" }>)) ||
                    humanize(item.action);
                  const changes = staffEntry ? describeChanges(staffEntry) : [];
                  const details = detailRows(item.details).length > 0;
                  const expandable = !compact && (changes.length > 0 || details);
                  const isOpen = open === item.id;
                  return (
                    <li key={`${item.kind}-${item.id}`} className="relative">
                      <ItemIcon item={item} />
                      <button
                        type="button"
                        disabled={!expandable}
                        onClick={() => setOpen(isOpen ? null : item.id)}
                        className={cn(
                          "w-full rounded-lg px-2 py-1.5 text-left",
                          expandable && "hover:bg-muted/60",
                          isOpen && "bg-muted/60",
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <p className="flex-1 text-sm">{text}</p>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                            {compact ? `${day.format(new Date(item.at)).split(",")[1]?.trim() ?? ""}, ` : ""}
                            {time.format(new Date(item.at))}
                          </span>
                          {expandable && (
                            <ChevronDown className={cn("mt-0.5 size-4 text-muted-foreground transition-transform", isOpen && "rotate-180")} aria-hidden />
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">{who(item)}</p>
                      </button>
                      {isOpen && (
                        <div className="mx-2 mb-2 space-y-1 rounded-lg border bg-background p-3 text-xs">
                          {changes.map((line) => (
                            <p key={line}>{line}</p>
                          ))}
                          {detailRows(item.details).map(([key, value]) => (
                            <p key={key} className="text-muted-foreground">
                              <span className="font-medium text-foreground">{key}:</span> {value}
                            </p>
                          ))}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>

        {activity.hasNextPage && (
          <div className="mt-4 flex justify-center">
            <Button variant="outline" size="sm" disabled={activity.isFetchingNextPage} onClick={() => void activity.fetchNextPage()}>
              {activity.isFetchingNextPage && <LoaderCircle className="animate-spin" aria-hidden />}
              Show older
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ItemIcon({ item }: { item: ClientActivityItem }) {
  const { Icon, tone } =
    item.kind === "staff"
      ? { Icon: ShieldUser, tone: "bg-brand-navy text-white" }
      : item.action === "member.signed_in"
        ? { Icon: LogIn, tone: "bg-emerald-100 text-emerald-700" }
        : item.action.startsWith("team.")
          ? { Icon: UserCog, tone: "bg-brand-orange/15 text-brand-orange" }
          : item.action === "dashboard.action"
            ? { Icon: MousePointerClick, tone: "bg-sky-100 text-sky-700" }
            : { Icon: Building2, tone: "bg-muted text-muted-foreground" };
  return (
    <span className={cn("absolute top-2 -left-[31px] flex size-5 items-center justify-center rounded-full ring-4 ring-card", tone)}>
      <Icon className="size-3" aria-hidden />
    </span>
  );
}
