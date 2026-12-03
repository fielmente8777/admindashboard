"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, X, type LucideIcon } from "lucide-react";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** the most rows one bulk action takes, so a slip of the mouse can't touch hundreds */
export const BULK_LIMIT = 100;

/**
 * Ticked rows of one table, by key. Keys stay ticked across pages and filters until cleared,
 * so staff can collect rows from several pages; `pick` remembers each row so the bar can
 * still name it after it scrolls out of view.
 */
export class Selection<T> {
  constructor(
    readonly picked: ReadonlyMap<string, T>,
    private readonly set: (next: Map<string, T>) => void,
    readonly limit: number,
  ) {}

  get size(): number {
    return this.picked.size;
  }

  get items(): T[] {
    return [...this.picked.values()];
  }

  has(key: string): boolean {
    return this.picked.has(key);
  }

  full(): boolean {
    return this.picked.size >= this.limit;
  }

  toggle(key: string, item: T, on: boolean): void {
    const next = new Map(this.picked);
    if (on && next.size < this.limit) next.set(key, item);
    else next.delete(key);
    this.set(next);
  }

  /** tick or untick every row shown (up to the limit) */
  toggleAll(rows: { key: string; item: T }[], on: boolean): void {
    const next = new Map(this.picked);
    for (const { key, item } of rows) {
      if (!on) next.delete(key);
      else if (next.size < this.limit) next.set(key, item);
    }
    this.set(next);
  }

  /** header checkbox state for the rows shown */
  headerState(keys: string[]): { checked: boolean; indeterminate: boolean } {
    const ticked = keys.filter((k) => this.picked.has(k)).length;
    return { checked: keys.length > 0 && ticked === keys.length, indeterminate: ticked > 0 && ticked < keys.length };
  }

  clear(): void {
    this.set(new Map());
  }
}

export function useSelection<T>(limit = BULK_LIMIT): Selection<T> {
  const [picked, setPicked] = useState<Map<string, T>>(() => new Map());
  return useMemo(() => new Selection(picked, setPicked, limit), [picked, limit]);
}

/** The header cell's "tick all shown" box. */
export function SelectAllCheckbox<T>({
  selection,
  rows,
  label = "Select all rows shown",
}: {
  selection: Selection<T>;
  rows: { key: string; item: T }[];
  label?: string;
}) {
  const state = selection.headerState(rows.map((r) => r.key));
  return (
    <Checkbox
      checked={state.checked}
      indeterminate={state.indeterminate}
      disabled={rows.length === 0}
      onCheckedChange={(on) => selection.toggleAll(rows, Boolean(on))}
      aria-label={`${label} (up to ${selection.limit})`}
    />
  );
}

/** One row's tick box. */
export function RowCheckbox<T>({
  selection,
  rowKey,
  item,
  label,
  disabled,
}: {
  selection: Selection<T>;
  rowKey: string;
  item: T;
  label: string;
  disabled?: boolean;
}) {
  const on = selection.has(rowKey);
  return (
    <Checkbox
      checked={on}
      disabled={disabled || (!on && selection.full())}
      onCheckedChange={(next) => selection.toggle(rowKey, item, Boolean(next))}
      onClick={(event) => event.stopPropagation()}
      aria-label={`Select ${label}`}
    />
  );
}

/** One button of the bar, and what it does to each picked row. */
export interface BulkAction<T> {
  id: string;
  /** button text, e.g. "Unlink" */
  label: string;
  icon: LucideIcon;
  destructive?: boolean;
  /** hide it (no permission, wrong view) */
  hidden?: boolean;
  /** dialog title, e.g. "Unlink accounts" */
  title: string;
  /** what will happen, in plain words */
  explain: string;
  /** rows it can't apply to say why (e.g. "not linked"); they are skipped, not failed */
  skip?: (item: T) => string | null;
  /** ask for a reason for the activity log */
  askReason?: boolean;
  /** make the person type e.g. "DELETE 4" first */
  typeToConfirm?: string;
  /** a value the action needs (e.g. the email to add); `check` returns the cleaned value or null */
  askText?: { label: string; placeholder?: string; check: (text: string) => string | null; invalid: string };
  /** what to tell the server for one row */
  run: (item: T, extra: BulkExtra) => Promise<unknown>;
  /** for actions the server takes in one call (all rows at once) */
  runAll?: (items: T[], extra: BulkExtra) => Promise<unknown>;
  /** react-query keys to refresh after */
  refresh?: unknown[][];
}

