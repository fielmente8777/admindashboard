"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, ChevronsUpDown, LoaderCircle, Search } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { clientsApi, type ClientSummary } from "@/lib/api/clients-api";

const DEBOUNCE_MS = 200;

/** Two letters for a hotel's little square ("Destin Dhella Retreat" → "DD"). */
export function initials(name: string | null): string {
  return (name ?? "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function ClientAvatar({ name, className }: { name: string | null; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-navy/10 text-[11px] font-bold text-brand-navy",
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}

/**
 * A search box with the matching hotels right under it (no button): type part of a name,
 * domain, email or ndid; ↑ ↓ and Enter, or a click, picks one. With nothing typed it lists the
 * first hotels, so it also works as a plain list.
 */
export function ClientPickerList({
  onPick,
  currentNdid,
  autoFocus = true,
  placeholder = "Search hotels: name, domain, email or ndid",
  className,
}: {
  onPick: (client: ClientSummary) => void;
  /** ticked in the list */
  currentNdid?: string;
  autoFocus?: boolean;
  placeholder?: string;
  className?: string;
}) {
  const listId = useId();
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(input.trim());
      setActive(0);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input]);

  const results = useQuery({
    queryKey: ["clients", "suggest", "clients", term, "picker"],
    queryFn: () => clientsApi.list({ search: term || undefined, limit: 8, kind: "clients" }),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  });
  const items = results.data?.items ?? [];

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!items.length) return;
      setActive((i) => (event.key === "ArrowDown" ? (i + 1) % items.length : i <= 0 ? items.length - 1 : i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const pick = items[active];
      if (pick) onPick(pick);
    }
  };

  return (
    <div className={cn("flex flex-col", className)}>
      <div className="relative border-b">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input
          type="text"
          value={input}
          autoFocus={autoFocus}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          aria-label="Search clients"
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          className="h-11 w-full bg-transparent pr-9 pl-9 text-sm outline-none placeholder:text-muted-foreground"
        />
        {results.isFetching && (
          <LoaderCircle className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />
        )}
      </div>
      <ul id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1 text-sm">
        {items.map((client, i) => {
          const current = client.ndid === currentNdid;
          return (
            <li
              key={client.ndid}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => {
                event.preventDefault();
                onPick(client);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5", i === active && "bg-accent")}
            >
              <ClientAvatar name={client.hotelName} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{client.hotelName ?? "Unnamed hotel"}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[client.domain, client.planName].filter(Boolean).join(" · ") || client.ndid}
                </span>
              </span>
              {current && <Check className="size-4 shrink-0 text-brand-orange" aria-label="Open now" />}
            </li>
          );
        })}
        {results.isPending && <li className="px-3 py-6 text-center text-muted-foreground">Loading hotels…</li>}
        {results.data && items.length === 0 && (
          <li className="px-3 py-6 text-center text-muted-foreground">{term ? `No hotel matches “${term}”.` : "No hotels yet."}</li>
        )}
      </ul>
    </div>
  );
}

/**
 * A small "switch client" button that opens the picker in a panel under it. Closes on a pick,
 * a click outside or Escape.
 */
export function ClientSwitcher({
  currentNdid,
  onPick,
  label = "Switch client",
  children,
  align = "start",
}: {
  currentNdid?: string;
  onPick: (client: ClientSummary) => void;
  label?: string;
  /** the button's face; default: an up-down chevron icon */
  children?: ReactNode;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-lg border bg-background text-sm font-medium shadow-xs transition-colors hover:bg-muted",
          children ? "h-9 px-3" : "size-8 justify-center",
          open && "bg-muted",
        )}
      >
        {children}
        <ChevronsUpDown className="size-4 text-muted-foreground" aria-hidden />
      </button>
      {open && (
        <div
          className={cn(
            "absolute top-full z-50 mt-1.5 w-[22rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border bg-popover shadow-lg",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          <ClientPickerList
            currentNdid={currentNdid}
            onPick={(client) => {
              setOpen(false);
              onPick(client);
            }}
          />
        </div>
      )}
    </div>
  );
}
