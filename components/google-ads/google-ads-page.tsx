"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  AlertTriangle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  KeyRound,
  Layers,
  Loader2,
  Plug,
  RefreshCw,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { ClientStateBadge, ClientStateBoxes } from "@/components/clients/client-state-boxes";
import { AnalyticsConnections } from "./analytics-connections";
import { SearchBox } from "@/components/ui/search-box";
import type { ClientState } from "@/lib/api/client-states-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  formatCustomerId,
  googleAdsApi,
  targetLabel,
  type AccountFilter,
  type GoogleAdsAccountRow,
  type GoogleAdsConnection,
  type GoogleAdsOverview,
  type LegacyLogin,
  type OldCopy,
} from "@/lib/api/google-ads-api";

import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection } from "@/components/bulk/bulk";

import { ConfirmActionDialog } from "./confirm-action-dialog";
import { LinkAccountDialog } from "./link-account-dialog";
import { SyncBadge } from "./sync-badge";

const PAGE_SIZE = 25;
const CLOUD_ACCESS_PAGE = "https://console.cloud.google.com/google/ads-apis/overview";

const FILTERS: {
  id: AccountFilter;
  label: string;
  hint: string;
  icon: LucideIcon;
  tone: string;
  count: (c: GoogleAdsOverview["counts"]) => number;
}[] = [
  { id: "all", label: "All accounts", hint: "every connected sign-in reaches", icon: Layers, tone: "text-brand-navy bg-brand-navy/10", count: (c) => c.accounts },
  { id: "linked", label: "Linked", hint: "a client sees it", icon: CircleCheck, tone: "text-emerald-700 bg-emerald-50", count: (c) => c.linked },
  { id: "unlinked", label: "Not linked", hint: "nobody sees it yet", icon: CircleDashed, tone: "text-orange-700 bg-orange-50", count: (c) => c.unlinked },
  { id: "problems", label: "Problems", hint: "sync failed or no sign-in", icon: CircleAlert, tone: "text-red-700 bg-red-50", count: (c) => c.problems },
];

/** What Google's redirect says, after "Connect Eazotel's Google login". */
const RETURN_MESSAGES: Record<string, { text: string; error: boolean }> = {
  connected: { text: "Google login connected. Its accounts are listed below: link each one to its client.", error: false },
  cancelled: { text: "The Google sign-in was cancelled.", error: true },
  expired: { text: "The Google sign-in took too long. Start again.", error: true },
  failed: { text: "Google didn't finish the sign-in. Try again.", error: true },
};

