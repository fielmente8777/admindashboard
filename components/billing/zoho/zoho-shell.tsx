"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";

import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { zohoApi, type ZohoStatus } from "@/lib/api/zoho-api";
import { zohoBooksApi, type BooksStatus } from "@/lib/api/zoho-books-api";
import { formatDateTime } from "@/lib/format";

import { BillingNav, useCan } from "../billing-nav";
import { NoBillingAccess } from "../billing-overview-page";
import { RESULT_TEXT, ZohoSetupPanel } from "../zoho-page";

const TABS = [
  { href: "/billing/zoho", label: "Overview" },
  { href: "/billing/zoho/invoices", label: "Invoices" },
  { href: "/billing/zoho/payments", label: "Payments" },
  { href: "/billing/zoho/credit-notes", label: "Credit notes" },
  { href: "/billing/zoho/recurring", label: "Recurring" },
  { href: "/billing/zoho/expenses", label: "Expenses" },
  { href: "/billing/zoho/calculator", label: "Calculator" },
  { href: "/billing/zoho/renewals", label: "Plan renewals" },
  { href: "/billing/zoho/customers", label: "Customers" },
  { href: "/billing/zoho/setup", label: "Setup" },
];

/** Tabs that read Zoho data: they need a connection (the calculator and setup don't). */
const NEEDS_CONNECTION = new Set([
  "/billing/zoho",
  "/billing/zoho/invoices",
  "/billing/zoho/payments",
  "/billing/zoho/credit-notes",
  "/billing/zoho/recurring",
  "/billing/zoho/expenses",
  "/billing/zoho/renewals",
  "/billing/zoho/customers",
]);

/**
 * The frame of every Billing → Zoho Books tab: title, billing tabs, Zoho tabs, Zoho's sign-in
 * result (?zoho=connected …), and when a tab needs Zoho but it isn't connected, the setup
 * cards instead. `children` gets the connection status.
 */
export function ZohoShell({ children }: { children: (status: ZohoStatus, canManage: boolean) => ReactNode }) {
  const canView = useCan("billing.view");
  const canManage = useCan("billing.manage");
  const pathname = usePathname();
  const params = useSearchParams();
  const status = useQuery({ queryKey: ["zoho", "status"], queryFn: () => zohoApi.status(), enabled: canView });

  useEffect(() => {
    const result = params.get("zoho");
    if (!result) return;
    if (result === "connected") toast.success(RESULT_TEXT.connected);
    else toast.error(RESULT_TEXT[result] ?? "Connecting Zoho Books didn't work.");
    window.history.replaceState(null, "", pathname);
  }, [params, pathname]);

  if (!canView) return <NoBillingAccess />;
  return (
    <>
      <PageHeader
        title="Billing"
        description="Zoho Books: what was invoiced, collected, credited and spent, what is still due, and the actions on each."
      />
      <BillingNav />
      <nav aria-label="Zoho Books sections" className="mb-6 flex gap-1 overflow-x-auto rounded-xl bg-muted/60 p-1">
        {TABS.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors",
                active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      {status.isError ? (
        <LoadFailed error={status.error} onRetry={() => void status.refetch()} />
      ) : !status.data ? (
        <TableLoading />
      ) : NEEDS_CONNECTION.has(pathname) && !status.data.connected ? (
        <div className="flex flex-col gap-4">
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
            Connect Zoho Books first. This tab reads from it.
          </p>
          <ZohoSetupPanel status={status.data} canManage={canManage} />
        </div>
      ) : (
        children(status.data, canManage)
      )}
    </>
  );
}

/**
 * How fresh the figures are, and "Refresh" for staff who manage billing. gian-new reads Zoho
 * every 30 minutes (everything once a day); while a refresh runs this polls every 3 seconds.
 */
export function CopyFreshness({ canManage }: { canManage: boolean }) {
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: ["zoho", "books", "status"],
    queryFn: () => zohoBooksApi.status(),
    refetchInterval: (q) => (q.state.data?.running ? 3000 : false),
  });
  const running = Boolean(status.data?.running);
  const wasRunning = useRef(running);
  useEffect(() => {
    // a refresh just finished: every Zoho figure on screen is stale
    if (wasRunning.current && !running) void queryClient.invalidateQueries({ queryKey: ["zoho", "books"] });
    wasRunning.current = running;
  }, [running, queryClient]);

  const refresh = useMutation({
    mutationFn: (kind: "recent" | "full") => zohoBooksApi.refresh(kind),
    onSuccess: (s) => {
      queryClient.setQueryData(["zoho", "books", "status"], s);
      void status.refetch();
      toast.success("Reading Zoho Books. The figures update by themselves when it's done.");
    },
    onError: (error) => toast.error(error.message),
  });

  const s = status.data;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2 text-xs text-muted-foreground">
      <span className="flex items-center gap-2">
        {running ? (
          <>
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
            Reading Zoho Books{s?.running?.kind === "full" ? " (everything, a few minutes)" : ""}…
          </>
        ) : s?.lastError ? (
          <>
            <CircleAlert className="size-3.5 text-amber-600" aria-hidden />
            Last read stopped: {s.lastError}
          </>
        ) : (
          <FreshText status={s} />
        )}
      </span>
      {canManage && (
        <span className="flex gap-1">
          <Button size="xs" variant="ghost" disabled={running || refresh.isPending} onClick={() => refresh.mutate("recent")}>
            <RefreshCw data-icon="inline-start" className={cn(running && "animate-spin")} aria-hidden />
            Refresh
          </Button>
          <Button size="xs" variant="ghost" disabled={running || refresh.isPending} onClick={() => refresh.mutate("full")}>
            Read everything again
          </Button>
        </span>
      )}
    </div>
  );
}

function FreshText({ status }: { status: BooksStatus | undefined }) {
  if (!status) return <>Checking…</>;
  if (!status.ready)
    return <>Zoho Books hasn&apos;t been read in full yet. The first read starts within 30 minutes, or press Refresh.</>;
  return (
    <>
      {status.invoices.toLocaleString("en-IN")} invoices and {status.payments.toLocaleString("en-IN")} payments from Zoho,
      updated {status.lastRecentAt ? formatDateTime(status.lastRecentAt) : "—"}. Read every 30 minutes.
    </>
  );
}
