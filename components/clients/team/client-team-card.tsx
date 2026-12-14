"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  CircleAlert,
  Clock3,
  MailCheck,
  MailWarning,
  MoreHorizontal,
  Pencil,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection, type Selection } from "@/components/bulk/bulk";
import { useConfirmAction } from "@/components/trade-directory/confirm-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  clientTeamApi,
  WELCOME_OUTCOME_TEXT,
  type ClientTeamPage,
  type HotelTeamMember,
  type SeatCount,
  type TeamSeats,
} from "@/lib/api/client-team-api";
import { rupees } from "@/lib/api/billing-api";
import { formatDateTime } from "@/lib/format";

import { BulkAddDialog } from "./bulk-add-dialog";
import { MemberDialog } from "./member-dialog";
import { initials, parseNexonDate } from "./team-helpers";

/**
 * The people who sign in to this hotel's dashboard (Zucks_users), with what each may open.
 * Staff with "Manage hotel teams" add one person or a whole table at once, edit, remove and
 * (re)send the "your account is ready" email. The owner and admins are only shown: they see
 * everything and are managed from the hotel's own dashboard.
 */
export function ClientTeamCard({ ndid }: { ndid: string }) {
  const canManage = useCan("clients.team");
  const queryClient = useQueryClient();
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<{ kind: "add" } | { kind: "bulk" } | { kind: "edit"; member: HotelTeamMember } | null>(null);

  const team = useQuery({
    queryKey: ["clients", "hotel-team", ndid],
    queryFn: () => clientTeamApi.page(ndid),
    // while a sign-in email is on its way, look again so the badge turns "Sent"
    refetchInterval: (query) =>
      query.state.data?.members.some((m) => m.welcomeEmail?.status === "queued" || m.welcomeEmail?.status === "sending")
        ? 4000
        : false,
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["clients", "hotel-team", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["clients", "team-phones", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["clients", "contacts", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["clients", "activity", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["activity"] });
  };

  const welcome = useMutation({
    mutationFn: ({ member, resend }: { member: HotelTeamMember; resend: boolean }) =>
      clientTeamApi.sendWelcome(ndid, member.id, resend),
    onSuccess: (outcome) => {
      if (outcome === "queued") toast.success(WELCOME_OUTCOME_TEXT.queued);
      else toast.message(WELCOME_OUTCOME_TEXT[outcome]);
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const remove = useMutation({
    mutationFn: (member: HotelTeamMember) => clientTeamApi.remove(ndid, member.id),
    onSuccess: (_r, member) => {
      toast.success(`Removed ${member.name ?? member.email}. They can no longer sign in.`);
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const picked = useSelection<HotelTeamMember>();

  const askRemove = async (member: HotelTeamMember) => {
    const ok = await confirm({
      title: `Remove ${member.name ?? member.email}?`,
      description: `${member.email} will no longer be able to sign in to the hotel dashboard. Their past work stays. To come back they need to be added again.`,
      confirmText: "Remove",
      destructive: true,
    });
    if (ok) remove.mutate(member);
  };

  const members = useMemo(() => {
    const all = team.data?.members ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((m) =>
      [m.name, m.email, m.phone, ...m.locations.map((l) => l.name)].some((v) => v?.toLowerCase().includes(q)),
    );
  }, [team.data, search]);

  const stats = useMemo(() => {
    const all = team.data?.members ?? [];
    return {
      total: all.length,
      admins: all.filter((m) => m.isAdmin).length,
      members: all.filter((m) => !m.isAdmin).length,
      noPhone: all.filter((m) => !m.phone).length,
    };
  }, [team.data]);

  return (
    <Card className="mb-4">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <UsersRound className="size-4.5 text-brand-orange" aria-hidden />
              Dashboard team
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Everyone who signs in to this hotel&apos;s dashboard at dashboard.eazotel.com, and what each can open.
            </p>
          </div>
          {canManage && team.data && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setDialog({ kind: "bulk" })}>
                <UsersRound aria-hidden />
                Add several
              </Button>
              <Button onClick={() => setDialog({ kind: "add" })}>
                <UserPlus aria-hidden />
                Add member
              </Button>
            </div>
          )}
        </div>
        {team.data && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="People" value={stats.total} />
            <Stat label="Owner and admins" value={stats.admins} />
            <Stat label="Team members" value={stats.members} />
            <Stat
              label="Without a phone"
              value={stats.noPhone}
              tone={stats.noPhone ? "warn" : undefined}
              hint="Can't get WhatsApp lead alerts"
            />
          </div>
        )}
        {team.data && <SeatsLine seats={team.data.seats} />}
      </CardHeader>

      <CardContent className="space-y-3">
        {!canManage && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            Adding and changing people needs the &quot;Manage hotel teams&quot; permission from a super admin.
          </p>
        )}
        {team.isPending && <Skeleton className="h-40 w-full" />}
        {team.error && <p className="text-sm text-destructive">{team.error.message}</p>}
        {team.data && (
          <>
            {stats.total > 5 && (
              <div className="relative max-w-sm">
                <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, email, phone or property"
                  className="pl-8"
                />
              </div>
            )}
            {canManage && (
              <BulkBar
                selection={picked}
                noun="person"
                name={(m) => (m.name ? `${m.name} (${m.email})` : m.email)}
                actions={[
                  {
                    id: "welcome",
                    label: "Send sign-in email",
                    icon: Send,
                    title: "Send the sign-in email",
                    explain:
                      "Each person gets an email with the dashboard link and how to sign in. People who already got one get it again.",
                    run: (m) => clientTeamApi.sendWelcome(ndid, m.id, m.welcomeEmail?.status === "sent"),
                    refresh: [["clients", "hotel-team", ndid], ["clients", "team-phones", ndid], ["clients", "activity", ndid]],
                  },
                  {
                    id: "remove",
                    label: "Remove from team",
                    icon: Trash2,
                    destructive: true,
                    title: "Remove from the hotel's team",
                    explain:
                      "They can no longer sign in to the hotel dashboard. Their past work stays. To come back they need to be added again.",
                    run: (m) => clientTeamApi.remove(ndid, m.id),
                    refresh: [["clients", "hotel-team", ndid], ["clients", "team-phones", ndid], ["clients", "activity", ndid]],
                  },
                ]}
              />
            )}
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    {canManage && (
                      <TableHead className="w-10">
                        <SelectAllCheckbox
                          selection={picked}
                          rows={members.filter((m) => !m.isAdmin).map((m) => ({ key: m.id, item: m }))}
                          label="Select the team members shown"
                        />
                      </TableHead>
                    )}
                    <TableHead>Person</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Properties and access</TableHead>
                    <TableHead>Sign-in email</TableHead>
                    <TableHead>Added</TableHead>
                    {canManage && <TableHead className="w-12" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {members.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={canManage ? 7 : 6} className="py-10 text-center text-sm text-muted-foreground">
                        {search ? "Nobody matches that search." : "No one signs in to this dashboard yet."}
                      </TableCell>
                    </TableRow>
                  )}
                  {members.map((member) => (
                    <MemberRow
                      key={member.id}
                      member={member}
                      team={team.data}
                      canManage={canManage}
                      picked={picked}
                      onEdit={() => setDialog({ kind: "edit", member })}
                      onRemove={() => void askRemove(member)}
                      onWelcome={(resend) => welcome.mutate({ member, resend })}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </CardContent>

      {team.data && dialog?.kind === "add" && <MemberDialog ndid={ndid} team={team.data} member={null} onClose={() => setDialog(null)} />}
      {team.data && dialog?.kind === "edit" && (
        <MemberDialog ndid={ndid} team={team.data} member={dialog.member} onClose={() => setDialog(null)} />
      )}
      {team.data && dialog?.kind === "bulk" && <BulkAddDialog ndid={ndid} team={team.data} onClose={() => setDialog(null)} />}
      {confirmDialog}
    </Card>
  );
}

const seatText = ({ allowed, used }: SeatCount, noun: string) =>
  allowed < 0 ? `${used} ${noun} (unlimited)` : `${used} of ${allowed} ${noun}`;

/** What the plan pays for next to who is on the team. Staff can go over it; the hotel can't. */
function SeatsLine({ seats }: { seats: TeamSeats }) {
  if (!seats.enforced) {
    return (
      <p className="text-xs text-muted-foreground">
        No plan bought on the plans page (trial, older plan or ended), so the hotel can add users freely.
      </p>
    );
  }
  const over = (s: SeatCount) => s.allowed >= 0 && s.used > s.allowed;
  const anyOver = over(seats.full) || over(seats.frontDesk);
  return (
    <p className={cn("rounded-lg px-3 py-2 text-xs", anyOver ? "bg-amber-50 text-amber-800" : "bg-muted/60 text-muted-foreground")}>
      <span className="font-medium">{seats.planName ?? "Plan"}</span> pays for {seatText(seats.full, "full users")} ·{" "}
      {seatText(seats.frontDesk, "front-desk users")}. One more costs {rupees(seats.extraUserPrice)} (full)
      {seats.frontDeskUserPrice > 0 ? ` or ${rupees(seats.frontDeskUserPrice)} (front desk)` : ""} a month on the hotel&apos;s plans page.
      {anyOver && " The team is over the plan: the hotel can't add more until it buys users. You still can."}
    </p>
  );
}

function Stat({ label, value, tone, hint }: { label: string; value: number; tone?: "warn"; hint?: string }) {
  return (
    <div
      className={cn("rounded-lg border bg-background px-3 py-2", tone === "warn" && "border-amber-200 bg-amber-50/60")}
      title={hint}
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={cn("text-lg font-semibold tabular-nums", tone === "warn" && "text-amber-700")}>{value}</div>
    </div>
  );
}

function MemberRow({
  member,
  team,
  canManage,
  picked,
  onEdit,
  onRemove,
  onWelcome,
}: {
  member: HotelTeamMember;
  team: ClientTeamPage;
  canManage: boolean;
  picked: Selection<HotelTeamMember>;
  onEdit: () => void;
  onRemove: () => void;
  onWelcome: (resend: boolean) => void;
}) {
  const label = new Map(team.areas.map((a) => [a.id, a.label]));
  const added = parseNexonDate(member.createdAt);
  const sent = member.welcomeEmail?.status === "sent";
  return (
    <TableRow className={cn(!member.isActive && "opacity-60")} data-state={picked.has(member.id) ? "selected" : undefined}>
      {canManage && (
        <TableCell>
          <RowCheckbox
            selection={picked}
            rowKey={member.id}
            item={member}
            label={member.name ?? member.email}
            disabled={member.isAdmin}
          />
        </TableCell>
      )}
      <TableCell>
        <div className="flex items-center gap-3">
          <span
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold",
              member.isOwner ? "bg-brand-navy text-white" : member.isAdmin ? "bg-brand-navy/10 text-brand-navy" : "bg-brand-orange/10 text-brand-orange",
            )}
            aria-hidden
          >
            {initials(member.name, member.email)}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-medium">
              <span className="truncate">{member.name ?? member.email}</span>
              {member.isOwner ? (
                <Badge>Owner</Badge>
              ) : member.isAdmin ? (
                <Badge variant="secondary">Admin</Badge>
              ) : member.kind === "front_desk" ? (
                <Badge variant="outline">Front desk</Badge>
              ) : null}
              {!member.isActive && <Badge variant="outline">Turned off</Badge>}
            </div>
            <div className="truncate text-xs text-muted-foreground">{member.email}</div>
          </div>
        </div>
      </TableCell>
      <TableCell className="font-mono text-xs">
        {member.phone ?? (
          <span className="inline-flex items-center gap-1 font-sans text-amber-700">
            <CircleAlert className="size-3.5" aria-hidden />
            None
          </span>
        )}
      </TableCell>
      <TableCell className="min-w-72 whitespace-normal">
        {member.isAdmin ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck className="size-3.5" aria-hidden />
            Every property, everything
          </span>
        ) : member.locations.length === 0 ? (
          <span className="text-xs text-amber-700">No property: sees nothing</span>
        ) : (
          <div className="space-y-2">
            {member.locations.map((l) => (
              <AccessChips key={l.hid} name={l.name ?? `Property ${l.hid}`} areas={l.areas.map((a) => label.get(a) ?? a)} />
            ))}
          </div>
        )}
      </TableCell>
      <TableCell className="w-40 min-w-40">
        {member.isAdmin ? (
          <span className="text-xs text-muted-foreground">-</span>
        ) : (
          <WelcomeBadge member={member} />
        )}
      </TableCell>
      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
        {added ? formatDateTime(added.toISOString()) : "-"}
      </TableCell>
      {canManage && (
        <TableCell>
          {!member.isAdmin && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${member.email}`} />}>
                <MoreHorizontal aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={onEdit}>
                  <Pencil aria-hidden />
                  Edit access and details
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => onWelcome(sent)}>
                  <Send aria-hidden />
                  {sent ? "Resend sign-in email" : "Send sign-in email"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={onRemove}>
                  <Trash2 aria-hidden />
                  Remove from team
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </TableCell>
      )}
    </TableRow>
  );
}

function WelcomeBadge({ member }: { member: HotelTeamMember }) {
  const state = member.welcomeEmail;
  if (!state) return <span className="text-xs text-muted-foreground">Not sent</span>;
  if (state.status === "sent")
    return (
      <span className="inline-flex flex-col text-xs" title={state.requestedBy ? `Asked by ${state.requestedBy}` : undefined}>
        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
          <MailCheck className="size-3.5" aria-hidden />
          Sent{state.sends > 1 ? ` ${state.sends} times` : ""}
        </span>
        {state.sentAt && <span className="text-muted-foreground">{formatDateTime(state.sentAt)}</span>}
      </span>
    );
  if (state.status === "failed")
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive" title={state.error ?? undefined}>
        <MailWarning className="size-3.5" aria-hidden />
        Failed: try again
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Clock3 className="size-3.5 animate-pulse" aria-hidden />
      On its way
    </span>
  );
}

/** One property's areas as chips: the first few, then "+N more" (click to see all). Wraps, never overlaps. */
function AccessChips({ name, areas }: { name: string; areas: string[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? areas : areas.slice(0, 4);
  return (
    <div className="text-xs">
      <div className="mb-1 font-medium">{name}</div>
      {areas.length === 0 ? (
        <span className="text-muted-foreground">Nothing ticked</span>
      ) : (
        <div className="flex flex-wrap gap-1">
          {shown.map((a) => (
            <span key={a} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-foreground/80">
              {a}
            </span>
          ))}
          {areas.length > 4 && (
            <button
              type="button"
              onClick={() => setAll((v) => !v)}
              className="rounded-md px-1.5 py-0.5 text-[11px] font-medium text-brand-orange hover:bg-brand-orange/10"
            >
              {all ? "Show less" : `+${areas.length - 4} more`}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
