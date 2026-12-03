"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Plus, X } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { googleAdsApi, type NewCampaign } from "@/lib/api/google-ads-api";

type Match = "BROAD" | "PHRASE" | "EXACT";

/** Lines of a textarea, trimmed, empty ones dropped. */
const lines = (text: string) =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

/**
 * A new Search campaign for a client's account: budget, places, keywords and one responsive
 * search ad. Google checks it first ("Check with Google", nothing is created); it is then
 * created PAUSED, so nothing spends until someone switches it on.
 */
export function CreateCampaignDialog({
  customerId,
  currency,
  website,
  onClose,
}: {
  customerId: string;
  currency: string | null;
  website?: string | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [budget, setBudget] = useState("500");
  const [bidding, setBidding] = useState<"clicks" | "conversions">("clicks");
  const [finalUrl, setFinalUrl] = useState(website ?? "https://");
  const [keywords, setKeywords] = useState("");
  const [match, setMatch] = useState<Match>("PHRASE");
  const [headlines, setHeadlines] = useState("");
  const [descriptions, setDescriptions] = useState("");
  const [places, setPlaces] = useState<{ id: string; name: string }[]>([]);
  const [placeInput, setPlaceInput] = useState("");
  const placeQuery = useDeferredValue(placeInput.trim());
  const [checked, setChecked] = useState(false);

  const found = useQuery({
    queryKey: ["google-ads", "locations", customerId, placeQuery],
    queryFn: () => googleAdsApi.locations(customerId, placeQuery),
    enabled: placeQuery.length >= 2,
    staleTime: 60_000,
  });

  const campaign = (): NewCampaign => ({
    name: name.trim(),
    dailyBudget: Number(budget),
    bidding,
    finalUrl: finalUrl.trim(),
    locationIds: places.map((p) => p.id),
    keywords: lines(keywords).map((text) => ({ text, match })),
    headlines: lines(headlines),
    descriptions: lines(descriptions),
  });

  // what is still missing, in the order of the form
  const missing = [
    !name.trim() && "a name",
    !(Number(budget) > 0) && "a daily budget",
    places.length === 0 && "at least one place",
    !/^https?:\/\/[^/]+\.[^/]+/.test(finalUrl.trim()) && "the website address",
    lines(keywords).length === 0 && "keywords",
    (lines(headlines).length < 3 || lines(headlines).some((h) => h.length > 30)) && "3 to 15 headlines of up to 30 characters",
    (lines(descriptions).length < 2 || lines(descriptions).some((d) => d.length > 90)) && "2 to 4 descriptions of up to 90 characters",
  ].filter(Boolean) as string[];

  const send = useMutation({
    mutationFn: (validateOnly: boolean) => googleAdsApi.createCampaign(customerId, campaign(), validateOnly),
    onSuccess: (out, validateOnly) => {
      if (validateOnly) {
        setChecked(true);
        toast.success("Google accepted it. Create it when you're ready: it starts paused.");
        return;
      }
      void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
      toast.success(`Campaign created (paused)${out.campaignId ? `, id ${out.campaignId}` : ""}. Switch it on when it's ready.`);
      onClose();
    },
    onError: (error) => {
      setChecked(false);
      toast.error(error.message);
    },
  });

  const edited = () => setChecked(false);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New Search campaign</DialogTitle>
          <DialogDescription>
            Created paused in the client&apos;s Google Ads account: nothing spends until you switch it on.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="gads-name">Campaign name</Label>
            <Input id="gads-name" value={name} maxLength={120} onChange={(e) => (setName(e.target.value), edited())} placeholder="Rooms - Search - Dec" />
          </div>
          <div>
            <Label htmlFor="gads-budget">Daily budget ({currency ?? "account currency"})</Label>
            <Input id="gads-budget" type="number" min={1} value={budget} onChange={(e) => (setBudget(e.target.value), edited())} />
          </div>
          <div>
            <Label>Bidding</Label>
            <div className="mt-1 flex gap-2" role="radiogroup">
              {(["clicks", "conversions"] as const).map((b) => (
                <Button key={b} type="button" size="sm" variant={bidding === b ? "default" : "outline"} aria-pressed={bidding === b} onClick={() => (setBidding(b), edited())}>
                  {b === "clicks" ? "Most clicks" : "Most conversions"}
                </Button>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="gads-url">Website address the ad opens</Label>
            <Input id="gads-url" value={finalUrl} onChange={(e) => (setFinalUrl(e.target.value), edited())} placeholder="https://hotel.com/rooms" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="gads-places">Places to show the ads</Label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {places.map((p) => (
                <span key={p.id} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs">
                  {p.name}
                  <button type="button" aria-label={`Remove ${p.name}`} onClick={() => (setPlaces((all) => all.filter((x) => x.id !== p.id)), edited())}>
                    <X className="size-3" aria-hidden />
                  </button>
                </span>
              ))}
            </div>
            <Input id="gads-places" className="mt-1.5" value={placeInput} onChange={(e) => setPlaceInput(e.target.value)} placeholder="Type a city, state or country" />
            {placeQuery.length >= 2 && (
              <div className="mt-1 max-h-36 overflow-y-auto rounded-md border text-sm">
                {found.isPending && <p className="p-2 text-muted-foreground">Searching Google…</p>}
                {found.error && <p className="p-2 text-destructive">{found.error.message}</p>}
                {found.data?.length === 0 && <p className="p-2 text-muted-foreground">No place found.</p>}
                {found.data?.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    disabled={places.some((p) => p.id === l.id) || places.length >= 20}
                    className="flex w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-muted disabled:opacity-50"
                    onClick={() => {
                      setPlaces((all) => [...all, { id: l.id, name: l.name }]);
                      setPlaceInput("");
                      edited();
                    }}
                  >
                    <Plus className="size-3.5" aria-hidden />
                    <span className="flex-1">{l.name}</span>
                    <span className="text-xs text-muted-foreground">{l.type.toLowerCase()}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="gads-keywords">Keywords, one per line</Label>
            <textarea
              id="gads-keywords"
              rows={4}
              className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={keywords}
              onChange={(e) => (setKeywords(e.target.value), edited())}
              placeholder={"resort in mussoorie\nhotel near mall road"}
            />
            <div className="mt-1 flex gap-2">
              {(["BROAD", "PHRASE", "EXACT"] as const).map((m) => (
                <Button key={m} type="button" size="xs" variant={match === m ? "default" : "outline"} onClick={() => (setMatch(m), edited())}>
                  {m.toLowerCase()} match
                </Button>
              ))}
            </div>
          </div>
          <div>
            <Label htmlFor="gads-headlines">Headlines (3-15, up to 30 characters)</Label>
            <textarea id="gads-headlines" rows={6} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm" value={headlines} onChange={(e) => (setHeadlines(e.target.value), edited())} />
            <p className="text-xs text-muted-foreground">
              {lines(headlines).length} written{lines(headlines).some((h) => h.length > 30) && " · one is longer than 30"}
            </p>
          </div>
          <div>
            <Label htmlFor="gads-descriptions">Descriptions (2-4, up to 90 characters)</Label>
            <textarea id="gads-descriptions" rows={6} className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm" value={descriptions} onChange={(e) => (setDescriptions(e.target.value), edited())} />
            <p className="text-xs text-muted-foreground">
              {lines(descriptions).length} written{lines(descriptions).some((d) => d.length > 90) && " · one is longer than 90"}
            </p>
          </div>
        </div>

        {missing.length > 0 && <p className="text-sm text-muted-foreground">Still needed: {missing.join(", ")}.</p>}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="secondary" disabled={missing.length > 0 || send.isPending} onClick={() => send.mutate(true)}>
            {send.isPending && send.variables === true && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            Check with Google
          </Button>
          <Button disabled={!checked || send.isPending} onClick={() => send.mutate(false)} title={checked ? undefined : "Check with Google first"}>
            {send.isPending && send.variables === false && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            Create paused campaign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
