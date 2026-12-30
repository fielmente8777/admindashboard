"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aiCreditsApi, inr, usd, type CreditSettings, type ModelRate, type PricingMode, type PricingRow } from "@/lib/api/ai-credits-api";

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });

/**
 * What we pay the AI company, the margin on top, and how each use is charged. Owner, 2026-12-30:
 * "the AI company charges us ₹100 for 200 tokens; we add 50% (or ₹50) and the hotel pays ₹150".
 * The buying rate and margin price the recharge packages in every mode (tokensPerRupee =
 * tokens ÷ what the hotel pays for them; marginMultiplier = the margin). Each AI use is then
 * either a flat ₹ (Settings → Price per AI use, ₹0.50 a reply) or its real cost × the margin.
 */
export function ChargingModelCard() {
  const settings = useQuery({ queryKey: ["ai-credits", "settings"], queryFn: () => aiCreditsApi.settings() });
  const s = settings.data?.credits;
  if (!s) return null;
  return <ChargingModelForm key={`${s.pricingMode}-${s.marginMultiplier}-${s.usdInrRate}-${s.tokensPerRupee}`} initial={s} />;
}

type MarginKind = "percent" | "amount";

/** what the owner types (₹ cost, tokens, margin as % or ₹ extra) turned into the two saved settings */
export class BuyingRate {
  constructor(
    readonly cost: number,
    readonly tokens: number,
    readonly marginKind: MarginKind,
    readonly marginValue: number,
  ) {}

  /** ₹ 100 cost at 50% (or ₹50 extra) → 1.5 */
  get multiplier(): number {
    if (!(this.cost > 0) || !(this.marginValue >= 0)) return 0;
    return this.marginKind === "percent" ? 1 + this.marginValue / 100 : 1 + this.marginValue / this.cost;
  }

  /** what the hotel pays for these tokens, before GST: ₹150 */
  get hotelPays(): number {
    return this.cost * this.multiplier;
  }

  get profit(): number {
    return this.hotelPays - this.cost;
  }

  /** the share of what the hotel pays that we keep: ₹50 of ₹150 = 33% */
  get profitShare(): number {
    return this.hotelPays > 0 ? this.profit / this.hotelPays : 0;
  }

  /** tokens a hotel gets per ₹1 it pays, as gian stores it (whole tokens, at least 1) */
  get tokensPerRupee(): number {
    return this.hotelPays > 0 ? Math.max(1, Math.round(this.tokens / this.hotelPays)) : 0;
  }

  /** the tokens hotels will really see for this cost once the rate is rounded to whole tokens */
  get tokensShown(): number {
    return Math.round(this.tokensPerRupee * this.hotelPays);
  }

  get valid(): boolean {
    const m = this.multiplier;
    return this.cost > 0 && this.tokens >= 1 && m >= 1 && m <= 100;
  }

  /** the saved settings read back as "₹100 buys N tokens" at the saved margin */
  static fromSettings(s: CreditSettings): BuyingRate {
    const m = s.marginMultiplier >= 1 ? s.marginMultiplier : 1.5;
    return new BuyingRate(100, Math.round(100 * m * s.tokensPerRupee), "percent", Math.round((m - 1) * 100 * 100) / 100);
  }
}

const tokensFormat = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

