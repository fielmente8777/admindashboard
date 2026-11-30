"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  CheckCircle2,
  ClipboardPaste,
  Copy,
  Download,
  KeyRound,
  ListChecks,
  LoaderCircle,
  Plus,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  UsersRound,
} from "lucide-react";
import { useMemo, useRef, useState, type ClipboardEvent } from "react";
import { toast } from "sonner";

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
  clientTeamApi,
  type AddMembersResult,
  type ClientTeamPage,
  type LocationInput,
  type RowField,
  type WelcomeOutcome,
} from "@/lib/api/client-team-api";

import { AccessEditor } from "./access-editor";
import { accessSources, accessSummary, generatePassword, parsePastedRows } from "./team-helpers";

interface Row {
  key: number;
  name: string;
  email: string;
  phone: string;
  password: string;
  locations: LocationInput[];
}

interface Added {
  name: string;
  email: string;
  password: string;
  welcomeEmail: WelcomeOutcome | "off";
}

type TextField = "name" | "email" | "phone" | "password";
const TEXT_FIELDS: TextField[] = ["name", "email", "phone", "password"];

const isBlank = (r: Row) => !r.name.trim() && !r.email.trim() && !r.phone.trim() && !r.password;

let nextKey = 1;
const emptyRow = (locations: LocationInput[]): Row => ({
  key: nextKey++,
  name: "",
  email: "",
  phone: "",
  password: "",
  locations: locations.map((l) => ({ ...l, areas: [...l.areas] })),
});

/**
 * Add many team members at once, like filling a spreadsheet: type rows, or paste them straight
 * from Excel / Google Sheets (name, email, phone, optional password). One "same access for
 * every row" sets the properties and areas for everyone, and each row can still differ.
 * The server checks every row before saving anything, so a typo never leaves half a team.
 */
