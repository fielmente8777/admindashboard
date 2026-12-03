"use client";

import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { clientsApi, propertyLabel, type ClientPage } from "@/lib/api/clients-api";

/** The property someone picked, with the label the confirm button shows. */
export interface PropertyChoice {
  ndid: string;
  hid: string;
  label: string;
}

type ClientRow = ClientPage["items"][number] & { test: boolean };

/**
 * Search box + list of client properties, for "link this account/page to a client" dialogs.
 *
 * It searches real clients AND Eazotel's own accounts (owner login on @eazotel.com /
 * @fielmente.com, which the Clients screen keeps under its Test tab). Fielmente's own ad
 * accounts and pages belong to the Fielmente dashboard, so leaving test accounts out made
 * them impossible to link. Test accounts carry a "Test account" badge.
 */
export function PropertyPicker({
  initialSearch,
  choice,
  onChoose,
  current,
}: {
  initialSearch: string;
  choice: PropertyChoice | null;
  onChoose: (choice: PropertyChoice) => void;
  /** the property it belongs to now: shown, but can't be picked again */
  current?: { ndid: string; hid: string } | null;
}) {
  const [search, setSearch] = useState(PropertyPicker.firstWords(initialSearch));
  const query = useDeferredValue(search.trim());

  const results = useQuery({
    queryKey: ["clients", "property-picker", query],
    queryFn: () => PropertyPicker.search(query),
    enabled: query.length >= 2,
  });

  return (
    <>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search hotels by name, domain, email or ndid"
          aria-label="Search clients"
          className="pl-8"
          autoFocus
        />
      </div>

      <div className="max-h-72 min-h-24 overflow-y-auto rounded-lg border" role="listbox" aria-label="Properties">
        {query.length < 2 && <p className="p-3 text-sm text-muted-foreground">Type at least two letters.</p>}
        {query.length >= 2 && results.isPending && <p className="p-3 text-sm text-muted-foreground">Searching…</p>}
        {results.error && <p className="p-3 text-sm text-destructive">{results.error.message}</p>}
        {results.data?.length === 0 && (
          <p className="p-3 text-sm text-muted-foreground">No hotel matches. Try part of the name, an email or the ndid.</p>
        )}
        {results.data?.map((client) => (
          <div key={client.ndid} className="border-b p-2 last:border-b-0">
            <p className="flex items-baseline justify-between gap-2 px-1 text-xs font-medium text-muted-foreground">
              <span className="flex items-center gap-1.5">
                {client.hotelName ?? "Unnamed hotel"}
                {client.test && (
                  <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                    Test account
                  </Badge>
                )}
              </span>
              <span className="font-mono text-[10px]">{client.ndid}</span>
            </p>
            {client.properties.length === 0 && (
              <p className="px-2 py-1.5 text-sm text-muted-foreground">This client has no property yet.</p>
            )}
            {client.properties.map((p) => {
              const label = `${client.hotelName ?? "Hotel"}${p.name && p.name !== client.hotelName ? ` · ${p.name}` : ""}`;
              const chosen = choice?.ndid === client.ndid && choice.hid === p.hid;
              const isCurrent = current?.ndid === client.ndid && current.hid === p.hid;
              return (
                <button
                  key={p.hid}
                  type="button"
                  role="option"
                  aria-selected={chosen}
                  disabled={isCurrent}
                  onClick={() => onChoose({ ndid: client.ndid, hid: p.hid, label })}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:cursor-default disabled:opacity-60",
                    chosen && "bg-brand-navy/10 font-medium text-brand-navy",
                  )}
                >
                  <Check className={cn("size-4 shrink-0", !chosen && "invisible")} aria-hidden />
                  <span className="flex-1">
                    {propertyLabel(p, client.hotelName)}
                    {isCurrent && " (now)"}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">{p.hid}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}

/** Real clients first, then Eazotel's own (test) accounts, without duplicates. */
PropertyPicker.search = async (query: string): Promise<ClientRow[]> => {
  const [clients, test] = await Promise.all([
    clientsApi.list({ search: query, limit: 8 }),
    clientsApi.list({ search: query, limit: 5, kind: "test" }),
  ]);
  const seen = new Set<string>();
  const rows: ClientRow[] = [];
  for (const [page, isTest] of [
    [clients, false],
    [test, true],
  ] as const) {
    for (const item of page.items) {
      if (seen.has(item.ndid)) continue;
      seen.add(item.ndid);
      rows.push({ ...item, test: isTest });
    }
  }
  return rows;
};

/**
 * The search starts from the account's or page's own name, which is usually the hotel's.
 * Names like "Fielmente_Main" or "Hotel-Ivara Ads" become "Fielmente" / "Hotel Ivara": every
 * word must match, so tags such as "Main" or "Ads" would otherwise hide the hotel.
 */
PropertyPicker.firstWords = (name: string): string =>
  name
    .replace(/[_\-|·]+/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !/^(main|ads?|account|eazotel|page|official|google|meta|fb|\d+)$/i.test(w))
    .slice(0, 2)
    .join(" ");
