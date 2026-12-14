"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Megaphone, Plus, RefreshCw, Search, Unlink } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection } from "@/components/bulk/bulk";
import { FailedList, linkPages } from "@/components/meta-pages/link-page-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { propertyLabel, type Client } from "@/lib/api/clients-api";
import { formatCustomerId, googleAdsApi, type GoogleAdsAccountRow } from "@/lib/api/google-ads-api";
import { linkLabel, metaPagesApi, type MetaPage } from "@/lib/api/meta-pages-api";

import { OpenAccountButton } from "./open-account-button";

type ClientInfo = Pick<Client, "ndid" | "hotelName" | "properties">;

/**
 * The client page's "Ads & pages" tab: the Facebook pages whose leads go to this client and
 * the Google Ads accounts it sees, with Add / Unlink / Move (also in bulk). It uses the same
 * endpoints as the Meta pages and Google Ads screens, so the same permissions and activity
 * log apply.
 */
export function ClientIntegrations({ client }: { client: ClientInfo }) {
  const canMeta = useCan("meta_pages.manage");
  const canAds = useCan("google_ads.manage");
  if (!canMeta && !canAds) {
    return (
      <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
        Linking Facebook pages and Google Ads accounts needs the &quot;Meta pages&quot; or &quot;Google Ads&quot; permission.
        A super admin can give it on the Team screen.
      </p>
    );
  }
  return (
    <>
      {canMeta && <ClientMetaPagesCard client={client} />}
      {canAds && <ClientGoogleAdsCard client={client} />}
    </>
  );
}

/* ------------------------------------------------------------------ Meta */

