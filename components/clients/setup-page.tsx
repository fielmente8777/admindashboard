"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { CircleCheck, FileBarChart, LoaderCircle, MessageCircle, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  clientsApi,
  type ClientSetup,
  type LeadSource,
  type PropertySetup,
  type SetupIssue,
  type SetupStatusFilter,
  type SubscriptionStatus,
  type SourceAlerts,
} from "@/lib/api/clients-api";

import { BackLink } from "./back-link";
import { ClientSearchBox } from "./client-search-box";
import { ContactInput } from "./contact-input";

const ISSUE_TEXT: Record<SetupIssue, string> = {
  report_off: "Report off",
  report_no_recipient: "Report goes to nobody",
  whatsapp_no_number: "No WhatsApp number",
  whatsapp_off: "WhatsApp alerts off",
  alerts_not_saved: "Alerts never set up",
};

const SUBSCRIPTION_BADGE: Record<SubscriptionStatus, { label: string; className: string }> = {
  active: { label: "Active subscription", className: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400" },
  ended: { label: "Subscription ended", className: "border-red-500/40 text-red-600 dark:text-red-400" },
  stopped: { label: "Stopped by staff", className: "border-red-500/40 text-red-600 dark:text-red-400" },
  none: { label: "No subscription", className: "text-muted-foreground" },
};

const STATUS_TABS: { value: SetupStatusFilter; label: string }[] = [
  { value: "active", label: "Active subscription" },
  { value: "inactive", label: "Not active" },
  { value: "test", label: "Test accounts" },
  { value: "all", label: "All" },
];

const digits = (v: string) => v.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
const sameNumber = (a: string, b: string) => digits(a) === digits(b);

/**
 * One property: the monthly report (on/off, who gets it) and its WhatsApp lead alerts (on/off
 * for every source, the extra numbers on every source), edited and saved in place. Saving
 * WhatsApp writes all five sources: every switch to what is chosen here, the extra numbers
 * here added to (or removed from) each source; their emails stay as they were.
 */
function PropertyRow({
  client,
  property,
  canEdit,
}: {
  client: ClientSetup;
  property: PropertySetup;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [active, setActive] = useState(false);
  const contacts = useQuery({
    queryKey: ["clients", "contacts", client.ndid],
    queryFn: () => clientsApi.getContacts(client.ndid),
    enabled: active,
    staleTime: 60_000,
  });

  const hotelNumber = client.hotelPhone ? property.whatsappNumbers.find((n) => sameNumber(n, client.hotelPhone!)) : undefined;
  const initialExtras = property.whatsappNumbers.filter((n) => n !== hotelNumber);
  const [monthly, setMonthly] = useState(property.report.monthly);
  const [emails, setEmails] = useState<string[]>(property.report.emails ?? []);
  const [whatsappOn, setWhatsappOn] = useState(property.whatsappSourcesOn > 0);
  const [extras, setExtras] = useState<string[]>(initialExtras);

  const reportDirty =
    monthly !== property.report.monthly || JSON.stringify(emails) !== JSON.stringify(property.report.emails ?? []);
  const whatsappDirty =
    whatsappOn !== property.whatsappSourcesOn > 0 ||
    (whatsappOn && property.whatsappSourcesOn > 0 && property.whatsappSourcesOn < 5) ||
    JSON.stringify(extras) !== JSON.stringify(initialExtras) ||
    !property.alerts.saved;

  const save = useMutation({
    mutationFn: async () => {
      if (reportDirty || !property.report.saved) {
        await clientsApi.saveReportSettings(client.ndid, property.hid, { monthly, emails });
      }
      if (whatsappDirty) {
        const removed = initialExtras.filter((n) => !extras.some((e) => sameNumber(e, n)));
        const sources = Object.fromEntries(
          Object.entries(property.alerts.sources).map(([id, s]) => {
            const kept = s.phones.filter((p) => !removed.some((r) => sameNumber(r, p)));
            const added = extras.filter((e) => !kept.some((p) => sameNumber(p, e)));
            return [id, { ...s, whatsapp: whatsappOn, phones: [...kept, ...added] }];
          }),
        ) as Record<LeadSource, SourceAlerts>;
        await clientsApi.saveNotifications(client.ndid, property.hid, sources);
      }
    },
    onSuccess: () => {
      toast.success(`Saved for ${property.name ?? client.hotelName ?? "this property"}.`);
      void queryClient.invalidateQueries({ queryKey: ["clients", "setup"] });
      void queryClient.invalidateQueries({ queryKey: ["clients", "notifications", client.ndid] });
      void queryClient.invalidateQueries({ queryKey: ["clients", "report-settings", client.ndid] });
      void queryClient.invalidateQueries({ queryKey: ["clients", "contacts", client.ndid] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const dirty = reportDirty || whatsappDirty || !property.report.saved;
  const label = property.name ?? client.hotelName ?? property.hid;

  return (
    <li className="grid gap-4 px-4 py-4 lg:grid-cols-[14rem_minmax(0,1fr)_minmax(0,1fr)_auto]" onFocusCapture={() => setActive(true)} onMouseEnter={() => setActive(true)}>
      <div className="min-w-0">
        <Link href={`/clients/${encodeURIComponent(client.ndid)}`} className="font-medium text-brand-navy hover:underline">
          {client.hotelName ?? "Unnamed hotel"}
        </Link>
        {property.name && property.name !== client.hotelName && (
          <p className="truncate text-xs text-muted-foreground">{property.name}</p>
        )}
        <div className="mt-1.5 flex flex-wrap gap-1">
          <Badge variant="outline" className={SUBSCRIPTION_BADGE[client.subscription.status].className}>
            {client.test ? "Test · " : ""}
            {SUBSCRIPTION_BADGE[client.subscription.status].label}
          </Badge>
          {client.subscription.endDate && client.subscription.status !== "none" && (
            <span className="text-[11px] text-muted-foreground">
              {client.subscription.status === "active" ? "until" : "ended"}{" "}
              {new Date(client.subscription.endDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          {property.issues.length === 0 ? (
            <Badge variant="outline" className="gap-1 text-emerald-700 dark:text-emerald-400">
              <CircleCheck className="size-3" aria-hidden /> All set
            </Badge>
          ) : (
            property.issues.map((issue) => (
              <Badge key={issue} variant="outline" className="gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300">
                <TriangleAlert className="size-3" aria-hidden />
                {ISSUE_TEXT[issue]}
              </Badge>
            ))
          )}
        </div>
      </div>

      <div className="min-w-0 space-y-1.5">
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <FileBarChart className="size-3.5" aria-hidden />
          Monthly report
          <Switch checked={monthly} onCheckedChange={setMonthly} disabled={!canEdit} aria-label={`${label}: monthly report`} className="scale-90" />
        </label>
        <ContactInput
          kind="email"
          value={emails}
          onChange={setEmails}
          suggestions={contacts.data?.emails ?? []}
          placeholder={property.report.sendsTo.length ? `Default: ${property.report.sendsTo.join(", ")}` : "Pick or type an email"}
          disabled={!canEdit || !monthly}
          aria-label={`${label}: report recipients`}
        />
        <p className="text-[11px] text-muted-foreground">
          {!monthly
            ? "Off: no monthly report."
            : emails.length
              ? "Only these get it."
              : property.report.sendsTo.length
                ? "No one chosen: goes to the default above."
                : "Goes to nobody: pick an email."}
        </p>
        <p
          className={cn(
            "text-[11px] font-medium",
            property.report.willSend ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground",
          )}
        >
          {property.report.willSend
            ? "✓ Gets next month's report (if it had leads)"
            : client.subscription.status !== "active"
              ? "✗ No report: the subscription isn't active"
              : "✗ No report with these settings"}
        </p>
      </div>

      <div className="min-w-0 space-y-1.5">
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <MessageCircle className="size-3.5" aria-hidden />
          WhatsApp lead alerts
          <Switch checked={whatsappOn} onCheckedChange={setWhatsappOn} disabled={!canEdit} aria-label={`${label}: WhatsApp alerts`} className="scale-90" />
          {property.whatsappSourcesOn > 0 && property.whatsappSourcesOn < 5 && (
            <span className="font-normal">({property.whatsappSourcesOn} of 5 sources)</span>
          )}
        </label>
        <ContactInput
          kind="phone"
          value={extras}
          onChange={setExtras}
          suggestions={(contacts.data?.phones ?? []).filter((s) => !hotelNumber || !sameNumber(s.value, hotelNumber))}
          placeholder="Pick or type +91 98765 43210"
          disabled={!canEdit || !whatsappOn}
          aria-label={`${label}: extra WhatsApp numbers`}
        />
        <p className="text-[11px] text-muted-foreground">
          {hotelNumber ? `Always: hotel phone ${hotelNumber}. ` : "No hotel phone on the profile. "}
          Numbers here get every lead source.
        </p>
      </div>

      {canEdit && (
        <div className="flex items-start lg:justify-end">
          <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            {!property.alerts.saved || !property.report.saved ? "Set up" : "Save"}
          </Button>
        </div>
      )}
    </li>
  );
}

/**
 * Every client's monthly report email and WhatsApp lead alerts on one screen, so staff can
 * check and fix them without opening each client. "Needs attention" shows only the
 * properties with something wrong.
 */
export function SetupPage() {
  const canEdit = useCan("clients.edit");
  const [search, setSearch] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(true);
  const [status, setStatus] = useState<SetupStatusFilter>("active");
  const applySearch = useCallback((term: string) => setSearch(term), []);

  const setup = useInfiniteQuery({
    queryKey: ["clients", "setup", search, onlyIssues, status],
    queryFn: ({ pageParam }) => clientsApi.setup({ after: pageParam, search, onlyIssues, status }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const clients = setup.data?.pages.flatMap((p) => p.items) ?? [];
  const rows = clients.flatMap((client) => client.properties.map((property) => ({ client, property })));

  return (
    <>
      <BackLink />
      <PageHeader
        title="Reports & alerts setup"
        description="Every client's monthly report email and WhatsApp lead alerts in one place. Change them here and save; no need to open each client."
      />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        The monthly report (1st–7th of each month) goes only to clients with an <b>active subscription</b> (trials
        count) that had leads last month. Ended, stopped or no subscription: no report, whatever is set here.
      </p>

      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="min-w-64 flex-1">
          <ClientSearchBox kind="clients" onSearch={applySearch} />
        </div>
        <div role="tablist" aria-label="Which clients" className="flex flex-wrap rounded-lg bg-muted p-0.5 text-sm">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={status === tab.value}
              onClick={() => setStatus(tab.value)}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium transition",
                status === tab.value ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div role="tablist" aria-label="Which properties" className="flex rounded-lg bg-muted p-0.5 text-sm">
          {[
            { on: true, label: "Needs attention" },
            { on: false, label: "All clients" },
          ].map((tab) => (
            <button
              key={tab.label}
              type="button"
              role="tab"
              aria-selected={onlyIssues === tab.on}
              onClick={() => setOnlyIssues(tab.on)}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium transition",
                onlyIssues === tab.on ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {setup.isPending && <TableLoading />}
      {setup.error && <LoadFailed error={setup.error} onRetry={() => void setup.refetch()} />}
      {setup.data && rows.length === 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-dashed p-10 text-sm text-muted-foreground">
          <CircleCheck className="size-5 text-brand-orange" aria-hidden />
          {onlyIssues
            ? setup.hasNextPage
              ? "Nothing to fix among the clients checked so far. Check more below."
              : "Every client you can see has its report and WhatsApp alerts set up."
            : "No client matches."}
        </div>
      )}

      {rows.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {rows.map(({ client, property }) => (
            <PropertyRow
              // a fresh row after every save
              key={`${client.ndid}:${property.hid}:${property.report.updatedAt}:${JSON.stringify(property.alerts)}`}
              client={client}
              property={property}
              canEdit={canEdit}
            />
          ))}
        </ul>
      )}

      {setup.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" disabled={setup.isFetchingNextPage} onClick={() => void setup.fetchNextPage()}>
            {setup.isFetchingNextPage && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            {onlyIssues ? "Check more clients" : "Show more"}
          </Button>
        </div>
      )}
    </>
  );
}
