"use client";

import { cn } from "cn";
import { LoaderCircle, Search, X } from "lucide-react";
import { Fragment, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/** Wait this long after the last key before searching, so a word is one request, not one per letter. */
export const SEARCH_DEBOUNCE_MS = 250;

/** The typed words of a search, for highlighting. */
export const searchWords = (term: string) => term.trim().split(/\s+/).filter(Boolean);

/** Text with the typed words in bold, e.g. "Hotel **Villa** Antilla". */
export function Highlight({ text, words }: { text: string; words: string[] }) {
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

/** The dropdown under the box: matches to jump to while the list below follows the typing. */
export interface SearchSuggestions<T> {
  items: T[];
  /** a request for suggestions is running */
  loading?: boolean;
  /** the request finished (so "no match" can be shown) */
  ready?: boolean;
  keyOf: (item: T) => string;
  render: (item: T, words: string[]) => ReactNode;
  onPick: (item: T) => void;
  /** e.g. "No hotel matches" (the term is added) */
  emptyText?: string;
  /** a hint under the matches */
  footer?: ReactNode;
}

/**
 * The console's one search box. Searching starts while typing (a moment after the last key, no
 * button): `onSearch` gets the trimmed text. Enter searches at once, the × or Escape clears.
 *
 * With `suggestions`, a dropdown shows matches as you type: ↑ ↓ pick one, Enter or a click
 * opens it, Escape or a click outside closes the list. Lists that filter in the browser can
 * pass `debounceMs={0}`.
 */
export function SearchBox<T = never>({
  onSearch,
  placeholder = "Search",
  label,
  defaultValue = "",
  debounceMs = SEARCH_DEBOUNCE_MS,
  loading = false,
  suggestions,
  autoFocus,
  size = "default",
  className,
}: {
  onSearch: (term: string) => void;
  placeholder?: string;
  /** read by screen readers; the placeholder when left out */
  label?: string;
  defaultValue?: string;
  debounceMs?: number;
  /** the list is loading for the current text (spinner in the box) */
  loading?: boolean;
  suggestions?: SearchSuggestions<T>;
  autoFocus?: boolean;
  size?: "default" | "sm";
  className?: string;
}) {
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [input, setInput] = useState(defaultValue);
  const [term, setTerm] = useState(defaultValue.trim());
  const searched = useRef(defaultValue.trim());
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  /** Searches for this text now (once per distinct text, so the page is not asked twice). */
  const commit = (next: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (next === searched.current) return;
    searched.current = next;
    setTerm(next);
    setActive(-1);
    onSearch(next);
  };
  // the search follows the typing, a moment after the last key
  const type = (value: string) => {
    setInput(value);
    setOpen(true);
    if (debounceMs <= 0) return commit(value.trim());
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(value.trim()), debounceMs);
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  // a click outside closes the suggestions
  useEffect(() => {
    if (!suggestions) return;
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [suggestions]);

  const items = suggestions?.items ?? [];
  const words = searchWords(term);
  const showList = !!suggestions && open && term.length > 0 && (items.length > 0 || !!suggestions.ready);
  const busy = loading || !!suggestions?.loading || input.trim() !== term;

  const clear = () => {
    setInput("");
    setOpen(false);
    commit("");
  };
  const pick = (item: T) => {
    setOpen(false);
    suggestions?.onPick(item);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if ((event.key === "ArrowDown" || event.key === "ArrowUp") && suggestions) {
      event.preventDefault();
      setOpen(true);
      if (!items.length) return;
      setActive((i) => (event.key === "ArrowDown" ? (i + 1) % items.length : i <= 0 ? items.length - 1 : i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const chosen = showList ? items[active] : undefined;
      if (chosen !== undefined) pick(chosen);
      else {
        // Enter alone: search now, without waiting
        commit(input.trim());
        setOpen(false);
      }
    } else if (event.key === "Escape") {
      if (showList) setOpen(false);
      else if (input) clear();
    }
  };

  const small = size === "sm";
  return (
    <div ref={boxRef} className={cn("relative w-full", className)} role="search">
      <Search
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground",
          small ? "left-2.5 size-3.5" : "left-3 size-4",
        )}
        aria-hidden
      />
      <input
        type="text"
        inputMode="search"
        value={input}
        onChange={(event) => type(event.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        {...(suggestions
          ? {
              role: "combobox",
              "aria-expanded": showList,
              "aria-controls": listId,
              "aria-autocomplete": "list" as const,
              "aria-activedescendant": showList && active >= 0 ? `${listId}-${active}` : undefined,
            }
          : {})}
        className={cn(
          "w-full rounded-lg border border-input bg-background text-sm shadow-xs transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30",
          small ? "h-8 pr-8 pl-8" : "h-9 pr-9 pl-9",
        )}
      />
      <span className="absolute top-1/2 right-1.5 flex -translate-y-1/2 items-center">
        {busy && input ? (
          <LoaderCircle className="m-1 size-4 animate-spin text-muted-foreground" aria-label="Searching" />
        ) : input ? (
          <button
            type="button"
            aria-label="Clear the search"
            onClick={clear}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </span>

      {showList && suggestions && (
        <ul
          id={listId}
          role="listbox"
          className="absolute top-full right-0 left-0 z-50 mt-1.5 max-h-80 overflow-y-auto rounded-xl border bg-popover py-1 text-sm shadow-lg"
        >
          {items.map((item, i) => (
            <li
              key={suggestions.keyOf(item)}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(item);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("cursor-pointer px-3 py-2", i === active && "bg-accent")}
            >
              {suggestions.render(item, words)}
            </li>
          ))}
          {items.length === 0 && (
            <li className="px-3 py-2.5 text-muted-foreground">
              {suggestions.emptyText ?? "Nothing matches"} “{term}”.
            </li>
          )}
          {items.length > 0 && suggestions.footer && (
            <li className="border-t px-3 pt-1.5 pb-1 text-[11px] text-muted-foreground">{suggestions.footer}</li>
          )}
        </ul>
      )}
    </div>
  );
}
