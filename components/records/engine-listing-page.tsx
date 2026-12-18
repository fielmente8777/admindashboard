"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Eye, EyeOff, ExternalLink, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection } from "@/components/bulk/bulk";
import { LoadFailed, NoAccess, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClientStateBadge, ClientStateBoxes, useClientStates } from "@/components/clients/client-state-boxes";
import { SearchBox } from "@/components/ui/search-box";
import type { ClientState } from "@/lib/api/client-states-api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { bookingPageLink } from "@/lib/api/booking-engine-api";
import { recordsApi, type ListingMode, type ListingRow } from "@/lib/api/records-api";
import { env } from "@/lib/env";
import { formatDateTime } from "@/lib/format";

type Filter = "listed" | "hidden" | "test" | "all";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "listed", label: "Guests can find them" },
  { value: "hidden", label: "Hidden from the search" },
  { value: "test", label: "Test accounts" },
  { value: "all", label: "Every property, rooms or not" },
];

const MODES: { value: ListingMode; label: string }[] = [
  { value: "auto", label: "Default" },
  { value: "show", label: "Always show" },
  { value: "hide", label: "Always hide" },
];

const keyOf = (r: Pick<ListingRow, "ndid" | "hid">) => `${r.ndid}|${r.hid}`;

/** Why the property is in the search or not, in words. */
function reason(r: ListingRow): string {
  if (!r.bookable) return "No rooms yet, so it can't be found";
  if (r.mode === "show") return "Shown by staff";
  if (r.mode === "hide") return "Hidden by staff";
  return r.testAccount ? "Test account (Eazotel / Fielmente login)" : "Real client";
}

/**
 * Which hotels guests can find on the booking engine's home page search. Eazotel's own test and
 * support accounts are hidden by default, so guests never meet a "Test Multi"; staff can show
 * or hide any property here. Only the search changes: each property's own engine link always
 * works, so the team can keep testing on it.
 */