export function GoogleAdsPage() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [filter, setFilter] = useState<AccountFilter>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [linking, setLinking] = useState<GoogleAdsAccountRow | null>(null);
  const [unlinking, setUnlinking] = useState<GoogleAdsAccountRow | null>(null);
  const picked = useSelection<GoogleAdsAccountRow>();
  const [linkingMany, setLinkingMany] = useState(false);

  const overview = useQuery({ queryKey: ["google-ads", "overview"], queryFn: () => googleAdsApi.overview() });
  const [state, setState] = useState<ClientState | undefined>();
  const accounts = useQuery({
    queryKey: ["google-ads", "accounts", filter, search, page, state],
    queryFn: () => googleAdsApi.accounts({ filter, search: search || undefined, page, limit: PAGE_SIZE, state }),
    placeholderData: (previous) => previous,
  });
  // the state boxes: linked accounts per client state (page 1 carries the counts; kept while paging)
  const stateCounts = useQuery({
    queryKey: ["google-ads", "accounts", "state-counts", filter, search],
    queryFn: () => googleAdsApi.accounts({ filter, search: search || undefined, page: 1, limit: 1 }),
    placeholderData: (previous) => previous,
  });

  // Google's redirect after connecting: say what happened, once
  const returned = searchParams.get("googleAds");
  useEffect(() => {
    if (!returned) return;
    const message = RETURN_MESSAGES[returned] ?? RETURN_MESSAGES.failed!;
    const problem = searchParams.get("problem");
    if (message.error) toast.error(message.text);
    else if (problem === "ACCESS_LEVEL_TEST_ONLY") toast.warning("Google login saved, but Google allows test accounts only for now. See the note at the top.");
    else toast.success(message.text);
    void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
    router.replace(pathname);
  }, [returned, searchParams, queryClient, router, pathname]);

  const connect = useMutation({
    mutationFn: () => googleAdsApi.startAgency(),
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: (error) => toast.error(error.message),
  });

  const sync = useMutation({
    mutationFn: (customerId: string) => googleAdsApi.sync(customerId),
    onSuccess: (out) => {
      void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
      toast.success(out.created ? "Sync started. It runs in the background." : "A sync of this account is already running.");
    },
    onError: (error) => toast.error(error.message),
  });

  const unlink = useMutation({
    mutationFn: (customerId: string) => googleAdsApi.unlink(customerId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success("Unlinked. The client no longer sees this account.");
      setUnlinking(null);
    },
    onError: (error) => toast.error(error.message),
  });

  const data = overview.data;
  const rows = accounts.data?.items ?? [];

  return (
    <>
      <PageHeader
        title="Google Ads"
        description="Every Google Ads account Eazotel's Google login reaches. Link each one to its client: only then does the client see it, and nobody else does."
        action={
          <Button onClick={() => connect.mutate()} disabled={connect.isPending || data?.configured === false}>
            {connect.isPending ? <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden /> : <Plug data-icon="inline-start" aria-hidden />}
            Connect Eazotel&apos;s Google login
          </Button>
        }
      />

      {data && !data.configured && (
        <Banner tone="red" title="Google Ads isn't set up on the server">
          Set GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET and GOOGLE_ADS_TOKEN_SECRET on gian-new, and add
          &nbsp;<code>/api/v1/google-ads/oauth/callback</code> to the OAuth client&apos;s redirect URIs.
        </Banner>
      )}
      {data?.accessProblem && (
        <Banner tone="amber" title="Google allows test accounts only">
          Our Google Cloud project is approved for test accounts only, so real accounts can&apos;t be read or changed.
          Open the{" "}
          <a href={CLOUD_ACCESS_PAGE} target="_blank" rel="noreferrer" className="font-medium underline">
            Google Ads API page of the Cloud project
          </a>{" "}
          and apply for Explorer, then Basic access. Links and settings made here stay and start working the moment
          Google approves.
        </Banner>
      )}
      {data && !data.leadWebhookConfigured && (
        <Banner tone="slate" title="Lead form webhooks need one setting">
          Set GOOGLE_ADS_LEAD_WEBHOOK_URL on gian-new to gian&apos;s lead webhook (…/api/v1/lead-webhook/create) to
          connect Google lead forms from here.
        </Banner>
      )}

      {overview.error && <LoadFailed error={overview.error} onRetry={() => void overview.refetch()} />}
      {data && <SignIns connections={data.connections} legacy={data.legacyLogins} />}

      <Tabs defaultValue="accounts" className="mt-8 gap-4">
        <TabsList variant="line">
          <TabsTrigger value="accounts">Ads accounts</TabsTrigger>
          <TabsTrigger value="analytics">Google Analytics</TabsTrigger>
          <TabsTrigger value="old-copies">Old copies in hotels</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts">
          <ClientStateBoxes
            value={state}
            onChange={(next) => {
              setState(next);
              setPage(1);
            }}
            counts={stateCounts.isPlaceholderData ? null : stateCounts.data?.stateCounts}
            allHint="accounts linked to a client"
          />

          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label="Filter accounts">
            {FILTERS.map(({ id, label, hint, icon: Icon, tone, count }) => (
              <button
                key={id}
                type="button"
                aria-pressed={filter === id}
                onClick={() => {
                  setFilter(id);
                  setPage(1);
                }}
                className={cn(
                  "rounded-xl border bg-card p-4 text-left shadow-xs transition hover:border-brand-navy/30 hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  filter === id && "border-brand-navy ring-1 ring-brand-navy",
                )}
              >
                <span className="flex items-center justify-between">
                  <span className="text-sm font-medium text-muted-foreground">{label}</span>
                  <span className={cn("rounded-lg p-1.5", tone)}>
                    <Icon className="size-4" aria-hidden />
                  </span>
                </span>
                <span className="mt-2 block text-3xl font-bold tracking-tight text-brand-navy tabular-nums">
                  {data ? count(data.counts) : <span className="inline-block h-8 w-10 animate-pulse rounded bg-muted" />}
                </span>
                <span className="text-xs text-muted-foreground">{hint}</span>
              </button>
            ))}
          </div>

          <div className="rounded-xl border bg-card shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
              <p className="text-sm font-medium">
                {FILTERS.find((f) => f.id === filter)?.label}
                {accounts.data && <span className="ml-2 font-normal text-muted-foreground">{accounts.data.total} found</span>}
                {accounts.isFetching && !accounts.isPending && <Loader2 className="ml-2 inline size-3.5 animate-spin text-muted-foreground" aria-hidden />}
              </p>
              <SearchBox
                onSearch={(term) => {
                  setSearch(term);
                  setPage(1);
                }}
                loading={accounts.isFetching}
                placeholder="Search account name or id"
                label="Search Google Ads accounts"
                className="max-w-xs"
              />
            </div>

            {accounts.isPending && (
              <div className="p-4">
                <TableLoading />
              </div>
            )}
            {accounts.error && (
              <div className="p-4">
                <LoadFailed error={accounts.error} onRetry={() => void accounts.refetch()} />
              </div>
            )}
            {accounts.data && rows.length === 0 && (
              <p className="p-10 text-center text-sm text-muted-foreground">
                {data?.counts.accounts === 0
                  ? "No accounts yet. Connect Eazotel's Google login (or import gian's saved one above) to list them."
                  : "No account matches."}
              </p>
            )}

            {rows.length > 0 && (
              <div className="px-3 pt-3 empty:hidden">
                <BulkBar
                  selection={picked}
                  noun="account"
                  name={(a) => `${a.name ?? "Unnamed account"} (${formatCustomerId(a.customerId)})`}
                  actions={[
                    {
                      id: "sync",
                      label: "Sync now",
                      icon: RefreshCw,
                      title: "Sync accounts",
                      explain: "Fetches the last 30 days of campaigns and numbers for each linked account, in the background.",
                      skip: (a) => (!a.link ? "not linked" : null),
                      run: (a) => googleAdsApi.sync(a.customerId),
                      refresh: [["google-ads"]],
                    },
                    {
                      id: "unlink",
                      label: "Unlink",
                      icon: Trash2,
                      destructive: true,
                      title: "Unlink accounts",
                      explain:
                        "Each client stops seeing the account, and its copy of the campaigns and numbers is deleted. Google Ads itself is not changed; you can link them again later.",
                      skip: (a) => (!a.link ? "not linked" : null),
                      run: (a) => googleAdsApi.unlink(a.customerId),
                      refresh: [["google-ads"]],
                    },
                  ]}
                >
                  <Button size="sm" variant="outline" onClick={() => setLinkingMany(true)}>
                    <Plug data-icon="inline-start" aria-hidden />
                    Link to client
                  </Button>
                </BulkBar>
              </div>
            )}

            {rows.length > 0 && (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="w-10 pl-4">
                        <SelectAllCheckbox
                          selection={picked}
                          rows={rows.map((r) => ({ key: r.customerId, item: r }))}
                          label="Select the accounts shown"
                        />
                      </TableHead>
                      {["Google Ads account", "Client", "Sync"].map((h, i) => (
                        <TableHead key={h} className={cn("text-xs font-semibold tracking-wide text-muted-foreground uppercase", i === 0 && "pl-1")}>
                          {h}
                        </TableHead>
                      ))}
                      <TableHead className="pr-4">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.customerId} data-state={picked.has(row.customerId) ? "selected" : undefined}>
                        <TableCell className="pl-4">
                          <RowCheckbox
                            selection={picked}
                            rowKey={row.customerId}
                            item={row}
                            label={row.name ?? row.customerId}
                          />
                        </TableCell>
                        <TableCell className="pl-1">
                          <Link href={`/google-ads/${row.customerId}`} className="font-medium hover:underline">
                            {row.name ?? "Unnamed account"}
                          </Link>
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {formatCustomerId(row.customerId)}
                            {row.currency && <span className="ml-2 font-sans">{row.currency}</span>}
                            {row.testAccount && <span className="ml-2 font-sans text-orange-700">test account</span>}
                            {row.status && row.status !== "ENABLED" && <span className="ml-2 font-sans text-red-700">{row.status.toLowerCase()}</span>}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {row.routes.length === 0
                              ? "no sign-in reaches it"
                              : row.routes
                                  .map((r) => `${r.kind === "agency" ? "Eazotel" : "hotel"}: ${r.googleEmail ?? "Google login"}${r.missing ? " (gone)" : ""}`)
                                  .join(" · ")}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          {row.link ? (
                            <div>
                              <Link href={`/clients/${encodeURIComponent(row.link.ndid)}`} className="font-medium text-brand-navy hover:underline">
                                {targetLabel(row.link.target)}
                              </Link>
                              <ClientStateBadge state={row.clientState} className="ml-2" />
                              <div className="text-[11px] text-muted-foreground">
                                {row.link.source === "hotel" ? "linked by the hotel" : `linked by ${row.link.linkedBy.email ?? "staff"}`}
                              </div>
                            </div>
                          ) : (
                            <Badge variant="outline" className="border-orange-200 bg-orange-50 text-orange-800">
                              Not linked
                            </Badge>
                          )}
                          {row.problem && <p className="mt-1 max-w-sm text-xs text-red-700">{row.problem}</p>}
                        </TableCell>
                        <TableCell>{row.link ? <SyncBadge link={row.link} /> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                        <TableCell className="pr-4">
                          <div className="flex items-center justify-end gap-1">
                            <Button size="sm" variant={row.link ? "outline" : "default"} onClick={() => setLinking(row)} disabled={row.routes.every((r) => r.missing)}>
                              {row.link ? "Move" : "Link to client"}
                            </Button>
                            {row.link && (
                              <>
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  aria-label={`Sync ${row.name ?? row.customerId}`}
                                  title="Sync now"
                                  disabled={sync.isPending || row.link.lastSync?.status === "running" || row.link.lastSync?.status === "queued"}
                                  onClick={() => sync.mutate(row.customerId)}
                                >
                                  <RefreshCw aria-hidden />
                                </Button>
                                <Button size="icon-sm" variant="ghost" aria-label={`Unlink ${row.name ?? row.customerId}`} title="Unlink" onClick={() => setUnlinking(row)}>
                                  <Trash2 aria-hidden />
                                </Button>
                              </>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {accounts.data && accounts.data.total > PAGE_SIZE && (
              <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
                <span className="text-muted-foreground">
                  Page {accounts.data.page} of {Math.ceil(accounts.data.total / PAGE_SIZE)}
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button size="sm" variant="outline" disabled={!accounts.data.hasMore} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent value="analytics">
          <AnalyticsConnections />
        </TabsContent>

        <TabsContent value="old-copies">
          <OldCopies />
        </TabsContent>
      </Tabs>

      {linking && <LinkAccountDialog account={linking} onClose={() => setLinking(null)} />}
      {linkingMany && (
        <LinkAccountDialog
          accounts={picked.items.filter((a) => !a.routes.every((r) => r.missing))}
          onClose={() => setLinkingMany(false)}
          onDone={() => picked.clear()}
        />
      )}
      {unlinking?.link && (
        <ConfirmActionDialog
          title={`Unlink ${unlinking.name ?? formatCustomerId(unlinking.customerId)}?`}
          confirmLabel="Unlink"
          destructive
          pending={unlink.isPending}
          onConfirm={() => unlink.mutate(unlinking.customerId)}
          onClose={() => setUnlinking(null)}
        >
          {targetLabel(unlinking.link.target)} stops seeing this account, and its copy of the campaigns and numbers is
          deleted. Google Ads itself is not changed. You can link it again any time.
        </ConfirmActionDialog>
      )}
    </>
  );
}

function Banner({ tone, title, children }: { tone: "red" | "amber" | "slate"; title: string; children: React.ReactNode }) {
  const styles = {
    red: "border-red-200 bg-red-50 text-red-900",
    amber: "border-amber-200 bg-amber-50 text-amber-900",
    slate: "border-slate-200 bg-slate-50 text-slate-800",
  }[tone];
  return (
    <div role="note" className={cn("mb-4 flex gap-3 rounded-xl border p-4 text-sm", styles)}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5">{children}</p>
      </div>
    </div>
  );
}

/** Eazotel's and the hotels' Google sign-ins, and gian's old ones that can be imported. */
function SignIns({ connections, legacy }: { connections: GoogleAdsConnection[]; legacy: LegacyLogin[] }) {
  const queryClient = useQueryClient();
  const [disconnecting, setDisconnecting] = useState<GoogleAdsConnection | null>(null);
  const done = () => {
    void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
    void queryClient.invalidateQueries({ queryKey: ["activity"] });
  };

  const check = useMutation({
    mutationFn: (id: string) => googleAdsApi.refreshConnection(id),
    onSuccess: (r) => {
      done();
      toast.success(`${r.accounts} accounts reachable${r.added ? `, ${r.added} new` : ""}${r.missing ? `, ${r.missing} no longer listed` : ""}.`);
      if (r.skipped.length) toast.warning(`${r.skipped.length} account(s) not readable: ${r.skipped[0]?.reason}`);
    },
    onError: (error) => toast.error(error.message),
  });
  const disconnect = useMutation({
    mutationFn: (id: string) => googleAdsApi.disconnect(id),
    onSuccess: (r) => {
      done();
      setDisconnecting(null);
      toast.success(`Disconnected. ${r.moved} account(s) moved to another sign-in${r.unlinked ? `, ${r.unlinked} unlinked` : ""}.`);
    },
    onError: (error) => toast.error(error.message),
  });
  const importLegacy = useMutation({
    mutationFn: (googleAccountId: string) => googleAdsApi.importLegacy(googleAccountId),
    onSuccess: (r) => {
      done();
      if (r.problem) toast.warning(`Imported, but Google refused the account list: ${r.problem}`);
      else toast.success(`Imported. ${r.discovery?.accounts ?? 0} accounts listed; gian's old copies switched off in ${r.turnedOff} hotel(s).`);
    },
    onError: (error) => toast.error(error.message),
  });

  const agency = connections.filter((c) => c.kind === "agency");
  const hotels = connections.filter((c) => c.kind === "hotel");

  return (
    <section aria-labelledby="gads-signins" className="mt-2">
      <h2 id="gads-signins" className="text-lg font-semibold tracking-tight text-brand-navy">
        Google sign-ins
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Eazotel&apos;s login reaches every client account under the manager account. Hotels can also connect their own
        login from their dashboard; they only ever see accounts linked to them.
      </p>
      <ul className="divide-y rounded-xl border bg-card shadow-xs">
        {agency.length === 0 && (
          <li className="px-4 py-3 text-sm text-muted-foreground">Eazotel&apos;s Google login isn&apos;t connected yet.</li>
        )}
        {[...agency, ...hotels].map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-medium">
                {c.googleEmail ?? "Google login"}
                <Badge variant="outline" className="ml-2 align-middle">
                  {c.kind === "agency" ? "Eazotel" : (c.hotelName ?? "hotel")}
                </Badge>
                {c.status === "broken" && (
                  <Badge variant="outline" className="ml-1 border-red-200 bg-red-50 align-middle text-red-800">
                    sign-in expired
                  </Badge>
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {c.accountCount} account{c.accountCount === 1 ? "" : "s"}
                {c.accountsCheckedAt && ` · checked ${new Date(c.accountsCheckedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}`}
              </p>
              {c.lastError && <p className="mt-0.5 text-xs text-red-700">{c.lastError}</p>}
            </div>
            <Button variant="outline" size="sm" disabled={check.isPending} onClick={() => check.mutate(c.id)}>
              {check.isPending && check.variables === c.id ? <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden /> : <RefreshCw data-icon="inline-start" aria-hidden />}
              Check accounts
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDisconnecting(c)}>
              Disconnect
            </Button>
          </li>
        ))}
      </ul>

      {legacy.length > 0 && (
        <div className="mt-4 rounded-xl border border-dashed p-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <KeyRound className="size-4" aria-hidden /> Sign-ins saved by the old connect flow
          </p>
          <p className="mb-3 text-xs text-muted-foreground">
            Google logins that were connected from hotel dashboards before. A login used in several hotels is usually
            Eazotel&apos;s own: import it as Eazotel&apos;s sign-in (no new Google sign-in needed), and those hotels stop
            getting every client&apos;s accounts.
          </p>
          <ul className="space-y-2">
            {legacy.map((l) => (
              <li key={l.googleAccountId} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{l.googleEmail ?? `Google login …${l.googleAccountId.slice(-4)}`}</span>
                  <span className="ml-2 text-xs text-muted-foreground">
                    in {l.hotels.length} hotel{l.hotels.length === 1 ? "" : "s"}: {l.hotels.map((h) => h.hotelName ?? h.ndid.slice(0, 8)).join(", ")}
                  </span>
                </span>
                <Button size="sm" variant="outline" disabled={importLegacy.isPending} onClick={() => importLegacy.mutate(l.googleAccountId)}>
                  {importLegacy.isPending && importLegacy.variables === l.googleAccountId && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
                  Use as Eazotel&apos;s sign-in
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {disconnecting && (
        <ConfirmActionDialog
          title={`Disconnect ${disconnecting.googleEmail ?? "this Google login"}?`}
          confirmLabel="Disconnect"
          destructive
          pending={disconnect.isPending}
          onConfirm={() => disconnect.mutate(disconnecting.id)}
          onClose={() => setDisconnecting(null)}
        >
          {disconnecting.kind === "agency"
            ? "Accounts linked through it move to another sign-in that reaches them. Accounts no other sign-in reaches stay linked with their data, but stop syncing until Google Ads is connected again."
            : "Accounts the hotel linked through it are unlinked and leave the hotel's dashboard."}
        </ConfirmActionDialog>
      )}
    </section>
  );
}

/** Copies of accounts hotels hold without a link: left by the old flow, which gave a hotel every account its Google login reached. */
function OldCopies() {
  const queryClient = useQueryClient();
  const [removing, setRemoving] = useState<OldCopy | null>(null);
  const picked = useSelection<OldCopy>();
  const copies = useQuery({ queryKey: ["google-ads", "old-copies"], queryFn: () => googleAdsApi.oldCopies() });
  const remove = useMutation({
    mutationFn: (c: OldCopy) => googleAdsApi.removeOldCopy(c.ndid, c.customerId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      setRemoving(null);
      toast.success("Old copy removed from that hotel.");
    },
    onError: (error) => toast.error(error.message),
  });

  if (copies.isPending) return <TableLoading />;
  if (copies.error) return <LoadFailed error={copies.error} onRetry={() => void copies.refetch()} />;
  if (copies.data.length === 0)
    return <p className="rounded-xl border p-10 text-center text-sm text-muted-foreground">No old copies: every hotel only holds accounts linked to it.</p>;

  return (
    <div className="rounded-xl border bg-card shadow-xs">
      <p className="border-b px-4 py-3 text-sm text-muted-foreground">
        Link each account to its real client first (Accounts tab), then remove the copies other hotels still hold.
        Google Ads itself is not changed. Tick several to remove them at once.
      </p>
      <div className="px-3 pt-3 empty:hidden">
        <BulkBar
          selection={picked}
          noun="copy"
          name={(c) => `${c.name ?? "Unnamed"} from ${c.hotelName ?? c.ndid.slice(0, 8)}`}
          actions={[
            {
              id: "remove",
              label: "Remove copies",
              icon: Trash2,
              destructive: true,
              title: "Remove old copies",
              explain:
                "Each hotel stops seeing that account's campaigns and numbers. If an account is theirs, link it to them instead (Accounts tab).",
              run: (c) => googleAdsApi.removeOldCopy(c.ndid, c.customerId),
              refresh: [["google-ads"]],
            },
          ]}
        />
      </div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="w-10 pl-4">
                <SelectAllCheckbox
                  selection={picked}
                  rows={copies.data.map((c) => ({ key: `${c.ndid}|${c.customerId}`, item: c }))}
                  label="Select all old copies"
                />
              </TableHead>
              <TableHead className="text-xs font-semibold uppercase">Hotel holding a copy</TableHead>
              <TableHead className="text-xs font-semibold uppercase">Google Ads account</TableHead>
              <TableHead className="text-xs font-semibold uppercase">Campaigns</TableHead>
              <TableHead className="pr-4">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {copies.data.map((c) => (
              <TableRow key={`${c.ndid}|${c.customerId}`} data-state={picked.has(`${c.ndid}|${c.customerId}`) ? "selected" : undefined}>
                <TableCell className="pl-4">
                  <RowCheckbox
                    selection={picked}
                    rowKey={`${c.ndid}|${c.customerId}`}
                    item={c}
                    label={`${c.name ?? c.customerId} from ${c.hotelName ?? c.ndid}`}
                  />
                </TableCell>
                <TableCell>
                  <Link href={`/clients/${encodeURIComponent(c.ndid)}`} className="font-medium hover:underline">
                    {c.hotelName ?? c.ndid.slice(0, 8)}
                  </Link>
                </TableCell>
                <TableCell>
                  <Link href={`/google-ads/${c.customerId}`} className="hover:underline">
                    {c.name ?? "Unnamed"}
                  </Link>
                  <div className="font-mono text-[11px] text-muted-foreground">{formatCustomerId(c.customerId)}</div>
                </TableCell>
                <TableCell className="tabular-nums">{c.campaigns}</TableCell>
                <TableCell className="pr-4 text-right">
                  <Button size="sm" variant="outline" onClick={() => setRemoving(c)}>
                    Remove copy
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {removing && (
        <ConfirmActionDialog
          title={`Remove ${removing.name ?? "this account"} from ${removing.hotelName ?? "this hotel"}?`}
          confirmLabel="Remove copy"
          destructive
          pending={remove.isPending}
          onConfirm={() => remove.mutate(removing)}
          onClose={() => setRemoving(null)}
        >
          The hotel stops seeing this account&apos;s campaigns and numbers. If the account is theirs, link it to them
          instead (Accounts tab).
        </ConfirmActionDialog>
      )}
    </div>
  );
}

