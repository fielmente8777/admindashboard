"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle, RotateCcw, Save } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { rupees } from "@/lib/api/whatsapp-wallet-api";
import {
  CATEGORY_LABEL,
  PRICE_CATEGORIES,
  price,
  whatsappPricesApi,
  type PriceCategory,
  type PriceSheet,
  type PriceTable,
} from "@/lib/api/whatsapp-prices-api";

type Draft = Record<"client" | "meta", Record<PriceCategory, string>>;

/** The form's text boxes, from the saved sheet. */
class PriceDraft {
  static from(sheet: PriceSheet): Draft {
    const text = (t: PriceTable) =>
      Object.fromEntries(PRICE_CATEGORIES.map((c) => [c, String(t[c])])) as Record<PriceCategory, string>;
    return { client: text(sheet.client), meta: text(sheet.meta) };
  }

  /** a typed price as rupees, or null when it isn't one (empty, below 0, above ₹100, > 4 decimals) */
  static parse(text: string): number | null {
    if (!/^\d{1,3}(\.\d{1,4})?$/.test(text.trim())) return null;
    const n = Number(text);
    return n <= 100 ? n : null;
  }

  /** only what changed, or null when a box holds no price */
  static changes(draft: Draft, sheet: PriceSheet) {
    const out: { client: Partial<PriceTable>; meta: Partial<PriceTable> } = { client: {}, meta: {} };
    for (const side of ["client", "meta"] as const) {
      for (const c of PRICE_CATEGORIES) {
        const n = PriceDraft.parse(draft[side][c]);
        if (n === null) return null;
        if (n !== sheet[side][c]) out[side][c] = n;
      }
    }
    return out;
  }
}

const thisMonth = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 7);

/**
 * WhatsApp prices: what hotels pay per message (gian takes it from their WhatsApp balance) next
 * to Meta's price, and each month's charges against Meta's cost. Hotels only ever see their price.
 */
