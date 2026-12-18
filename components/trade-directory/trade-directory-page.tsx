"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Ban,
  CircleCheck,
  Download,
  Eye,
  EyeOff,
  FileDown,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Loader2,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SearchBox } from "@/components/ui/search-box";
import { ClientSearchBox } from "@/components/clients/client-search-box";
import { ClientStateTag } from "@/components/clients/client-state-boxes";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  tradeDirectoryApi,
  type AdminPool,
  type BulkAction,
  type Partner,
  type PartnerFilter,
  type PartnerStatus,
  type Selection,
} from "@/lib/api/trade-directory-api";
import { PDF_MAX, TradeExporter, type ExportFormat } from "@/lib/trade-export";
import { useAuthStore } from "@/stores/auth-store";

import { AccessPanel, ImportsPanel, OutreachPanel } from "./trade-directory-panels";
import { ImportDialog } from "./import-dialog";
import { PartnerDialog } from "./partner-dialog";
import { ReviewSheet } from "./review-sheet";
import { CategoriesPanel } from "./categories-panel";
import { useCategories } from "./use-categories";
import { useConfirmAction } from "./confirm-action";

type Tab = "contacts" | "imports" | "access" | "outreach" | "categories";

const POOLS: { id: AdminPool; label: string }[] = [
  { id: "shared", label: "Eazotel directory" },
  { id: "clients", label: "Clients' own contacts" },
  { id: "client", label: "One client" },
  { id: "all", label: "Everything" },
];

const STATUS_BADGE: Record<PartnerStatus, string> = {
  active: "",
  review: "border-amber-500/40 text-amber-700",
  hidden: "text-muted-foreground",
};

/**
 * The console's Trade Directory: one list for Eazotel's directory and every client's own contacts
 * (who added each row is shown), imports, access requests and all outreach.
 */
/** The client picker searches only to suggest hotels; picking one sets the pool. */
const ignoreSearch = () => {};

