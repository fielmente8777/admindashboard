"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, NoAccess, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/api-client";
import { appUsageApi, type AppUsage, type UsageDays } from "@/lib/api/app-usage-api";
import { cn } from "@/lib/utils";

import { BarList, duration, Nothing, num, Panel, Stat, UsersPerDay } from "./usage-charts";

const RANGES: { days: UsageDays; label: string }[] = [
  { days: 7, label: "7 days" },
  { days: 28, label: "28 days" },
  { days: 90, label: "90 days" },
];

const USER_TYPES: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Team member",
  view_only: "View-only login",
  eazotel_staff: "Eazotel staff (inside a client)",
};

/** How Eazotel's mobile app is used, from Firebase / Google Analytics. Counts only, never a person. */
export function AppUsagePage() {
  const can = useCan("app_usage.view");
  return can ? <Usage /> : <NoAccess />;
}

function Usage() {
  const [days, setDays] = useState<UsageDays>(28);
  const usage = useQuery({
    queryKey: ["app-usage", days],
    queryFn: () => appUsageApi.usage(days),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const data = usage.data;

  return (
    <>
      <PageHeader
        title="App usage"
        description="How the Eazotel mobile app is used: people, pages and features."
        action={
          data?.configured && (
            <div role="group" aria-label="Period" className="flex gap-1">
              {RANGES.map((r) => (
                <Button
                  key={r.days}
                  size="sm"
                  variant={days === r.days ? "default" : "outline"}
                  aria-pressed={days === r.days}
                  onClick={() => setDays(r.days)}
                >
                  {r.label}
                </Button>
              ))}
            </div>
          )
        }
      />
      {usage.isPending && <TableLoading />}
      {usage.error && (
        <>
          <LoadFailed error={usage.error} onRetry={() => void usage.refetch()} />
          {needsSetup(usage.error) && <Setup problem />}
        </>
      )}
      {data && !data.configured && <Setup />}
      {data?.configured && !usage.error && (
        <div className={cn("space-y-4 transition-opacity", usage.isPlaceholderData && "opacity-60")}>
          <Live />
          <Report data={data} />
        </div>
      )}
    </>
  );
}

const needsSetup = (error: Error) =>
  error instanceof ApiError &&
  ["GOOGLE_NO_ACCESS", "GOOGLE_API_DISABLED", "GOOGLE_SIGN_IN_EXPIRED"].includes(error.code);

/** The last 30 minutes; asks again every minute while the page is open. */
function Live() {
  const live = useQuery({
    queryKey: ["app-usage", "live"],
    queryFn: () => appUsageApi.live(),
    refetchInterval: 60_000,
    retry: false,
  });
  const data = live.data?.configured ? live.data : null;
  return (
    <section aria-label="Right now" className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl border bg-card p-4 shadow-xs">
      <div>
        <p className="text-sm text-muted-foreground">In the app now</p>
        {live.isPending ? (
          <Skeleton className="mt-1 h-10 w-16" />
        ) : (
          <p className="text-4xl font-bold tracking-tight text-brand-navy">{data ? num(data.users) : "-"}</p>
        )}
        <p className="text-xs text-muted-foreground">last 30 minutes</p>
      </div>
      <div className="min-w-0 flex-1 text-sm">
        {live.error ? (
          <p className="text-muted-foreground">{live.error.message}</p>
        ) : data?.pages.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="Pages open now">
            {data.pages.map((p) => (
              <li key={p.name} className="rounded-md border px-2 py-1">
                {p.name} <span className="font-semibold tabular-nums">{num(p.users)}</span>
              </li>
            ))}
          </ul>
        ) : (
          data && <p className="text-muted-foreground">No page open right now.</p>
        )}
      </div>
    </section>
  );
}

function Report({ data }: { data: AppUsage }) {
  const { totals: t, previous: p } = data;
  const perUser = (x: typeof t) => (x.users ? x.seconds / x.users : 0);
  const unused = data.features.filter((f) => !f.count).length;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Users" value={num(t.users)} now={t.users} before={p.users} />
        <Stat label="New users" value={num(t.newUsers)} now={t.newUsers} before={p.newUsers} />
        <Stat label="App opens" value={num(t.sessions)} now={t.sessions} before={p.sessions} />
        <Stat label="Time per user" value={duration(perUser(t))} now={perUser(t)} before={perUser(p)} />
      </div>

      <UsersPerDay daily={data.daily} />

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel id="usage-pages" title="Most opened pages" note="Times opened, and how long people stay each time">
          {data.pages.length ? (
            <BarList
              unit="opens"
              rows={data.pages.map((x) => ({
                key: x.name,
                label: x.name,
                value: x.views,
                detail: `${num(x.users)} ${x.users === 1 ? "person" : "people"} · ${duration(x.views ? x.seconds / x.views : 0)} each`,
              }))}
            />
          ) : (
            <Nothing>Page names come from app versions that send them. Older versions only count users.</Nothing>
          )}
        </Panel>
        <Panel
          id="usage-features"
          title="Features used"
          note={unused ? `Times done. ${unused} not used in this period.` : "Times done"}
        >
          <BarList
            unit="times"
            first={14}
            rows={data.features.map((f) => ({
              key: f.event,
              label: f.label,
              value: f.count,
              detail: f.count ? `${num(f.users)} ${f.users === 1 ? "person" : "people"}` : "not used",
            }))}
          />
        </Panel>
        <Panel id="usage-versions" title="App versions" note="Users on each version">
          <BarList
            unit="users"
            rows={data.versions.map((v) => ({ key: v.version, label: v.version, value: v.users }))}
          />
        </Panel>
        <Panel id="usage-types" title="Who uses it" note="Users by their role in the hotel">
          {data.userTypes === null ? (
            <Nothing>
              Register it once: Google Analytics → Admin → Custom definitions → Create custom dimension. Scope: User,
              user property: <span className="font-mono">user_type</span>. It counts from that day on.
            </Nothing>
          ) : (
            <BarList
              unit="users"
              rows={data.userTypes.map((x) => ({ key: x.type, label: USER_TYPES[x.type] ?? x.type, value: x.users }))}
            />
          )}
        </Panel>
      </div>
      <p className="text-xs text-muted-foreground">
        Whole days up to yesterday. Google needs up to a day to count, and phones that block ads are not counted.
      </p>
    </>
  );
}

const STEPS = [
  "Firebase console (project eazotel-d0534) → Project settings → Integrations → Google Analytics: turn it on, and note the property ID.",
  "Google Cloud console, same project → enable the “Google Analytics Data API”.",
  "IAM & Admin → Service accounts → create one (no role needed) → Keys → add a JSON key.",
  "Google Analytics → Admin → Property access management → add that service account's email as Viewer.",
  "On the server set APP_USAGE_GA_PROPERTY_ID and APP_USAGE_SERVICE_ACCOUNT (the key file in base64), then restart it.",
];

function Setup({ problem = false }: { problem?: boolean }) {
  return (
    <section className={cn("rounded-xl border bg-card p-6", problem && "mt-4")} aria-labelledby="usage-setup">
      <h2 id="usage-setup" className="font-semibold">
        {problem ? "Check the Google Analytics setup" : "Connect Google Analytics"}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {problem ? "One of these steps is missing or was undone." : "The graphs appear here after this is done once."}
      </p>
      <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm">
        {STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}