/** what the dialog collected: the reason and, for askText actions, the cleaned value */
export interface BulkExtra {
  reason: string;
  text: string;
}

interface Outcome {
  done: number;
  skipped: { name: string; why: string }[];
  failed: { name: string; why: string }[];
}

/** rows run at most this many at a time */
const PARALLEL = 3;

/**
 * The bar over a table once rows are ticked, and its confirm dialog. Each row runs on its own
 * (a few at a time) through the same endpoint as the row's own button, so permissions, checks
 * and the activity log are exactly as for one row; the result lists what was skipped or failed.
 */
export function BulkBar<T>({
  selection,
  noun,
  name,
  actions,
  children,
}: {
  selection: Selection<T>;
  /** "account" → "3 accounts selected" */
  noun: string;
  /** how a row is named in the dialog */
  name: (item: T) => string;
  actions: BulkAction<T>[];
  /** extra buttons that open their own dialog (e.g. "Link to client") */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState<BulkAction<T> | null>(null);
  const shown = actions.filter((a) => !a.hidden);
  if (selection.size === 0 || (shown.length === 0 && !children)) return null;

  return (
    <>
      <div
        role="toolbar"
        aria-label={`Actions for the selected ${plural(2, noun).slice(2)}`}
        className="sticky top-2 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-xl border bg-background/95 p-2 shadow-sm backdrop-blur"
      >
        <span className="px-2 text-sm font-medium">
          {plural(selection.size, noun)} selected
          {selection.full() && <span className="ml-1 text-xs font-normal text-muted-foreground">(the most at once)</span>}
        </span>
        {children}
        {shown.map((action) => (
          <Button
            key={action.id}
            size="sm"
            variant={action.destructive ? "destructive" : "outline"}
            onClick={() => setOpen(action)}
          >
            <action.icon data-icon="inline-start" aria-hidden />
            {action.label}
          </Button>
        ))}
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => selection.clear()}>
          <X data-icon="inline-start" aria-hidden />
          Clear
        </Button>
      </div>
      {open && (
        <ConfirmBulk
          action={open}
          items={selection.items}
          noun={noun}
          name={name}
          onClose={() => setOpen(null)}
          onDone={() => selection.clear()}
        />
      )}
    </>
  );
}

