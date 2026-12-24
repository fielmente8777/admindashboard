"use client";

import { cn } from "cn";
import { Loader2 } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Segment } from "@/lib/api/trade-directory-api";

import { useCategories } from "./use-categories";

/**
 * Pick which categories of Eazotel's directory one client may use (e.g. only travel agents, no
 * wedding planners). Used when approving a request and to change it later. `null` = every
 * category, including ones added later.
 */
export function AccessCategoriesDialog({
  hotel,
  initial,
  mode,
  busy,
  askNote = false,
  summary,
  disabled = false,
  onSave,
  onClose,
}: {
  hotel: string;
  initial: Segment[] | null;
  mode: "approve" | "edit";
  busy: boolean;
  /** access given without a request: ask who wanted it (kept with the access and in the activity log) */
  askNote?: boolean;
  /** shown under the description, e.g. how many of the picked clients already have access */
  summary?: ReactNode;
  /** nothing to save (e.g. every picked client already has access) */
  disabled?: boolean;
  onSave: (segments: Segment[] | null, note?: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const { categories, loading } = useCategories();
  const [all, setAll] = useState(initial === null);
  const [picked, setPicked] = useState<Set<Segment>>(() => new Set(initial ?? []));

  const toggle = (key: Segment, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  const blocked = !all && picked.size === 0;
  // every category ticked = "every category" (so ones added later are included too)
  const save = () =>
    onSave(all || (categories.length > 0 && picked.size >= categories.length) ? null : [...picked], askNote ? note.trim() || undefined : undefined);

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{mode === "approve" ? `Give ${hotel} access` : `What ${hotel} can see`}</DialogTitle>
          <DialogDescription>
            Pick the kinds of contacts from Eazotel&apos;s directory they may browse and send campaigns to. Their own contacts are not affected.
          </DialogDescription>
        </DialogHeader>
        {summary}

        <div role="radiogroup" aria-label="Categories" className="grid gap-2">
          {[
            { value: true, title: "Every category", hint: "Everything in the directory, and new categories when they are added." },
            { value: false, title: "Only some categories", hint: "For example only travel agents." },
          ].map((o) => (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={all === o.value}
              onClick={() => setAll(o.value)}
              className={cn(
                "rounded-lg border p-3 text-left text-sm transition-colors",
                all === o.value ? "border-primary bg-primary/5" : "hover:bg-muted",
              )}
            >
              <div className="font-medium">{o.title}</div>
              <div className="text-xs text-muted-foreground">{o.hint}</div>
            </button>
          ))}
        </div>

        {!all && (
          <div className="max-h-64 overflow-y-auto rounded-lg border p-2">
            {loading && <p className="p-2 text-sm text-muted-foreground">Loading categories…</p>}
            {!loading && (
              <div className="mb-1 flex items-center justify-between px-2 text-xs text-muted-foreground">
                <span>
                  {picked.size} of {categories.length} picked
                </span>
                <span className="flex gap-3">
                  <button type="button" className="hover:text-foreground" onClick={() => setPicked(new Set(categories.map((c) => c.key)))}>
                    Tick all
                  </button>
                  <button type="button" className="hover:text-foreground" onClick={() => setPicked(new Set())}>
                    Clear
                  </button>
                </span>
              </div>
            )}
            <div className="grid gap-1 sm:grid-cols-2">
              {categories.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted">
                  <Checkbox checked={picked.has(c.key)} onCheckedChange={(on) => toggle(c.key, Boolean(on))} />
                  <span className="size-2 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
                  {c.label}
                </label>
              ))}
            </div>
          </div>
        )}
        {blocked && <p className="text-xs text-destructive">Tick at least one category.</p>}

        {askNote && (
          <div className="grid gap-1.5">
            <label htmlFor="access-note" className="text-sm font-medium">
              Who asked for it <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Input
              id="access-note"
              value={note}
              maxLength={500}
              placeholder="e.g. Their GM Rahul asked on a call"
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={save} disabled={busy || blocked || disabled}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            {mode === "approve" ? "Approve" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