function ClientMetaPagesCard({ client }: { client: ClientInfo }) {
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ["meta-pages"], queryFn: () => metaPagesApi.overview() });
  const picked = useSelection<MetaPage>();
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState(false);

  const pages = (overview.data?.pages ?? []).filter((p) => p.link?.ndid === client.ndid);
  // the Meta sign-ins started from this hotel's dashboard
  const ownSignIns = (overview.data?.connections ?? []).filter((c) => c.owner.ndid === client.ndid);

  const refresh = useMutation({
    mutationFn: async () => {
      let added = 0;
      for (const c of ownSignIns) added += (await metaPagesApi.sync(c.connectionId)).added.length;
      return added;
    },
    onSuccess: (added) => {
      void queryClient.invalidateQueries({ queryKey: ["meta-pages"] });
      toast.success(added ? `${added} new page${added === 1 ? "" : "s"} found` : "Pages are up to date");
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Card id="client-meta-pages" className="mb-4 scroll-mt-4">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <FacebookMark />
              Facebook &amp; Instagram pages
              {pages.length > 0 && <Badge variant="secondary">{pages.length}</Badge>}
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              New Facebook lead-form leads from these pages go to this client. Add a page from any Meta sign-in (the
              hotel&apos;s or Eazotel&apos;s); leads already saved stay where they are.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {ownSignIns.length > 0 && (
              <Button variant="outline" disabled={refresh.isPending} onClick={() => refresh.mutate()}>
                {refresh.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
                Refresh from Meta
              </Button>
            )}
            <Button disabled={!overview.data || client.properties.length === 0} onClick={() => setAdding(true)}>
              <Plus aria-hidden />
              Add page
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {overview.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : overview.error ? (
          <p className="text-sm text-destructive">{overview.error.message}</p>
        ) : pages.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            <p>No Facebook page sends leads to this client yet.</p>
            <p>
              Press <span className="font-medium text-foreground">Add page</span>. If the hotel&apos;s page isn&apos;t
              in the list, it has to be connected first: the hotel signs in with Facebook on its dashboard&apos;s
              Integrations page (or open their dashboard below and do it with them).
            </p>
            <OpenAccountButton ndid={client.ndid} hotelName={client.hotelName} />
          </div>
        ) : (
          <>
            <div className="empty:hidden">
              <BulkBar
                selection={picked}
                noun="page"
                name={(p) => p.name ?? p.pageId}
                actions={[
                  {
                    id: "unlink",
                    label: "Unlink",
                    icon: Unlink,
                    destructive: true,
                    title: "Unlink pages",
                    explain:
                      "New Facebook leads from these pages go to nobody until they are linked again. Leads already saved stay with this client.",
                    run: (p) => metaPagesApi.unlink(p.pageId),
                    refresh: [["meta-pages"]],
                  },
                ]}
              >
                {client.properties.length > 1 && (
                  <Button size="sm" variant="outline" onClick={() => setMoving(true)}>
                    Move to property
                  </Button>
                )}
              </BulkBar>
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <SelectAllCheckbox
                        selection={picked}
                        rows={pages.map((p) => ({ key: p.pageId, item: p }))}
                        label="Select all pages"
                      />
                    </TableHead>
                    <TableHead>Page</TableHead>
                    {client.properties.length > 1 && <TableHead>Property</TableHead>}
                    <TableHead>Instagram</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pages.map((p) => (
                    <TableRow key={p.pageId} data-state={picked.has(p.pageId) ? "selected" : undefined}>
                      <TableCell>
                        <RowCheckbox selection={picked} rowKey={p.pageId} item={p} label={p.name ?? p.pageId} />
                      </TableCell>
                      <TableCell>
                        <a
                          href={`https://www.facebook.com/${p.pageId}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium hover:underline"
                        >
                          {p.name ?? "Unnamed page"}
                        </a>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {p.pageId}
                          {p.conflict && <span className="ml-2 font-sans text-red-700">copies disagree: link again</span>}
                        </div>
                      </TableCell>
                      {client.properties.length > 1 && (
                        <TableCell className="text-sm">{p.link ? linkLabel(p.link) : "—"}</TableCell>
                      )}
                      <TableCell className="text-sm">
                        {p.instagram?.username ? `@${p.instagram.username}` : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        <UnlinkPageButton page={p} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
        {ownSignIns.length > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            Meta sign-in{ownSignIns.length === 1 ? "" : "s"} from this hotel:{" "}
            {ownSignIns.map((c) => `${c.accountName ?? "Facebook account"} (${c.pageCount} pages)`).join(", ")}. All
            Meta pages are on the <Link href="/meta-pages" className="underline">Meta pages</Link> screen.
          </p>
        )}
      </CardContent>

      {adding && overview.data && (
        <AddPagesDialog client={client} pages={overview.data.pages} onClose={() => setAdding(false)} />
      )}
      {moving && (
        <MovePagesDialog
          client={client}
          pages={picked.items}
          onClose={() => setMoving(false)}
          onDone={() => picked.clear()}
        />
      )}
    </Card>
  );
}

function UnlinkPageButton({ page }: { page: MetaPage }) {
  const queryClient = useQueryClient();
  const [sure, setSure] = useState(false);
  const unlink = useMutation({
    mutationFn: () => metaPagesApi.unlink(page.pageId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["meta-pages"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(`${page.name ?? "Page"} unlinked`);
    },
    onError: (error) => toast.error(error.message),
  });
  if (!sure) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setSure(true)}>
        <Unlink data-icon="inline-start" aria-hidden />
        Unlink
      </Button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-xs text-muted-foreground">Stop its leads?</span>
      <Button size="sm" variant="destructive" disabled={unlink.isPending} onClick={() => unlink.mutate()}>
        {unlink.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
        Unlink
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setSure(false)}>
        Keep
      </Button>
    </span>
  );
}

/** Pick pages from every Meta sign-in and send their leads to one of this client's properties. */
function AddPagesDialog({ client, pages, onClose }: { client: ClientInfo; pages: MetaPage[]; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState(PropertyNames.firstWord(client.hotelName));
  const search = useDeferredValue(input.trim().toLowerCase());
  const [chosen, setChosen] = useState<Map<string, MetaPage>>(new Map());
  const [hid, setHid] = useState(client.properties[0]?.hid ?? "");
  const [failed, setFailed] = useState<{ name: string; why: string }[]>([]);

  const choices = pages
    .filter((p) => p.link?.ndid !== client.ndid)
    .filter(
      (p) =>
        !search ||
        [p.name, p.pageId, p.instagram?.username, p.link?.hotelName]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(search)),
    )
    // pages nobody gets first
    .sort((a, b) => Number(Boolean(a.link)) - Number(Boolean(b.link)) || (a.name ?? "").localeCompare(b.name ?? ""));

  const save = useMutation({
    mutationFn: () => linkPages([...chosen.values()], { ndid: client.ndid, hid }),
    onSuccess: ({ done, errors }) => {
      void queryClient.invalidateQueries({ queryKey: ["meta-pages"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      if (done) toast.success(`${done} page${done === 1 ? "" : "s"} now send leads to ${client.hotelName ?? "this client"}`);
      if (errors.length) setFailed(errors);
      else onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const toggle = (p: MetaPage, on: boolean) =>
    setChosen((prev) => {
      const next = new Map(prev);
      if (on) next.set(p.pageId, p);
      else next.delete(p.pageId);
      return next;
    });
  const moving = [...chosen.values()].filter((p) => p.link);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add Facebook pages to {client.hotelName ?? "this client"}</DialogTitle>
          <DialogDescription>
            Tick the hotel&apos;s pages. Their new Facebook leads will go to this client. Every page any Meta sign-in can
            reach is listed; if one is missing, the hotel must connect Facebook on its dashboard first.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search page name, id or Instagram"
            aria-label="Search pages"
            className="pl-8"
            autoFocus
          />
        </div>

        <ul className="max-h-72 min-h-24 overflow-y-auto rounded-lg border" aria-label="Pages">
          {choices.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">
              No page matches{search ? ` "${input.trim()}"` : ""}. Clear the search to see every page.
            </li>
          )}
          {choices.map((p) => (
            <li key={p.pageId} className="border-b last:border-b-0">
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted">
                <Checkbox
                  checked={chosen.has(p.pageId)}
                  onCheckedChange={(on) => toggle(p, Boolean(on))}
                  aria-label={`Add ${p.name ?? p.pageId}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{p.name ?? "Unnamed page"}</span>
                  <span className="ml-2 font-mono text-[11px] text-muted-foreground">{p.pageId}</span>
                  {p.instagram?.username && (
                    <span className="ml-2 text-xs text-muted-foreground">IG @{p.instagram.username}</span>
                  )}
                </span>
                {p.link ? (
                  <span className="shrink-0 text-xs text-orange-700">now {linkLabel(p.link)}</span>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">not linked</span>
                )}
              </label>
            </li>
          ))}
        </ul>

        {client.properties.length > 1 && (
          <PropertySelect client={client} value={hid} onChange={setHid} />
        )}
        {moving.length > 0 && (
          <p className="rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-900">
            {moving.length === 1 ? "One page you ticked" : `${moving.length} pages you ticked`} now send leads to
            another client; they will move to this one.
          </p>
        )}
        <FailedList failed={failed} />

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {failed.length ? "Close" : "Cancel"}
          </Button>
          <Button disabled={chosen.size === 0 || !hid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            {chosen.size ? `Add ${chosen.size} page${chosen.size === 1 ? "" : "s"}` : "Tick a page"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Bulk: send the ticked pages' leads to another property of the same client. */
function MovePagesDialog({
  client,
  pages,
  onClose,
  onDone,
}: {
  client: ClientInfo;
  pages: MetaPage[];
  onClose: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [hid, setHid] = useState(client.properties[0]?.hid ?? "");
  const [failed, setFailed] = useState<{ name: string; why: string }[]>([]);
  const save = useMutation({
    mutationFn: () => linkPages(pages, { ndid: client.ndid, hid }),
    onSuccess: ({ done, errors }) => {
      void queryClient.invalidateQueries({ queryKey: ["meta-pages"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      if (done) toast.success(`${done} page${done === 1 ? "" : "s"} moved`);
      if (errors.length) setFailed(errors);
      else {
        onDone();
        onClose();
      }
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Move {pages.length} page{pages.length === 1 ? "" : "s"} to another property</DialogTitle>
          <DialogDescription>New leads from these pages will go to the property you pick.</DialogDescription>
        </DialogHeader>
        <PropertySelect client={client} value={hid} onChange={setHid} />
        <FailedList failed={failed} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!hid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            Move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------ Google Ads */

function ClientGoogleAdsCard({ client }: { client: ClientInfo }) {
  const picked = useSelection<GoogleAdsAccountRow>();
  const [adding, setAdding] = useState(false);
  const accounts = useQuery({
    queryKey: ["google-ads", "accounts", "client", client.ndid],
    queryFn: () => googleAdsApi.accounts({ filter: "linked", page: 1, limit: 200 }),
  });
  const rows = (accounts.data?.items ?? []).filter((a) => a.link?.ndid === client.ndid);

  return (
    <Card id="client-google-ads" className="mb-4 scroll-mt-4">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Megaphone className="size-4.5 text-brand-orange" aria-hidden />
              Google Ads accounts
              {rows.length > 0 && <Badge variant="secondary">{rows.length}</Badge>}
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              The client sees these accounts&apos; campaigns and numbers on its Google Ads page. One account belongs to
              one client.
            </p>
          </div>
          <Button disabled={client.properties.length === 0} onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Add account
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {accounts.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : accounts.error ? (
          <p className="text-sm text-destructive">{accounts.error.message}</p>
        ) : rows.length === 0 ? (
          <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            No Google Ads account is linked to this client yet. Press Add account.
          </p>
        ) : (
          <>
            <div className="empty:hidden">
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
                    explain: "Fetches the latest campaigns and numbers in the background.",
                    run: (a) => googleAdsApi.sync(a.customerId),
                    refresh: [["google-ads"]],
                  },
                  {
                    id: "unlink",
                    label: "Unlink",
                    icon: Unlink,
                    destructive: true,
                    title: "Unlink accounts",
                    explain:
                      "The client stops seeing these accounts, and its copy of their campaigns and numbers is deleted. Google Ads itself is not changed.",
                    run: (a) => googleAdsApi.unlink(a.customerId),
                    refresh: [["google-ads"]],
                  },
                ]}
              />
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <SelectAllCheckbox
                        selection={picked}
                        rows={rows.map((a) => ({ key: a.customerId, item: a }))}
                        label="Select all accounts"
                      />
                    </TableHead>
                    <TableHead>Account</TableHead>
                    {client.properties.length > 1 && <TableHead>Property</TableHead>}
                    <TableHead>Last sync</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((a) => (
                    <TableRow key={a.customerId} data-state={picked.has(a.customerId) ? "selected" : undefined}>
                      <TableCell>
                        <RowCheckbox selection={picked} rowKey={a.customerId} item={a} label={a.name ?? a.customerId} />
                      </TableCell>
                      <TableCell>
                        <Link href={`/google-ads/${a.customerId}`} className="font-medium hover:underline">
                          {a.name ?? "Unnamed account"}
                        </Link>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {formatCustomerId(a.customerId)}
                          {a.currency && <span className="ml-2 font-sans">{a.currency}</span>}
                        </div>
                      </TableCell>
                      {client.properties.length > 1 && (
                        <TableCell className="text-sm">
                          {a.link?.target.propertyName ?? a.link?.hid ?? "—"}
                        </TableCell>
                      )}
                      <TableCell className="text-sm text-muted-foreground">
                        {a.link?.lastSyncedAt ? new Date(a.link.lastSyncedAt).toLocaleString() : "not yet"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </CardContent>
      {adding && <AddAccountsDialog client={client} onClose={() => setAdding(false)} />}
    </Card>
  );
}

/** Pick Google Ads accounts (any connected sign-in reaches) and link them to one of this client's properties. */
function AddAccountsDialog({ client, onClose }: { client: ClientInfo; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [input, setInput] = useState(PropertyNames.firstWord(client.hotelName));
  const search = useDeferredValue(input.trim());
  const [chosen, setChosen] = useState<Map<string, GoogleAdsAccountRow>>(new Map());
  const [hid, setHid] = useState(client.properties[0]?.hid ?? "");
  const [failed, setFailed] = useState<{ name: string; why: string }[]>([]);

  const found = useQuery({
    queryKey: ["google-ads", "accounts", "add-to-client", search],
    queryFn: () => googleAdsApi.accounts({ search: search || undefined, filter: "all", page: 1, limit: 50 }),
    placeholderData: (previous) => previous,
  });
  const choices = (found.data?.items ?? [])
    .filter((a) => a.link?.ndid !== client.ndid && !a.routes.every((r) => r.missing))
    .sort((a, b) => Number(Boolean(a.link)) - Number(Boolean(b.link)));

  const save = useMutation({
    mutationFn: async () => {
      const errors: { name: string; why: string }[] = [];
      for (const a of chosen.values()) {
        try {
          await googleAdsApi.link(a.customerId, client.ndid, hid);
        } catch (error) {
          errors.push({
            name: a.name ?? formatCustomerId(a.customerId),
            why: error instanceof Error ? error.message : "Something went wrong",
          });
        }
      }
      return { done: chosen.size - errors.length, errors };
    },
    onSuccess: ({ done, errors }) => {
      void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      if (done) toast.success(`${done} account${done === 1 ? "" : "s"} linked. The first sync is running.`);
      if (errors.length) setFailed(errors);
      else onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const toggle = (a: GoogleAdsAccountRow, on: boolean) =>
    setChosen((prev) => {
      const next = new Map(prev);
      if (on) next.set(a.customerId, a);
      else next.delete(a.customerId);
      return next;
    });
  const moving = [...chosen.values()].filter((a) => a.link);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add Google Ads accounts to {client.hotelName ?? "this client"}</DialogTitle>
          <DialogDescription>
            Tick the hotel&apos;s accounts. Only accounts a connected Google sign-in reaches are listed (Google Ads
            screen → sign-ins).
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Search account name or id"
            aria-label="Search Google Ads accounts"
            className="pl-8"
            autoFocus
          />
        </div>

        <ul className="max-h-72 min-h-24 overflow-y-auto rounded-lg border" aria-label="Google Ads accounts">
          {found.isPending && <li className="p-3 text-sm text-muted-foreground">Loading…</li>}
          {found.error && <li className="p-3 text-sm text-destructive">{found.error.message}</li>}
          {found.data && choices.length === 0 && (
            <li className="p-3 text-sm text-muted-foreground">
              No account matches{search ? ` "${search}"` : ""}. Clear the search to see every account.
            </li>
          )}
          {choices.map((a) => (
            <li key={a.customerId} className="border-b last:border-b-0">
              <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted">
                <Checkbox
                  checked={chosen.has(a.customerId)}
                  onCheckedChange={(on) => toggle(a, Boolean(on))}
                  aria-label={`Add ${a.name ?? a.customerId}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{a.name ?? "Unnamed account"}</span>
                  <span className="ml-2 font-mono text-[11px] text-muted-foreground">{formatCustomerId(a.customerId)}</span>
                </span>
                {a.link ? (
                  <span className="shrink-0 text-xs text-orange-700">now {a.link.target.hotelName ?? a.link.ndid.slice(0, 8)}</span>
                ) : (
                  <span className="shrink-0 text-xs text-muted-foreground">not linked</span>
                )}
              </label>
            </li>
          ))}
        </ul>

        {client.properties.length > 1 && <PropertySelect client={client} value={hid} onChange={setHid} />}
        {moving.length > 0 && (
          <p className="rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-900">
            {moving.length === 1 ? "One account you ticked belongs" : `${moving.length} accounts you ticked belong`} to
            another client. Moving deletes that client&apos;s copy of the data at once.
          </p>
        )}
        <FailedList failed={failed} />

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {failed.length ? "Close" : "Cancel"}
          </Button>
          <Button disabled={chosen.size === 0 || !hid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            {chosen.size ? `Link ${chosen.size} account${chosen.size === 1 ? "" : "s"}` : "Tick an account"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- shared */

function PropertySelect({
  client,
  value,
  onChange,
}: {
  client: ClientInfo;
  value: string;
  onChange: (hid: string) => void;
}) {
  const items = client.properties.map((p) => ({ value: p.hid, label: propertyLabel(p, client.hotelName) }));
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium">Property</span>
      <Select items={items} value={value} onValueChange={(v) => v && onChange(v)}>
        <SelectTrigger className="w-64" aria-label="Property">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((p) => (
            <SelectItem key={p.value} value={p.value}>
              {p.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

class PropertyNames {
  /** the hotel's first real word, to start the search with ("Hotel Villa Antilla" → "Villa") */
  static firstWord(hotelName: string | null): string {
    const words = (hotelName ?? "")
      .split(/[\s_\-|·,]+/)
      .filter((w) => w.length > 2 && !/^(hotel|the|resort|resorts|and|by|a)$/i.test(w));
    return words[0] ?? "";
  }
}

function FacebookMark() {
  return (
    <span
      aria-hidden
      className="inline-flex size-4.5 items-center justify-center rounded-full bg-[#1877F2] text-[11px] font-bold text-white"
    >
      f
    </span>
  );
}
