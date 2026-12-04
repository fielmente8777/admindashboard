"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Check, EyeOff, GitMerge, History, Loader2, Mail, MailX, MapPin, Pencil, Phone, RotateCcw, Trash2, User } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { tradeDirectoryApi, type Partner, type RelatedPartner } from "@/lib/api/trade-directory-api";
import { TradeExporter } from "@/lib/trade-export";

import { useCategories } from "./use-categories";
import { useConfirmAction } from "./confirm-action";
import { SplitContact } from "./split-contact";

const REASON_TEXT: Record<string, string> = {
  shared_contact:
    "Its phone or email is also saved under another agency name. Compare them below: they may be the same agency (merge), two real agencies sharing an office number (looks right), or a typo (edit).",
  email_looks_wrong: "An email address looks mistyped (like .comer or .con). Edit it, or confirm it looks right.",
  phone_looks_wrong: "A phone number looks wrong. Edit it, or confirm it looks right.",
  client_edited:
    "A client changed this contact (see Changes below: who, when, before and after). The change is already live; approve it with Looks right, or edit it back.",
};

const FIELD_TEXT: Record<string, string> = {
  company: "Agency",
  person: "Person",
  designation: "Designation",
  phones: "Phones",
  emails: "Emails",
  city: "City",
  state: "State",
  segment: "Category",
  niche: "Type",
  grade: "Grade",
  address: "Address",
  website: "Website",
  instagram: "Instagram",
  leadSource: "Lead source",
  notes: "Notes",
  ref: "Ref",
};

