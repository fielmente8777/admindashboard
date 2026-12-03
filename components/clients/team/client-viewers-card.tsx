"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  Eye,
  KeyRound,
  ListChecks,
  ListPlus,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
} from "lucide-react";

import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection } from "@/components/bulk/bulk";
import { useMemo, useState, type ClipboardEvent, type FormEvent } from "react";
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
  LOGIN_ID_MAX,
  loginIdProblem,
  MAX_VIEWERS,
  nameForLoginId,
  parseViewerRows,
  type AddClientViewersResult,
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
          <span>They sign in at {SIGN_IN_URL}, typing the Login ID in the email box. Eazotel sends nothing to it.</span>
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
        ...(name.trim() ? { name: name.trim() } : {}),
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
  // a Login ID typed by hand: an email (name@company.com) or name.hotel
  const idProblem = loginId.trim() ? loginIdProblem(loginId) : null;
  const ready =
    (name.trim().length >= 2 || Boolean(loginId.trim())) &&
    !idProblem &&
    passwordReady(password) &&
    (!limit || accessComplete(access));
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
              <Input
                value={name}
                maxLength={60}
                autoFocus
                placeholder={loginId.trim() ? nameForLoginId(loginId) : "Spectra"}
                onChange={(e) => setName(e.target.value)}
                onBlur={suggest}
              />
              <FieldDescription>Left empty, made from the Login ID.</FieldDescription>
            </Field>
            <Field>
              <FieldLabel>Login ID</FieldLabel>
              <Input
                value={loginId}
                maxLength={LOGIN_ID_MAX}
                placeholder="name@company.com"
                aria-invalid={Boolean(idProblem)}
                onChange={(e) => setLoginId(e.target.value.toLowerCase().replace(/\s+/g, ""))}
              />
              <FieldDescription className={idProblem ? "text-destructive" : undefined}>
                {idProblem ?? "Their email (name@company.com) or two words joined by a dot. Left empty, one is made."}
              </FieldDescription>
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

// no 0/O, 1/l/I: passwords are read out over the phone
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
const makePassword = () => Array.from(crypto.getRandomValues(new Uint32Array(12)), (n) => ALPHABET[n % ALPHABET.length]).join("");

type BulkRow = { key: number; loginId: string; name: string; password: string };
type BulkField = "loginId" | "name" | "password";
let nextRowKey = 1;
const emptyBulkRow = (): BulkRow => ({ key: nextRowKey++, loginId: "", name: "", password: "" });
const blankRow = (r: BulkRow) => !r.loginId.trim() && !r.name.trim() && !r.password;
const BULK_FIELDS: { key: BulkField; label: string; placeholder: string; mono?: boolean }[] = [
  { key: "loginId", label: "Login ID (email or name.hotel)", placeholder: "name@company.com", mono: true },
  { key: "name", label: "Name (optional)", placeholder: "Made from the login ID" },
  { key: "password", label: "Password (optional)", placeholder: "Left empty: one is made", mono: true },
];

/**
 * Make many view-only logins at once, e.g. the emails a client sent, one per line. The Login ID
 * can be an email or name.hotel; everyone gets the same access. gian-new checks every row before
 * making anything.
 */
