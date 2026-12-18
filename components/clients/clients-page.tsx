"use client";

import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { BellRing, Briefcase, LoaderCircle, PhoneOff } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

import { useCan } from "@/components/billing/billing-nav";
import {
  LoadFailed,
  PageHeader,
  TableLoading,
} from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { businessCategoriesApi } from "@/lib/api/business-categories-api";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { clientStatesApi, type ClientState } from "@/lib/api/client-states-api";
import { clientBulkApi, propertyLabel } from "@/lib/api/clients-api";
import { formatDay } from "@/lib/api/subscriptions-api";
import { useAuthStore } from "@/stores/auth-store";

import { BulkActionBar } from "./bulk-actions";
import { ClientSearchBox } from "./client-search-box";
import { CLIENT_STATE_LABELS, ClientStateBadge, ClientStateBoxes } from "./client-state-boxes";

type View = "clients" | "test" | "trash";

const VIEW_LABEL: Record<View, string> = { clients: "Clients", test: "Test", trash: "Trash" };

export function ClientsPage() {
  const allProperties = useAuthStore((state) => state.user?.allProperties);
  const canTrash = useCan("clients.trash");
  const [view, setView] = useState<View>("clients");
  const [search, setSearch] = useState("");
  const applySearch = useCallback((term: string) => setSearch(term), []);
  const [state, setState] = useState<ClientState | undefined>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // "all", a category code, or "none" (no category chosen)
  // a link from the categories screen opens the list filtered (?category=<code>)
  const [category, setCategory] = useState(useSearchParams().get("category") ?? "all");
  const categories = useQuery({ queryKey: ["business-categories"], queryFn: () => businessCategoriesApi.list() });
  const categoryName = new Map((categories.data?.categories ?? []).map((c) => [c.code, c.name]));
  const categoryItems = [
    { value: "all", label: "All categories" },
    ...(categories.data?.categories ?? []).map((c) => ({ value: c.code, label: `${c.name} (${c.clients})` })),
    { value: "none", label: `Not chosen (${categories.data?.withoutCategory ?? 0})` },
  ];

  const clients = useInfiniteQuery({
    queryKey: ["clients", "list", view, search, category, state],
    queryFn: ({ pageParam }) =>
      clientStatesApi.list({
        search,
        state,
        after: pageParam,
        kind: view === "test" ? "test" : "clients",
        ...(category === "all" ? {} : { businessCategory: category }),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: view !== "trash",
    // the boxes and rows stay while the next search or state loads
    placeholderData: keepPreviousData,
  });
  const trash = useQuery({
    queryKey: ["clients", "trash"],
    queryFn: () => clientBulkApi.trash(),
    enabled: view === "trash" && canTrash,
  });

  function switchView(next: View) {
    setView(next);
    setState(undefined);
    setSelected(new Set());
  }

  const rows = clients.data?.pages.flatMap((page) => page.items) ?? [];
  const rowStates: Record<string, ClientState> = Object.assign({}, ...(clients.data?.pages.map((p) => p.states) ?? []));
  const stateCounts = clients.data?.pages[0]?.stateCounts;
  const trashed = trash.data ?? [];
  const visibleIds = view === "trash" ? trashed.map((t) => t.ndid) : rows.map((r) => r.ndid);
  const names = new Map<string, string | null>([
    ...rows.map((r) => [r.ndid, r.hotelName] as const),
    ...trashed.map((t) => [t.ndid, t.hotelName] as const),
  ]);
  const allPicked = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));

  const toggle = (ndid: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(ndid);
      else next.delete(ndid);
      return next;
    });
  const toggleAll = (on: boolean) => setSelected(on ? new Set(visibleIds.slice(0, 50)) : new Set());

  return (
    <>
      <PageHeader
        title="Clients"
        description={
          allProperties
            ? "Every hotel on Eazotel. Tick clients to pause, remind, move to the trash or delete several at once."
            : "The hotels with properties assigned to you. Ask a super admin for more."
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" render={<Link href="/clients/setup" />} nativeButton={false}>
              <BellRing aria-hidden />
              Notifications &amp; reports
            </Button>
            <Button variant="outline" render={<Link href="/clients/categories" />} nativeButton={false}>
              <Briefcase aria-hidden />
              Business categories
            </Button>
            <Button variant="outline" render={<Link href="/clients/missing-numbers" />} nativeButton={false}>
              <PhoneOff aria-hidden />
              Missing WhatsApp numbers
            </Button>
          </div>
        }
      />

      <nav aria-label="Client lists" className="mb-4 flex gap-1 border-b">
          {(canTrash ? (["clients", "test", "trash"] as const) : (["clients", "test"] as const)).map((v) => (
            <button
              key={v}
              type="button"
              aria-current={view === v ? "page" : undefined}
              onClick={() => switchView(v)}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                view === v
                  ? "border-brand-orange text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {VIEW_LABEL[v]}
            </button>
          ))}
        </nav>

      {view === "test" && (
        <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
          Dashboards the team made for testing: accounts whose owner logs in with an @eazotel.com or
          @fielmente.com email. A real hotel that only has an Eazotel team member or contact email stays under
          Clients. Test accounts are kept out of the Clients and Subscriptions lists.
        </p>
      )}

      {view !== "trash" && (
        <ClientStateBoxes
          value={state}
          onChange={(next) => {
            setState(next);
            setSelected(new Set());
          }}
          counts={clients.isPlaceholderData ? null : stateCounts}
          allHint={view === "test" ? "every test account" : "every client"}
        />
      )}

      {view !== "trash" && (
        <div className="flex flex-wrap items-start gap-2 [&>*:first-child]:min-w-64 [&>*:first-child]:flex-1">
          <ClientSearchBox
            key={view}
            kind={view === "test" ? "test" : "clients"}
            onSearch={applySearch}
            placeholder="Search hotels: name, domain, login email or ndid"
          />
          <Select items={categoryItems} value={category} onValueChange={(v) => v && setCategory(String(v))}>
            <SelectTrigger className="w-56" aria-label="Business category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {categoryItems.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {view === "trash" && (
        <p className="mb-4 max-w-2xl text-sm text-muted-foreground">
          Clients here are hidden from every list and their subscription is paused. Nothing is deleted:
          restore them to bring everything back, or delete them forever.
        </p>
      )}

      <BulkActionBar
        selected={[...selected]}
        names={names}
        view={view === "trash" ? "trash" : "clients"}
        onClear={() => setSelected(new Set())}
      />

      {view !== "trash" && clients.isPending && <TableLoading />}
      {view !== "trash" && clients.error && (
        <LoadFailed error={clients.error} onRetry={() => void clients.refetch()} />
      )}
      {view === "trash" && trash.isPending && <TableLoading />}
      {view === "trash" && trash.error && (
        <LoadFailed error={trash.error} onRetry={() => void trash.refetch()} />
      )}

      {view !== "trash" && clients.data && rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          {state
            ? `No client is "${CLIENT_STATE_LABELS[state]}"${search || category !== "all" ? " for this search" : ""}.`
            : search || category !== "all"
            ? "No client matches this search."
            : view === "test"
              ? "No test accounts. Accounts whose owner logs in with an @eazotel.com or @fielmente.com email show here."
              : "No clients to show yet."}
        </p>
      )}
      {view === "trash" && trash.data && trashed.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          The trash is empty.
        </p>
      )}

      {view !== "trash" && rows.length > 0 && (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allPicked}
                    onCheckedChange={(on) => toggleAll(Boolean(on))}
                    aria-label="Select the clients shown (up to 50)"
                  />
                </TableHead>
                <TableHead>Hotel</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Properties</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Hotel email</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((client) => (
                <TableRow key={client.ndid} data-state={selected.has(client.ndid) ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox
                      checked={selected.has(client.ndid)}
                      disabled={!selected.has(client.ndid) && selected.size >= 50}
                      onCheckedChange={(on) => toggle(client.ndid, Boolean(on))}
                      aria-label={`Select ${client.hotelName ?? client.ndid}`}
                    />
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/clients/${encodeURIComponent(client.ndid)}`}
                      className="font-medium text-brand-navy hover:underline"
                    >
                      {client.hotelName ?? "Unnamed hotel"}
                    </Link>
                    {client.domain && (
                      <div className="text-xs text-muted-foreground">{client.domain}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    {client.businessCategory ? (
                      categoryName.get(client.businessCategory) ?? client.businessCategory
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="text-sm whitespace-normal">
                    {client.properties.length === 0
                      ? "None"
                      : client.properties
                          .map((property) => propertyLabel(property, client.hotelName))
                          .join(", ")}
                  </TableCell>
                  <TableCell className="text-sm">
                    <ClientStateBadge state={rowStates[client.ndid]} className="mb-1" />
                    <div>{client.planName ?? "-"}</div>
                    {client.planExpiry && (
                      <div className="text-xs text-muted-foreground">
                        ends {client.planExpiry} (as recorded)
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{client.hotelEmail ?? "-"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {view === "trash" && trashed.length > 0 && (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allPicked}
                    onCheckedChange={(on) => toggleAll(Boolean(on))}
                    aria-label="Select everything in the trash (up to 50)"
                  />
                </TableHead>
                <TableHead>Hotel</TableHead>
                <TableHead>Moved by</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead>Subscription</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trashed.map((t) => (
                <TableRow key={t.ndid} data-state={selected.has(t.ndid) ? "selected" : undefined}>
                  <TableCell>
                    <Checkbox
                      checked={selected.has(t.ndid)}
                      onCheckedChange={(on) => toggle(t.ndid, Boolean(on))}
                      aria-label={`Select ${t.hotelName ?? t.ndid}`}
                    />
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/clients/${encodeURIComponent(t.ndid)}`}
                      className="font-medium text-brand-navy hover:underline"
                    >
                      {t.hotelName ?? "Unnamed hotel"}
                    </Link>
                    <div className="text-xs text-muted-foreground">{t.ndid}</div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {t.by}
                    <div className="text-xs text-muted-foreground">{formatDay(t.trashedAt)}</div>
                  </TableCell>
                  <TableCell className="text-sm whitespace-normal">{t.reason ?? "-"}</TableCell>
                  <TableCell className="text-sm">
                    {t.pausedSubscription ? "Paused by the trash" : "Was already stopped, or none"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {view !== "trash" && clients.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            disabled={clients.isFetchingNextPage}
            onClick={() => void clients.fetchNextPage()}
          >
            {clients.isFetchingNextPage && (
              <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />
            )}
            Show more
          </Button>
        </div>
      )}
    </>
  );
}
