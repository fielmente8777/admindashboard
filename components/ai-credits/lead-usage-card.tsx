"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Dropdown, type DropdownOption } from "@/components/ui/dropdown";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SearchBox } from "@/components/ui/search-box";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aiCreditsApi, credits, inr, usd, type ChatApp, type ChatUsageQuery } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

const PAGE_SIZE = 25;
const APP_LABEL: Record<ChatApp, string> = { whatsapp: "WhatsApp", instagram: "Instagram", website_chatbot: "Website chatbot" };
const APP_OPTIONS: DropdownOption[] = [
  { value: "", label: "All apps" },
  ...Object.entries(APP_LABEL).map(([value, label]) => ({ value, label })),
];
const PERIOD_OPTIONS: DropdownOption[] = [7, 30, 90].map((d) => ({ value: String(d), label: `Last ${d} days` }));
const ORDER_OPTIONS: DropdownOption[] = [
  { value: "credits", label: "Most credits" },
  { value: "replies", label: "Most replies" },
  { value: "recent", label: "Latest" },
];

/** Exactly what the AI's replies to each lead cost this client. */
export function LeadUsageCard({ ndid }: { ndid: string }) {
  const [filters, setFilters] = useState<ChatUsageQuery>({ days: 30, sort: "credits", page: 1, limit: PAGE_SIZE });
  // any change of filter starts again from the first page
  const change = (next: Partial<ChatUsageQuery>) => setFilters((f) => ({ ...f, page: 1, ...next }));
  const usage = useQuery({
    queryKey: ["ai-credits", "chats", ndid, filters],
    queryFn: () => aiCreditsApi.chatUsage(ndid, filters),
    placeholderData: keepPreviousData,
  });
  const data = usage.data;
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Credits per lead</CardTitle>
        <CardDescription>
          {data
            ? `${credits(data.totals.chats)} leads got ${credits(data.totals.replies)} AI replies for ${inr(data.totals.credits)} (1 credit = ₹1). What the AI cost us: ${usd(data.totals.costUsd, 4)}.`
            : "What the AI's replies to each lead cost."}
          {data &&
            data.unlinked.replies > 0 &&
            ` ${credits(data.unlinked.replies)} more replies (${inr(data.unlinked.credits)}) are not linked to a chat, so no lead can be shown.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <SearchBox
            onSearch={(text) => change({ search: text || undefined })}
            loading={usage.isFetching}
            placeholder="Chat name or phone"
            label="Search leads by chat name or phone"
            className="max-w-xs"
          />
          <Dropdown
            aria-label="App"
            className="w-44"
            value={filters.app ?? ""}
            onChange={(v) => change({ app: (v || undefined) as ChatApp | undefined })}
            options={APP_OPTIONS}
          />
          <Dropdown
            aria-label="Period"
            className="w-36"
            value={String(filters.days)}
            onChange={(v) => change({ days: Number(v) })}
            options={PERIOD_OPTIONS}
          />
          <Dropdown
            aria-label="Order"
            className="w-36"
            value={filters.sort ?? "credits"}
            onChange={(v) => change({ sort: v as ChatUsageQuery["sort"] })}
            options={ORDER_OPTIONS}
          />
        </div>
        {usage.isError ? (
          <LoadFailed error={usage.error} onRetry={() => void usage.refetch()} />
        ) : !data ? (
          <TableLoading />
        ) : data.items.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            {filters.search || filters.app ? "No lead matches." : "No AI replies to leads in this period."}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Lead</TableHead>
                <TableHead>App</TableHead>
                <TableHead className="text-right">AI replies</TableHead>
                <TableHead className="text-right">Credits</TableHead>
                <TableHead className="text-right">Per reply</TableHead>
                <TableHead className="text-right">Tokens</TableHead>
                <TableHead className="text-right">Cost to us</TableHead>
                <TableHead>Last reply</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.items.map((c) => (
                <TableRow key={`${c.app}:${c.chatId}`}>
                  <TableCell>
                    <span className="font-medium">{c.lead?.name || c.name || c.contact || "Guest"}</span>
                    <div className="text-xs text-muted-foreground">
                      {[c.contact, c.lead ? c.lead.stage : "Not in Leads"].filter(Boolean).join(" · ")}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">{APP_LABEL[c.app] ?? c.app}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {credits(c.replies)}
                    {c.failed > 0 && <div className="text-xs text-muted-foreground">{credits(c.failed)} failed, free</div>}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{inr(c.credits)}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.replies ? inr(c.credits / c.replies) : "—"}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{credits(c.totalTokens)}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{usd(c.costUsd, 4)}</TableCell>
                  <TableCell className="text-sm whitespace-nowrap text-muted-foreground">{formatDateTime(c.lastUsedAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {data && pages > 1 && (
          <div className="mt-4 flex items-center justify-center gap-3 text-sm">
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page <= 1 || usage.isFetching}
              onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
            >
              Previous
            </Button>
            <span className="text-muted-foreground tabular-nums">
              Page {filters.page} of {pages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page >= pages || usage.isFetching}
              onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
            >
              Next
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