function ChargingModelForm({ initial }: { initial: CreditSettings }) {
  const queryClient = useQueryClient();
  const start = BuyingRate.fromSettings(initial);
  const [mode, setMode] = useState<PricingMode>(initial.pricingMode);
  const [cost, setCost] = useState(start.cost);
  const [tokens, setTokens] = useState(start.tokens);
  const [marginKind, setMarginKind] = useState<MarginKind>("percent");
  const [marginValue, setMarginValue] = useState(start.marginValue);
  const [rate, setRate] = useState<string>(initial.usdInrRate ? String(initial.usdInrRate) : "");
  const buy = new BuyingRate(cost, tokens, marginKind, marginValue);
  const margin = Math.round(buy.multiplier * 1000) / 1000;
  const rateNum = Number(rate);
  const rateOk = rate === "" ? mode === "flat" : rateNum >= 1 && rateNum <= 1000;
  const replyPrice = initial.servicePrices?.whatsapp_ai;
  const rounded = buy.valid && Math.abs(buy.tokensShown - tokens) > Math.max(1, tokens * 0.01);

  // ₹ extra and % are two ways to write one margin: switching keeps the margin the same
  const switchMarginKind = (kind: MarginKind) => {
    if (kind === marginKind) return;
    const extra = buy.multiplier - 1;
    setMarginValue(Math.round((kind === "percent" ? extra * 100 : extra * cost) * 100) / 100);
    setMarginKind(kind);
  };

  const save = useMutation({
    mutationFn: () =>
      aiCreditsApi.saveSettings({
        credits: {
          pricingMode: mode,
          marginMultiplier: margin,
          tokensPerRupee: buy.tokensPerRupee,
          usdInrRate: rate === "" ? null : rateNum,
        },
        // the ₹ shown next to $ everywhere follows the charging rate
        ...(rate === "" ? {} : { pool: { usdInrRate: rateNum } }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
      toast.success(
        `Saved: ${inr(cost, 2)} of AI is sold for ${inr(buy.hotelPays, 2)}. ` +
          (mode === "cost_plus" ? `Each AI use costs the hotel its real cost × ${margin}.` : "Each AI use keeps its flat price."),
      );
    },
    onError: (e) => toast.error(e.message),
  });
  const changed =
    mode !== initial.pricingMode ||
    Math.abs(margin - initial.marginMultiplier) > 1e-6 ||
    buy.tokensPerRupee !== initial.tokensPerRupee ||
    (rate === "" ? null : rateNum) !== initial.usdInrRate;

  return (
    <Card>
      <CardHeader>
        <CardTitle>What we pay and what hotels pay</CardTitle>
        <CardDescription>
          Enter what the AI company (OpenAI or any other) charges us and the margin we add. Recharge packages use it to show hotels
          their price and tokens. Changes reach AI requests within about 30 seconds.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="buy-cost">The AI company charges us (₹)</FieldLabel>
            <Input id="buy-cost" type="number" min={1} step="any" value={cost} onChange={(e) => setCost(Number(e.target.value))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="buy-tokens">For this many tokens</FieldLabel>
            <Input id="buy-tokens" type="number" min={1} step={1} value={tokens} onChange={(e) => setTokens(Number(e.target.value))} />
            <FieldDescription>{tokens >= 1 ? `${tokensFormat.format(tokens)} tokens` : "At least 1 token."}</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="buy-margin">Our margin</FieldLabel>
            <div className="flex gap-2">
              <Input
                id="buy-margin"
                type="number"
                min={0}
                step="any"
                value={marginValue}
                onChange={(e) => setMarginValue(Number(e.target.value))}
                aria-invalid={!buy.valid}
              />
              <div role="radiogroup" aria-label="Margin as" className="flex shrink-0 overflow-hidden rounded-md border">
                {(
                  [
                    ["percent", "%"],
                    ["amount", "₹ extra"],
                  ] as const
                ).map(([kind, label]) => (
                  <button
                    key={kind}
                    type="button"
                    role="radio"
                    aria-checked={marginKind === kind}
                    onClick={() => switchMarginKind(kind)}
                    className={cn("px-2.5 text-sm", marginKind === kind ? "bg-brand-navy text-white" : "hover:bg-muted/60")}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <FieldDescription className={cn(!buy.valid && "text-destructive")}>
              {buy.valid ? `× ${margin}` : "The hotel can't pay less than the AI costs us (up to × 100)."}
            </FieldDescription>
          </Field>
        </div>

        {buy.valid && (
          <div className="grid gap-3 rounded-lg border bg-muted/40 p-4 text-sm sm:grid-cols-4">
            <Figure label="We pay" value={inr(cost, 2)} hint={`${tokensFormat.format(tokens)} tokens`} />
            <Figure label="Hotel pays (before GST)" value={inr(buy.hotelPays, 2)} hint={`${tokensFormat.format(buy.tokensShown)} tokens`} />
            <Figure label="Our profit" value={inr(buy.profit, 2)} hint={`${Math.round(buy.profitShare * 100)}% of what the hotel pays`} />
            <Figure
              label="Each WhatsApp AI reply"
              value={mode === "flat" ? (replyPrice ? inr(replyPrice, 2) : "Not set") : "Real cost × margin"}
              hint={mode === "flat" ? "taken from the hotel's wallet" : `× ${margin} of what it cost us`}
            />
            {mode === "flat" && replyPrice ? (
              <p className="text-muted-foreground sm:col-span-4">
                For this margin, one reply may cost us at most{" "}
                <b className="text-foreground">{inr(replyPrice / buy.multiplier, 2)}</b> ({inr(replyPrice, 2)} ÷ {margin}). Check what a reply
                really costs on Profit › By feature (AI cost to us ÷ uses). If it costs more, every reply loses money.
              </p>
            ) : null}
            {rounded && (
              <p className="text-amber-800 sm:col-span-4">
                Hotels see whole tokens per ₹1, so they will see {tokensFormat.format(buy.tokensShown)} tokens instead of{" "}
                {tokensFormat.format(tokens)}. Enter a bigger amount (for example what ₹1,000 buys) to keep it exact.
              </p>
            )}
          </div>
        )}

        <div>
          <p className="mb-2 text-sm font-medium">Each AI use</p>
          <div role="radiogroup" aria-label="Charging" className="grid gap-2 sm:grid-cols-2">
            {(
              [
                { value: "flat", title: "Flat price per use", text: "A fixed ₹ per reply, whatever it costs us (Settings → Price per AI use)." },
                { value: "cost_plus", title: "Cost + margin", text: "Each AI use costs the hotel what it cost us, times the margin above. Never below cost." },
              ] as const
            ).map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={mode === o.value}
                onClick={() => setMode(o.value)}
                className={cn(
                  "rounded-lg border p-3 text-left text-sm transition",
                  mode === o.value ? "border-brand-navy bg-muted/60" : "hover:bg-muted/40",
                )}
              >
                <span className="font-medium">{o.title}</span>
                {initial.pricingMode === o.value && (
                  <Badge variant="secondary" className="ml-2">
                    Now
                  </Badge>
                )}
                <span className="mt-1 block text-muted-foreground">{o.text}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="margin-rate">₹ per US dollar</FieldLabel>
            <Input id="margin-rate" type="number" min={1} step="any" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="88" aria-invalid={!rateOk} />
            <FieldDescription className={cn(!rateOk && "text-destructive")}>
              {rateOk ? "OpenAI bills in dollars; this turns them into ₹." : "Needed for cost + margin."}
            </FieldDescription>
          </Field>
        </div>
        <div className="flex justify-end">
          <Button onClick={() => save.mutate()} disabled={!changed || !buy.valid || !rateOk || save.isPending}>
            {save.isPending && <LoaderCircle className="size-4 animate-spin" />}
            Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/**
 * What OpenAI really charged per model over the last 30 days (its bill ÷ the tokens gian
 * logged), next to the price we charge with. The bill includes cache writes, so this is the
 * price to use for cost + margin: "Use this price" sets input and output to it.
 */
export function RealRatesCard({ rates, rows }: { rates: ModelRate[]; rows: PricingRow[] }) {
  const queryClient = useQueryClient();
  const apply = useMutation({
    mutationFn: async (r: ModelRate) => {
      const price = r.usdPer1M!;
      for (const name of r.names.length ? r.names : [r.model]) {
        const row = rows.find((p) => p.provider === "openai" && p.model === name);
        const body = { inputPrice: price, outputPrice: price, currency: "USD", status: "active" as const };
        if (row) await aiCreditsApi.updatePricing(row.id, body);
        else
          await aiCreditsApi.createPricing({
            provider: "openai",
            model: name,
            embeddingPrice: 0,
            requestPrice: 0,
            // used only in flat mode; cost + margin uses ₹ per $ × margin
            creditConversionRate: 1000,
            ...body,
          });
      }
    },
    onSuccess: (_, r) => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
      toast.success(`${r.model} is now priced at ${usd(r.usdPer1M, 4)} per 1M tokens`);
    },
    onError: (e) => toast.error(e.message),
  });
  if (!rates.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>What OpenAI really charged</CardTitle>
        <CardDescription>
          Last 30 days: OpenAI&apos;s bill ÷ the tokens used, cache writes included. Use it as the model price so cost + margin
          charges hotels on what we really pay.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Model</TableHead>
              <TableHead className="text-right">Bill</TableHead>
              <TableHead className="text-right">Tokens</TableHead>
              <TableHead className="text-right">Real price / 1M</TableHead>
              <TableHead className="text-right">Our price / 1M</TableHead>
              <TableHead className="w-32">
                <span className="sr-only">Use</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rates.map((r) => {
              const ours = rows.find((p) => p.provider === "openai" && r.names.includes(p.model) && p.status === "active");
              const low = ours && r.usdPer1M !== null && ours.inputPrice < r.usdPer1M * 0.9;
              return (
                <TableRow key={r.model}>
                  <TableCell className="font-mono text-sm">{r.model}</TableCell>
                  <TableCell className="text-right tabular-nums">{usd(r.billedUsd)}</TableCell>
                  <TableCell className="text-right tabular-nums">{compact.format(r.tokens)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.usdPer1M === null ? "—" : usd(r.usdPer1M, 4)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {ours ? (
                      <>
                        {usd(ours.inputPrice, 4)} in · {usd(ours.outputPrice, 4)} out
                        {low && <Badge className="ml-2 bg-amber-50 text-amber-800">below real</Badge>}
                      </>
                    ) : (
                      <Badge variant="outline">not priced</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {r.usdPer1M !== null && (
                      <Button size="sm" variant="outline" disabled={apply.isPending} onClick={() => apply.mutate(r)}>
                        {apply.isPending && apply.variables?.model === r.model && <LoaderCircle className="size-4 animate-spin" />}
                        Use this price
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <p className="mt-2 text-xs text-muted-foreground">
          A model shows &ldquo;—&rdquo; when its bill has no logged tokens: those calls ran outside a client (tests, background jobs).
        </p>
      </CardContent>
    </Card>
  );
}