export function WhatsappPricesPage() {
  const canChange = useCan("whatsapp.wallet");
  const queryClient = useQueryClient();
  const sheet = useQuery({ queryKey: ["whatsapp-prices"], queryFn: () => whatsappPricesApi.sheet() });
  // the boxes as typed; null = as saved
  const [edits, setEdits] = useState<Draft | null>(null);
  const draft = edits ?? (sheet.data ? PriceDraft.from(sheet.data) : null);
  const [note, setNote] = useState("");
  const [month, setMonth] = useState(thisMonth());
  const usage = useQuery({
    queryKey: ["whatsapp-prices", "usage", month],
    queryFn: () => whatsappPricesApi.usage(month),
    enabled: /^\d{4}-\d{2}$/.test(month),
  });

  const changes = useMemo(() => (draft && sheet.data ? PriceDraft.changes(draft, sheet.data) : null), [draft, sheet.data]);
  const changed = changes ? Object.keys(changes.client).length + Object.keys(changes.meta).length : 0;

  const save = useMutation({
    mutationFn: () => whatsappPricesApi.save({ ...changes!, ...(note.trim() ? { note: note.trim() } : {}) }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["whatsapp-prices"], saved);
      setEdits(null);
      setNote("");
      toast.success(`Prices saved. New messages use them within ${Math.round(saved.appliesWithinSeconds / 60)} minute.`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (sheet.isError) return <LoadFailed error={sheet.error} onRetry={() => void sheet.refetch()} />;

  const set = (side: "client" | "meta", c: PriceCategory, value: string) =>
    setEdits(draft ? { ...draft, [side]: { ...draft[side], [c]: value } } : null);

  return (
    <>
      <PageHeader
        title="WhatsApp prices"
        description="What hotels pay per WhatsApp message, taken from their WhatsApp balance. Hotels see only this price, never Meta's."
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Price per message</CardTitle>
          <CardDescription>
            {sheet.data?.isDefault
              ? "Not saved yet: Marketing ₹1, every other type Meta's price + 50%."
              : sheet.data?.updatedAt
                ? `Last changed ${formatDateTime(sheet.data.updatedAt)} by ${sheet.data.updatedBy ?? "staff"}.`
                : null}{" "}
            Messages already sent keep the price they were charged; failed messages are refunded.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!sheet.data || !draft ? (
            <TableLoading />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Message type</TableHead>
                    <TableHead className="w-40">Hotel pays (₹)</TableHead>
                    <TableHead className="w-40">Meta&apos;s price (₹)</TableHead>
                    <TableHead className="text-right">Eazotel keeps</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PRICE_CATEGORIES.map((c) => {
                    const client = PriceDraft.parse(draft.client[c]);
                    const meta = PriceDraft.parse(draft.meta[c]);
                    const margin = client !== null && meta !== null ? client - meta : null;
                    const pct = margin !== null && meta ? Math.round((margin / meta) * 1000) / 10 : null;
                    return (
                      <TableRow key={c}>
                        <TableCell>
                          <div className="font-medium">{CATEGORY_LABEL[c]?.label ?? c}</div>
                          <div className="text-xs text-muted-foreground">{CATEGORY_LABEL[c]?.hint}</div>
                        </TableCell>
                        {(["client", "meta"] as const).map((side) => (
                          <TableCell key={side}>
                            <Input
                              inputMode="decimal"
                              aria-label={`${CATEGORY_LABEL[c]?.label ?? c}: ${side === "client" ? "hotel pays" : "Meta's price"}`}
                              value={draft[side][c]}
                              disabled={!canChange || save.isPending}
                              aria-invalid={PriceDraft.parse(draft[side][c]) === null}
                              onChange={(e) => set(side, c, e.target.value)}
                            />
                          </TableCell>
                        ))}
                        <TableCell className="text-right tabular-nums">
                          {margin === null ? (
                            "–"
                          ) : (
                            <span className={margin < 0 ? "text-destructive" : undefined}>
                              {price(Math.round(margin * 10_000) / 10_000)}
                              {pct !== null && <span className="ml-1 text-xs text-muted-foreground">({pct}%)</span>}
                              {margin < 0 && (
                                <Badge variant="destructive" className="ml-2">
                                  Below Meta&apos;s price
                                </Badge>
                              )}
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {canChange ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Input
                    className="max-w-sm"
                    placeholder="Why (for the activity log), e.g. New price from 1 January"
                    value={note}
                    maxLength={300}
                    onChange={(e) => setNote(e.target.value)}
                  />
                  <Button disabled={!changes || changed === 0 || save.isPending} onClick={() => save.mutate()}>
                    {save.isPending ? (
                      <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />
                    ) : (
                      <Save data-icon="inline-start" aria-hidden />
                    )}
                    Save {changed > 0 ? `${changed} change${changed === 1 ? "" : "s"}` : "prices"}
                  </Button>
                  {changed > 0 && (
                    <Button variant="ghost" onClick={() => setEdits(null)}>
                      <RotateCcw data-icon="inline-start" aria-hidden />
                      Undo changes
                    </Button>
                  )}
                  {!changes && <span className="text-sm text-destructive">Each box needs a price from ₹0 to ₹100.</span>}
                </div>
              ) : (
                <p className="mt-4 text-sm text-muted-foreground">Changing prices needs the &quot;WhatsApp balance&quot; permission.</p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Charges by month</CardTitle>
          <CardDescription>
            What hotels were charged for WhatsApp messages and what Meta charges for them. Refunded (failed) messages are left out.
            Before 24 December 2026 hotels were charged Meta&apos;s price, so those months show no margin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-4 flex items-center gap-2">
            <label htmlFor="price-month" className="text-sm font-medium">
              Month
            </label>
            <Input id="price-month" type="month" className="w-44" value={month} max={thisMonth()} onChange={(e) => setMonth(e.target.value)} />
          </div>
          {usage.isError ? (
            <LoadFailed error={usage.error} onRetry={() => void usage.refetch()} />
          ) : !usage.data ? (
            <TableLoading />
          ) : (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-4">
                {[
                  { label: "Messages charged", value: usage.data.totals.messages.toLocaleString("en-IN") },
                  { label: "Hotels paid", value: rupees(usage.data.totals.charged) },
                  { label: "Meta's price", value: rupees(usage.data.totals.metaCost) },
                  { label: "Eazotel keeps", value: rupees(usage.data.totals.margin) },
                ].map((s) => (
                  <div key={s.label} className="rounded-lg border p-3">
                    <div className="text-xs text-muted-foreground">{s.label}</div>
                    <div className="text-lg font-semibold tabular-nums">{s.value}</div>
                  </div>
                ))}
              </div>
              {usage.data.clients.length === 0 ? (
                <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">No charged messages this month.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Client</TableHead>
                      <TableHead>By type</TableHead>
                      <TableHead className="text-right">Messages</TableHead>
                      <TableHead className="text-right">Hotel paid</TableHead>
                      <TableHead className="text-right">Meta&apos;s price</TableHead>
                      <TableHead className="text-right">Eazotel keeps</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {usage.data.clients.map((c) => (
                      <TableRow key={c.ndid}>
                        <TableCell>
                          <div className="font-medium">{c.hotelName ?? "Unnamed hotel"}</div>
                          <div className="text-xs text-muted-foreground">{c.ndid}</div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {c.byType
                            .map((t) => `${CATEGORY_LABEL[t.category]?.label ?? t.category} ${t.messages.toLocaleString("en-IN")}`)
                            .join(" · ")}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{c.messages.toLocaleString("en-IN")}</TableCell>
                        <TableCell className="text-right tabular-nums">{rupees(c.charged)}</TableCell>
                        <TableCell className="text-right tabular-nums">{rupees(c.metaCost)}</TableCell>
                        <TableCell className={`text-right tabular-nums ${c.margin < 0 ? "text-destructive" : ""}`}>{rupees(c.margin)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </>
  );
}