function BulkDialog({ ndid, page, room, onClose, onSaved }: { ndid: string; page: ClientViewersPage; room: number; onClose: () => void; onSaved: () => void }) {
  const [rows, setRows] = useState<BulkRow[]>(() => [emptyBulkRow(), emptyBulkRow()]);
  const [problems, setProblems] = useState<Record<number, Partial<Record<BulkField, string>>>>({});
  const [limit, setLimit] = useState(false);
  const [access, setAccess] = useState<ViewerAccess>(ALL);
  const [made, setMade] = useState<{ name: string; loginId: string; password: string }[]>([]);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const filled = useMemo(() => rows.filter((r) => !blankRow(r)), [rows]);
  const maxRows = Math.max(0, Math.min(MAX_VIEWERS, room));
  const tooMany = filled.length > maxRows;

  const update = (key: number, patch: Partial<BulkRow>) => {
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setProblems((current) => {
      if (!current[key]) return current;
      const left = { ...current[key] };
      (Object.keys(patch) as BulkField[]).forEach((f) => delete left[f]);
      return { ...current, [key]: left };
    });
  };

  const fillFrom = (startKey: number | null, text: string) => {
    const parsed = parseViewerRows(text);
    if (!parsed.length) return false;
    setRows((current) => {
      const start = startKey == null ? current.findIndex(blankRow) : current.findIndex((r) => r.key === startKey);
      const from = start < 0 ? current.length : start;
      const next = [...current];
      parsed.forEach((values, i) => {
        next[from + i] = { ...(next[from + i] ?? emptyBulkRow()), ...values };
      });
      return next;
    });
    toast.success(`Filled ${parsed.length} row${parsed.length === 1 ? "" : "s"}`);
    return true;
  };

  const localProblems = () => {
    const byRow: Record<number, Partial<Record<BulkField, string>>> = {};
    const seen = new Map<string, number>();
    filled.forEach((r, i) => {
      const id = r.loginId.trim().toLowerCase();
      const issue: Partial<Record<BulkField, string>> = {};
      const problem = loginIdProblem(id);
      if (problem) issue.loginId = problem;
      else if (seen.has(id)) issue.loginId = `Same login ID as row ${seen.get(id)! + 1}`;
      else seen.set(id, i);
      if (r.password && r.password.length < MIN_PASSWORD) issue.password = `At least ${MIN_PASSWORD} characters`;
      if (Object.keys(issue).length) byRow[r.key] = issue;
    });
    return byRow;
  };

  const add = useMutation({
    mutationFn: (checkOnly: boolean) =>
      clientViewersApi.addMany(ndid, {
        viewers: filled.map((r) => ({
          loginId: r.loginId.trim().toLowerCase(),
          ...(r.name.trim() ? { name: r.name.trim() } : {}),
          ...(r.password ? { password: r.password } : {}),
        })),
        ...(limit ? { access } : {}),
        checkOnly,
      }),
    onSuccess: (result: AddClientViewersResult, checkOnly) => {
      const byRow: Record<number, Partial<Record<BulkField, string>>> = {};
      result.problems.forEach((p) => {
        const key = filled[p.row]?.key;
        if (key === undefined) return;
        const field: BulkField = p.field === "access" ? "loginId" : p.field;
        byRow[key] = { ...byRow[key], [field]: p.message };
      });
      result.failed.forEach((f) => {
        const key = filled[f.row]?.key;
        if (key !== undefined) byRow[key] = { ...byRow[key], loginId: f.message };
      });
      setProblems(byRow);
      if (result.rejected) {
        toast.error(`${Object.keys(byRow).length} row(s) need a fix. Nothing was made.`);
        return;
      }
      if (checkOnly) {
        toast.success(`All ${filled.length} rows look good`);
        return;
      }
      const createdKeys = new Set(result.created.map((c) => filled[c.row]?.key));
      setMade((current) => [
        ...current,
        ...result.created.map((c) => ({
          name: c.viewer.name,
          loginId: c.viewer.loginId,
          // a typed password is only in this browser; one made by gian-new is in the answer
          password: c.password ?? filled[c.row]?.password ?? "",
        })),
      ]);
      setRows((current) => {
        const left = current.filter((r) => !createdKeys.has(r.key) && !blankRow(r));
        return left.length ? left : [emptyBulkRow()];
      });
      if (result.created.length) onSaved();
      const msg = `Made ${result.created.length} view-only login${result.created.length === 1 ? "" : "s"}`;
      if (result.failed.length) toast.error(`${msg}, ${result.failed.length} could not be made`);
      else toast.success(msg);
    },
    onError: (error) => toast.error(error.message),
  });

  const submit = (checkOnly: boolean) => {
    const local = localProblems();
    if (Object.keys(local).length) {
      setProblems(local);
      toast.error(`${Object.keys(local).length} row(s) need a fix. Nothing was made.`);
      return;
    }
    add.mutate(checkOnly);
  };

  const copyLogins = async () => {
    const lines = made.map((m) => `${m.name}\t${m.loginId}\t${m.password}`);
    await navigator.clipboard.writeText([`Sign in at ${SIGN_IN_URL}`, "Name\tLogin ID\tPassword", ...lines].join("\n"));
    toast.success("Logins copied");
  };
  const downloadLogins = () => {
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = ["Name,Login ID,Password,Sign in at", ...made.map((m) => [m.name, m.loginId, m.password, SIGN_IN_URL].map(cell).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "view-only-logins.csv" }).click();
    URL.revokeObjectURL(url);
  };

  const close = () => {
    if (!add.isPending) onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pasteOpen && close()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Make several view-only logins</DialogTitle>
          <DialogDescription>
            One row per person. The Login ID can be their email (name@company.com) or a short ID such as spectra.hotel. Paste
            a list of emails, one per line, to fill the table. Every row is checked before anything is made.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setPasteOpen(true)}>
            <ClipboardPaste aria-hidden />
            Paste emails
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRows((current) => current.map((r) => (blankRow(r) || r.password ? r : { ...r, password: makePassword() })))}
          >
            <KeyRound aria-hidden />
            Make missing passwords
          </Button>
          <span className={`ml-auto text-xs ${tooMany ? "text-destructive" : "text-muted-foreground"}`}>
            {filled.length} of {maxRows} {maxRows === 1 ? "login" : "logins"} left for this client
          </span>
        </div>

        <div className="max-h-[45vh] overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 z-10 bg-muted text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-10 px-3 py-2 text-center">#</th>
                {BULK_FIELDS.map((f) => (
                  <th key={f.key} className={`px-2 py-2 ${f.key === "loginId" ? "min-w-64" : "min-w-40"}`}>
                    {f.label}
                  </th>
                ))}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const rowProblems = problems[row.key] ?? {};
                const hasIssue = Object.values(rowProblems).some(Boolean);
                return (
                  <tr key={row.key} className={`border-t align-top ${hasIssue ? "bg-destructive/5" : ""}`}>
                    <td className="px-3 py-2 text-center text-xs text-muted-foreground">
                      {hasIssue ? <TriangleAlert className="mx-auto size-3.5 text-destructive" /> : index + 1}
                    </td>
                    {BULK_FIELDS.map((f) => (
                      <td key={f.key} className="px-1.5 py-1.5">
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={row[f.key]}
                            placeholder={f.key === "name" && row.loginId.trim() ? nameForLoginId(row.loginId) : f.placeholder}
                            aria-label={`Row ${index + 1} ${f.label}`}
                            aria-invalid={Boolean(rowProblems[f.key])}
                            autoComplete="off"
                            spellCheck={false}
                            maxLength={f.key === "loginId" ? LOGIN_ID_MAX : f.key === "name" ? 60 : 100}
                            onChange={(e) => update(row.key, { [f.key]: f.key === "loginId" ? e.target.value.replace(/\s+/g, "") : e.target.value })}
                            onPaste={
                              f.key === "loginId"
                                ? (e: ClipboardEvent<HTMLInputElement>) => {
                                    const text = e.clipboardData.getData("text");
                                    if (/[\t\n,;\s]/.test(text.trim()) && fillFrom(row.key, text)) e.preventDefault();
                                  }
                                : undefined
                            }
                            className={`h-8 w-full rounded-md border bg-transparent px-2 text-sm outline-none focus:border-primary ${
                              rowProblems[f.key] ? "border-destructive" : "border-transparent hover:border-border"
                            } ${f.mono ? "font-mono" : ""}`}
                          />
                          {f.key === "password" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Make a password for row ${index + 1}`}
                              title="Make a password"
                              onClick={() => update(row.key, { password: makePassword() })}
                            >
                              <KeyRound />
                            </Button>
                          )}
                        </div>
                        {rowProblems[f.key] && <p className="px-2 pt-1 text-xs text-destructive">{rowProblems[f.key]}</p>}
                      </td>
                    ))}
                    <td className="px-1 py-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove row ${index + 1}`}
                        disabled={rows.length === 1}
                        onClick={() => setRows((current) => current.filter((r) => r.key !== row.key))}
                      >
                        <Trash2 className="text-destructive" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div>
          <Button size="sm" variant="ghost" disabled={rows.length >= MAX_VIEWERS} onClick={() => setRows((c) => [...c, emptyBulkRow()])}>
            <Plus aria-hidden />
            Add a row
          </Button>
        </div>

        <div className="space-y-3 rounded-lg bg-muted/40 p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <Checkbox checked={limit} onCheckedChange={(on) => setLimit(Boolean(on))} />
            Limit what they can see (same for everyone here)
          </label>
          {limit ? (
            <AccessPicker value={access} onChange={setAccess} page={page} />
          ) : (
            <p className="text-xs text-muted-foreground">Off: every property and area (except Team management).</p>
          )}
        </div>

        {made.length > 0 && (
          <div className="rounded-lg border border-emerald-300 bg-emerald-500/5 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="size-4.5 text-emerald-600" />
              <p className="font-medium">
                {made.length} view-only {made.length === 1 ? "login" : "logins"} made
              </p>
              <div className="ml-auto flex gap-2">
                <Button size="sm" variant="outline" onClick={copyLogins}>
                  <Copy aria-hidden />
                  Copy logins
                </Button>
                <Button size="sm" variant="outline" onClick={downloadLogins}>
                  <Download aria-hidden />
                  Download CSV
                </Button>
              </div>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Eazotel sends nothing to these emails. Copy or download the logins now and share them: the passwords are not shown
              again after you close this window. They sign in at {SIGN_IN_URL}.
            </p>
            <ul className="mt-2 space-y-1 text-sm">
              {made.map((m) => (
                <li key={m.loginId} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{m.name}</span>
                  <span className="font-mono text-muted-foreground">{m.loginId}</span>
                  <span className="ml-auto font-mono">{m.password}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          {made.length > 0 && filled.length === 0 ? (
            <Button onClick={close}>Done</Button>
          ) : (
            <>
              <Button variant="outline" disabled={!filled.length || add.isPending} onClick={() => submit(true)}>
                <ListChecks aria-hidden />
                Check rows
              </Button>
              <Button disabled={!filled.length || tooMany || (limit && !accessComplete(access)) || add.isPending} onClick={() => submit(false)}>
                {add.isPending && <LoaderCircle className="animate-spin" />}
                Make {filled.length || ""} {filled.length === 1 ? "login" : "logins"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Paste emails</DialogTitle>
            <DialogDescription>
              One person per line: their email (or name.hotel), and if you like a name and a password after a comma. Copy the
              cells from Excel or Google Sheets, or paste the list as it came.
            </DialogDescription>
          </DialogHeader>
          <textarea
            autoFocus
            rows={8}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={"ashoo.bhatnaggar@spectrahospitality.com\nnavneet.nagpal@spectrahospitality.com"}
            className="w-full rounded-lg border bg-transparent p-2 font-mono text-xs outline-none focus:border-primary"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasteOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!pasteText.trim()}
              onClick={() => {
                if (fillFrom(null, pasteText)) {
                  setPasteText("");
                  setPasteOpen(false);
                } else toast.error("No login IDs found in that text");
              }}
            >
              Fill the table
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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
  const [dialog, setDialog] = useState<{ kind: "create" | "bulk" } | { kind: "access" | "password"; viewer: ClientViewer } | null>(null);
  const [shown, setShown] = useState<ClientViewerWithPassword | null>(null);

  const page = useQuery({ queryKey: ["clients", "viewers", ndid], queryFn: () => clientViewersApi.page(ndid) });
  const picked = useSelection<ClientViewer>();
  const viewerKeys = [["clients", "viewers", ndid], ["clients", "activity", ndid]];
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
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={list.length >= MAX_VIEWERS} onClick={() => setDialog({ kind: "bulk" })}>
                <ListPlus aria-hidden />
                Make several
              </Button>
              <Button disabled={list.length >= MAX_VIEWERS} onClick={() => setDialog({ kind: "create" })}>
                <Plus aria-hidden />
                Make view-only login
              </Button>
            </div>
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
              Make one for an agency or auditor. They sign in at dashboard.eazotel.com with a Login ID (their own email, or
              one such as spectra.northwellness) and a password. Eazotel sends nothing to that email.
            </p>
          </div>
        ) : (
          <>
          {canManage && (
            <BulkBar
              selection={picked}
              noun="login"
              name={(v) => `${v.name} (${v.loginId})`}
              actions={[
                {
                  id: "on",
                  label: "Turn on",
                  icon: Play,
                  title: "Turn logins on",
                  explain: "They can sign in again with their current password.",
                  skip: (v) => (v.enabled ? "already on" : null),
                  run: (v) => clientViewersApi.update(ndid, v.id, { enabled: true }),
                  refresh: viewerKeys,
                },
                {
                  id: "off",
                  label: "Turn off",
                  icon: Pause,
                  title: "Turn logins off",
                  explain: "They are signed out and can't sign in until turned on again. Nothing is deleted.",
                  skip: (v) => (!v.enabled ? "already off" : null),
                  run: (v) => clientViewersApi.update(ndid, v.id, { enabled: false }),
                  refresh: viewerKeys,
                },
                {
                  id: "delete",
                  label: "Delete",
                  icon: Trash2,
                  destructive: true,
                  title: "Delete view-only logins",
                  explain: "They can never sign in with these Login IDs again. What they did stays in Activity.",
                  run: (v) => clientViewersApi.remove(ndid, v.id),
                  refresh: viewerKeys,
                },
              ]}
            />
          )}
          <div className="overflow-hidden rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  {canManage && (
                    <TableHead className="w-10">
                      <SelectAllCheckbox
                        selection={picked}
                        rows={list.map((v) => ({ key: v.id, item: v }))}
                        label="Select all view-only logins"
                      />
                    </TableHead>
                  )}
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
                    <TableRow key={v.id} data-state={picked.has(v.id) ? "selected" : undefined}>
                      {canManage && (
                        <TableCell>
                          <RowCheckbox selection={picked} rowKey={v.id} item={v} label={v.name} />
                        </TableCell>
                      )}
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
          </>
        )}
      </CardContent>
      {canManage && data && dialog?.kind === "create" && (
        <CreateDialog ndid={ndid} page={data} onClose={() => setDialog(null)} onCreated={(r) => (refresh(), setShown(r))} />
      )}
      {canManage && data && dialog?.kind === "bulk" && (
        <BulkDialog ndid={ndid} page={data} room={MAX_VIEWERS - list.length} onClose={() => setDialog(null)} onSaved={refresh} />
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