export function BulkAddDialog({ ndid, team, onClose }: { ndid: string; team: ClientTeamPage; onClose: () => void }) {
  const queryClient = useQueryClient();
  const singleProperty = team.properties.length === 1 ? team.properties[0]!.hid : null;
  // the access new rows start with: the only property, with nothing ticked yet
  const [template, setTemplate] = useState<LocationInput[]>(singleProperty ? [{ hid: singleProperty, areas: ["leads"] }] : []);
  const [rows, setRows] = useState<Row[]>(() => [emptyRow(template), emptyRow(template), emptyRow(template)]);
  const [sendWelcome, setSendWelcome] = useState(true);
  const [problems, setProblems] = useState<Map<number, Partial<Record<RowField, string>>>>(new Map());
  const [failed, setFailed] = useState<Map<number, string>>(new Map());
  const [added, setAdded] = useState<Added[]>([]);
  const [checkedOk, setCheckedOk] = useState(false);
  const [accessFor, setAccessFor] = useState<number | "all" | null>(null);
  const [pasting, setPasting] = useState(false);
  const tableRef = useRef<HTMLDivElement>(null);

  const filled = useMemo(() => rows.filter((r) => !isBlank(r)), [rows]);
  const tooMany = filled.length > team.maxRows;

  const update = (key: number, patch: Partial<Row>) => {
    setCheckedOk(false);
    setRows((current) => current.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    // a cell being fixed loses its message at once
    setProblems((current) => {
      const mine = current.get(key);
      if (!mine) return current;
      const next = new Map(current);
      const left = { ...mine };
      for (const field of Object.keys(patch) as RowField[]) delete left[field];
      next.set(key, left);
      return next;
    });
  };

  const addRows = (count: number) => setRows((current) => [...current, ...Array.from({ length: count }, () => emptyRow(template))]);

  const removeRow = (key: number) => setRows((current) => (current.length > 1 ? current.filter((r) => r.key !== key) : current));

  /** Pasted text with tabs or several lines fills rows from this one down, like a spreadsheet. */
  const pasteInto = (startKey: number | null, text: string): boolean => {
    const parsed = parsePastedRows(text);
    if (parsed.length === 0) return false;
    setCheckedOk(false);
    setRows((current) => {
      const start = startKey === null ? current.findIndex(isBlank) : current.findIndex((r) => r.key === startKey);
      const from = start < 0 ? current.length : start;
      const next = [...current];
      parsed.forEach((values, i) => {
        const at = from + i;
        const base = next[at] ?? emptyRow(template);
        next[at] = { ...base, ...values, password: values.password || base.password };
      });
      return next;
    });
    toast.success(`Filled ${parsed.length} row${parsed.length === 1 ? "" : "s"}`);
    return true;
  };

  const onCellPaste = (key: number, event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    if (!/[\t\n]/.test(text.trim())) return;
    event.preventDefault();
    pasteInto(key, text);
  };

  const fillPasswords = () => {
    const made = rows.filter((r) => !isBlank(r) && !r.password).length;
    setRows((current) => current.map((r) => (isBlank(r) || r.password ? r : { ...r, password: generatePassword() })));
    setCheckedOk(false);
    toast.success(made ? `Made ${made} password${made === 1 ? "" : "s"}` : "Every filled row already has a password");
  };

  const applyAccessToAll = (locations: LocationInput[]) => {
    setTemplate(locations);
    setRows((current) => current.map((r) => ({ ...r, locations: locations.map((l) => ({ ...l, areas: [...l.areas] })) })));
    setProblems((current) => {
      const next = new Map(current);
      for (const [key, p] of next) {
        const rest = { ...p };
        delete rest.locations;
        next.set(key, rest);
      }
      return next;
    });
    setCheckedOk(false);
  };

  const submit = useMutation({
    mutationFn: ({ checkOnly }: { checkOnly: boolean }) =>
      clientTeamApi.add(
        ndid,
        filled.map(({ name, email, phone, password, locations }) => ({ name, email, phone, password, locations })),
        { sendWelcome, checkOnly },
      ),
    onSuccess: (result: AddMembersResult, { checkOnly }) => {
      const keyOf = (row: number) => filled[row]?.key ?? -1;
      const byRow = new Map<number, Partial<Record<RowField, string>>>();
      for (const p of result.problems) {
        const key = keyOf(p.row);
        byRow.set(key, { ...byRow.get(key), [p.field]: p.message });
      }
      setProblems(byRow);

      if (result.rejected) {
        const people = byRow.size;
        toast.error(`${people} row${people === 1 ? " needs" : "s need"} a fix. Nothing was saved.`);
        tableRef.current?.querySelector<HTMLInputElement>("[aria-invalid=true]")?.focus();
        return;
      }
      if (checkOnly) {
        setCheckedOk(true);
        toast.success(`All ${filled.length} rows look good`);
        return;
      }

      const createdKeys = new Set(result.created.map((c) => keyOf(c.row)));
      setAdded((current) => [
        ...current,
        ...result.created.map((c) => {
          const row = filled[c.row]!;
          return { name: row.name.trim(), email: c.email, password: row.password, welcomeEmail: c.welcomeEmail };
        }),
      ]);
      setFailed(new Map(result.failed.map((f) => [keyOf(f.row), f.message])));
      setRows((current) => {
        const left = current.filter((r) => !createdKeys.has(r.key) && !isBlank(r));
        return left.length ? left : [emptyRow(template)];
      });
      void queryClient.invalidateQueries({ queryKey: ["clients", "hotel-team", ndid] });
      void queryClient.invalidateQueries({ queryKey: ["clients", "team-phones", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["clients", "contacts", ndid] });
      void queryClient.invalidateQueries({ queryKey: ["clients", "activity", ndid] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      if (result.failed.length) toast.warning(`${result.created.length} added, ${result.failed.length} could not be saved`);
      else toast.success(`Added ${result.created.length} ${result.created.length === 1 ? "person" : "people"}`);
    },
    onError: (error) => toast.error(error.message),
  });

  const logins = added.map((a) => [a.name, a.email, a.password]);
  const copyLogins = async () => {
    await navigator.clipboard.writeText(["Name\tEmail\tPassword", ...logins.map((l) => l.join("\t"))].join("\n"));
    toast.success("Copied. Paste into a sheet or a message to the hotel.");
  };
  const downloadLogins = () => {
    const csv = ["Name,Email,Password", ...logins.map((l) => l.map((v) => `"${v.replace(/"/g, '""')}"`).join(","))].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const link = Object.assign(document.createElement("a"), {
      href: url,
      download: `${(team.hotelName ?? "hotel").replace(/[^\w-]+/g, "-")}-logins.csv`,
    });
    link.click();
    URL.revokeObjectURL(url);
  };

  const editing = typeof accessFor === "number" ? rows.find((r) => r.key === accessFor) : null;
  const onlyAddedLeft = added.length > 0 && filled.length === 0;

  return (
    <Dialog open onOpenChange={(open) => !open && !submit.isPending && onClose()}>
      <DialogContent className="flex max-h-[92vh] flex-col gap-0 p-0 sm:max-w-[min(1180px,96vw)]">
        <DialogHeader className="border-b px-5 pt-5 pb-4">
          <DialogTitle className="flex items-center gap-2 text-base">
            <UsersRound className="size-5 text-brand-orange" aria-hidden />
            Add several team members to {team.hotelName ?? "this hotel"}
          </DialogTitle>
          <DialogDescription>
            Type a row per person, or copy rows from Excel or Google Sheets and paste into the first name cell
            (name, email, phone, password). Every row is checked before anything is saved.
          </DialogDescription>
        </DialogHeader>

        {/* toolbar */}
        <div className="flex flex-wrap items-center gap-2 border-b bg-muted/30 px-5 py-2.5">
          <Button type="button" variant="outline" size="sm" onClick={() => setAccessFor("all")}>
            <ShieldCheck aria-hidden />
            Same access for every row
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setPasting(true)}>
            <ClipboardPaste aria-hidden />
            Paste rows
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={fillPasswords}>
            <KeyRound aria-hidden />
            Make missing passwords
          </Button>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">
            <span className={cn(tooMany && "font-semibold text-destructive")}>{filled.length}</span> of {team.maxRows} people
          </span>
        </div>

        {/* the sheet */}
        <div ref={tableRef} className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead className="sticky top-0 z-10 bg-background">
              <tr className="text-left text-xs font-medium text-muted-foreground">
                <th className="w-10 border-b px-3 py-2 text-center">#</th>
                <th className="min-w-44 border-b px-2 py-2">Full name</th>
                <th className="min-w-56 border-b px-2 py-2">Login email</th>
                <th className="min-w-40 border-b px-2 py-2">Phone (WhatsApp)</th>
                <th className="min-w-40 border-b px-2 py-2">Password</th>
                <th className="min-w-64 border-b px-2 py-2">Properties and access</th>
                <th className="w-10 border-b px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const rowProblems = problems.get(row.key) ?? {};
                const failure = failed.get(row.key);
                const hasIssue = Object.values(rowProblems).some(Boolean) || Boolean(failure);
                return (
                  <tr key={row.key} className={cn("align-top", hasIssue && "bg-destructive/3")}>
                    <td className="border-b px-3 py-2 text-center text-xs text-muted-foreground tabular-nums">
                      {hasIssue ? <TriangleAlert className="mx-auto size-4 text-destructive" aria-label="Needs a fix" /> : index + 1}
                    </td>
                    {TEXT_FIELDS.map((field) => (
                      <td key={field} className="border-b px-1.5 py-1.5">
                        <div className={cn(field === "password" && "flex gap-1")}>
                          <input
                            value={row[field]}
                            onChange={(e) => update(row.key, { [field]: e.target.value })}
                            onPaste={field === "name" || field === "email" ? (e) => onCellPaste(row.key, e) : undefined}
                            aria-invalid={Boolean(rowProblems[field])}
                            aria-label={`Row ${index + 1} ${field}`}
                            type={field === "email" ? "email" : field === "phone" ? "tel" : "text"}
                            autoComplete="off"
                            spellCheck={false}
                            placeholder={
                              { name: "Riya Sharma", email: "riya@hotel.com", phone: "+91 98765 43210", password: "8+ characters" }[field]
                            }
                            className={cn(
                              "h-8 w-full rounded-md border border-transparent bg-transparent px-2 outline-none placeholder:text-muted-foreground/50 hover:border-input focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/30",
                              field === "password" && "font-mono",
                              rowProblems[field] && "border-destructive/60 bg-destructive/5 focus:border-destructive focus:ring-destructive/20",
                            )}
                          />
                          {field === "password" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              title="Make a password"
                              aria-label={`Make a password for row ${index + 1}`}
                              onClick={() => update(row.key, { password: generatePassword() })}
                            >
                              <KeyRound aria-hidden />
                            </Button>
                          )}
                        </div>
                        {rowProblems[field] && <p className="px-2 pt-1 text-xs text-destructive">{rowProblems[field]}</p>}
                      </td>
                    ))}
                    <td className="border-b px-1.5 py-1.5">
                      <button
                        type="button"
                        onClick={() => setAccessFor(row.key)}
                        className={cn(
                          "flex h-8 w-full items-center gap-1.5 rounded-md border px-2 text-left text-xs hover:bg-muted",
                          rowProblems.locations && "border-destructive/60 bg-destructive/5",
                          row.locations.length === 0 && "border-dashed text-muted-foreground",
                        )}
                        title={accessSummary(row.locations, team.properties, team.areas)}
                      >
                        <ShieldCheck className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                        <span className="truncate">{accessSummary(row.locations, team.properties, team.areas)}</span>
                      </button>
                      {rowProblems.locations && <p className="px-2 pt-1 text-xs text-destructive">{rowProblems.locations}</p>}
                      {failure && <p className="px-2 pt-1 text-xs text-destructive">{failure}</p>}
                    </td>
                    <td className="border-b px-1.5 py-1.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove row ${index + 1}`}
                        disabled={rows.length === 1}
                        onClick={() => removeRow(row.key)}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex gap-2 px-5 py-3">
            <Button type="button" variant="ghost" size="sm" onClick={() => addRows(1)}>
              <Plus aria-hidden />
              Add a row
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => addRows(5)}>
              <Plus aria-hidden />5 rows
            </Button>
          </div>

          {added.length > 0 && (
            <div className="mx-5 mb-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
                <p className="font-medium text-emerald-900">
                  {added.length} {added.length === 1 ? "person" : "people"} added
                </p>
                <div className="ml-auto flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => void copyLogins()}>
                    <Copy aria-hidden />
                    Copy logins
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={downloadLogins}>
                    <Download aria-hidden />
                    Download CSV
                  </Button>
                </div>
              </div>
              <p className="mt-1 text-xs text-emerald-900/70">
                The sign-in email never holds the password. Copy or download the logins now and share the passwords with
                the hotel: they are not shown again once you close this window.
              </p>
              <ul className="mt-3 divide-y divide-emerald-200/70 text-sm">
                {added.map((a) => (
                  <li key={a.email} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                    <span className="font-medium">{a.name}</span>
                    <span className="text-muted-foreground">{a.email}</span>
                    <span className="ml-auto">
                      {a.welcomeEmail === "off" ? (
                        <Badge variant="outline">No email</Badge>
                      ) : a.welcomeEmail === "queued" ? (
                        <Badge variant="secondary">Sign-in email on its way</Badge>
                      ) : (
                        <Badge variant="outline">Email: {a.welcomeEmail.replace("_", " ")}</Badge>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter className="m-0 flex-wrap items-center gap-3 border-t bg-muted/30 px-5 py-3 sm:justify-between">
          <label className="flex items-start gap-2 text-sm">
            <Checkbox checked={sendWelcome} onCheckedChange={(on) => setSendWelcome(Boolean(on))} />
            <span>
              Email each person that their account is ready
              <span className="block text-xs text-muted-foreground">Sign-in link and login email only, sent one by one.</span>
            </span>
          </label>
          <div className="flex gap-2">
            {onlyAddedLeft ? (
              <Button type="button" onClick={onClose}>
                Done
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={filled.length === 0 || tooMany || submit.isPending}
                  onClick={() => submit.mutate({ checkOnly: true })}
                >
                  {checkedOk ? <CheckCircle2 className="text-emerald-600" aria-hidden /> : <ListChecks aria-hidden />}
                  Check rows
                </Button>
                <Button
                  type="button"
                  disabled={filled.length === 0 || tooMany || submit.isPending}
                  onClick={() => submit.mutate({ checkOnly: false })}
                >
                  {submit.isPending && <LoaderCircle className="animate-spin" aria-hidden />}
                  Add {filled.length || ""} {filled.length === 1 ? "person" : "people"}
                </Button>
              </>
            )}
          </div>
        </DialogFooter>

        {accessFor !== null && (
          <AccessDialog
            title={accessFor === "all" ? "Same access for every row" : `Access for ${editing?.name || `row ${rows.findIndex((r) => r.key === accessFor) + 1}`}`}
            description={
              accessFor === "all"
                ? "Replaces the access of every row, and new rows start with it. You can still change single rows after."
                : "The properties this person works on and what they can use in each."
            }
            team={team}
            initial={accessFor === "all" ? template : (editing?.locations ?? [])}
            confirmText={accessFor === "all" ? "Apply to every row" : "Save access"}
            onClose={() => setAccessFor(null)}
            onSave={(locations) => {
              if (accessFor === "all") applyAccessToAll(locations);
              else update(accessFor, { locations });
              setAccessFor(null);
            }}
          />
        )}
        {pasting && (
          <PasteDialog
            onClose={() => setPasting(false)}
            onPaste={(text) => {
              if (pasteInto(null, text)) setPasting(false);
              else toast.error("No rows found in that text");
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AccessDialog({
  title,
  description,
  team,
  initial,
  confirmText,
  onClose,
  onSave,
}: {
  title: string;
  description: string;
  team: ClientTeamPage;
  initial: LocationInput[];
  confirmText: string;
  onClose: () => void;
  onSave: (locations: LocationInput[]) => void;
}) {
  const [value, setValue] = useState<LocationInput[]>(initial.map((l) => ({ ...l, areas: [...l.areas] })));
  const complete = value.length > 0 && value.every((l) => l.areas.length > 0);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <AccessEditor
          properties={team.properties}
          areas={team.areas}
          value={value}
          onChange={setValue}
          copyFrom={accessSources(team)}
        />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!complete} onClick={() => onSave(value)}>
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PasteDialog({ onClose, onPaste }: { onClose: () => void; onPaste: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Paste rows</DialogTitle>
          <DialogDescription>
            One person per line: name, email, phone and (optional) password. Copy the cells from Excel or Google Sheets,
            or type them with commas. A header line is skipped.
          </DialogDescription>
        </DialogHeader>
        <textarea
          autoFocus
          rows={8}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={"Riya Sharma, riya@hotel.com, +91 98765 43210\nAman Verma, aman@hotel.com, 9876501234"}
          className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 font-mono text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={!text.trim()} onClick={() => onPaste(text)}>
            Fill the table
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
