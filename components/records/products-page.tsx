"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { NotebookPen } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, NoAccess, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ClientStateBadge, ClientStateBoxes, useClientStates } from "@/components/clients/client-state-boxes";
import { SearchBox } from "@/components/ui/search-box";
import type { ClientState } from "@/lib/api/client-states-api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";
import { recordsApi, type ClientProductsPage, type ClientProductsRow, type ProductDef } from "@/lib/api/records-api";

type View = "clients" | "test";

/** Rows to show. "product:<key>" = clients that use it. */
type Filter = "all" | "empty" | "paid-unused" | `product:${string}`;

/** A paid add-on the client is not ticked as using (e.g. Enterprise, but no booking engine). */
function paidNotUsed(row: ClientProductsRow, products: ProductDef[]): ProductDef[] {
  return products.filter((p) => p.app && row.paidApps.includes(p.app) && !row.products.includes(p.key));
}

/**
 * The Products record: which Eazotel products each client really uses, ticked by staff. For
 * Eazotel's records only: a tick changes nothing for the hotel (the plan and add-on apps still
 * decide what its dashboard opens). A cell outlined in amber is a paid add-on nobody ticked.
 */
export function ProductsPage() {
  const canView = useCan("clients.view");
  const canEdit = useCan("clients.edit");
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>("clients");
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [state, setState] = useState<ClientState | undefined>();
  const { stateOf, countsFor } = useClientStates();
  const [noteFor, setNoteFor] = useState<ClientProductsRow | null>(null);

  const key = ["client-products", view];
  const page = useQuery({ queryKey: key, queryFn: () => recordsApi.products(view), enabled: canView });

  const save = useMutation({
    mutationFn: (row: Pick<ClientProductsRow, "ndid" | "products" | "note">) =>
      recordsApi.saveProducts(row.ndid, row.products, row.note),
    // the tick shows at once; put back if the save fails
    onMutate: async (row) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<ClientProductsPage>(key);
      queryClient.setQueryData<ClientProductsPage>(key, (old) =>
        old && { ...old, clients: old.clients.map((c) => (c.ndid === row.ndid ? { ...c, products: row.products, note: row.note } : c)) },
      );
      return { before };
    },
    onError: (error, _row, context) => {
      if (context?.before) queryClient.setQueryData(key, context.before);
      toast.error(error.message);
    },
    onSuccess: (saved, row) =>
      queryClient.setQueryData<ClientProductsPage>(key, (old) =>
        old && {
          ...old,
          clients: old.clients.map((c) =>
            c.ndid === row.ndid ? { ...c, products: saved.products, note: saved.note, updatedAt: saved.updatedAt, updatedBy: saved.updatedBy } : c,
          ),
        },
      ),
  });

  const products = useMemo(() => page.data?.products ?? [], [page.data]);
  const all = useMemo(() => page.data?.clients ?? [], [page.data]);
  // the rows the search and the Show filter leave; the state boxes count these
  const matching = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((row) => {
      const text = `${row.hotelName ?? ""} ${row.ndid} ${row.properties.map((p) => p.name ?? "").join(" ")}`.toLowerCase();
      if (!words.every((w) => text.includes(w))) return false;
      if (filter === "empty") return row.products.length === 0;
      if (filter === "paid-unused") return paidNotUsed(row, products).length > 0;
      if (filter.startsWith("product:")) return row.products.includes(filter.slice(8));
      return true;
    });
  }, [all, products, filter, search]);
  const rows = state ? matching.filter((row) => stateOf(row.ndid) === state) : matching;

  if (!canView) return <NoAccess />;

  const count = (key: string) => all.filter((r) => r.products.includes(key)).length;
  const recorded = all.filter((r) => r.products.length > 0).length;
  const filters: { value: Filter; label: string }[] = [
    { value: "all", label: "All clients" },
    { value: "empty", label: "Nothing recorded yet" },
    { value: "paid-unused", label: "Paid add-on not ticked" },
    ...products.map((p) => ({ value: `product:${p.key}` as Filter, label: `Uses ${p.label}` })),
  ];

  const toggle = (row: ClientProductsRow, product: string, on: boolean) => {
    const next = on ? [...row.products, product] : row.products.filter((k) => k !== product);
    save.mutate({ ndid: row.ndid, products: next, note: row.note });
  };

  return (
    <>
      <PageHeader
        title="Products"
        description="What each client really uses, for our records. Ticking here changes nothing for the hotel: its plan and add-ons still decide what its dashboard opens."
      />

      <nav aria-label="Client lists" className="mb-4 flex gap-1 border-b">
        {(["clients", "test"] as const).map((v) => (
          <button
            key={v}
            type="button"
            aria-current={view === v ? "page" : undefined}
            onClick={() => {
              setView(v);
              setState(undefined);
            }}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              view === v ? "border-brand-orange text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {v === "clients" ? "Clients" : "Test"}
          </button>
        ))}
      </nav>

      {page.data && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full border px-2.5 py-1">
            <span className="font-semibold tabular-nums">{recorded}</span> of {all.length} recorded
          </span>
          {products.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setFilter(filter === `product:${p.key}` ? "all" : `product:${p.key}`)}
              className={cn(
                "rounded-full border px-2.5 py-1 transition-colors hover:bg-muted",
                filter === `product:${p.key}` && "border-brand-orange bg-brand-orange/10",
              )}
            >
              {p.label} <span className="font-semibold tabular-nums">{count(p.key)}</span>
            </button>
          ))}
        </div>
      )}

      <ClientStateBoxes
        value={state}
        onChange={setState}
        counts={page.data ? countsFor(matching.map((r) => r.ndid)) : null}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchBox
          onSearch={setSearch}
          debounceMs={0}
          placeholder="Find a hotel: name, property or ndid"
          label="Find a hotel"
          className="max-w-xs"
        />
        <Select items={filters} value={filter} onValueChange={(v) => v && setFilter(v as Filter)}>
          <SelectTrigger className="w-60" aria-label="Show">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {filters.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span className="inline-block size-3 rounded-sm ring-2 ring-amber-400" aria-hidden /> paid add-on, not ticked
        </span>
      </div>

      {page.isPending && <TableLoading />}
      {page.error && <LoadFailed error={page.error} onRetry={() => void page.refetch()} />}

      {page.data && rows.length === 0 && (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">No clients match.</p>
      )}

      {rows.length > 0 && (
        <div className="max-h-[calc(100vh-16rem)] overflow-auto rounded-xl border">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-20 bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="sticky left-0 z-30 min-w-56 border-b bg-muted px-3 py-2 text-left font-medium">Hotel</th>
                {products.map((p) => (
                  <th key={p.key} className="border-b px-2 py-2 text-center font-medium whitespace-nowrap">
                    {p.label}
                  </th>
                ))}
                <th className="min-w-48 border-b px-3 py-2 text-left font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const unused = new Set(paidNotUsed(row, products).map((p) => p.key));
                return (
                  <tr key={row.ndid} className="group">
                    <td className="sticky left-0 z-10 border-b bg-background px-3 py-2 align-top group-hover:bg-muted/40">
                      <Link href={`/clients/${encodeURIComponent(row.ndid)}`} className="font-medium hover:underline">
                        {row.hotelName || row.ndid}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                        <ClientStateBadge state={stateOf(row.ndid)} />
                        {row.plan ? <Badge variant="secondary">{row.plan}</Badge> : <span>No plan</span>}
                        {row.status && row.status !== "ACTIVE" && <Badge variant="outline">{row.status.toLowerCase()}</Badge>}
                        {row.properties.length > 1 && <span>{row.properties.length} properties</span>}
                      </div>
                    </td>
                    {products.map((p) => {
                      const on = row.products.includes(p.key);
                      const paid = p.app !== null && row.paidApps.includes(p.app);
                      return (
                        <td key={p.key} className="border-b px-2 py-2 text-center align-middle group-hover:bg-muted/40">
                          <span
                            className={cn("inline-flex rounded-sm p-0.5", unused.has(p.key) && "ring-2 ring-amber-400")}
                            title={unused.has(p.key) ? `${p.label}: paid add-on, not ticked as used` : paid ? `${p.label}: paid add-on` : p.label}
                          >
                            <Checkbox
                              checked={on}
                              disabled={!canEdit}
                              aria-label={`${row.hotelName ?? row.ndid} uses ${p.label}`}
                              onCheckedChange={(checked) => toggle(row, p.key, checked === true)}
                            />
                          </span>
                        </td>
                      );
                    })}
                    <td className="border-b px-3 py-2 align-top group-hover:bg-muted/40">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => setNoteFor(row)}
                        className="flex w-full items-start gap-1.5 text-left text-xs text-muted-foreground hover:text-foreground disabled:cursor-default"
                        title={row.updatedAt ? `Last changed ${formatDateTime(row.updatedAt)}${row.updatedBy ? ` by ${row.updatedBy}` : ""}` : undefined}
                      >
                        <NotebookPen className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        <span className="line-clamp-2">{row.note || (canEdit ? "Add a note" : "")}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <NoteDialog
        row={noteFor}
        saving={save.isPending}
        onClose={() => setNoteFor(null)}
        onSave={(note) => {
          if (!noteFor) return;
          save.mutate({ ndid: noteFor.ndid, products: noteFor.products, note }, { onSuccess: () => setNoteFor(null) });
        }}
      />
    </>
  );
}

function NoteDialog({
  row,
  saving,
  onClose,
  onSave,
}: {
  row: ClientProductsRow | null;
  saving: boolean;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  return (
    <Dialog open={row !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        {row && <NoteForm key={row.ndid} row={row} saving={saving} onClose={onClose} onSave={onSave} />}
      </DialogContent>
    </Dialog>
  );
}

function NoteForm({
  row,
  saving,
  onClose,
  onSave,
}: {
  row: ClientProductsRow;
  saving: boolean;
  onClose: () => void;
  onSave: (note: string) => void;
}) {
  const [note, setNote] = useState(row.note);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(note);
      }}
    >
      <DialogHeader>
        <DialogTitle>Note on {row.hotelName ?? row.ndid}</DialogTitle>
        <DialogDescription>For the team only, e.g. &quot;Enterprise, engine shared but not used yet&quot;.</DialogDescription>
      </DialogHeader>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={1000}
        rows={5}
        aria-label="Note"
        className="my-4 w-full rounded-lg border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          Save note
        </Button>
      </DialogFooter>
    </form>
  );
}
