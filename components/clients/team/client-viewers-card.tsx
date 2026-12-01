"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Eye, KeyRound, LoaderCircle, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { useConfirmAction } from "@/components/trade-directory/confirm-action";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  clientViewersApi,
  describeAccess,
  type ClientViewer,
  type ClientViewersPage,
  type ClientViewerWithPassword,
  type ViewerAccess,
} from "@/lib/api/client-viewers-api";
import { formatDateTime } from "@/lib/format";

const SIGN_IN_URL = "https://dashboard.eazotel.com";
const MIN_PASSWORD = 8;
const ALL: ViewerAccess = { hids: null, areas: null };

type PasswordChoice = { mode: "auto" | "typed"; password: string };
const passwordReady = (c: PasswordChoice) => c.mode === "auto" || c.password.length >= MIN_PASSWORD;
const typed = (c: PasswordChoice) => (c.mode === "typed" ? c.password : undefined);
const accessComplete = (a: ViewerAccess) => (!a.hids || a.hids.length > 0) && (!a.areas || a.areas.length > 0);

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      onClick={() =>
        navigator.clipboard?.writeText(text).then(
          () => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          },
          () => undefined,
        )
      }
    >
      {copied ? <Check className="text-emerald-600" /> : <Copy />}
    </Button>
  );
}

