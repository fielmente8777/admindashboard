"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Building2, LoaderCircle, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { clientsApi } from "@/lib/api/clients-api";

const DEBOUNCE_MS = 250;

/** "Hotel Villa Antilla" with the typed words in bold */
function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return <>{text}</>;
  const pattern = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (
    <>
      {text.split(pattern).map((part, i) =>
        i % 2 === 1 ? (
          <b key={i} className="font-semibold text-foreground">
            {part}
          </b>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/**
 * Search as you type, like Google or YouTube: the list below follows what is typed (after a
 * short pause, no button), and a dropdown suggests matching hotels; ↑ ↓ and Enter, or a
 * click, open one. Words may come in any order ("antilla villa").
 *   onSearch(term)  the list's search, called while typing
 */
export function ClientSearchBox({
  kind,
  onSearch,
  placeholder = "Search hotels: name, domain, email or ndid",
}: {
  kind: "clients" | "test";
  onSearch: (term: string) => void;
  placeholder?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  // the list follows the typing, a moment after the last key
  useEffect(() => {
    const timer = setTimeout(() => {
      setTerm(input.trim());
      setActive(-1);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [input]);
  useEffect(() => {
    onSearch(term);
  }, [term, onSearch]);

  const suggestions = useQuery({
    queryKey: ["clients", "suggest", kind, term],
    queryFn: () => clientsApi.list({ search: term, limit: 6, kind }),
    enabled: term.length > 0,
    staleTime: 30_000,
  });
  const items = suggestions.data?.items ?? [];
  const words = term.split(/\s+/).filter(Boolean);
  const showList = open && term.length > 0;

  // a click outside closes the suggestions
  useEffect(() => {
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const go = (ndid: string) => {
    setOpen(false);
    router.push(`/clients/${encodeURIComponent(ndid)}`);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (!items.length) return;
      setActive((i) => (event.key === "ArrowDown" ? (i + 1) % items.length : i <= 0 ? items.length - 1 : i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const pick = items[active];
      if (pick) go(pick.ndid);
      else {
        // Enter alone: search now, without waiting
        setTerm(input.trim());
        setOpen(false);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={boxRef} className="relative mb-4 max-w-xl">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        type="text"
        value={input}
        onChange={(event) => {
          setInput(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label="Search clients"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        className="h-10 w-full rounded-full border border-input bg-background pr-10 pl-9 text-sm shadow-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      />
      <span className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center">
        {suggestions.isFetching ? (
          <LoaderCircle className="m-1.5 size-4 animate-spin text-muted-foreground" aria-hidden />
        ) : input ? (
          <button
            type="button"
            aria-label="Clear the search"
            onClick={() => {
              setInput("");
              setTerm("");
            }}
            className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </span>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute top-full right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-xl border bg-popover py-1 text-sm shadow-lg"
        >
          {items.map((client, i) => (
            <li
              key={client.ndid}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => {
                event.preventDefault();
                go(client.ndid);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center gap-3 px-3 py-2", i === active && "bg-accent")}
            >
              <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-muted-foreground">
                  <Highlight text={client.hotelName ?? "Unnamed hotel"} words={words} />
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[client.domain, client.hotelEmail].filter(Boolean).join(" · ") || client.ndid}
                </span>
              </span>
            </li>
          ))}
          {suggestions.data && items.length === 0 && (
            <li className="px-3 py-2.5 text-muted-foreground">No hotel matches “{term}”.</li>
          )}
          {suggestions.data && items.length > 0 && (
            <li className="border-t px-3 pt-1.5 pb-1 text-[11px] text-muted-foreground">
              ↑ ↓ to choose · Enter to open · the list below already shows every match
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
