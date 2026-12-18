"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  BellOff,
  BellRing,
  CircleCheck,
  FileBarChart,
  LoaderCircle,
  Mail,
  MailPlus,
  MessageCircle,
  PhoneCall,
  TriangleAlert,
  UserMinus,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection, type BulkAction, type Selection } from "@/components/bulk/bulk";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  clientsApi,
  type ClientChanges,
  type ClientSetup,
  type LeadSource,
  type PropertySetup,
  type SetupIssue,
  type SubscriptionStatus,
  type SourceAlerts,
} from "@/lib/api/clients-api";
import { clientStatesApi, type ClientState } from "@/lib/api/client-states-api";

import { BackLink } from "./back-link";
import { ClientSearchBox } from "./client-search-box";
import { ClientStateBoxes, useClientStateCounts } from "./client-state-boxes";
import { ContactInput, normalizeContact } from "./contact-input";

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


const GRID = "grid gap-4 px-4 py-4 md:grid-cols-2 xl:grid-cols-[1.5rem_12rem_repeat(4,minmax(0,1fr))_5rem]";

/** One property of one client, as the table and its bulk actions use it. */
interface Row {
  key: string;
  client: ClientSetup;
  property: PropertySetup;
  /** the first property of its client: the one that shows the client's own contact fields */
  first: boolean;
}

/**
 * The rules for reading and changing a property's lead alerts, shared by the row editor and the
 * bulk actions. Alerts are stored per lead source (website, chatbot, WhatsApp, Facebook,
 * Google); this screen edits all five at once: one switch and one list of extra recipients per
 * channel. The hotel's own email / phone always get the alerts that are on, so they are not
 * listed as extras.
 */
class Alerts {
  static readonly SOURCES = 5;

  static same(a: string, b: string): boolean {
    const d = (v: string) => v.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    return a.includes("@") || b.includes("@") ? a.trim().toLowerCase() === b.trim().toLowerCase() : d(a) === d(b);
  }

  static sources(p: PropertySetup): [LeadSource, SourceAlerts][] {
    return Object.entries(p.alerts.sources) as [LeadSource, SourceAlerts][];
  }

  static emailsOn(p: PropertySetup): number {
    return Alerts.sources(p).filter(([, s]) => s.email).length;
  }

  /** every extra email on any source, without the hotel's own */
  static extraEmails(p: PropertySetup, hotelEmail: string | null): string[] {
    const all: string[] = [];
    for (const [, s] of Alerts.sources(p))
      for (const e of s.emails) if (!all.some((x) => Alerts.same(x, e))) all.push(e);
    return all.filter((e) => !hotelEmail || !Alerts.same(e, hotelEmail));
  }

  /** every source rewritten: the channel's switch, and the extras added/removed */
  static rewrite(
    p: PropertySetup,
    channel: "email" | "whatsapp",
    on: boolean,
    add: string[],
    remove: string[],
  ): Record<LeadSource, SourceAlerts> {
    const list = channel === "email" ? "emails" : "phones";
    return Object.fromEntries(
      Alerts.sources(p).map(([id, s]) => {
        const kept = s[list].filter((v) => !remove.some((r) => Alerts.same(r, v)));
        const added = add.filter((a) => !kept.some((k) => Alerts.same(k, a)));
        return [id, { ...s, [channel]: on, [list]: [...kept, ...added] }];
      }),
    ) as Record<LeadSource, SourceAlerts>;
  }

  /** both channels at once (the row's Save) */
  static apply(
    p: PropertySetup,
    email: { on: boolean; add: string[]; remove: string[] },
    whatsapp: { on: boolean; add: string[]; remove: string[] },
  ): Record<LeadSource, SourceAlerts> {
    const afterEmail = { ...p, alerts: { ...p.alerts, sources: Alerts.rewrite(p, "email", email.on, email.add, email.remove) } };
    return Alerts.rewrite(afterEmail, "whatsapp", whatsapp.on, whatsapp.add, whatsapp.remove);
  }
}

