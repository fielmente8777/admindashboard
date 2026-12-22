"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, CircleAlert, LoaderCircle, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
import { zohoApi } from "@/lib/api/zoho-api";
import { zohoBooksExtrasApi, type ExtraSection } from "@/lib/api/zoho-books-extras-api";
import { formatDateTime } from "@/lib/format";

/** A row of filter buttons, one pressed. */
export function Pills<T extends string>({
  options,
  value,
  labels,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  labels: Record<T, string>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl border p-1" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={value === o}
          onClick={() => onChange(o)}
          className={cn(
            "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
            value === o ? "bg-brand-navy text-white" : "text-muted-foreground hover:bg-muted",
          )}
        >
          {labels[o]}
        </button>
      ))}
    </div>
  );
}

/**
 * When this list was last read from Zoho. Says so plainly when Zoho refused it (a Zoho feature
 * switched off, a missing permission); the invoices and payments still read fine then.
 */
export function SectionNote({ section, noun }: { section: ExtraSection; noun: string }) {
  const status = useQuery({ queryKey: ["zoho", "books", "extras-status"], queryFn: () => zohoBooksExtrasApi.status() });
  const s = status.data?.sections[section];
  if (!s) return null;
  if (s.lastError)
    return (
      <p role="status" className="flex items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
        <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        Zoho didn&apos;t give us its {noun} on the last read: {s.lastError}
      </p>
    );
  if (!s.lastReadAt)
    return <p className="text-xs text-muted-foreground">{noun[0]!.toUpperCase() + noun.slice(1)} haven&apos;t been read from Zoho yet. Press Refresh above, or wait for the next read.</p>;
  return (
    <p className="text-xs text-muted-foreground">
      {s.rows.toLocaleString("en-IN")} {noun} from Zoho, read {formatDateTime(s.lastReadAt)}.
    </p>
  );
}

/** After an action: every Zoho figure on screen may have changed. */
export function useZohoDone(onClose: () => void, message: string | ((result: unknown) => string)) {
  const queryClient = useQueryClient();
  return {
    onSuccess: (result: unknown) => {
      void queryClient.invalidateQueries({ queryKey: ["zoho"] });
      toast.success(typeof message === "string" ? message : message(result));
      onClose();
    },
    onError: (error: Error) => toast.error(error.message),
  };
}

/** A confirm that needs a reason, saved in the activity log. */
export function ReasonDialog({
  title,
  description,
  placeholder,
  confirm,
  destructive,
  run,
  done,
  onClose,
}: {
  title: string;
  description: string;
  placeholder: string;
  confirm: string;
  destructive?: boolean;
  run: (reason: string) => Promise<unknown>;
  done: string;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const mutation = useMutation({ mutationFn: () => run(reason.trim()), ...useZohoDone(onClose, done) });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="zx-reason">Why</FieldLabel>
          <Input id="zx-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder={placeholder} autoFocus />
          <FieldDescription>Saved in the activity log with your name.</FieldDescription>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={reason.trim().length < 3 || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface PickedCustomer {
  contactId: string;
  name: string;
}

/** Search Zoho's customers by name or email and pick one (the list is read once, then filtered here). */
export function CustomerPicker({ value, onChange }: { value: PickedCustomer | null; onChange: (c: PickedCustomer | null) => void }) {
  const [text, setText] = useState("");
  const customers = useQuery({ queryKey: ["zoho", "customers"], queryFn: () => zohoApi.customers(), staleTime: 5 * 60_000 });
  if (value)
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
        <span className="flex items-center gap-2 truncate">
          <Check className="size-4 shrink-0 text-emerald-600" aria-hidden />
          {value.name}
        </span>
        <Button size="icon-sm" variant="ghost" onClick={() => onChange(null)} aria-label="Pick another customer">
          <X aria-hidden />
        </Button>
      </div>
    );
  const needle = text.trim().toLowerCase();
  const matches = needle
    ? (customers.data?.items ?? [])
        .filter(({ contact, linked }) =>
          [contact.name, contact.companyName, contact.email ?? "", linked?.hotelName ?? ""].some((f) => f.toLowerCase().includes(needle)),
        )
        .slice(0, 8)
    : [];
  return (
    <div className="flex flex-col gap-1">
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={customers.isPending ? "Loading Zoho customers…" : "Type a customer's name or email"}
        aria-label="Zoho customer"
        autoComplete="off"
      />
      {customers.isError && <p className="text-xs text-destructive">{customers.error.message}</p>}
      {needle && (
        <ul className="max-h-56 overflow-y-auto rounded-lg border" role="listbox" aria-label="Matching customers">
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">No Zoho customer matches.</li>
          ) : (
            matches.map(({ contact, linked }) => (
              <li key={contact.contactId} role="option" aria-selected={false}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                  onClick={() => onChange({ contactId: contact.contactId, name: contact.name })}
                >
                  {contact.name}
                  <span className="block text-xs text-muted-foreground">
                    {[contact.email, linked ? `client: ${linked.hotelName ?? linked.ndid}` : null].filter(Boolean).join(" · ") || "—"}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/** "1,234.50" in rupees → paise; NaN when it isn't a number. */
export const paiseFrom = (rupees: string) => Math.round(Number(rupees.replace(/,/g, "")) * 100);