function ConfirmBulk<T>({
  action,
  items,
  noun,
  name,
  onClose,
  onDone,
}: {
  action: BulkAction<T>;
  items: T[];
  noun: string;
  name: (item: T) => string;
  onClose: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [typed, setTyped] = useState("");
  const [text, setText] = useState("");
  const cleanText = action.askText ? action.askText.check(text) : "";
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const plan = useMemo(
    () =>
      items.map((item) => ({ item, why: action.skip?.(item) ?? null })),
    [items, action],
  );
  const todo = plan.filter((p) => !p.why).map((p) => p.item);
  const skipped = plan.filter((p) => p.why).map((p) => ({ name: name(p.item), why: p.why! }));

  const execute = useCallback(async () => {
    setBusy(true);
    setProgress(0);
    const extra: BulkExtra = { reason: reason.trim(), text: cleanText ?? "" };
    const failed: Outcome["failed"] = [];
    let done = 0;
    if (action.runAll) {
      try {
        await action.runAll(todo, extra);
        done = todo.length;
      } catch (error) {
        failed.push({ name: plural(todo.length, noun), why: message(error) });
      }
      setProgress(todo.length);
    } else {
      const queue = [...todo];
      const worker = async () => {
        for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
          try {
            await action.run(item, extra);
            done++;
          } catch (error) {
            failed.push({ name: name(item), why: message(error) });
          }
          setProgress((p) => p + 1);
        }
      };
      await Promise.all(Array.from({ length: Math.min(PARALLEL, queue.length) }, worker));
    }
    for (const key of [...(action.refresh ?? []), ["activity"]]) void queryClient.invalidateQueries({ queryKey: key });
    setBusy(false);
    const result = { done, skipped, failed };
    if (failed.length === 0 && skipped.length === 0) {
      toast.success(`${action.label}: ${plural(done, noun)} done`);
      onDone();
      onClose();
    } else {
      if (failed.length === 0) onDone();
      setOutcome(result);
    }
  }, [action, todo, skipped, reason, cleanText, noun, name, queryClient, onDone, onClose]);

  const blocked =
    (Boolean(action.typeToConfirm) && typed.trim().toUpperCase() !== action.typeToConfirm?.toUpperCase()) ||
    (Boolean(action.askText) && !cleanText);

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {action.title}: {plural(todo.length, noun)}
          </DialogTitle>
          <DialogDescription>{action.explain}</DialogDescription>
        </DialogHeader>

        {outcome ? (
          <div className="flex flex-col gap-2 text-sm">
            <p>
              {outcome.done} done
              {outcome.skipped.length > 0 && `, ${outcome.skipped.length} skipped`}
              {outcome.failed.length > 0 && `, ${outcome.failed.length} not done`}.
            </p>
            <ul className="max-h-60 overflow-y-auto rounded-lg border p-2">
              {[...outcome.failed, ...outcome.skipped].map((r, i) => (
                <li key={i} className="py-1">
                  <span className="font-medium">{r.name}</span>: {r.why}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <ul className="max-h-48 overflow-y-auto rounded-lg border p-2 text-sm">
              {plan.map(({ item, why }, i) => (
                <li key={i} className={why ? "py-0.5 text-muted-foreground line-through decoration-muted-foreground/40" : "py-0.5"}>
                  {name(item)}
                  {why && <span className="ml-1 text-xs no-underline">({why}, skipped)</span>}
                </li>
              ))}
            </ul>
            {action.askText && (
              <Field>
                <FieldLabel htmlFor="bulk-text">{action.askText.label}</FieldLabel>
                <Input
                  id="bulk-text"
                  value={text}
                  autoFocus
                  placeholder={action.askText.placeholder}
                  aria-invalid={Boolean(text.trim()) && !cleanText}
                  onChange={(e) => setText(e.target.value)}
                />
                {text.trim() && !cleanText && <FieldDescription className="text-destructive">{action.askText.invalid}</FieldDescription>}
              </Field>
            )}
            {action.askReason && (
              <Field>
                <FieldLabel htmlFor="bulk-reason">Reason (for the activity log)</FieldLabel>
                <Input
                  id="bulk-reason"
                  value={reason}
                  maxLength={500}
                  onChange={(event) => setReason(event.target.value)}
                />
              </Field>
            )}
            {action.typeToConfirm && (
              <Field>
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                  <FieldLabel htmlFor="bulk-confirm">Type</FieldLabel>
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono select-all">{action.typeToConfirm}</span>
                  <span>to confirm</span>
                </div>
                <Input id="bulk-confirm" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
                <FieldDescription>This can&apos;t be undone.</FieldDescription>
              </Field>
            )}
            {busy && (
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {progress} of {todo.length}…
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {outcome ? "Close" : "Cancel"}
          </Button>
          {!outcome && (
            <Button
              variant={action.destructive ? "destructive" : "default"}
              disabled={busy || blocked || todo.length === 0}
              onClick={() => void execute()}
            >
              {busy && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
              {action.label} {todo.length > 0 && plural(todo.length, noun)}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function plural(n: number, noun: string): string {
  if (n === 1) return `${n} ${noun}`;
  return `${n} ${/[^aeiou]y$/.test(noun) ? `${noun.slice(0, -1)}ies` : `${noun}s`}`;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong";
}
