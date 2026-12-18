"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Bot,
  Building2,
  CalendarClock,
  Check,
  Copy,
  CreditCard,
  ExternalLink,
  Inbox,
  LoaderCircle,
  Mail,
  MapPin,
  Pencil,
  Phone,
  Send,
  UserRound,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { StateBadge } from "@/components/subscriptions/state-badge";
import { useCan } from "@/components/billing/billing-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { clientTeamApi } from "@/lib/api/client-team-api";
import { clientsApi, type Client, type ClientChanges } from "@/lib/api/clients-api";
import { teamPhonesApi } from "@/lib/api/team-phones-api";
import { daysLeft, formatDay, subscriptionsApi } from "@/lib/api/subscriptions-api";
import { formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";

import { ClientSwitcher } from "./client-picker";
import { normalizeContact } from "./contact-input";
import { OpenAccountButton } from "./open-account-button";

function CopyText({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
      title={`Copy ${label}`}
    >
      {label} {value}
      {copied ? <Check className="size-3 text-emerald-600" aria-hidden /> : <Copy className="size-3" aria-hidden />}
    </button>
  );
}

/** The hotel's name, with a pencil to rename it (clients.edit). */
function HotelName({ client }: { client: Client }) {
  const queryClient = useQueryClient();
  const canEdit = useCan("clients.edit");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const name = client.hotelName ?? "Unnamed hotel";
  const cleaned = draft.trim().replace(/\s+/g, " ");
  const valid = cleaned.length >= 2 && cleaned.length <= 120;

  const save = useMutation({
    mutationFn: () => clientsApi.update(client.ndid, { hotelName: cleaned }),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["clients"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(`Renamed to ${saved.hotelName ?? cleaned}`);
      setEditing(false);
    },
    onError: (error) => toast.error(error.message),
  });

  if (editing) {
    return (
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          if (cleaned === client.hotelName) setEditing(false);
          else save.mutate();
        }}
      >
        <Input
          value={draft}
          autoFocus
          maxLength={120}
          aria-label="Hotel name"
          aria-invalid={!valid}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
          className="h-10 w-72 text-lg font-semibold sm:w-96"
        />
        <Button type="submit" disabled={!valid || save.isPending}>
          {save.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </form>
    );
  }

  return (
    <>
      <h1 className="truncate text-2xl font-bold tracking-tight text-brand-navy">{name}</h1>
      {canEdit && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Rename hotel"
          title="Rename hotel"
          onClick={() => {
            setDraft(client.hotelName ?? "");
            setEditing(true);
          }}
        >
          <Pencil aria-hidden />
        </Button>
      )}
    </>
  );
}

