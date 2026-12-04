"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, ChevronsUpDown, LoaderCircle, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { ClientAvatar } from "@/components/clients/client-picker";
import { formatCustomerId, googleAdsApi, targetLabel, type GoogleAdsAccountRow } from "@/lib/api/google-ads-api";

type Option = { customerId: string; hotel: string; account: string; hotelName: string | null };

/**
 * "Which client's ads am I looking at?": a button with the hotel's name that opens every linked
 * Google Ads account, searchable by hotel or account name or id. Picking one opens it here.
 */
export function AdsAccountSwitcher({ customerId, hotel }: { customerId: string; hotel: string | null }) {
  const router = useRouter();
  const boxRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [active, setActive] = useState(0);

  // linked accounts are a few hundred at most: load once, filter here (hotel names are not searchable on the server)
  const accounts = useQuery({
    queryKey: ["google-ads", "accounts", "switcher"],
    queryFn: () => googleAdsApi.accounts({ filter: "linked", page: 1, limit: 200 }),
    enabled: open,
    staleTime: 5 * 60_000,
  });

  const options: Option[] = useMemo(
    () =>
      (accounts.data?.items ?? [])
        .filter((a): a is GoogleAdsAccountRow & { link: NonNullable<GoogleAdsAccountRow["link"]> } => Boolean(a.link))
        .map((a) => ({
          customerId: a.customerId,
          hotel: targetLabel(a.link.target),
          hotelName: a.link.target.hotelName,
          account: a.name ?? formatCustomerId(a.customerId),
        }))
        .sort((x, y) => x.hotel.localeCompare(y.hotel)),
    [accounts.data],
  );
  const words = input.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = options.filter((o) => {
    const hay = `${o.hotel} ${o.account} ${o.customerId}`.toLowerCase();
    return words.every((w) => hay.includes(w.replace(/-/g, "")) || hay.includes(w));
  });

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const pick = (o: Option) => {
    setOpen(false);
    setInput("");
    if (o.customerId !== customerId) router.push(`/google-ads/${o.customerId}`);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!shown.length) return;
      setActive((i) => (event.key === "ArrowDown" ? (i + 1) % shown.length : i <= 0 ? shown.length - 1 : i - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      const o = shown[active];
      if (o) pick(o);
    } else if (event.key === "Escape") setOpen(false);
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          "flex h-11 max-w-80 min-w-60 items-center gap-2.5 rounded-xl border bg-background px-2.5 text-left shadow-xs transition-colors hover:bg-muted",
          open && "bg-muted",
        )}
      >
        <ClientAvatar name={hotel} className="size-7" />
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] leading-tight text-muted-foreground">Client</span>
          <span className="block truncate text-sm font-semibold leading-tight">{hotel ?? "Not linked"}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>

      {open && (
        <div className="absolute top-full right-0 z-50 mt-1.5 w-[24rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border bg-popover shadow-lg">
          <div className="relative border-b">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              autoFocus
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Search hotel, account or id"
              aria-label="Search Google Ads accounts"
              className="h-11 w-full bg-transparent pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul role="listbox" className="max-h-80 overflow-y-auto p-1 text-sm">
            {accounts.isPending && (
              <li className="flex items-center justify-center gap-2 px-3 py-6 text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" aria-hidden /> Loading accounts…
              </li>
            )}
            {shown.map((o, i) => (
              <li
                key={o.customerId}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5", i === active && "bg-accent")}
              >
                <ClientAvatar name={o.hotelName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{o.hotel}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {o.account} · {formatCustomerId(o.customerId)}
                  </span>
                </span>
                {o.customerId === customerId && <Check className="size-4 shrink-0 text-brand-orange" aria-label="Open now" />}
              </li>
            ))}
            {accounts.data && shown.length === 0 && (
              <li className="px-3 py-6 text-center text-muted-foreground">{input ? `Nothing matches “${input}”.` : "No linked accounts yet."}</li>
            )}
          </ul>
          {accounts.data && accounts.data.total > options.length && (
            <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">
              Showing the first {options.length} of {accounts.data.total} linked accounts.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