export function EngineListingPage() {
  const canView = useCan("clients.view");
  const canEdit = useCan("clients.edit");
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>("listed");
  const [search, setSearch] = useState("");
  const [state, setState] = useState<ClientState | undefined>();
  const { stateOf, countsFor } = useClientStates();
  const picked = useSelection<ListingRow>(100);

  const list = useQuery({ queryKey: ["engine-listing"], queryFn: () => recordsApi.listing(), enabled: canView });

  const change = useMutation({
    mutationFn: ({ row, mode }: { row: ListingRow; mode: ListingMode }) => recordsApi.setListing(row.ndid, row.hid, mode),
    onSuccess: (saved) => {
      queryClient.setQueryData<ListingRow[]>(["engine-listing"], (old) => old?.map((r) => (keyOf(r) === keyOf(saved) ? saved : r)));
      toast.success(`${saved.name}: ${saved.listed ? "guests can find it in the search" : "hidden from the search"}. Live within about 3 minutes.`);
    },
    onError: (error) => toast.error(error.message),
  });

  const all = useMemo(() => list.data ?? [], [list.data]);
  // the properties the search and the Show filter leave; the state boxes count their clients
  const matching = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((r) => {
      const text = `${r.name} ${r.city} ${r.ndid} ${r.hid}`.toLowerCase();
      if (!words.every((w) => text.includes(w))) return false;
      if (filter === "listed") return r.listed;
      if (filter === "hidden") return r.bookable && !r.listed;
      if (filter === "test") return r.testAccount;
      return true;
    });
  }, [all, filter, search]);
  const rows = state ? matching.filter((r) => stateOf(r.ndid) === state) : matching;

  if (!canView) return <NoAccess />;

  const listed = all.filter((r) => r.listed).length;
  const hidden = all.filter((r) => r.bookable && !r.listed).length;

  const bulk = (mode: ListingMode, label: string, icon: typeof Eye, explain: string) => ({
    id: mode,
    label,
    icon,
    hidden: !canEdit,
    title: `${label}: hotel search`,
    explain,
    skip: (r: ListingRow) => (r.mode === mode ? "already set" : null),
    run: (r: ListingRow) => recordsApi.setListing(r.ndid, r.hid, mode),
    refresh: [["engine-listing"]],
  });

  return (
    <>
      <PageHeader
        title="Hotel search"
        description={`Which hotels guests can find on the booking engine's home page (${env.bookingEngineUrl.replace(/^https?:\/\//, "")}). Test and support accounts are hidden by default. Each hotel's own engine link always works, whatever is chosen here.`}
      />

      {list.data && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Tile label="In the search" value={listed} hint="guests can find them" />
          <Tile label="Hidden" value={hidden} hint="have rooms, but left out" />
          <Tile label="Test accounts" value={all.filter((r) => r.testAccount).length} hint="hidden unless shown here" />
        </div>
      )}

      <ClientStateBoxes
        value={state}
        onChange={setState}
        counts={list.data ? countsFor(matching.map((r) => r.ndid)) : null}
        allHint="clients of the properties below"
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchBox
          onSearch={setSearch}
          debounceMs={0}
          placeholder="Hotel, city or ndid"
          label="Find a property"
          className="max-w-xs"
        />
        <Select items={FILTERS} value={filter} onValueChange={(v) => v && setFilter(v as Filter)}>
          <SelectTrigger className="w-64" aria-label="Show">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FILTERS.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {list.isPending && <TableLoading />}
      {list.error && <LoadFailed error={list.error} onRetry={() => void list.refetch()} />}
      {list.data && rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No properties here.</p>
      )}

      {rows.length > 0 && (
        <BulkBar
          selection={picked}
          noun="property"
          name={(r) => r.name}
          actions={[
            bulk("hide", "Hide", EyeOff, "They leave the hotel search. Their own engine links keep working."),
            bulk("show", "Show", Eye, "Guests can find them in the hotel search (only properties with rooms show up)."),
            bulk("auto", "Back to default", RotateCcw, "Test accounts hidden, real clients shown."),
          ]}
        />
      )}

      {rows.length > 0 && (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                {canEdit && (
                  <TableHead className="w-10">
                    <SelectAllCheckbox selection={picked} rows={rows.map((r) => ({ key: keyOf(r), item: r }))} label="Select the properties shown" />
                  </TableHead>
                )}
                <TableHead>Hotel</TableHead>
                <TableHead>In the search</TableHead>
                <TableHead>Why</TableHead>
                <TableHead className="w-44">Setting</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={keyOf(r)}>
                  {canEdit && (
                    <TableCell>
                      <RowCheckbox selection={picked} rowKey={keyOf(r)} item={r} label={r.name} />
                    </TableCell>
                  )}
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {r.name}
                      <ClientStateBadge state={stateOf(r.ndid)} />
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {[r.city, `ndid ${r.ndid.slice(0, 8)}…`, `hid ${r.hid}`].filter(Boolean).join(" · ")}
                    </div>
                  </TableCell>
                  <TableCell>
                    {r.listed ? (
                      <Badge variant="outline" className="border-emerald-500/50 text-emerald-700 dark:text-emerald-400">
                        Shown
                      </Badge>
                    ) : (
                      <Badge variant="secondary">Hidden</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    <span title={r.updatedAt ? `Changed ${formatDateTime(r.updatedAt)}${r.updatedBy ? ` by ${r.updatedBy}` : ""}` : undefined}>{reason(r)}</span>
                  </TableCell>
                  <TableCell>
                    <Select
                      items={MODES}
                      value={r.mode}
                      disabled={!canEdit || change.isPending}
                      onValueChange={(v) => v && v !== r.mode && change.mutate({ row: r, mode: v as ListingMode })}
                    >
                      <SelectTrigger className={cn("w-40", r.mode !== "auto" && "border-brand-orange")} aria-label={`Hotel search setting for ${r.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {MODES.map(({ value, label }) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="icon"
                      render={<a href={bookingPageLink(r.ndid, r.hid)} target="_blank" rel="noreferrer" />}
                      nativeButton={false}
                      aria-label={`Open ${r.name}'s booking page`}
                      title="Open its booking page"
                    >
                      <ExternalLink aria-hidden />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}

function Tile({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="rounded-xl border p-4">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value.toLocaleString("en-IN")}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
    </div>
  );
}