/** The top of a client's page: who they are, and the buttons used most. */
export function ClientHeader({ client }: { client: Client }) {
  const canSeeSubscription = useAuthStore((s) => s.user?.permissions.includes("subscriptions.view")) ?? false;
  const subscription = useQuery({
    queryKey: ["subscriptions", "one", client.ndid],
    queryFn: () => subscriptionsApi.get(client.ndid),
    enabled: canSeeSubscription,
  });
  const name = client.hotelName ?? "Unnamed hotel";
  const router = useRouter();
  const searchParams = useSearchParams();
  // another client, on the same tab
  const openClient = (ndid: string) => {
    if (ndid === client.ndid) return;
    const tab = searchParams.get("tab");
    router.push(`/clients/${encodeURIComponent(ndid)}${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`);
  };
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 items-start gap-4">
        <span
          className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-brand-navy text-lg font-bold text-white shadow-sm"
          aria-hidden
        >
          {name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0])
            .join("")
            .toUpperCase()}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <HotelName client={client} />
            <ClientSwitcher currentNdid={client.ndid} onPick={(c) => openClient(c.ndid)} label="Switch to another client" />
            {subscription.data && (
              <StateBadge state={subscription.data.state} staffStop={subscription.data.subscription.staffStop} />
            )}
            {client.trash && <Badge variant="destructive">In the trash</Badge>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            {client.domain && (
              <a
                href={`https://${client.domain}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-brand-orange hover:underline"
              >
                {client.domain}
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            )}
            <CopyText value={client.ndid} label="ndid" />
          </div>
        </div>
      </div>
      {client.owner?.isActive && <OpenAccountButton ndid={client.ndid} hotelName={client.hotelName} />}
    </div>
  );
}

function Tile({
  icon: Icon,
  label,
  children,
  sub,
  tone,
  onClick,
}: {
  icon: typeof Building2;
  label: string;
  children: React.ReactNode;
  sub?: React.ReactNode;
  tone?: "good" | "warn" | "bad";
  onClick?: () => void;
}) {
  const Wrapper = onClick ? "button" : "div";
  return (
    <Wrapper
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "flex min-w-0 flex-col gap-1 rounded-xl border bg-card p-3.5 text-left shadow-xs",
        onClick && "transition-colors hover:border-brand-orange/40 hover:bg-brand-orange/3",
      )}
    >
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" aria-hidden />
        {label}
      </span>
      <span
        className={cn(
          "truncate text-lg font-semibold",
          tone === "good" && "text-emerald-700",
          tone === "warn" && "text-amber-700",
          tone === "bad" && "text-destructive",
        )}
      >
        {children}
      </span>
      {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
    </Wrapper>
  );
}

/** Five numbers that answer "is this client healthy?" at a glance; each opens its tab. */
export function ClientKpis({ client, onOpen }: { client: Client; onOpen: (tab: string) => void }) {
  const canSeeSubscription = useAuthStore((s) => s.user?.permissions.includes("subscriptions.view")) ?? false;
  const subscription = useQuery({
    queryKey: ["subscriptions", "one", client.ndid],
    queryFn: () => subscriptionsApi.get(client.ndid),
    enabled: canSeeSubscription,
  });
  const services = useQuery({
    queryKey: ["clients", "services", client.ndid],
    queryFn: () => clientsApi.getServices(client.ndid),
    enabled: canSeeSubscription,
  });
  const team = useQuery({ queryKey: ["clients", "hotel-team", client.ndid], queryFn: () => clientTeamApi.page(client.ndid) });

  const sub = subscription.data?.subscription;
  const left = sub ? daysLeft(sub.endDate) : null;
  const members = team.data?.members ?? [];
  const live = services.data ? [services.data.chatbot, services.data.leads].filter(Boolean).length : null;

  return (
    <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {canSeeSubscription && (
        <Tile icon={CreditCard} label="Plan" sub={sub ? `Since ${formatDay(sub.startDate)}` : undefined} onClick={() => onOpen("billing")}>
          {subscription.isPending ? <Skeleton className="h-6 w-20" /> : (sub?.plan?.name ?? "No plan")}
        </Tile>
      )}
      {canSeeSubscription && (
        <Tile
          icon={CalendarClock}
          label="Time left"
          tone={left === null ? undefined : sub?.staffStop ? "warn" : left <= 0 ? "bad" : left <= 7 ? "warn" : "good"}
          sub={sub ? `Ends ${formatDay(sub.endDate)}` : undefined}
          onClick={() => onOpen("billing")}
        >
          {subscription.isPending ? (
            <Skeleton className="h-6 w-16" />
          ) : left === null ? (
            "-"
          ) : sub?.staffStop ? (
            "On hold"
          ) : left <= 0 ? (
            "Ended"
          ) : (
            `${left} day${left === 1 ? "" : "s"}`
          )}
        </Tile>
      )}
      <Tile
        icon={Building2}
        label="Properties"
        sub={client.properties.map((p) => p.city).filter(Boolean).slice(0, 2).join(", ") || undefined}
        onClick={() => onOpen("profile")}
      >
        {client.properties.length}
      </Tile>
      <Tile
        icon={UsersRound}
        label="Dashboard team"
        tone={members.some((m) => !m.phone) ? "warn" : undefined}
        sub={team.data ? `${members.filter((m) => !m.phone).length} without a phone` : undefined}
        onClick={() => onOpen("team")}
      >
        {team.isPending ? <Skeleton className="h-6 w-10" /> : members.length}
      </Tile>
      {canSeeSubscription && (
        <Tile
          icon={Bot}
          label="Services running"
          tone={live === null ? undefined : live === 2 ? "good" : live === 0 ? "bad" : "warn"}
          sub={
            services.data
              ? `Chatbot ${services.data.chatbot ? "on" : "off"} · Leads ${services.data.leads ? "on" : "off"}`
              : undefined
          }
          onClick={() => onOpen("overview")}
        >
          {services.isPending ? <Skeleton className="h-6 w-10" /> : live === null ? "-" : `${live} of 2`}
        </Tile>
      )}
    </div>
  );
}

function Row({ icon: Icon, label, value }: { icon: typeof Mail; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="truncate text-sm">{value ?? <span className="text-muted-foreground">Not set</span>}</div>
      </div>
    </div>
  );
}

/**
 * A contact row staff can change in place: pencil → box → Save. Empty saves "not set".
 * `kind` checks and cleans the value the same way the alert lists do (emails lower-case,
 * numbers "+<country code><number>", a 10-digit number is taken as Indian).
 */
function EditableRow({
  icon,
  label,
  value,
  kind,
  hint,
  canEdit,
  onSave,
}: {
  icon: typeof Mail;
  label: string;
  value: string | null | undefined;
  kind: "email" | "phone";
  hint?: string;
  canEdit: boolean;
  onSave: (value: string) => Promise<unknown>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const cleaned = draft.trim() ? normalizeContact(kind, draft) : "";
  const save = useMutation({
    mutationFn: () => onSave(cleaned ?? ""),
    onSuccess: () => {
      toast.success(cleaned ? `${label} saved` : `${label} cleared`);
      setEditing(false);
    },
    onError: (error) => toast.error(error.message),
  });
  const Icon = icon;

  if (!editing) {
    return (
      <div className="group flex items-start gap-3 py-2.5">
        <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="truncate text-sm">{value || <span className="text-muted-foreground">Not set</span>}</div>
          {hint && <div className="text-[11px] text-muted-foreground">{hint}</div>}
        </div>
        {canEdit && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit ${label.toLowerCase()}`}
            title={`Edit ${label.toLowerCase()}`}
            onClick={() => {
              setDraft(value ?? "");
              setEditing(true);
            }}
          >
            <Pencil aria-hidden />
          </Button>
        )}
      </div>
    );
  }

  return (
    <form
      className="flex items-start gap-3 py-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        if (cleaned !== null) save.mutate();
      }}
    >
      <Icon className="mt-2.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0 flex-1 space-y-1.5">
        <label htmlFor={`edit-${label}`} className="text-xs text-muted-foreground">
          {label}
        </label>
        <Input
          id={`edit-${label}`}
          type={kind === "email" ? "email" : "tel"}
          value={draft}
          autoFocus
          placeholder={kind === "email" ? "name@hotel.com" : "+91 98765 43210"}
          aria-invalid={cleaned === null}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
        />
        {cleaned === null && (
          <p className="text-[11px] text-destructive">
            {kind === "email" ? "Enter a valid email" : "Enter the number with its country code, e.g. +91 98765 43210"}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={cleaned === null || save.isPending}>
            {save.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            Save
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}

/**
 * "Campaign emails from": the address guests see in From on the client's email campaigns, per
 * property, in gian's order (Amazon sender, own mailbox, Eazotel). An Amazon sender whose domain
 * is verified can switch to any address on that domain here; gian uses it within a minute.
 */
function CampaignSenderRows({ client, canEdit }: { client: Client; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const ndid = client.ndid;
  const senders = useQuery({
    queryKey: ["clients", "campaign-senders", ndid],
    queryFn: () => clientsApi.getCampaignSenders(ndid),
  });

  if (senders.isPending) {
    return (
      <div className="py-2.5">
        <Skeleton className="h-9 w-2/3" />
      </div>
    );
  }
  if (senders.isError) {
    return <Row icon={Send} label="Campaign emails from" value={<span className="text-muted-foreground">Could not load</span>} />;
  }

  const many = senders.data.length > 1;
  return (
    <>
      {senders.data.map((sender) => {
        const label = many && sender.name ? `Campaign emails from · ${sender.name}` : "Campaign emails from";
        const shown = sender.displayName ? `${sender.displayName} <${sender.fromEmail}>` : sender.fromEmail;
        if (sender.via === "ses" && sender.changeableDomain) {
          return (
            <EditableRow
              key={sender.hid}
              icon={Send}
              label={label}
              value={sender.fromEmail}
              kind="email"
              hint={`Through Amazon. Any @${sender.changeableDomain} address; also changeable in the hotel's compose window.`}
              canEdit={canEdit}
              onSave={async (fromEmail) => {
                const next = await clientsApi.changeCampaignSender(ndid, sender.hid, { fromEmail });
                queryClient.setQueryData(["clients", "campaign-senders", ndid], next);
                void queryClient.invalidateQueries({ queryKey: ["clients", "activity", ndid] });
              }}
            />
          );
        }
        const why =
          sender.via === "ses"
            ? "Through Amazon. Only this address is verified: the hotel verifies another one (or its domain) on its dashboard."
            : sender.via === "mailbox"
              ? "The hotel's own mailbox (its login). The hotel changes it on its dashboard."
              : `No own sender yet: guests see "${client.hotelName ?? "Hotel"} via Eazotel".`;
        return (
          <Row
            key={sender.hid}
            icon={Send}
            label={label}
            value={
              <>
                <span>{sender.via === "eazotel" ? "support@eazotel.com" : shown}</span>
                <span className="block whitespace-normal text-[11px] text-muted-foreground">{why}</span>
              </>
            }
          />
        );
      })}
    </>
  );
}

/** Who to contact and how: the account holder and the hotel's own email and phone, editable in place. */
export function AccountCard({ client }: { client: Client }) {
  const queryClient = useQueryClient();
  const canEdit = useCan("clients.edit");
  const ndid = client.ndid;

  const refresh = () => {
    for (const key of ["one", "team-phones", "hotel-team", "contacts", "notifications", "setup", "activity"])
      void queryClient.invalidateQueries({ queryKey: key === "setup" ? ["clients", "setup"] : ["clients", key, ndid] });
    void queryClient.invalidateQueries({ queryKey: ["activity"] });
  };
  const saveProfile = async (changes: ClientChanges) => {
    await clientsApi.update(ndid, changes);
    refresh();
  };
  // the account holder's phone lives on their login (Zucks_users), not on the hotel profile
  const saveOwnerPhone = async (phone: string) => {
    const team = await teamPhonesApi.team(ndid);
    const owner = team.members.find((m) => m.isOwner) ?? team.members.find((m) => m.email === client.owner?.email);
    if (!owner) throw new Error("This client has no account holder login to change.");
    await teamPhonesApi.setPhone(ndid, owner.id, phone, false);
    refresh();
  };

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Account</CardTitle>
      </CardHeader>
      <CardContent className="divide-y">
        <Row
          icon={UserRound}
          label="Account holder"
          value={
            client.owner ? (
              <>
                {client.owner.name ?? "-"} <span className="text-muted-foreground">· {client.owner.email}</span>
                {!client.owner.isActive && <Badge variant="outline" className="ml-2">Turned off</Badge>}
              </>
            ) : (
              "No account found"
            )
          }
        />
        <EditableRow
          icon={Phone}
          label="Account holder's phone"
          value={client.owner?.phone}
          kind="phone"
          hint="On their login: shown on the hotel dashboard's Team page."
          canEdit={canEdit && Boolean(client.owner)}
          onSave={saveOwnerPhone}
        />
        <EditableRow
          icon={Mail}
          label="Hotel email"
          value={client.hotelEmail}
          kind="email"
          hint="Always gets the email lead alerts that are on."
          canEdit={canEdit}
          onSave={(v) => saveProfile({ hotelEmail: v })}
        />
        <EditableRow
          icon={Phone}
          label="Hotel phone"
          value={client.hotelPhone}
          kind="phone"
          hint="Always gets the WhatsApp lead alerts that are on."
          canEdit={canEdit}
          onSave={(v) => saveProfile({ hotelPhone: v })}
        />
        <EditableRow
          icon={Inbox}
          label="Marketing email"
          value={client.marketingEmail}
          kind="email"
          canEdit={canEdit}
          onSave={(v) => saveProfile({ marketingEmail: v })}
        />
        <CampaignSenderRows client={client} canEdit={canEdit} />
        <Row
          icon={CalendarClock}
          label="Onboarded"
          value={client.onboardedAt ? formatDateTime(client.onboardedAt) : null}
        />
      </CardContent>
    </Card>
  );
}

export function PropertiesGrid({ client }: { client: Client }) {
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Properties <span className="text-sm font-normal text-muted-foreground">({client.properties.length})</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {client.properties.length === 0 ? (
          <p className="text-sm text-muted-foreground">This client has no properties.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {client.properties.map((p) => (
              <div key={p.hid} className="rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{p.name ?? "Unnamed property"}</p>
                  <span className="font-mono text-[11px] text-muted-foreground">{p.hid}</span>
                </div>
                <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3" aria-hidden />
                  {[p.city, p.state, p.country].filter(Boolean).join(", ") || "No address"}
                  {p.pinCode ? ` ${p.pinCode}` : ""}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