const show = (v: unknown) => (Array.isArray(v) ? v.join(", ") || "—" : v === null || v === undefined || v === "" ? "—" : String(v));
const at = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Who changed the contact (newest first, before → after), and which clients hid or deleted it for themselves. */
function ChangesCard({ partner, onRestore, restoring }: { partner: Partner; onRestore: () => void; restoring: boolean }) {
  const edits = [...(partner.edits ?? [])].reverse();
  const hidden = partner.hiddenBy ?? [];
  if (!edits.length && !hidden.length) return null;
  return (
    <div className="space-y-3 rounded-xl border p-4">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
        <History className="size-3.5" aria-hidden /> Changes
      </h4>
      {hidden.length > 0 && (
        <div className="space-y-1.5 rounded-lg bg-rose-50 p-3 text-sm dark:bg-rose-500/10">
          <p className="font-medium">Hidden from {hidden.length === 1 ? "1 client" : `${hidden.length} clients`} (the row is kept; other clients still see it)</p>
          <ul className="space-y-0.5 text-xs">
            {hidden.map((h) => (
              <li key={`${h.ndid}-${h.at}`}>
                <b>{h.action === "delete" ? "Deleted" : "Hidden"}</b> by {TradeExporter.who(h)} · {at(h.at)}
              </li>
            ))}
          </ul>
          <Button size="sm" variant="outline" onClick={onRestore} disabled={restoring}>
            {restoring ? <Loader2 className="animate-spin" /> : <RotateCcw />} Restore for these clients
          </Button>
        </div>
      )}
      {edits.map((e, i) => (
        <div key={`${e.by.at}-${i}`} className="space-y-1 border-t pt-2 first:border-0 first:pt-0">
          <p className="text-xs">
            <b className={e.by.kind === "client" ? "text-blue-700 dark:text-blue-300" : ""}>{TradeExporter.who(e.by)}</b>
            {e.by.kind === "client" && e.by.email ? <span className="text-muted-foreground"> ({e.by.email})</span> : null}
            <span className="text-muted-foreground"> · {at(e.by.at)}</span>
          </p>
          <ul className="space-y-0.5 text-xs">
            {Object.entries(e.changes).map(([field, { from, to }]) => (
              <li key={field} className="break-words">
                <span className="text-muted-foreground">{FIELD_TEXT[field] ?? field}:</span> <s className="text-muted-foreground">{show(from)}</s> →{" "}
                <span className="font-medium">{show(to)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

const FOUND_BY: Record<string, string> = {
  bounce: "Bounced in a hotel's campaign",
  import: "Failed the address check on import",
  send_check: "Failed the check before sending",
  directory_check: "Failed the background address check",
  manual: "Removed",
};

/** Emails taken off automatically because they can't receive email (newest first). */
function RemovedEmailsCard({ partner }: { partner: Partner }) {
  const removed = [...(partner.removedEmails ?? [])].reverse();
  if (!removed.length) return null;
  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
      <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase text-amber-900 dark:text-amber-200">
        <MailX className="size-3.5" aria-hidden /> Emails removed ({removed.length})
      </h4>
      <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
        Taken off automatically because they can&apos;t receive email. Every hotel now sees this contact without them.
      </p>
      <ul className="space-y-1.5">
        {removed.map((r, i) => (
          <li key={`${r.email}-${i}`} className="text-xs">
            <span className="font-medium line-through decoration-amber-700/60">{r.email}</span>
            <span className="text-muted-foreground"> · {FOUND_BY[r.kind] ?? r.kind} · {at(r.at)}</span>
            {r.ndid && <span className="text-muted-foreground"> · hotel {r.ndid.slice(0, 8)}…</span>}
            {r.why && <div className="mt-0.5 break-words text-muted-foreground">{r.why}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const digits = (s: string) => s.replace(/\D/g, "").slice(-10);
const nameOf = (p: Partner) => p.company ?? p.person ?? "Unnamed";

/** A phone / email list with the shared ones highlighted. */
function Values({ icon: Icon, values, shared }: { icon: typeof Phone; values: string[]; shared: (v: string) => boolean }) {
  if (!values.length) return <p className="text-xs text-muted-foreground">—</p>;
  return (
    <ul className="space-y-1">
      {values.map((v) => (
        <li
          key={v}
          className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 text-sm tabular-nums ${shared(v) ? "bg-amber-100 font-medium text-amber-900 dark:bg-amber-500/20 dark:text-amber-200" : ""}`}
        >
          <Icon className="size-3.5 shrink-0 opacity-60" aria-hidden />
          <span className="truncate">{v}</span>
          {shared(v) && <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wide">same</span>}
        </li>
      ))}
    </ul>
  );
}

/** One contact, its details laid out the same way on both sides so they line up. */
function ContactCard({
  partner,
  sharedPhone,
  sharedEmail,
  highlightName,
  tone,
  children,
}: {
  partner: Partner;
  sharedPhone: (v: string) => boolean;
  sharedEmail: (v: string) => boolean;
  highlightName?: boolean;
  tone: "current" | "match";
  children?: React.ReactNode;
}) {
  const { label: segmentLabel } = useCategories();
  return (
    <div className={`space-y-3 rounded-xl border p-4 ${tone === "current" ? "border-primary/40 bg-primary/[0.03]" : ""}`}>
      <div>
        <p className={`font-semibold ${highlightName ? "rounded bg-amber-100 px-1 dark:bg-amber-500/20" : ""}`}>{nameOf(partner)}</p>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <User className="size-3" aria-hidden />
          {[partner.company ? partner.person : null, partner.designation].filter(Boolean).join(" · ") || "No person"}
        </p>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <MapPin className="size-3" aria-hidden />
          {[partner.city, partner.state].filter(Boolean).join(", ") || "No city"} · {segmentLabel(partner.segment)}
          {partner.ref ? ` · ${partner.ref}` : ""}
        </p>
        <div className="mt-1 flex flex-wrap gap-1">
          {partner.status === "review" && (
            <Badge variant="outline" className="border-amber-300 text-amber-700">
              To review
            </Badge>
          )}
          {partner.status === "hidden" && <Badge variant="outline">Hidden</Badge>}
          <Badge variant="outline">
            {partner.createdBy.kind === "admin" ? `Staff · ${partner.createdBy.name ?? partner.createdBy.email ?? ""}` : `Client ${partner.createdBy.ndid ?? ""}`}
          </Badge>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <p className="mb-1 text-[11px] font-medium uppercase text-muted-foreground">Phones</p>
          <Values icon={Phone} values={partner.phones} shared={sharedPhone} />
        </div>
        <div>
          <p className="mb-1 text-[11px] font-medium uppercase text-muted-foreground">Emails</p>
          <Values icon={Mail} values={partner.emails} shared={sharedEmail} />
        </div>
      </div>
      {(partner.address || partner.notes) && (
        <p className="line-clamp-3 text-xs text-muted-foreground">{[partner.address, partner.notes].filter(Boolean).join(" · ")}</p>
      )}
      {children && <div className="flex flex-wrap gap-2 border-t pt-3">{children}</div>}
    </div>
  );
}

/**
 * Review a contact marked "to review": it on the left, the contacts it shares a phone, email or
 * agency name with on the right, shared values highlighted. Staff confirm it, edit it, hide or
 * delete it, or merge one into the other (gaps filled, phones and emails added, nothing
 * overwritten; the merged-in one is deleted).
 */
export function ReviewSheet({
  partnerId,
  onClose,
  onEdit,
  onDelete,
}: {
  partnerId: string | null;
  onClose: () => void;
  onEdit: (p: Partner) => void;
  onDelete: (p: Partner) => void;
}) {
  const queryClient = useQueryClient();
  // another contact can be opened from the matches: the panel follows it
  const [openId, setOpenId] = useState<string | null>(null);
  const id = openId ?? partnerId;
  const [merging, setMerging] = useState<{ from: Partner; into: Partner } | null>(null);

  const data = useQuery({
    queryKey: ["trade-directory", "related", id],
    queryFn: () => tradeDirectoryApi.related(id!),
    enabled: Boolean(id),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["trade-directory"] });
  const { confirm, dialog: confirmDialog } = useConfirmAction();

  /** asks first: approve / looks right, or hide from clients */
  const askStatus = async (p: Partner, value: "active" | "hidden") => {
    const ok = await confirm(
      value === "hidden"
        ? {
            title: `Hide ${nameOf(p)} from clients?`,
            description: "Clients stop seeing it and it leaves their campaigns. Nothing is deleted; you can show it again.",
            confirmText: "Hide",
            destructive: true,
          }
        : {
            title: `${p.status === "review" ? "Approve" : "Mark as right:"} ${nameOf(p)}?`,
            description: "The review flag is removed and clients see it as a normal contact.",
            confirmText: p.status === "review" ? "Approve" : "Looks right",
          },
    );
    if (ok) status.mutate({ p, value });
  };

  const askRestore = async (p: Partner) => {
    const hotels = p.hiddenBy?.length ?? 0;
    const ok = await confirm({
      title: `Restore ${nameOf(p)} for ${hotels === 1 ? "this hotel" : `${hotels} hotels`}?`,
      description: "The hotels that hid or deleted it from their own list see it again. They are not told.",
      confirmText: "Restore",
    });
    if (ok) restore.mutate(p);
  };
  const status = useMutation({
    mutationFn: ({ p, value }: { p: Partner; value: "active" | "hidden" }) => tradeDirectoryApi.setStatus(p.id, value),
    onSuccess: (_, { value }) => {
      toast.success(value === "active" ? "Marked as looking right" : "Hidden from clients");
      refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const merge = useMutation({
    mutationFn: ({ from, into }: { from: Partner; into: Partner }) => tradeDirectoryApi.merge(from.id, into.id),
    onSuccess: (kept, { from }) => {
      toast.success(`Merged ${nameOf(from)} into ${nameOf(kept)}`);
      setMerging(null);
      // the merged-in contact is gone: show the one that was kept
      setOpenId(kept.id);
      refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const restore = useMutation({
    mutationFn: (p: Partner) => tradeDirectoryApi.bulk("restore", { ids: [p.id] }, "all"),
    onSuccess: () => {
      toast.success("Clients see it again");
      refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const close = () => {
    setOpenId(null);
    onClose();
  };

  const current = data.data?.partner;
  const related = data.data?.related ?? [];
  const sharedPhones = new Set(related.flatMap((r) => r.sharedPhones.map(digits)));
  const sharedEmails = new Set(related.flatMap((r) => r.sharedEmails));

  return (
    <>
      <Sheet open={Boolean(partnerId)} onOpenChange={(o) => !o && close()}>
        <SheetContent side="right" className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-5xl">
          <SheetHeader>
            <SheetTitle>Check this contact</SheetTitle>
            <SheetDescription>
              {current?.reviewReasons.length
                ? current.reviewReasons.map((r) => REASON_TEXT[r] ?? r).join(" ")
                : "The contacts it shares a phone, email or agency name with."}
            </SheetDescription>
          </SheetHeader>

          {data.isLoading || !current ? (
            <div className="flex items-center gap-2 px-4 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading…
            </div>
          ) : (
            <div className="grid gap-4 px-4 pb-6 lg:grid-cols-2">
              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase text-muted-foreground">This contact</h3>
                <ContactCard
                  partner={current}
                  tone="current"
                  sharedPhone={(v) => sharedPhones.has(digits(v))}
                  sharedEmail={(v) => sharedEmails.has(v)}
                >
                  <Button size="sm" onClick={() => askStatus(current, "active")} disabled={status.isPending}>
                    <Check /> {current.status === "review" ? "Approve (looks right)" : "Looks right"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => onEdit(current)}>
                    <Pencil /> Edit
                  </Button>
                  {current.status !== "hidden" && (
                    <Button size="sm" variant="outline" onClick={() => askStatus(current, "hidden")} disabled={status.isPending}>
                      <EyeOff /> Hide
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => onDelete(current)}>
                    <Trash2 /> Delete
                  </Button>
                </ContactCard>
                {/* keyed by contact: opening a match starts a fresh form */}
                <SplitContact key={current.id} current={current} matches={related.map((r) => r.partner)} />
                <RemovedEmailsCard partner={current} />
                <ChangesCard partner={current} onRestore={() => askRestore(current)} restoring={restore.isPending} />
              </section>

              <section className="space-y-2">
                <h3 className="text-xs font-semibold uppercase text-muted-foreground">
                  Matches {related.length ? `(${related.length})` : ""}
                </h3>
                {!related.length && (
                  <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">
                    No other contact shares its phone, email or name any more. If it looks fine, press Looks right.
                  </p>
                )}
                {related.map((r: RelatedPartner) => (
                  <ContactCard
                    key={r.partner.id}
                    partner={r.partner}
                    tone="match"
                    highlightName={r.sameName}
                    sharedPhone={(v) => r.sharedPhones.includes(v)}
                    sharedEmail={(v) => r.sharedEmails.includes(v)}
                  >
                    <div className="w-full text-xs text-muted-foreground">
                      Shares{" "}
                      {[
                        r.sharedPhones.length && `${r.sharedPhones.length} phone${r.sharedPhones.length > 1 ? "s" : ""}`,
                        r.sharedEmails.length && `${r.sharedEmails.length} email${r.sharedEmails.length > 1 ? "s" : ""}`,
                        r.sameName && "the agency name",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setMerging({ from: current, into: r.partner })}>
                      <GitMerge /> Merge this contact into it
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setMerging({ from: r.partner, into: current })}>
                      <GitMerge className="rotate-180" /> Merge it into this contact
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setOpenId(r.partner.id)}>
                      <ArrowLeftRight /> Open
                    </Button>
                  </ContactCard>
                ))}
              </section>
            </div>
          )}
        </SheetContent>
      </Sheet>

      {confirmDialog}
      <Dialog open={Boolean(merging)} onOpenChange={(o) => !o && setMerging(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Merge these contacts?</DialogTitle>
            <DialogDescription>
              {merging && (
                <>
                  <b>{nameOf(merging.into)}</b> is kept. It gets <b>{nameOf(merging.from)}</b>&apos;s phones and emails (up to 6
                  each) and any detail it is missing; nothing it already has is changed. Then {nameOf(merging.from)} is deleted.
                  This can&apos;t be undone.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMerging(null)}>
              Cancel
            </Button>
            <Button onClick={() => merging && merge.mutate(merging)} disabled={merge.isPending}>
              {merge.isPending && <Loader2 className="animate-spin" />}
              Merge
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