export function TradeDirectoryPage() {
  const canManage = useAuthStore((s) => s.user?.permissions.includes("trade_directory.manage") ?? false);
  const requestedTab = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(
    (["contacts", "imports", "access", "outreach", "categories"] as Tab[]).includes(requestedTab as Tab) ? (requestedTab as Tab) : "contacts",
  );
  const access = useQuery({
    queryKey: ["trade-directory", "access", "pending"],
    queryFn: () => tradeDirectoryApi.access("pending"),
    enabled: canManage,
  });

  if (!canManage) return <NoAccess />;
  const pending = access.data?.pending ?? 0;

  return (
    <>
      <PageHeader
        title="Trade Directory"
        description="Travel agents, MICE, wedding planners and other partners. Eazotel's list and every client's own contacts live in one place, each row shows who added it."
      />
      <div role="tablist" aria-label="Trade Directory" className="-mx-1 mb-4 flex max-w-full overflow-x-auto px-1">
        <div className="flex shrink-0 rounded-lg bg-muted p-0.5 text-sm">
        {(
          [
            ["contacts", "Contacts"],
            ["imports", "Imports"],
            ["access", pending ? `Access requests (${pending})` : "Access requests"],
            ["outreach", "Outreach"],
            ["categories", "Categories"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition",
              tab === id ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
        </div>
      </div>
      {tab === "contacts" && <ContactsPanel />}
      {tab === "imports" && <ImportsPanel />}
      {tab === "access" && <AccessPanel />}
      {tab === "outreach" && <OutreachPanel />}
      {tab === "categories" && <CategoriesPanel />}
    </>
  );
}

function ContactsPanel() {
  const queryClient = useQueryClient();
  const { label: segmentLabel } = useCategories();
  const [pool, setPool] = useState<AdminPool>("shared");
  const [ndid, setNdid] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Omit<PartnerFilter, "search">>({});
  const [editing, setEditing] = useState<Partner | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Partner | null>(null);
  // the review panel: a contact next to the ones it shares a phone / email / name with
  const [reviewing, setReviewing] = useState<string | null>(null);
  // ticked rows, or "everything matching the filter"
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [allMatching, setAllMatching] = useState(false);
  // "Are you sure?" before every change (bulk actions are risky)
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [exporting, setExporting] = useState<{ read: number; total: number | null } | null>(null);

  const clientNdid = pool === "client" ? ndid.trim() : undefined;
  const ready = pool !== "client" || Boolean(clientNdid);
  const fullFilter: PartnerFilter = { ...filter, search: search || undefined };
  const listKey = JSON.stringify([pool, clientNdid, fullFilter]);

  // a new list or filter clears the ticks
  const [lastKey, setLastKey] = useState(listKey);
  if (lastKey !== listKey) {
    setLastKey(listKey);
    setPicked(new Set());
    setAllMatching(false);
  }

  const facets = useQuery({
    queryKey: ["trade-directory", "facets", pool, clientNdid],
    queryFn: () => tradeDirectoryApi.facets(pool, clientNdid),
    enabled: ready,
    staleTime: 60_000,
  });
  const list = useInfiniteQuery({
    queryKey: ["trade-directory", "partners", pool, clientNdid, fullFilter],
    queryFn: ({ pageParam }) => tradeDirectoryApi.list(pool, clientNdid, fullFilter, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: ready,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["trade-directory"] });
  const status = useMutation({
    mutationFn: ({ id, value }: { id: string; value: PartnerStatus }) => tradeDirectoryApi.setStatus(id, value),
    onSuccess: refresh,
    onError: (err: Error) => toast.error(err.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => tradeDirectoryApi.remove(id),
    onSuccess: () => {
      toast.success("Contact deleted");
      setDeleting(null);
      setReviewing(null);
      refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total ?? null;
  const count = allMatching ? (total ?? 0) : picked.size;
  const selection: Selection = allMatching ? { filter: fullFilter } : { ids: [...picked] };
  const pageAllPicked = rows.length > 0 && rows.every((p) => picked.has(p.id));
  const clearPicked = () => {
    setPicked(new Set());
    setAllMatching(false);
  };

  const bulk = useMutation({
    mutationFn: (action: BulkAction) => tradeDirectoryApi.bulk(action, selection, pool, clientNdid),
    onSuccess: ({ action, count: n }) => {
      toast.success(`${BULK_DONE[action]}: ${n.toLocaleString("en-IN")} contact${n === 1 ? "" : "s"}`);
      clearPicked();
      refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const fmt = (x: number) => x.toLocaleString("en-IN");
  const howMany = allMatching ? `all ${fmt(count)} matching contacts` : `${fmt(count)} selected contact${count === 1 ? "" : "s"}`;

  /** asks first, then runs the bulk action on the ticked contacts (or everything matching) */
  const askBulk = async (action: BulkAction) => {
    const text = BULK_CONFIRM[action];
    const ok = await confirm({
      title: `${text.title} ${howMany}?`,
      description: text.description,
      confirmText: `${text.button} ${fmt(count)}`,
      destructive: text.destructive,
      // deleting, or any change to more than one page of contacts, needs the word typed
      typeToConfirm: action === "delete" ? "DELETE" : count > 500 ? "YES" : undefined,
    });
    if (ok) bulk.mutate(action);
  };

  /** one contact, from its row menu */
  const askStatus = async (p: Partner, value: PartnerStatus) => {
    const name = p.company ?? p.person ?? "this contact";
    const text =
      value === "hidden"
        ? { title: `Hide ${name} from clients?`, description: "Clients stop seeing it in Eazotel's directory and in their campaigns. You can show it again later.", button: "Hide", destructive: true }
        : p.status === "review"
          ? { title: `Approve ${name}?`, description: "It is marked as checked: the review flag is removed and clients see it as a normal contact.", button: "Approve", destructive: false }
          : { title: `Show ${name} to clients again?`, description: "Clients with access see it in Eazotel's directory again and can include it in campaigns.", button: "Show", destructive: false };
    if (await confirm({ title: text.title, description: text.description, confirmText: text.button, destructive: text.destructive })) status.mutate({ id: p.id, value });
  };

  /** exporting takes contacts out of the system: ask first */
  const askExport = async (format: ExportFormat, what: Selection, label: string) => {
    const ok = await confirm({
      title: `Export ${label} as ${format === "xlsx" ? "Excel" : format.toUpperCase()}?`,
      description: "The file has full phone numbers and emails. Keep it safe and don't share it outside Eazotel. The export is logged with your name.",
      confirmText: "Export",
    });
    if (ok) runExport(format, what);
  };

  const runExport = async (format: ExportFormat, what: Selection) => {
    if (exporting) return;
    setExporting({ read: 0, total: null });
    try {
      const exporter = new TradeExporter(segmentLabel, (read, all) => setExporting({ read, total: all }));
      const n = await exporter.run(format, what, pool, clientNdid);
      if (!n) toast.info("Nothing to export");
      else if (format === "pdf" && (what.ids?.length ?? total ?? 0) > PDF_MAX)
        toast.success(`PDF made with the first ${PDF_MAX.toLocaleString("en-IN")} contacts. Use Excel or CSV for all of them.`);
      else toast.success(`Exported ${n.toLocaleString("en-IN")} contacts`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(null);
    }
  };

  const togglePicked = (id: string, on: boolean) => {
    setAllMatching(false);
    setPicked((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const writeTarget =
    pool === "client" && clientNdid
      ? { pool: "client" as const, ndid: clientNdid, label: `client ${clientNdid}` }
      : { pool: "shared" as const, label: "Eazotel's directory" };

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <div role="tablist" aria-label="Which contacts" className="-mx-1 flex max-w-full overflow-x-auto px-1">
          <div className="flex shrink-0 rounded-lg bg-muted p-0.5 text-sm">
            {POOLS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={pool === p.id}
                onClick={() => setPool(p.id)}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 font-medium",
                  pool === p.id ? "bg-background shadow-sm" : "text-muted-foreground",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        {pool === "client" && (
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <ClientSearchBox
              onSearch={ignoreSearch}
              onPick={setNdid}
              placeholder="Find the client: name, email or ndid"
              className="mb-0 w-full sm:w-72"
            />
            {clientNdid && <ClientStateTag ndid={clientNdid} />}
          </div>
        )}
        <div className="grid grid-cols-3 gap-2 sm:ml-auto sm:flex">
          <ExportMenu
            label="Export"
            disabled={!ready || !total || Boolean(exporting)}
            onPick={(format) => askExport(format, { filter: fullFilter }, `all ${fmt(total ?? 0)} matching contacts`)}
            hint={total ? `All ${total.toLocaleString("en-IN")} matching` : undefined}
          />
          <Button variant="outline" onClick={() => setImporting(true)} disabled={pool === "clients" || pool === "all" || !ready}>
            <Upload aria-hidden /> Import
          </Button>
          <Button onClick={() => setAdding(true)} disabled={pool === "clients" || pool === "all" || !ready}>
            <Plus aria-hidden /> <span className="truncate">Add contact</span>
          </Button>
        </div>
      </div>

      {facets.data && (
        // phones: one row that scrolls sideways; wider screens wrap
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
          <Chip active={!filter.segment} onClick={() => setFilter((f) => ({ ...f, segment: undefined }))}>
            All <b>{facets.data.total.toLocaleString("en-IN")}</b>
          </Chip>
          {facets.data.segments
            .filter((s) => s.count > 0)
            .map((s) => (
              <Chip key={s.segment} active={filter.segment === s.segment} onClick={() => setFilter((f) => ({ ...f, segment: s.segment }))}>
                {segmentLabel(s.segment)} <b>{s.count.toLocaleString("en-IN")}</b>
              </Chip>
            ))}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <SearchBox
          onSearch={setSearch}
          placeholder="Search agency, person, city, phone or email"
          className="col-span-2 min-w-0 sm:min-w-56 sm:flex-1"
        />
        <NativeSelect
          label="State"
          value={filter.state ?? ""}
          onChange={(v) => setFilter((f) => ({ ...f, state: v || undefined, city: undefined }))}
          options={mergeByName((facets.data?.states ?? []).map((s) => [s.state, s.count]))}
        />
        <NativeSelect
          label="City"
          value={filter.city ?? ""}
          onChange={(v) => setFilter((f) => ({ ...f, city: v || undefined }))}
          options={mergeByName(
            (facets.data?.cities ?? [])
              .filter((c) => !filter.state || c.state?.toLowerCase() === filter.state.toLowerCase())
              .map((c) => [c.city, c.count]),
          )}
        />
        <NativeSelect
          label="Reachable by"
          value={filter.reach ?? ""}
          onChange={(v) => setFilter((f) => ({ ...f, reach: (v || undefined) as PartnerFilter["reach"] }))}
          options={[
            ["whatsapp", `WhatsApp (${facets.data?.reach.whatsapp ?? 0})`],
            ["email", `Email (${facets.data?.reach.email ?? 0})`],
            ["phone", `Phone (${facets.data?.reach.phone ?? 0})`],
          ]}
        />
        <NativeSelect
          label="Status"
          value={filter.status ?? ""}
          onChange={(v) => setFilter((f) => ({ ...f, status: (v || undefined) as PartnerStatus | undefined }))}
          options={[
            ["active", "Active"],
            ["review", "To review"],
            ["hidden", "Hidden"],
          ]}
        />
        <NativeSelect
          label="Added by"
          value={filter.createdBy ?? ""}
          onChange={(v) => setFilter((f) => ({ ...f, createdBy: (v || undefined) as PartnerFilter["createdBy"] }))}
          options={[
            ["admin", "Eazotel staff"],
            ["client", "A client"],
          ]}
        />
        <NativeSelect
          label="Client changes"
          value={filter.clientAction ?? ""}
          onChange={(v) => setFilter((f) => ({ ...f, clientAction: (v || undefined) as PartnerFilter["clientAction"] }))}
          options={[
            ["edited", "Edited by a client"],
            ["hidden", "Hidden / deleted by a client"],
          ]}
        />
      </div>

      {!ready && <p className="text-sm text-muted-foreground">Find the client above and pick it from the list to see their contacts.</p>}
      {ready && list.isPending && <TableLoading />}
      {list.error && <LoadFailed error={list.error} onRetry={() => list.refetch()} />}
      {ready && list.data && (
        <>
          <p className="text-sm text-muted-foreground">
            {total !== null ? `${total.toLocaleString("en-IN")} contacts match` : ""} · showing {rows.length.toLocaleString("en-IN")}
          </p>
          {pageAllPicked && total !== null && total > rows.length && !allMatching && (
            <div className="rounded-lg bg-primary/5 px-3 py-2 text-sm">
              All {rows.length.toLocaleString("en-IN")} on screen are ticked.{" "}
              <button type="button" className="font-medium text-primary underline" onClick={() => setAllMatching(true)}>
                Select all {total.toLocaleString("en-IN")} matching
              </button>
            </div>
          )}
          {allMatching && (
            <div className="rounded-lg bg-primary/5 px-3 py-2 text-sm">
              All <b>{(total ?? 0).toLocaleString("en-IN")}</b> matching contacts are selected.{" "}
              <button type="button" className="font-medium text-primary underline" onClick={() => setAllMatching(false)}>
                Only the ticked ones
              </button>
            </div>
          )}
          <div className="overflow-x-auto rounded-xl border">
            <Table className="min-w-[960px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox
                      checked={pageAllPicked}
                      indeterminate={!pageAllPicked && picked.size > 0}
                      onCheckedChange={(on) => {
                        setAllMatching(false);
                        setPicked(on ? new Set(rows.map((p) => p.id)) : new Set());
                      }}
                      aria-label="Tick all on screen"
                    />
                  </TableHead>
                  <TableHead>Agency / contact</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Phones</TableHead>
                  <TableHead>Emails</TableHead>
                  <TableHead>Added / edited by</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((p) => (
                  <TableRow
                    key={p.id}
                    // the whole row opens the contact next to the ones it matches (review panel)
                    onClick={() => setReviewing(p.id)}
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && setReviewing(p.id)}
                    data-state={allMatching || picked.has(p.id) ? "selected" : undefined}
                    className={cn(
                      "cursor-pointer",
                      p.status === "hidden" && "opacity-60",
                      p.status === "review" && "bg-amber-50/40 hover:bg-amber-50 dark:bg-amber-500/5",
                    )}
                  >
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={allMatching || picked.has(p.id)}
                        onCheckedChange={(on) => togglePicked(p.id, Boolean(on))}
                        aria-label={`Tick ${p.company ?? p.person ?? "contact"}`}
                      />
                    </TableCell>
                    <TableCell className="max-w-64">
                      <div className="truncate font-medium">{p.company ?? p.person ?? "Unnamed"}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {[p.company ? p.person : null, p.designation, p.ref].filter(Boolean).join(" · ")}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {p.status === "review" && (
                          <Badge variant="outline" className={STATUS_BADGE.review}>
                            <GitCompareArrows aria-hidden />
                            Review: {p.reviewReasons.join(", ").replaceAll("_", " ") || "check"}
                          </Badge>
                        )}
                        {p.status === "hidden" && (
                          <Badge variant="outline" className={STATUS_BADGE.hidden}>
                            Hidden
                          </Badge>
                        )}
                        {(p.hiddenBy?.length ?? 0) > 0 && <HiddenByBadge partner={p} />}
                        {p.inDirectory && <Badge variant="outline">Also in Eazotel list</Badge>}
                        {p.optOut.email && <Badge variant="outline">Opted out of email</Badge>}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{segmentLabel(p.segment)}</TableCell>
                    <TableCell className="text-sm">{[p.city, p.state].filter(Boolean).join(", ") || "—"}</TableCell>
                    <TableCell className="text-sm whitespace-nowrap tabular-nums">
                      {p.phones.length ? (
                        <span className="flex items-center gap-1">
                          {p.reach.whatsapp ? <MessageCircle className="size-3.5 text-emerald-600" aria-label="WhatsApp" /> : <Phone className="size-3.5 text-muted-foreground" aria-hidden />}
                          {p.phones[0]}
                          {p.phones.length > 1 && <span className="text-xs text-muted-foreground">+{p.phones.length - 1}</span>}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="max-w-56 text-sm">
                      {p.emails.length ? (
                        <span className="flex items-center gap-1 truncate">
                          <Mail className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                          <span className="truncate">{p.emails[0]}</span>
                          {p.emails.length > 1 && <span className="text-xs text-muted-foreground">+{p.emails.length - 1}</span>}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="max-w-56 text-xs">
                      {p.createdBy.kind === "admin" ? (
                        <span>Staff · {p.createdBy.name ?? p.createdBy.email}</span>
                      ) : (
                        <span>
                          Client {p.createdBy.ndid}
                          <br />
                          <span className="text-muted-foreground">{p.createdBy.email}</span>
                        </span>
                      )}
                      {p.updatedBy && (
                        <span
                          className={cn("mt-1 flex items-center gap-1", p.updatedBy.kind === "client" ? "font-medium text-blue-700 dark:text-blue-300" : "text-muted-foreground")}
                          title={new Date(p.updatedBy.at).toLocaleString("en-IN")}
                        >
                          <Pencil className="size-3 shrink-0" aria-hidden />
                          <span className="truncate">Edited by {TradeExporter.who(p.updatedBy)}</span>
                        </span>
                      )}
                    </TableCell>
                    {/* the menu keeps its own clicks (the row opens the review panel) */}
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label="Actions" />}>
                          <MoreHorizontal aria-hidden />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setReviewing(p.id)}>
                            <GitCompareArrows aria-hidden /> Compare & review
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setEditing(p)}>
                            <Pencil aria-hidden /> Edit
                          </DropdownMenuItem>
                          {p.status === "review" && (
                            <DropdownMenuItem onClick={() => askStatus(p, "active")}>
                              <CircleCheck aria-hidden /> Approve (looks right)
                            </DropdownMenuItem>
                          )}
                          {p.status === "hidden" ? (
                            <DropdownMenuItem onClick={() => askStatus(p, "active")}>
                              <Eye aria-hidden /> Show to clients
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onClick={() => askStatus(p, "hidden")}>
                              <EyeOff aria-hidden /> Hide from clients
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(p)}>
                            <Trash2 aria-hidden /> Delete for good
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {!rows.length && (
                  <TableRow>
                    <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                      No contacts match. Import a sheet or clear a filter.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {list.hasNextPage && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                {list.isFetchingNextPage && <Loader2 className="animate-spin" aria-hidden />}
                Load 50 more
              </Button>
            </div>
          )}
        </>
      )}

      {count > 0 && (
        <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-2 rounded-xl border bg-background p-2.5 shadow-lg">
          <span className="w-full text-sm font-medium sm:mr-auto sm:w-auto">{count.toLocaleString("en-IN")} selected</span>
          {/* approving is done from the "To review" list only */}
          {filter.status === "review" && (
            <Button size="sm" onClick={() => askBulk("approve")} disabled={bulk.isPending}>
              <CircleCheck aria-hidden /> Approve
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => askBulk("hide")} disabled={bulk.isPending}>
            <EyeOff aria-hidden /> Hide
          </Button>
          <Button size="sm" variant="outline" onClick={() => askBulk("show")} disabled={bulk.isPending}>
            <Eye aria-hidden /> Show
          </Button>
          <Button size="sm" variant="outline" onClick={() => askBulk("restore")} disabled={bulk.isPending} title="Undo clients' hide / delete">
            <RotateCcw aria-hidden /> Restore for clients
          </Button>
          <ExportMenu size="sm" label="Export" disabled={Boolean(exporting)} onPick={(format) => askExport(format, selection, howMany)} />
          <Button size="sm" variant="destructive" onClick={() => askBulk("delete")} disabled={bulk.isPending}>
            <Trash2 aria-hidden /> Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={clearPicked}>
            <X aria-hidden /> Clear
          </Button>
        </div>
      )}

      {exporting && (
        <div className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm shadow-lg">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Exporting {exporting.read.toLocaleString("en-IN")}
          {exporting.total !== null ? ` of ${exporting.total.toLocaleString("en-IN")}` : ""}…
        </div>
      )}

      <ReviewSheet
        partnerId={reviewing}
        onClose={() => setReviewing(null)}
        onEdit={(partner) => setEditing(partner)}
        onDelete={(partner) => setDeleting(partner)}
      />
      {(adding || editing) && (
        <PartnerDialog
          open
          onOpenChange={(o) => {
            if (!o) {
              setAdding(false);
              setEditing(null);
            }
          }}
          partner={editing}
          target={writeTarget}
        />
      )}
      <ImportDialog open={importing} onOpenChange={setImporting} target={writeTarget} />
      <Dialog open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {deleting?.company ?? deleting?.person ?? "this contact"}?</DialogTitle>
            <DialogDescription>
              It is removed for good, for every client. To only stop clients seeing it, use &quot;Hide from clients&quot; instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>
              {remove.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Ban aria-hidden />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmDialog}
    </div>
  );
}

/** what each bulk action does, for its "are you sure?" */
const BULK_CONFIRM: Record<BulkAction, { title: string; description: string; button: string; destructive: boolean }> = {
  approve: {
    title: "Approve",
    description: "They are marked as checked: the review flag is removed and clients see them as normal contacts. Only contacts under review are changed.",
    button: "Approve",
    destructive: false,
  },
  hide: {
    title: "Hide from clients",
    description: "Clients stop seeing them in Eazotel's directory and in their campaigns. Nothing is deleted; you can show them again.",
    button: "Hide",
    destructive: true,
  },
  show: {
    title: "Show to clients",
    description: "Hidden ones become visible to clients with access again, and can be included in their campaigns.",
    button: "Show",
    destructive: false,
  },
  restore: {
    title: "Restore for clients",
    description: "Every hotel that hid or deleted these from its own list sees them again. The hotels are not told.",
    button: "Restore",
    destructive: false,
  },
  delete: {
    title: "Delete for good",
    description: "They are removed from the database for every client and can't be brought back. Export them first if you may need them. To only stop clients seeing them, use Hide.",
    button: "Delete",
    destructive: true,
  },
};

const BULK_DONE: Record<BulkAction, string> = {
  approve: "Approved",
  hide: "Hidden from clients",
  show: "Shown to clients",
  restore: "Restored for clients",
  delete: "Deleted",
};

/** "Hidden by Hotel X" / "Deleted by Hotel Y" / "Hidden by 3 clients" (the details are in the review panel) */
function HiddenByBadge({ partner }: { partner: Partner }) {
  const marks = partner.hiddenBy ?? [];
  const first = marks[0];
  const deleted = marks.some((m) => m.action === "delete");
  const text =
    marks.length === 1 && first
      ? `${first.action === "delete" ? "Deleted" : "Hidden"} by ${first.hotelName ?? `client ${first.ndid}`}`
      : `${deleted ? "Hidden / deleted" : "Hidden"} by ${marks.length} clients`;
  return (
    <Badge variant="outline" className="border-rose-300 text-rose-700 dark:text-rose-300" title={marks.map((m) => `${TradeExporter.who(m)} · ${m.action}`).join("\n")}>
      <EyeOff aria-hidden />
      {text}
    </Badge>
  );
}

function ExportMenu({
  label,
  onPick,
  disabled,
  hint,
  size,
}: {
  label: string;
  onPick: (format: ExportFormat) => void;
  disabled?: boolean;
  hint?: string;
  size?: "sm";
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size={size} disabled={disabled} />}>
        <Download aria-hidden /> {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {hint && <p className="px-2 py-1 text-xs text-muted-foreground">{hint}</p>}
        <DropdownMenuItem onClick={() => onPick("xlsx")}>
          <FileSpreadsheet aria-hidden /> Excel (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPick("csv")}>
          <FileText aria-hidden /> CSV
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPick("pdf")}>
          <FileDown aria-hidden /> PDF (up to {PDF_MAX.toLocaleString("en-IN")})
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs [&_b]:font-medium",
        active ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted [&_b]:text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}

/**
 * One option per name: the city counts come per city + state, so "Ahmedabad" (Gujarat) and
 * "Ahmedabad" (no state) are one city here, counts added. The filter matches the name
 * without case, so the first spelling is kept.
 */
function mergeByName(items: [string, number][]): [string, string][] {
  const merged = new Map<string, { name: string; count: number }>();
  for (const [name, count] of items) {
    const key = name.toLowerCase();
    const hit = merged.get(key);
    if (hit) hit.count += count;
    else merged.set(key, { name, count });
  }
  return [...merged.values()]
    .sort((a, b) => b.count - a.count)
    .map(({ name, count }) => [name, `${name} (${count.toLocaleString("en-IN")})`]);
}

function NativeSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-9 w-full min-w-0 rounded-md border bg-background px-2 text-sm sm:w-auto sm:max-w-48"
    >
      <option value="">{label}: all</option>
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  );
}