/** "Make one for me" or a typed password (8+ characters). */
function PasswordPicker({ value, onChange }: { value: PasswordChoice; onChange: (v: PasswordChoice) => void }) {
  return (
    <Field>
      <FieldLabel>Password</FieldLabel>
      <div className="inline-flex rounded-lg border p-0.5">
        {(
          [
            ["auto", "Make one for me"],
            ["typed", "I'll type one"],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            onClick={() => onChange({ ...value, mode })}
            className={`rounded-md px-3 py-1 text-sm ${value.mode === mode ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {value.mode === "typed" ? (
        <>
          <Input
            type="text"
            autoComplete="new-password"
            spellCheck={false}
            maxLength={100}
            value={value.password}
            onChange={(e) => onChange({ ...value, password: e.target.value })}
          />
          <FieldDescription className={value.password && value.password.length < MIN_PASSWORD ? "text-destructive" : undefined}>
            At least {MIN_PASSWORD} characters. Share it with them yourself.
          </FieldDescription>
        </>
      ) : (
        <FieldDescription>A strong password is made and shown once, to copy.</FieldDescription>
      )}
    </Field>
  );
}

/** Properties and areas, each with "All" (which also covers ones added later). */
function AccessPicker({ value, onChange, page }: { value: ViewerAccess; onChange: (v: ViewerAccess) => void; page: ClientViewersPage }) {
  const group = (
    title: string,
    allLabel: string,
    items: { id: string; label: string }[],
    chosen: string[] | null,
    set: (next: string[] | null) => void,
  ) => {
    const toggle = (id: string, on: boolean) => {
      const current = chosen ?? items.map((i) => i.id);
      const next = on ? [...new Set([...current, id])] : current.filter((x) => x !== id);
      set(next.length === items.length ? null : next);
    };
    return (
      <fieldset className="rounded-lg border p-3">
        <legend className="px-1 text-xs font-semibold text-muted-foreground uppercase">{title}</legend>
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox checked={chosen === null} onCheckedChange={(on) => set(on ? null : [])} />
          {allLabel}
        </label>
        <div className="mt-2 grid gap-1.5 border-t pt-2 sm:grid-cols-2">
          {items.map((item) => (
            <label key={item.id} className="flex items-center gap-2 text-sm">
              <Checkbox checked={chosen === null || chosen.includes(item.id)} onCheckedChange={(on) => toggle(item.id, Boolean(on))} />
              {item.label}
            </label>
          ))}
        </div>
      </fieldset>
    );
  };
  return (
    <div className="space-y-3">
      {group(
        "Properties",
        "All properties (also ones added later)",
        page.properties.map((p) => ({ id: p.hid, label: p.name ?? p.hid })),
        value.hids,
        (hids) => onChange({ ...value, hids }),
      )}
      {group("What they can see", "Everything (never Team management)", page.areas, value.areas, (areas) => onChange({ ...value, areas }))}
      {!accessComplete(value) && <p className="text-xs text-destructive">Pick at least one property and one area.</p>}
    </div>
  );
}

/** The details to share. The password only when the server made it. */
function CredentialsDialog({ result, onClose }: { result: ClientViewerWithPassword | null; onClose: () => void }) {
  if (!result) return null;
  const { viewer, password } = result;
  const rows: [string, string][] = [["Login ID", viewer.loginId], ...(password ? ([["Password", password]] as [string, string][]) : [])];
  const all = `View-only access to the Eazotel dashboard\nSign in: ${SIGN_IN_URL}\nLogin ID: ${viewer.loginId}${password ? `\nPassword: ${password}` : ""}`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share these sign-in details</DialogTitle>
          <DialogDescription>
            {password ? "The password is shown only now. Copy it before closing; you can always change it." : "Share the Login ID with the password you typed."}
          </DialogDescription>
        </DialogHeader>
        <dl className="space-y-2">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-center gap-2 rounded-md bg-muted/60 px-3 py-2">
              <div className="min-w-0 flex-1">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="truncate font-mono text-sm font-semibold">{value}</dd>
              </div>
              <CopyButton text={value} label={`Copy ${label.toLowerCase()}`} />
            </div>
          ))}
        </dl>
        <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs text-muted-foreground">
          <span>They sign in at {SIGN_IN_URL}, typing the Login ID in the email box.</span>
          <CopyButton text={all} label="Copy all details" />
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CreateDialog({
  ndid,
  page,
  onClose,
  onCreated,
}: {
  ndid: string;
  page: ClientViewersPage;
  onClose: () => void;
  onCreated: (r: ClientViewerWithPassword) => void;
}) {
  const [name, setName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState<PasswordChoice>({ mode: "auto", password: "" });
  const [limit, setLimit] = useState(false);
  const [access, setAccess] = useState<ViewerAccess>(ALL);
  const create = useMutation({
    mutationFn: () =>
      clientViewersApi.create(ndid, {
        name: name.trim(),
        ...(loginId.trim() ? { loginId: loginId.trim() } : {}),
        ...(typed(password) ? { password: typed(password) } : {}),
        ...(limit ? { access } : {}),
      }),
    onSuccess: (result) => {
      onClose();
      onCreated(result);
    },
    onError: (error) => toast.error(error.message),
  });
  const suggest = async () => {
    if (name.trim().length < 2 || loginId) return;
    try {
      setLoginId(await clientViewersApi.suggest(ndid, name.trim()));
    } catch {
      // the server picks one when the box is left empty
    }
  };
  const ready = name.trim().length >= 2 && passwordReady(password) && (!limit || accessComplete(access));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) create.mutate();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Make a view-only login</DialogTitle>
            <DialogDescription>
              For someone outside the hotel, such as their agency. They can look and export leads with the owner&apos;s code,
              change nothing, and get no notifications.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel>Who will use it</FieldLabel>
              <Input value={name} maxLength={60} autoFocus placeholder="Spectra" onChange={(e) => setName(e.target.value)} onBlur={suggest} />
            </Field>
            <Field>
              <FieldLabel>Login ID</FieldLabel>
              <Input
                value={loginId}
                maxLength={40}
                placeholder="spectra.northwellness"
                onChange={(e) => setLoginId(e.target.value.toLowerCase().replace(/\s+/g, ""))}
              />
              <FieldDescription>Two words joined by a dot. Left empty, one is made.</FieldDescription>
            </Field>
          </div>
          <PasswordPicker value={password} onChange={setPassword} />
          <div className="space-y-3 rounded-lg bg-muted/40 p-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox checked={limit} onCheckedChange={(on) => setLimit(Boolean(on))} />
              Limit what they can see
            </label>
            {limit ? (
              <AccessPicker value={access} onChange={setAccess} page={page} />
            ) : (
              <p className="text-xs text-muted-foreground">Off: every property and area (except Team management).</p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready || create.isPending}>
              {create.isPending && <LoaderCircle className="animate-spin" />}
              Make login
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AccessDialog({ ndid, viewer, page, onClose, onSaved }: { ndid: string; viewer: ClientViewer; page: ClientViewersPage; onClose: () => void; onSaved: () => void }) {
  const [access, setAccess] = useState<ViewerAccess>(viewer.access);
  const save = useMutation({
    mutationFn: () => clientViewersApi.update(ndid, viewer.id, { access }),
    onSuccess: () => {
      toast.success(`Saved. ${viewer.loginId} sees only this from now on.`);
      onSaved();
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>What {viewer.name} can see</DialogTitle>
          <DialogDescription>{viewer.loginId} is signed out when you save, and sees only this at the next sign-in.</DialogDescription>
        </DialogHeader>
        <AccessPicker value={access} onChange={setAccess} page={page} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!accessComplete(access) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <LoaderCircle className="animate-spin" />}
            Save access
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({
  ndid,
  viewer,
  onClose,
  onDone,
}: {
  ndid: string;
  viewer: ClientViewer;
  onClose: () => void;
  onDone: (r: ClientViewerWithPassword) => void;
}) {
  const [choice, setChoice] = useState<PasswordChoice>({ mode: "auto", password: "" });
  const save = useMutation({
    mutationFn: () => clientViewersApi.resetPassword(ndid, viewer.id, typed(choice)),
    onSuccess: (result) => {
      onClose();
      if (result.password) onDone(result);
      else toast.success("Password changed");
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change the password of {viewer.loginId}</DialogTitle>
          <DialogDescription>The current password stops working at once, and anyone signed in with it is signed out.</DialogDescription>
        </DialogHeader>
        <PasswordPicker value={choice} onChange={setChoice} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!passwordReady(choice) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <LoaderCircle className="animate-spin" />}
            Change password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A client's view-only logins: read-only sign-ins (Login ID + password, no mailbox) for people
 * outside the hotel. Staff with "Manage hotel teams" make them, choose what each one sees, change
 * the password (made or typed), switch them off or remove them; the hotel's owner and admins can
 * do the same in their dashboard. What they do is in the Activity tab.
 */
export function ClientViewersCard({ ndid }: { ndid: string }) {
  const canManage = useCan("clients.team");
  const queryClient = useQueryClient();
  const { confirm, dialog: confirmDialog } = useConfirmAction();
  const [dialog, setDialog] = useState<{ kind: "create" } | { kind: "access" | "password"; viewer: ClientViewer } | null>(null);
  const [shown, setShown] = useState<ClientViewerWithPassword | null>(null);

  const page = useQuery({ queryKey: ["clients", "viewers", ndid], queryFn: () => clientViewersApi.page(ndid) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["clients", "viewers", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["clients", "activity", ndid] });
  };

  const toggle = useMutation({
    mutationFn: ({ v, enabled }: { v: ClientViewer; enabled: boolean }) => clientViewersApi.update(ndid, v.id, { enabled }),
    onSuccess: (v) => {
      refresh();
      toast.success(v.enabled ? `${v.loginId} switched on` : `${v.loginId} switched off`);
    },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (v: ClientViewer) => clientViewersApi.remove(ndid, v.id),
    onSuccess: (v) => {
      refresh();
      toast.success(`${v.loginId} removed`);
    },
    onError: (error) => toast.error(error.message),
  });

  const askRemove = async (v: ClientViewer) => {
    const ok = await confirm({
      title: `Remove ${v.loginId}?`,
      description: "They can no longer sign in. Make a new login if they need access again.",
      confirmText: "Remove",
      destructive: true,
    });
    if (ok) remove.mutate(v);
  };

  const data = page.data;
  const list = data?.viewers ?? [];

  return (
    <Card className="mb-4">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Eye className="size-4.5 text-brand-orange" aria-hidden />
              View-only logins
              {list.length > 0 && <Badge variant="secondary">{list.length}</Badge>}
            </CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              Read-only sign-ins for people outside the hotel, such as their agency. Choose what each one sees. They export
              leads with the owner&apos;s code, change nothing and get no notifications. What they do is in Activity.
            </p>
          </div>
          {canManage && data && (
            <Button onClick={() => setDialog({ kind: "create" })}>
              <Plus aria-hidden />
              Make view-only login
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {page.isLoading ? (
          <Skeleton className="h-16 w-full" />
        ) : page.isError ? (
          <p className="text-sm text-destructive">{page.error.message}</p>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-muted">
              <Eye className="size-5 text-muted-foreground" aria-hidden />
            </span>
            <p className="text-sm font-medium">No view-only logins yet</p>
            <p className="max-w-md text-xs text-muted-foreground">
              Make one for an agency or auditor. They sign in at dashboard.eazotel.com with a Login ID such as
              spectra.northwellness and a password. No email address is needed.
            </p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Login</TableHead>
                  <TableHead>Can see</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Last sign-in</TableHead>
                  <TableHead>Made by</TableHead>
                  {canManage && <TableHead className="w-px" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((v) => {
                  const { where, what } = describeAccess(v.access, data!);
                  return (
                    <TableRow key={v.id}>
                      <TableCell>
                        <div className="font-medium">{v.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">{v.loginId}</div>
                      </TableCell>
                      <TableCell className="max-w-64">
                        <div className="truncate text-sm" title={where}>
                          {where}
                        </div>
                        <div className="truncate text-xs text-muted-foreground" title={what}>
                          {what}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={v.enabled ? "secondary" : "outline"}>{v.enabled ? "On" : "Off"}</Badge>
                      </TableCell>
                      <TableCell className="text-sm">{v.lastLoginAt ? formatDateTime(v.lastLoginAt) : "Never"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {v.createdBy.kind === "staff" ? (v.createdBy.email ?? "Eazotel staff") : `Hotel: ${v.createdBy.email ?? "owner"}`}
                        <div>{formatDateTime(v.createdAt)}</div>
                      </TableCell>
                      {canManage && (
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            <Switch
                              checked={v.enabled}
                              disabled={toggle.isPending}
                              aria-label={v.enabled ? "Switch off" : "Switch on"}
                              onCheckedChange={(enabled) => toggle.mutate({ v, enabled })}
                            />
                            <Button variant="ghost" size="icon-sm" aria-label="What they can see" title="What they can see" onClick={() => setDialog({ kind: "access", viewer: v })}>
                              <SlidersHorizontal />
                            </Button>
                            <Button variant="ghost" size="icon-sm" aria-label="Change password" title="Change password" onClick={() => setDialog({ kind: "password", viewer: v })}>
                              <KeyRound />
                            </Button>
                            <Button variant="ghost" size="icon-sm" aria-label="Remove" title="Remove" onClick={() => askRemove(v)}>
                              <Trash2 className="text-destructive" />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
      {canManage && data && dialog?.kind === "create" && (
        <CreateDialog ndid={ndid} page={data} onClose={() => setDialog(null)} onCreated={(r) => (refresh(), setShown(r))} />
      )}
      {canManage && data && dialog?.kind === "access" && (
        <AccessDialog ndid={ndid} viewer={dialog.viewer} page={data} onClose={() => setDialog(null)} onSaved={refresh} />
      )}
      {canManage && dialog?.kind === "password" && (
        <PasswordDialog ndid={ndid} viewer={dialog.viewer} onClose={() => setDialog(null)} onDone={(r) => (refresh(), setShown(r))} />
      )}
      <CredentialsDialog result={shown} onClose={() => setShown(null)} />
      {confirmDialog}
    </Card>
  );
}
