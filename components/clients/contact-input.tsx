"use client";

import { cn } from "cn";
import { Mail, Phone, Plus, X } from "lucide-react";
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";

import type { ContactSource, ContactSuggestion } from "@/lib/api/clients-api";

type Kind = "email" | "phone";

const EMAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+$/;
const SOURCE_TAG: Record<ContactSource, string> = {
  hotel: "Hotel",
  owner: "Account holder",
  team: "Team",
  alerts: "In alerts",
  report: "Gets report",
};

/** The value as it is saved, or null when it isn't one: emails lower-case, numbers "+digits". */
export function normalizeContact(kind: Kind, raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  if (kind === "email") {
    const email = text.toLowerCase();
    return EMAIL.test(email) ? email : null;
  }
  let digits = text.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 10) digits = `91${digits}`;
  return /^[1-9]\d{10,14}$/.test(digits) ? `+${digits}` : null;
}

const digitsOf = (value: string) => value.replace(/\D/g, "");
const same = (kind: Kind, a: string, b: string) =>
  kind === "email" ? a.toLowerCase() === b.toLowerCase() : digitsOf(a).replace(/^91(?=\d{10}$)/, "") === digitsOf(b).replace(/^91(?=\d{10}$)/, "");

/**
 * Emails or WhatsApp numbers as chips, Gmail-style. Focusing it lists the client's own
 * addresses (hotel, account holder, team, ones already used); typing filters them, ↑ ↓ and
 * Enter pick one, and anything else typed is added as written once it is valid (Enter, comma
 * or paste). Numbers are kept as "+" and digits; a 10-digit number is taken as Indian.
 */
