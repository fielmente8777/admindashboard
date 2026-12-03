"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { Check, Loader2, Search } from "lucide-react";
import { useDeferredValue, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { clientsApi, propertyLabel } from "@/lib/api/clients-api";
import {
  formatCustomerId,
  googleAdsApi,
  targetLabel,
  type GoogleAdsAccountRow,
} from "@/lib/api/google-ads-api";

interface Choice {
  ndid: string;
  hid: string;
  label: string;
}

/** Choose the client property a Google Ads account belongs to. */
export function LinkAccountDialog({
  account,
  onClose,
}: {
  account: Pick<GoogleAdsAccountRow, "customerId" | "name" | "link">;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  // start from the account's own name: it is usually the hotel's
  const [search, setSearch] = useState(account.name ?? "");
  const query = useDeferredValue(search.trim());
  const [choice, setChoice] = useState<Choice | null>(null);

  const results = useQuery({
    queryKey: ["clients", "list", query, "google-ads-link"],
    queryFn: () => clientsApi.list({ search: query, limit: 8 }),
    enabled: query.length >= 2,
  });

  const save = useMutation({
    mutationFn: (c: Choice) => googleAdsApi.link(account.customerId, c.ndid, c.hid),
    onSuccess: (out, c) => {
      void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(
        `${account.name ?? "Account"} now belongs to ${c.label}.${out.movedFrom ? " The old client no longer sees it." : ""} The first sync is running.`,
      );
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {account.link ? "Move" : "Link"} {account.name ?? formatCustomerId(account.customerId)}
          </DialogTitle>
          <DialogDescription>
            The client sees this account&apos;s campaigns and numbers on its Google Ads page. One account belongs to one
            client.
            {account.link && " Moving it deletes the current client's copy of the data at once."}
          </DialogDescription>
        </DialogHeader>

        {account.link && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
            Now: <span className="font-medium">{targetLabel(account.link.target)}</span>
          </p>
        )}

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
          {results.data?.items.length === 0 && (
            <p className="p-3 text-sm text-muted-foreground">No hotel matches. Try part of the name or the ndid.</p>
          )}
          {results.data?.items.map((client) => (
            <div key={client.ndid} className="border-b p-2 last:border-b-0">
              <p className="flex items-baseline justify-between gap-2 px-1 text-xs font-medium text-muted-foreground">
                <span>{client.hotelName ?? "Unnamed hotel"}</span>
                <span className="font-mono text-[10px]">{client.ndid}</span>
              </p>
              {client.properties.map((p) => {
                const label = `${client.hotelName ?? "Hotel"}${p.name && p.name !== client.hotelName ? ` · ${p.name}` : ""}`;
                const chosen = choice?.ndid === client.ndid && choice.hid === p.hid;
                const current = account.link?.ndid === client.ndid && account.link.hid === p.hid;
                return (
                  <button
                    key={p.hid}
                    type="button"
                    role="option"
                    aria-selected={chosen}
                    disabled={current}
                    onClick={() => setChoice({ ndid: client.ndid, hid: p.hid, label })}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:cursor-default disabled:opacity-60",
                      chosen && "bg-brand-navy/10 font-medium text-brand-navy",
                    )}
                  >
                    <Check className={cn("size-4 shrink-0", !chosen && "invisible")} aria-hidden />
                    <span className="flex-1">
                      {propertyLabel(p, client.hotelName)}
                      {current && " (now)"}
                    </span>
                    <span className="font-mono text-[11px] text-muted-foreground">{p.hid}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!choice || save.isPending} onClick={() => choice && save.mutate(choice)}>
            {save.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            {choice ? `Link to ${choice.label}` : "Pick a property"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
