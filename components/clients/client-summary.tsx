"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Bot, Building2, CalendarClock, Check, Copy, CreditCard, ExternalLink, Inbox, Mail, MapPin, Phone, UserRound, UsersRound } from "lucide-react";
import { useState } from "react";

import { StateBadge } from "@/components/subscriptions/state-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { clientTeamApi } from "@/lib/api/client-team-api";
import { clientsApi, type Client } from "@/lib/api/clients-api";
import { daysLeft, formatDay, subscriptionsApi } from "@/lib/api/subscriptions-api";
import { formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/stores/auth-store";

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

/** The top of a client's page: who they are, and the buttons used most. */
export function ClientHeader({ client }: { client: Client }) {
  const canSeeSubscription = useAuthStore((s) => s.user?.permissions.includes("subscriptions.view")) ?? false;
  const subscription = useQuery({
    queryKey: ["subscriptions", "one", client.ndid],
    queryFn: () => subscriptionsApi.get(client.ndid),
    enabled: canSeeSubscription,
  });
  const name = client.hotelName ?? "Unnamed hotel";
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
            <h1 className="truncate text-2xl font-bold tracking-tight text-brand-navy">{name}</h1>
            {subscription.data && (
              <StateBadge state={subscription.data.state} staffStop={subscription.data.subscription.staffStop} />
            )}
            <Badge variant={client.isVerified ? "secondary" : "outline"}>{client.isVerified ? "Verified" : "Not verified"}</Badge>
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

/** Who to contact and how: the account holder and the hotel's own email and phone. */
export function AccountCard({ client }: { client: Client }) {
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
        <Row icon={Phone} label="Account holder's phone" value={client.owner?.phone} />
        <Row icon={Mail} label="Hotel email" value={client.hotelEmail} />
        <Row icon={Phone} label="Hotel phone" value={client.hotelPhone} />
        <Row icon={Inbox} label="Marketing email" value={client.marketingEmail} />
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