export function ContactInput({
  kind,
  value,
  onChange,
  suggestions,
  disabled = false,
  placeholder,
  max = 10,
  id,
  "aria-label": ariaLabel,
}: {
  kind: Kind;
  value: string[];
  onChange: (next: string[]) => void;
  suggestions: ContactSuggestion[];
  disabled?: boolean;
  placeholder?: string;
  max?: number;
  id?: string;
  "aria-label"?: string;
}) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // where the list floats: fixed to the page, so a card (overflow hidden) never cuts it off
  const [place, setPlace] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [error, setError] = useState("");
  const full = value.length >= max;

  const matches = useMemo(() => {
    const q = draft.trim().toLowerCase();
    const qDigits = digitsOf(q);
    return suggestions
      .filter((s) => !value.some((v) => same(kind, v, s.value)))
      .filter(
        (s) =>
          !q ||
          s.value.toLowerCase().includes(q) ||
          s.label.toLowerCase().includes(q) ||
          (kind === "phone" && qDigits.length >= 2 && digitsOf(s.value).includes(qDigits)),
      )
      .slice(0, 8);
  }, [draft, suggestions, value, kind]);

  const typed = normalizeContact(kind, draft);
  const typedIsNew = typed !== null && !value.some((v) => same(kind, v, typed)) && !matches.some((m) => same(kind, m.value, typed));
  const rows = [...matches.map((m) => ({ ...m, manual: false })), ...(typedIsNew ? [{ value: typed!, label: "Add as typed", source: null, manual: true }] : [])];

  const add = (raw: string) => {
    const next = normalizeContact(kind, raw);
    if (!next) {
      setError(
        kind === "email"
          ? `"${raw.trim()}" isn't an email address.`
          : `"${raw.trim()}" needs the full number with country code, e.g. +91 98765 43210.`,
      );
      return false;
    }
    if (value.some((v) => same(kind, v, next))) {
      setDraft("");
      return true;
    }
    if (full) {
      setError(`At most ${max}.`);
      return false;
    }
    onChange([...value, next]);
    setDraft("");
    setError("");
    setActive(0);
    return true;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (rows.length) setActive((i) => (i + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (open && rows[active]) add(rows[active].value);
      else if (draft.trim()) add(draft);
      return;
    }
    if ((event.key === "," || event.key === ";" || event.key === "Tab") && draft.trim()) {
      if (event.key !== "Tab") event.preventDefault();
      add(draft);
      return;
    }
    if (event.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
    if (event.key === "Escape") setOpen(false);
  };

  // pasting "a@x.com, b@y.com" adds each one
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    const parts = text.split(/[,;\n]/).map((p) => p.trim()).filter(Boolean);
    if (parts.length < 2) return;
    event.preventDefault();
    const added = parts.map((p) => normalizeContact(kind, p)).filter((p): p is string => p !== null);
    const merged = [...value];
    for (const a of added) if (!merged.some((v) => same(kind, v, a)) && merged.length < max) merged.push(a);
    onChange(merged);
    if (added.length < parts.length) setError("Some pasted entries weren't valid and were left out.");
  };

  const showList = open && !disabled && rows.length > 0;

  // Measure the box and open below it, or above when there is no room below. Follows scrolling
  // (any scrolling parent) and resizing while open.
  useLayoutEffect(() => {
    if (!showList) return;
    const measure = () => {
      const box = boxRef.current?.getBoundingClientRect();
      if (!box) return;
      const below = window.innerHeight - box.bottom;
      setPlace(
        below < 220 && box.top > below
          ? { left: box.left, width: box.width, bottom: window.innerHeight - box.top + 4 }
          : { left: box.left, width: box.width, top: box.bottom + 4 },
      );
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure, true);
      window.removeEventListener("resize", measure);
    };
  }, [showList, value.length]);

  const Icon = kind === "email" ? Mail : Phone;

  return (
    <div className="relative">
      <div
        ref={boxRef}
        className={cn(
          "flex min-h-9 w-full flex-wrap items-center gap-1 rounded-lg border border-input bg-transparent px-1.5 py-1 text-sm transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30",
          disabled && "pointer-events-none opacity-50",
          error && "border-destructive",
        )}
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((v) => (
          <span key={v} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted py-0.5 pr-0.5 pl-1.5 text-xs">
            <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate" title={suggestions.find((s) => same(kind, s.value, v))?.label}>
              {v}
            </span>
            <button
              type="button"
              aria-label={`Remove ${v}`}
              className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
              onClick={(e) => {
                e.stopPropagation();
                onChange(value.filter((x) => x !== v));
              }}
            >
              <X className="size-3" aria-hidden />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          id={id}
          value={draft}
          disabled={disabled}
          onChange={(e) => {
            setDraft(e.target.value);
            setError("");
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // a valid half-typed entry is kept, as Gmail does
            setTimeout(() => setOpen(false), 120);
            if (draft.trim() && normalizeContact(kind, draft)) add(draft);
          }}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          placeholder={value.length ? (full ? "" : "Add another") : placeholder}
          inputMode={kind === "phone" ? "tel" : "email"}
          // type search + an unusual name: Chrome then offers no saved addresses over our list
          type="search"
          name={`ez-contact-${listId}`}
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          role="combobox"
          aria-expanded={open && rows.length > 0}
          aria-controls={listId}
          aria-label={ariaLabel}
          aria-invalid={Boolean(error)}
          className="h-7 min-w-36 flex-1 bg-transparent px-1 outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
      </div>

      {showList && place && createPortal(
        <ul
          id={listId}
          role="listbox"
          style={{ position: "fixed", left: place.left, width: place.width, top: place.top, bottom: place.bottom }}
          className="z-[100] max-h-72 overflow-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-lg"
        >
          {!draft && (
            <li className="px-2 pt-1 pb-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              This client&apos;s {kind === "email" ? "emails" : "numbers"}
            </li>
          )}
          {rows.map((row, i) => (
            <li
              key={`${row.manual ? "new" : "s"}-${row.value}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                add(row.value);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5",
                i === active ? "bg-accent text-accent-foreground" : "",
              )}
            >
              {row.manual ? (
                <Plus className="size-3.5 shrink-0 text-brand-orange" aria-hidden />
              ) : (
                <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{row.value}</span>
                <span className="block truncate text-xs text-muted-foreground">{row.label}</span>
              </span>
              {row.source && (
                <span className="shrink-0 rounded-full border px-1.5 py-px text-[10px] text-muted-foreground">
                  {SOURCE_TAG[row.source]}
                </span>
              )}
            </li>
          ))}
        </ul>,
        document.body,
      )}

      {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
    </div>
  );
}