const sameList = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * One property's row: the hotel's own contacts (on the client's first property only, they are
 * shared by all of them), email alerts, WhatsApp alerts and the monthly report, saved together.
 */
function PropertyRow({ row, canEdit, picked }: { row: Row; canEdit: boolean; picked: Selection<Row> }) {
  const { client, property, first } = row;
  const queryClient = useQueryClient();
  const [active, setActive] = useState(false);
  const contacts = useQuery({
    queryKey: ["clients", "contacts", client.ndid],
    queryFn: () => clientsApi.getContacts(client.ndid),
    enabled: active,
    staleTime: 60_000,
  });

  // the hotel's own contacts (client-wide)
  const [hotelEmail, setHotelEmail] = useState(client.hotelEmail ?? "");
  const [hotelPhone, setHotelPhone] = useState(client.hotelPhone ?? "");
  const [marketingEmail, setMarketingEmail] = useState(client.marketingEmail ?? "");

  // email alerts
  const initialEmails = Alerts.extraEmails(property, client.hotelEmail);
  const [emailOn, setEmailOn] = useState(Alerts.emailsOn(property) > 0);
  const [emails, setEmails] = useState<string[]>(initialEmails);

  // WhatsApp alerts
  const hotelNumber = client.hotelPhone ? property.whatsappNumbers.find((n) => Alerts.same(n, client.hotelPhone!)) : undefined;
  const initialExtras = property.whatsappNumbers.filter((n) => n !== hotelNumber);
  const [whatsappOn, setWhatsappOn] = useState(property.whatsappSourcesOn > 0);
  const [extras, setExtras] = useState<string[]>(initialExtras);

  // monthly report
  const [monthly, setMonthly] = useState(property.report.monthly);
  const [reportEmails, setReportEmails] = useState<string[]>(property.report.emails ?? []);

  const contactChanges: ClientChanges = {};
  if (first) {
    if (hotelEmail.trim() !== (client.hotelEmail ?? "")) contactChanges.hotelEmail = hotelEmail.trim();
    if (hotelPhone.trim() !== (client.hotelPhone ?? "")) contactChanges.hotelPhone = hotelPhone.trim();
    if (marketingEmail.trim() !== (client.marketingEmail ?? "")) contactChanges.marketingEmail = marketingEmail.trim();
  }
  const contactsDirty = Object.keys(contactChanges).length > 0;
  const badHotelEmail = Boolean(hotelEmail.trim()) && !normalizeContact("email", hotelEmail);
  const badMarketingEmail = Boolean(marketingEmail.trim()) && !normalizeContact("email", marketingEmail);
  const badHotelPhone = Boolean(hotelPhone.trim()) && !normalizeContact("phone", hotelPhone);

  const emailsOn = Alerts.emailsOn(property);
  const emailDirty =
    emailOn !== emailsOn > 0 || (emailOn && emailsOn > 0 && emailsOn < Alerts.SOURCES) || !sameList(emails, initialEmails);
  const whatsappDirty =
    whatsappOn !== property.whatsappSourcesOn > 0 ||
    (whatsappOn && property.whatsappSourcesOn > 0 && property.whatsappSourcesOn < Alerts.SOURCES) ||
    !sameList(extras, initialExtras);
  const alertsDirty = emailDirty || whatsappDirty || !property.alerts.saved;
  const reportDirty = monthly !== property.report.monthly || !sameList(reportEmails, property.report.emails ?? []);

  const save = useMutation({
    mutationFn: async () => {
      if (contactsDirty) {
        const cleaned = { ...contactChanges };
        if (cleaned.hotelPhone) cleaned.hotelPhone = normalizeContact("phone", cleaned.hotelPhone) ?? cleaned.hotelPhone;
        await clientsApi.update(client.ndid, cleaned);
      }
      if (reportDirty || !property.report.saved) {
        await clientsApi.saveReportSettings(client.ndid, property.hid, { monthly, emails: reportEmails });
      }
      if (alertsDirty) {
        const sources = Alerts.apply(
          property,
          { on: emailOn, add: emails, remove: initialEmails.filter((e) => !emails.some((x) => Alerts.same(x, e))) },
          { on: whatsappOn, add: extras, remove: initialExtras.filter((n) => !extras.some((x) => Alerts.same(x, n))) },
        );
        await clientsApi.saveNotifications(client.ndid, property.hid, sources);
      }
    },
    onSuccess: () => {
      toast.success(`Saved for ${property.name ?? client.hotelName ?? "this property"}.`);
      SetupRefresh.after(queryClient, client.ndid);
    },
    onError: (error) => toast.error(error.message),
  });

  const dirty = contactsDirty || reportDirty || alertsDirty || !property.report.saved;
  const invalid = badHotelEmail || badMarketingEmail || badHotelPhone;
  const label = property.name ?? client.hotelName ?? property.hid;

  return (
    <li
      className={cn(GRID, picked.has(row.key) && "bg-muted/50")}
      onFocusCapture={() => setActive(true)}
      onMouseEnter={() => setActive(true)}
    >
      <div className="pt-0.5">
        {canEdit && <RowCheckbox selection={picked} rowKey={row.key} item={row} label={label} />}
      </div>

      {/* who */}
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

      {/* the hotel's own contacts */}
      <div className="min-w-0 space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground xl:hidden">Hotel contacts</p>
        {first ? (
          <>
            <LabeledInput
              label="Hotel email"
              value={hotelEmail}
              onChange={setHotelEmail}
              invalid={badHotelEmail}
              disabled={!canEdit}
              placeholder="reservations@hotel.com"
              type="email"
            />
            <LabeledInput
              label="Hotel phone (WhatsApp)"
              value={hotelPhone}
              onChange={setHotelPhone}
              invalid={badHotelPhone}
              disabled={!canEdit}
              placeholder="+91 98765 43210"
              type="tel"
            />
            <LabeledInput
              label="Marketing email"
              value={marketingEmail}
              onChange={setMarketingEmail}
              invalid={badMarketingEmail}
              disabled={!canEdit}
              placeholder="marketing@hotel.com"
              type="email"
            />
            {client.properties.length > 1 && (
              <p className="text-[11px] text-muted-foreground">Shared by all {client.properties.length} properties.</p>
            )}
          </>
        ) : (
          <p className="text-[11px] text-muted-foreground">Same as the first property of this hotel (above).</p>
        )}
      </div>

      {/* email alerts */}
      <div className="min-w-0 space-y-1.5">
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Mail className="size-3.5" aria-hidden />
          Email lead alerts
          <Switch checked={emailOn} onCheckedChange={setEmailOn} disabled={!canEdit} aria-label={`${label}: email alerts`} className="scale-90" />
          {emailsOn > 0 && emailsOn < Alerts.SOURCES && <span className="font-normal">({emailsOn} of 5 sources)</span>}
        </label>
        <ContactInput
          kind="email"
          value={emails}
          onChange={setEmails}
          suggestions={(contacts.data?.emails ?? []).filter((s) => !client.hotelEmail || !Alerts.same(s.value, client.hotelEmail))}
          placeholder="Pick or type an email"
          disabled={!canEdit || !emailOn}
          aria-label={`${label}: extra alert emails`}
        />
        <p className="text-[11px] text-muted-foreground">
          {!emailOn
            ? "Off: no lead emails."
            : client.hotelEmail
              ? `Always: hotel email ${client.hotelEmail}. Emails here get every lead source.`
              : emails.length
                ? "No hotel email: only these get the alerts."
                : "No hotel email and nobody here: goes to nobody."}
        </p>
      </div>

      {/* WhatsApp alerts */}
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
          suggestions={(contacts.data?.phones ?? []).filter((s) => !hotelNumber || !Alerts.same(s.value, hotelNumber))}
          placeholder="Pick or type +91 98765 43210"
          disabled={!canEdit || !whatsappOn}
          aria-label={`${label}: extra WhatsApp numbers`}
        />
        <p className="text-[11px] text-muted-foreground">
          {hotelNumber ? `Always: hotel phone ${hotelNumber}. ` : "No hotel phone on the profile. "}
          Numbers here get every lead source.
        </p>
      </div>

      {/* monthly report */}
      <div className="min-w-0 space-y-1.5">
        <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <FileBarChart className="size-3.5" aria-hidden />
          Monthly report
          <Switch checked={monthly} onCheckedChange={setMonthly} disabled={!canEdit} aria-label={`${label}: monthly report`} className="scale-90" />
        </label>
        <ContactInput
          kind="email"
          value={reportEmails}
          onChange={setReportEmails}
          suggestions={contacts.data?.emails ?? []}
          placeholder={property.report.sendsTo.length ? `Default: ${property.report.sendsTo.join(", ")}` : "Pick or type an email"}
          disabled={!canEdit || !monthly}
          aria-label={`${label}: report recipients`}
        />
        <p className="text-[11px] text-muted-foreground">
          {!monthly
            ? "Off: no monthly report."
            : reportEmails.length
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

      {canEdit && (
        <div className="flex items-start xl:justify-end">
          <Button size="sm" disabled={!dirty || invalid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            {!property.alerts.saved || !property.report.saved ? "Set up" : "Save"}
          </Button>
        </div>
      )}
    </li>
  );
}

function LabeledInput({
  label,
  value,
  onChange,
  invalid,
  disabled,
  placeholder,
  type,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
  disabled: boolean;
  placeholder: string;
  type: "email" | "tel";
}) {
  return (
    <label className="block">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <Input
        type={type}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-invalid={invalid}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 text-sm"
      />
      {invalid && <span className="text-[11px] text-destructive">Not a valid {type === "tel" ? "number" : "email"}</span>}
    </label>
  );
}

class SetupRefresh {
  static after(queryClient: ReturnType<typeof useQueryClient>, ndid: string): void {
    for (const key of [
      ["clients", "setup"],
      ["clients", "notifications", ndid],
      ["clients", "report-settings", ndid],
      ["clients", "contacts", ndid],
      ["clients", "one", ndid],
      ["activity"],
    ])
      void queryClient.invalidateQueries({ queryKey: key });
  }
}

/** The bulk bar's actions: each one reads the row as listed and saves it through the same endpoints as Save. */
function bulkActions(): BulkAction<Row>[] {
  const refresh = [["clients"]];
  const email = { label: "Email address", placeholder: "name@hotel.com", check: (t: string) => normalizeContact("email", t), invalid: "Enter a valid email" };
  const phone = { label: "WhatsApp number", placeholder: "+91 98765 43210", check: (t: string) => normalizeContact("phone", t), invalid: "Enter a number with its country code" };
  const channel = (ch: "email" | "whatsapp", on: boolean): BulkAction<Row> => ({
    id: `${ch}-${on ? "on" : "off"}`,
    label: `${ch === "email" ? "Email" : "WhatsApp"} alerts ${on ? "on" : "off"}`,
    icon: on ? BellRing : BellOff,
    destructive: !on,
    title: `Turn ${ch === "email" ? "email" : "WhatsApp"} lead alerts ${on ? "on" : "off"}`,
    explain: on
      ? `Every lead source sends a ${ch === "email" ? "lead email to the hotel email" : "WhatsApp message to the hotel phone"} and the extras already listed.`
      : `No ${ch === "email" ? "lead emails" : "WhatsApp lead alerts"} for these properties. The recipients stay listed for when it is turned on again.`,
    skip: (r) => {
      const count = ch === "email" ? Alerts.emailsOn(r.property) : r.property.whatsappSourcesOn;
      return r.property.alerts.saved && (on ? count === Alerts.SOURCES : count === 0) ? `already ${on ? "on" : "off"}` : null;
    },
    run: (r) => clientsApi.saveNotifications(r.client.ndid, r.property.hid, Alerts.rewrite(r.property, ch, on, [], [])),
    refresh,
  });
  return [
    {
      id: "add-email",
      label: "Add alert email",
      icon: MailPlus,
      title: "Add an email to the lead alerts",
      explain: "This email gets a lead email from every source of each property. Email alerts are turned on where they were off.",
      askText: email,
      run: (r, { text }) => clientsApi.saveNotifications(r.client.ndid, r.property.hid, Alerts.rewrite(r.property, "email", true, [text], [])),
      refresh,
    },
    {
      id: "add-phone",
      label: "Add WhatsApp number",
      icon: PhoneCall,
      title: "Add a WhatsApp number to the lead alerts",
      explain: "This number gets a WhatsApp message for every lead of each property. WhatsApp alerts are turned on where they were off.",
      askText: phone,
      run: (r, { text }) =>
        clientsApi.saveNotifications(r.client.ndid, r.property.hid, Alerts.rewrite(r.property, "whatsapp", true, [text], [])),
      refresh,
    },
    {
      id: "add-report",
      label: "Add report recipient",
      icon: FileBarChart,
      title: "Add a monthly report recipient",
      explain: "This email gets each property's monthly report, with the people already chosen. The report is turned on where it was off.",
      askText: email,
      run: (r, { text }) => {
        const now = r.property.report.emails ?? [];
        return clientsApi.saveReportSettings(r.client.ndid, r.property.hid, {
          monthly: true,
          emails: now.some((e) => Alerts.same(e, text)) ? now : [...now, text],
        });
      },
      refresh,
    },
    {
      id: "remove-contact",
      label: "Remove email or number",
      icon: UserMinus,
      destructive: true,
      title: "Remove an email or number everywhere",
      explain:
        "It is taken out of the email alerts, WhatsApp alerts and report recipients of each property. The hotel's own email and phone are changed in the Hotel contacts column instead.",
      askText: {
        label: "Email or WhatsApp number",
        placeholder: "name@hotel.com or +91 98765 43210",
        check: (t) => normalizeContact("email", t) ?? normalizeContact("phone", t),
        invalid: "Enter an email or a number with its country code",
      },
      skip: () => null,
      run: async (r, { text }) => {
        const isEmail = text.includes("@");
        const inAlerts = Alerts.sources(r.property).some(([, s]) => (isEmail ? s.emails : s.phones).some((v) => Alerts.same(v, text)));
        if (inAlerts) {
          const ch = isEmail ? "email" : "whatsapp";
          const on = isEmail ? Alerts.emailsOn(r.property) > 0 : r.property.whatsappSourcesOn > 0;
          await clientsApi.saveNotifications(r.client.ndid, r.property.hid, Alerts.rewrite(r.property, ch, on, [], [text]));
        }
        const report = r.property.report.emails ?? [];
        if (isEmail && report.some((e) => Alerts.same(e, text))) {
          await clientsApi.saveReportSettings(r.client.ndid, r.property.hid, {
            monthly: r.property.report.monthly,
            emails: report.filter((e) => !Alerts.same(e, text)),
          });
        }
      },
      refresh,
    },
    channel("email", true),
    channel("email", false),
    channel("whatsapp", true),
    channel("whatsapp", false),
    {
      id: "report-on",
      label: "Report on",
      icon: FileBarChart,
      title: "Turn the monthly report on",
      explain: "Each property's report goes to its chosen people, or to the defaults when nobody is chosen.",
      skip: (r) => (r.property.report.saved && r.property.report.monthly ? "already on" : null),
      run: (r) => clientsApi.saveReportSettings(r.client.ndid, r.property.hid, { monthly: true, emails: r.property.report.emails ?? [] }),
      refresh,
    },
    {
      id: "report-off",
      label: "Report off",
      icon: FileBarChart,
      destructive: true,
      title: "Turn the monthly report off",
      explain: "No monthly report for these properties. Their recipients stay listed.",
      skip: (r) => (r.property.report.saved && !r.property.report.monthly ? "already off" : null),
      run: (r) => clientsApi.saveReportSettings(r.client.ndid, r.property.hid, { monthly: false, emails: r.property.report.emails ?? [] }),
      refresh,
    },
  ];
}

/**
 * Every client's notifications on one screen: the hotel's own email and phone, email and
 * WhatsApp lead alerts and the monthly report, edited in place or in bulk, so staff never have
 * to open each client. "Needs attention" shows only the properties with something wrong.
 */
export function SetupPage() {
  const canEdit = useCan("clients.edit");
  const [search, setSearch] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(true);
  const [test, setTest] = useState(false);
  const [state, setState] = useState<ClientState | undefined>();
  const stateCounts = useClientStateCounts({ kind: test ? "test" : "clients", search });
  const applySearch = useCallback((term: string) => setSearch(term), []);
  const picked = useSelection<Row>();

  const setup = useInfiniteQuery({
    queryKey: ["clients", "setup", search, onlyIssues, test, state],
    queryFn: ({ pageParam }) => clientStatesApi.setup({ after: pageParam, search, onlyIssues, test, state }),
    placeholderData: keepPreviousData,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const clients = setup.data?.pages.flatMap((p) => p.items) ?? [];
  const rows: Row[] = clients.flatMap((client) =>
    client.properties.map((property, i) => ({ key: `${client.ndid}:${property.hid}`, client, property, first: i === 0 })),
  );

  return (
    <>
      <BackLink />
      <PageHeader
        title="Notifications & reports"
        description="Every client's hotel email and phone, email and WhatsApp lead alerts, and monthly report in one table. Edit a row and save, or tick rows and change them together."
      />
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">
        Lead alerts always go to the hotel email / phone (when that channel is on) plus the extras listed. The monthly
        report (1st–7th of each month) goes only to clients with an <b>active subscription</b> (trials count) that had
        leads last month.
      </p>

      <nav aria-label="Client lists" className="mb-4 flex gap-1 border-b">
        {[false, true].map((t) => (
          <button
            key={String(t)}
            type="button"
            aria-current={test === t ? "page" : undefined}
            onClick={() => {
              setTest(t);
              setState(undefined);
            }}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              test === t ? "border-brand-orange text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t ? "Test" : "Clients"}
          </button>
        ))}
      </nav>

      <ClientStateBoxes value={state} onChange={setState} counts={stateCounts} />

      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="min-w-64 flex-1">
          <ClientSearchBox key={String(test)} kind={test ? "test" : "clients"} onSearch={applySearch} className="mb-0" />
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

      {canEdit && (
        <BulkBar
          selection={picked}
          noun="property"
          name={({ client, property }) =>
            `${client.hotelName ?? "Unnamed hotel"}${property.name && property.name !== client.hotelName ? ` · ${property.name}` : ""}`
          }
          actions={bulkActions()}
        />
      )}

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
        <div className="rounded-xl border">
          <div
            className={cn(
              GRID,
              "hidden border-b bg-muted/40 py-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase xl:grid",
            )}
          >
            <div className="pt-0.5">
              {canEdit && (
                <SelectAllCheckbox selection={picked} rows={rows.map((r) => ({ key: r.key, item: r }))} label="Select all rows shown" />
              )}
            </div>
            <div>Hotel</div>
            <div>Hotel contacts</div>
            <div>Email alerts</div>
            <div>WhatsApp alerts</div>
            <div>Monthly report</div>
            <div />
          </div>
          {canEdit && (
            <div className="flex items-center gap-2 border-b px-4 py-2 text-xs text-muted-foreground xl:hidden">
              <SelectAllCheckbox selection={picked} rows={rows.map((r) => ({ key: r.key, item: r }))} label="Select all rows shown" />
              Select all shown
            </div>
          )}
          <ul className="divide-y">
            {rows.map((row) => (
              <PropertyRow
                // a fresh row after every save
                key={`${row.key}:${row.property.report.updatedAt}:${JSON.stringify(row.property.alerts)}:${row.client.hotelEmail}:${row.client.hotelPhone}:${row.client.marketingEmail}`}
                row={row}
                canEdit={canEdit}
                picked={picked}
              />
            ))}
          </ul>
        </div>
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
