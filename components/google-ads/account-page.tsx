"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { AlertTriangle, ArrowLeft, ChevronDown, ChevronRight, Loader2, Pause, Pencil, Play, Plus, RefreshCw, Search } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";

import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection, type Selection } from "@/components/bulk/bulk";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  formatCustomerId,
  googleAdsApi,
  money,
  targetLabel,
  type BreakdownMetrics,
  type CampaignRow,
} from "@/lib/api/google-ads-api";

import { CreateCampaignDialog } from "./create-campaign-dialog";
import { LeadFormsCard } from "./lead-forms-card";
import { LinkAccountDialog } from "./link-account-dialog";
import { SyncBadge } from "./sync-badge";

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];
const PAGE_SIZE = 25;

const day = (offset: number) => new Date(Date.now() + 330 * 60_000 - offset * 86_400_000).toISOString().slice(0, 10);
const num = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(n);
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;
const paused = (status: string | null) => status === "PAUSED";

export function AccountPage() {
  const { customerId } = useParams<{ customerId: string }>();
  const queryClient = useQueryClient();
  const [days, setDays] = useState(30);
  const [page, setPage] = useState(1);
  const [input, setInput] = useState("");
  const search = useDeferredValue(input.trim());
  const [linking, setLinking] = useState(false);
  const [creating, setCreating] = useState(false);
  const [budgetFor, setBudgetFor] = useState<CampaignRow | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // Google takes at most 50 ids in one change
  const picked = useSelection<CampaignRow>(50);

  const account = useQuery({
    queryKey: ["google-ads", "account", customerId],
    queryFn: () => googleAdsApi.account(customerId),
    // follow a running sync until it is done
    refetchInterval: (q) => (["queued", "running"].includes(q.state.data?.link?.lastSync?.status ?? "") ? 5_000 : false),
  });
  const linked = Boolean(account.data?.link);
  const range = { startDate: day(days - 1), endDate: day(0) };
  const performance = useQuery({
    queryKey: ["google-ads", "performance", customerId, days, page, search, account.data?.link?.lastSyncedAt],
    queryFn: () => googleAdsApi.performance(customerId, { ...range, page, limit: PAGE_SIZE, search: search || undefined, status: "active" }),
    enabled: linked,
    placeholderData: (previous) => previous,
  });
  const access = useQuery({ queryKey: ["google-ads", "access", customerId], queryFn: () => googleAdsApi.access(customerId), enabled: linked, staleTime: 10 * 60_000, retry: false });
  const changes = useQuery({ queryKey: ["google-ads", "changes", customerId], queryFn: () => googleAdsApi.changes(customerId), enabled: linked });

  const refreshAll = () => void queryClient.invalidateQueries({ queryKey: ["google-ads"] });

  const sync = useMutation({
    mutationFn: () => googleAdsApi.sync(customerId),
    onSuccess: (out) => {
      refreshAll();
      toast.success(out.created ? "Sync started. Numbers update here when it's done." : "A sync is already running.");
    },
    onError: (error) => toast.error(error.message),
  });
  const setStatus = useMutation({
    mutationFn: (v: { level: "campaign" | "adgroup"; id: string; on: boolean }) => googleAdsApi.setStatus(customerId, v.level, [v.id], v.on ? "ENABLED" : "PAUSED"),
    onSuccess: (_r, v) => {
      refreshAll();
      toast.success(v.on ? "Switched on in Google Ads" : "Paused in Google Ads");
    },
    onError: (error) => toast.error(error.message),
  });

  if (account.isPending) return <TableLoading />;
  if (account.error) return <LoadFailed error={account.error} onRetry={() => void account.refetch()} />;
  const a = account.data;
  const link = a.link;
  const canManage = access.data?.canManage ?? false;
  const currency = a.currency ?? link?.currency ?? null;
  const perf = performance.data;

  return (
    <>
      <Link href="/google-ads" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Google Ads
      </Link>
      <PageHeader
        title={a.name ?? formatCustomerId(a.customerId)}
        description={`${formatCustomerId(a.customerId)}${currency ? ` · ${currency}` : ""}${a.timeZone ? ` · ${a.timeZone}` : ""}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setLinking(true)}>
              {link ? "Move to another client" : "Link to client"}
            </Button>
            {link && (
              <Button variant="outline" disabled={sync.isPending || ["queued", "running"].includes(link.lastSync?.status ?? "")} onClick={() => sync.mutate()}>
                {sync.isPending ? <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden /> : <RefreshCw data-icon="inline-start" aria-hidden />}
                Sync now
              </Button>
            )}
            {link && canManage && (
              <Button onClick={() => setCreating(true)}>
                <Plus data-icon="inline-start" aria-hidden /> New campaign
              </Button>
            )}
          </div>
        }
      />

      {!link && (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          Not linked to a client yet. Link it, and the client sees its campaigns and numbers once the first sync is done.
        </div>
      )}

      {link && (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border bg-card p-4 text-sm shadow-xs">
            <span>
              Client:{" "}
              <Link href={`/clients/${encodeURIComponent(link.ndid)}`} className="font-medium text-brand-navy hover:underline">
                {targetLabel(link.target)}
              </Link>
            </span>
            <span className="text-muted-foreground">
              {link.source === "hotel" ? "Linked by the hotel" : `Linked by ${link.linkedBy.email ?? "staff"}`} on{" "}
              {new Date(link.linkedAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}
            </span>
            <SyncBadge link={link} />
            {link.lastSync?.status === "failed" && <span className="basis-full text-red-700">{link.lastSync.error}</span>}
          </div>

          {access.data && !access.data.canManage && access.data.reason && (
            <div role="note" className="mb-4 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <p>
                <span className="font-semibold">Changes from here are off for this account.</span> {access.data.reason}
              </p>
            </div>
          )}

          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Date range">
            {RANGES.map((r) => (
              <Button key={r.days} size="sm" variant={days === r.days ? "default" : "outline"} aria-pressed={days === r.days} onClick={() => (setDays(r.days), setPage(1))}>
                Last {r.label}
              </Button>
            ))}
          </div>

          <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: "Spend", value: perf ? money(perf.summary.totals.cost, currency) : null },
              { label: "Clicks", value: perf ? num(perf.summary.totals.clicks) : null },
              { label: "Impressions", value: perf ? num(perf.summary.totals.impressions) : null },
              { label: "Conversions", value: perf ? num(perf.summary.totals.conversions) : null },
              { label: "CTR", value: perf ? pct(perf.summary.derived.ctr) : null },
              { label: "Avg. CPC", value: perf ? money(perf.summary.derived.averageCpc, currency) : null },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border bg-card p-4 shadow-xs">
                <p className="text-xs font-medium text-muted-foreground">{k.label}</p>
                <p className="mt-1 text-xl font-bold tracking-tight text-brand-navy tabular-nums">
                  {k.value ?? <span className="inline-block h-6 w-16 animate-pulse rounded bg-muted" />}
                </p>
              </div>
            ))}
          </div>

          <section className="mb-6 rounded-xl border bg-card shadow-xs" aria-labelledby="gads-campaigns">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <h2 id="gads-campaigns" className="font-semibold">
                Campaigns
                {perf && <span className="ml-2 text-sm font-normal text-muted-foreground">{perf.campaigns.total}</span>}
                {performance.isFetching && !performance.isPending && <Loader2 className="ml-2 inline size-3.5 animate-spin text-muted-foreground" aria-hidden />}
              </h2>
              <div className="relative w-full max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input type="search" value={input} onChange={(e) => (setInput(e.target.value), setPage(1))} placeholder="Search campaigns" aria-label="Search campaigns" className="pl-8" />
              </div>
            </div>
            {performance.isPending && (
              <div className="p-4">
                <TableLoading />
              </div>
            )}
            {performance.error && (
              <div className="p-4">
                <LoadFailed error={performance.error} onRetry={() => void performance.refetch()} />
              </div>
            )}
            {perf && perf.campaigns.items.length === 0 && (
              <p className="p-8 text-center text-sm text-muted-foreground">
                {link.lastSyncedAt ? "No campaign matches." : "Nothing synced yet. The first sync fills this in."}
              </p>
            )}
            {perf && perf.campaigns.items.length > 0 && canManage && (
              <div className="px-3 pt-3 empty:hidden">
                <BulkBar
                  selection={picked}
                  noun="campaign"
                  name={(c) => c.name ?? c.campaignId}
                  actions={[
                    {
                      id: "pause",
                      label: "Pause",
                      icon: Pause,
                      title: "Pause campaigns in Google Ads",
                      explain: "The ads stop showing and stop spending at once. Switch them on again at any time.",
                      skip: (c) => (paused(c.status) ? "already paused" : null),
                      run: (c) => googleAdsApi.setStatus(customerId, "campaign", [c.campaignId], "PAUSED"),
                      runAll: (cs) => googleAdsApi.setStatus(customerId, "campaign", cs.map((c) => c.campaignId), "PAUSED"),
                      refresh: [["google-ads"]],
                    },
                    {
                      id: "enable",
                      label: "Switch on",
                      icon: Play,
                      title: "Switch campaigns on in Google Ads",
                      explain: "The ads can show and spend again within their daily budgets.",
                      skip: (c) => (!paused(c.status) ? "already on" : null),
                      run: (c) => googleAdsApi.setStatus(customerId, "campaign", [c.campaignId], "ENABLED"),
                      runAll: (cs) => googleAdsApi.setStatus(customerId, "campaign", cs.map((c) => c.campaignId), "ENABLED"),
                      refresh: [["google-ads"]],
                    },
                  ]}
                />
              </div>
            )}
            {perf && perf.campaigns.items.length > 0 && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      {canManage && (
                        <TableHead className="w-10 pl-4">
                          <SelectAllCheckbox
                            selection={picked}
                            rows={perf.campaigns.items.map((c) => ({ key: c.campaignId, item: c }))}
                            label="Select the campaigns shown"
                          />
                        </TableHead>
                      )}
                      <TableHead className={canManage ? "pl-1 text-xs font-semibold uppercase" : "pl-4 text-xs font-semibold uppercase"}>Campaign</TableHead>
                      <TableHead className="text-xs font-semibold uppercase">On</TableHead>
                      <TableHead className="text-xs font-semibold uppercase">Daily budget</TableHead>
                      <TableHead className="text-right text-xs font-semibold uppercase">Spend</TableHead>
                      <TableHead className="text-right text-xs font-semibold uppercase">Clicks</TableHead>
                      <TableHead className="text-right text-xs font-semibold uppercase">Impr.</TableHead>
                      <TableHead className="pr-4 text-right text-xs font-semibold uppercase">Conv.</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {perf.campaigns.items.map((c) => (
                      <CampaignRows
                        key={c.campaignId}
                        customerId={customerId}
                        campaign={c}
                        currency={currency}
                        range={range}
                        expanded={open === c.campaignId}
                        onToggleOpen={() => setOpen((o) => (o === c.campaignId ? null : c.campaignId))}
                        canManage={canManage}
                        picked={picked}
                        busy={setStatus.isPending}
                        onStatus={(level, id, on) => setStatus.mutate({ level, id, on })}
                        onBudget={() => setBudgetFor(c)}
                      />
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {perf && perf.campaigns.total > PAGE_SIZE && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
                <span className="text-muted-foreground">
                  Page {perf.campaigns.page} of {Math.ceil(perf.campaigns.total / PAGE_SIZE)}
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button size="sm" variant="outline" disabled={!perf.campaigns.hasMore} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </section>

          <div className="mb-6">
            <LeadFormsCard customerId={customerId} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border bg-card shadow-xs">
              <h2 className="border-b px-4 py-3 font-semibold">Syncs</h2>
              <ul className="divide-y text-sm">
                {a.runs.length === 0 && <li className="px-4 py-3 text-muted-foreground">No sync yet.</li>}
                {a.runs.map((r) => (
                  <li key={r.id} className="px-4 py-2.5">
                    <span className="font-medium">{r.status}</span>
                    <span className="ml-2 text-muted-foreground">
                      {r.trigger} · {r.start} → {r.end} · {new Date(r.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                      {r.requestedBy.email && ` · ${r.requestedBy.email}`}
                    </span>
                    {r.counts && (
                      <p className="text-xs text-muted-foreground">
                        {r.counts.campaigns} campaigns, {r.counts.adGroups} ad groups, {r.counts.ads} ads, {r.counts.metricRows} rows of numbers
                        {r.counts.warnings.length > 0 && ` · ${r.counts.warnings.length} warning(s)`}
                      </p>
                    )}
                    {r.error && <p className="text-xs text-red-700">{r.error}</p>}
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-xl border bg-card shadow-xs">
              <h2 className="border-b px-4 py-3 font-semibold">Changes made from Eazotel</h2>
              <ul className="divide-y text-sm">
                {changes.data?.length === 0 && <li className="px-4 py-3 text-muted-foreground">No changes yet.</li>}
                {changes.data?.map((ch, i) => (
                  <li key={`${ch.at}-${i}`} className="px-4 py-2.5">
                    <span className={cn("font-medium", !ch.ok && "text-red-700")}>{ch.action.replace(/_/g, " ")}</span>
                    <span className="ml-2 text-muted-foreground">
                      {ch.level} {ch.ids.join(", ")} · {ch.by ?? "?"} ({ch.via}) · {new Date(ch.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    </span>
                    {ch.error && <p className="text-xs text-red-700">{ch.error}</p>}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}

      {linking && <LinkAccountDialog account={a} onClose={() => setLinking(false)} />}
      {creating && <CreateCampaignDialog customerId={customerId} currency={currency} onClose={() => setCreating(false)} />}
      {budgetFor && <BudgetDialog customerId={customerId} campaign={budgetFor} currency={currency} onClose={() => setBudgetFor(null)} />}
    </>
  );
}

function Metrics({ m, currency }: { m: BreakdownMetrics | null; currency: string | null }) {
  return (
    <>
      <TableCell className="text-right tabular-nums">{money(m?.cost ?? 0, currency)}</TableCell>
      <TableCell className="text-right tabular-nums">{num(m?.clicks ?? 0)}</TableCell>
      <TableCell className="text-right tabular-nums">{num(m?.impressions ?? 0)}</TableCell>
      <TableCell className="pr-4 text-right tabular-nums">{num(m?.conversions ?? 0)}</TableCell>
    </>
  );
}

/** A campaign, and its ad groups when opened (loaded on demand). */
function CampaignRows({
  customerId,
  campaign: c,
  currency,
  range,
  expanded,
  onToggleOpen,
  canManage,
  picked,
  busy,
  onStatus,
  onBudget,
}: {
  customerId: string;
  campaign: CampaignRow;
  currency: string | null;
  range: { startDate: string; endDate: string };
  expanded: boolean;
  onToggleOpen: () => void;
  canManage: boolean;
  picked: Selection<CampaignRow>;
  busy: boolean;
  onStatus: (level: "campaign" | "adgroup", id: string, on: boolean) => void;
  onBudget: () => void;
}) {
  const groups = useQuery({
    queryKey: ["google-ads", "adgroups", customerId, c.campaignId, range.startDate, range.endDate],
    queryFn: () => googleAdsApi.adGroups(customerId, c.campaignId, { ...range, page: 1, limit: 100 }),
    enabled: expanded,
  });
  return (
    <>
      <TableRow data-state={picked.has(c.campaignId) ? "selected" : undefined}>
        {canManage && (
          <TableCell className="pl-4">
            <RowCheckbox selection={picked} rowKey={c.campaignId} item={c} label={c.name ?? c.campaignId} />
          </TableCell>
        )}
        <TableCell className={canManage ? "pl-1" : "pl-4"}>
          <button type="button" onClick={onToggleOpen} className="flex items-center gap-1 text-left font-medium hover:underline" aria-expanded={expanded}>
            {expanded ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
            {c.name ?? c.campaignId}
          </button>
          <div className="pl-5 text-[11px] text-muted-foreground">
            {c.channelType?.toLowerCase().replace(/_/g, " ")}
            {c.biddingStrategy && ` · ${c.biddingStrategy.toLowerCase().replace(/_/g, " ")}`}
          </div>
        </TableCell>
        <TableCell>
          <Switch
            checked={!paused(c.status)}
            disabled={!canManage || busy}
            onCheckedChange={(on) => onStatus("campaign", c.campaignId, on)}
            aria-label={paused(c.status) ? `Switch on ${c.name}` : `Pause ${c.name}`}
          />
        </TableCell>
        <TableCell className="whitespace-nowrap tabular-nums">
          {c.budget != null ? money(c.budget, currency) : "—"}
          {canManage && (
            <Button size="icon-xs" variant="ghost" className="ml-1" aria-label={`Change the budget of ${c.name}`} onClick={onBudget}>
              <Pencil aria-hidden />
            </Button>
          )}
        </TableCell>
        <Metrics m={c.metrics} currency={currency} />
      </TableRow>
      {expanded && (
        <TableRow className="bg-muted/20 hover:bg-muted/20">
          <TableCell colSpan={canManage ? 8 : 7} className="px-4 py-2">
            {groups.isPending && <p className="text-sm text-muted-foreground">Loading ad groups…</p>}
            {groups.error && <p className="text-sm text-destructive">{groups.error.message}</p>}
            {groups.data?.items.length === 0 && <p className="text-sm text-muted-foreground">No ad groups (Performance Max and Smart campaigns have none).</p>}
            {groups.data && groups.data.items.length > 0 && (
              <ul className="divide-y">
                {groups.data.items.map((g) => (
                  <li key={g.adGroupId} className="flex flex-wrap items-center gap-3 py-1.5 text-sm">
                    <Switch
                      checked={!paused(g.status)}
                      disabled={!canManage || busy}
                      onCheckedChange={(on) => onStatus("adgroup", g.adGroupId, on)}
                      aria-label={paused(g.status) ? `Switch on ${g.name}` : `Pause ${g.name}`}
                    />
                    <span className="min-w-0 flex-1">{g.name ?? g.adGroupId}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {money(g.metrics?.cost ?? 0, currency)} · {num(g.metrics?.clicks ?? 0)} clicks · {num(g.metrics?.conversions ?? 0)} conv.
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

function BudgetDialog({ customerId, campaign, currency, onClose }: { customerId: string; campaign: CampaignRow; currency: string | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState(String(campaign.budget ?? ""));
  const save = useMutation({
    mutationFn: () => googleAdsApi.setBudget(customerId, campaign.campaignId, Number(value)),
    onSuccess: (out) => {
      void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
      toast.success(`Daily budget is now ${money(out.dailyBudget, currency)} in Google Ads`);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Daily budget of {campaign.name ?? campaign.campaignId}</DialogTitle>
          <DialogDescription>Changed in Google Ads at once. Google may spend up to twice this on a busy day, averaging it over the month.</DialogDescription>
        </DialogHeader>
        <Input type="number" min={1} value={value} onChange={(e) => setValue(e.target.value)} aria-label={`Daily budget in ${currency ?? "the account's currency"}`} autoFocus />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!(Number(value) > 0) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            Save budget
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

