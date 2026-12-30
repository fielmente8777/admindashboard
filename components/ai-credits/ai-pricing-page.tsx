"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { LoaderCircle, Pause, Pencil, Play, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Toggle } from "@/components/billing/plan-dialog";
import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  aiCreditsApi,
  credits,
  inr,
  usd,
  type CreditPackage,
  type PackageInput,
  type PricingInput,
  type PricingRow,
} from "@/lib/api/ai-credits-api";

import { BulkBar, RowCheckbox, SelectAllCheckbox, useSelection, type BulkAction } from "@/components/bulk/bulk";

import { AiCreditsNav, NoCreditsAccess } from "./ai-credits-nav";
import { ChargingModelCard, RealRatesCard } from "./charging-model-cards";

/** Turn on / Turn off for rows with an active/inactive status. */
function onOff<T extends { id: string; status: "active" | "inactive" }>(
  what: string,
  save: (id: string, status: "active" | "inactive") => Promise<unknown>,
  refresh: unknown[][],
): BulkAction<T>[] {
  return [
    {
      id: "on",
      label: "Turn on",
      icon: Play,
      title: `Turn ${what} on`,
      explain: "They are used again from now on.",
      skip: (r) => (r.status === "active" ? "already on" : null),
      run: (r) => save(r.id, "active"),
      refresh,
    },
    {
      id: "off",
      label: "Turn off",
      icon: Pause,
      title: `Turn ${what} off`,
      explain: "They stop being used from now on. Nothing is deleted; turn them on again at any time.",
      skip: (r) => (r.status === "inactive" ? "already off" : null),
      run: (r) => save(r.id, "inactive"),
      refresh,
    },
  ];
}

/** 49_900_000 → "49.9M": a pack's tokens as hotels see them */
function tokensText(tokens: number): string {
  if (tokens >= 1e9) return `${(tokens / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (tokens >= 1e6) return `${(tokens / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (tokens >= 1e3) return `${(tokens / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  return String(Math.round(tokens));
}

/**
 * The buying rate and margin from "What we pay and what hotels pay": a hotel paying ₹150 at ×1.5
 * bought ₹100 of AI from us, so a package's cost to us is its wallet credit ÷ the margin.
 */
function useBuying(): { tokensPerRupee: number | null; margin: number | null } {
  const settings = useQuery({ queryKey: ["ai-credits", "settings"], queryFn: () => aiCreditsApi.settings() });
  const m = settings.data?.credits.marginMultiplier;
  return { tokensPerRupee: settings.data?.credits.tokensPerRupee ?? null, margin: m && m >= 1 ? m : null };
}

/** what a package costs us at the AI company: its wallet credit ÷ the margin */
const packageCost = (walletRupees: number, margin: number | null) => (margin ? walletRupees / margin : null);

/** "+₹100 (5%)" when a pack adds more to the wallet than its price; "—" otherwise */
function bonusText(walletRupees: number, price: number): string {
  const extra = walletRupees - price;
  return extra > 0 && price > 0 ? `+${inr(extra, 0)} (${Math.round((extra / price) * 100)}%)` : "—";
}

/** Model prices (what a call costs in credits) and the recharge packs hotels buy. */
export function AiPricingPage() {
  const canPricing = useCan("credits.pricing");
  const [pricing, setPricing] = useState<PricingRow | "new" | null>(null);
  const [pack, setPack] = useState<CreditPackage | "new" | null>(null);
  const prices = useQuery({ queryKey: ["ai-credits", "pricing"], queryFn: () => aiCreditsApi.pricing(), enabled: canPricing });
  const packages = useQuery({ queryKey: ["ai-credits", "packages"], queryFn: () => aiCreditsApi.packages(), enabled: canPricing });
  const { tokensPerRupee, margin } = useBuying();
  const pickedPrices = useSelection<PricingRow>();
  const pickedPacks = useSelection<CreditPackage>();

  if (!canPricing) return <NoCreditsAccess permission="credits.pricing" />;

  return (
    <>
      <PageHeader title="AI credits" description="Credits charged per call come from the model's price; what a hotel pays per credit comes from the packages." />
      <AiCreditsNav />
      <div className="space-y-6">
        <ChargingModelCard />
        {prices.data && <RealRatesCard rates={prices.data.realRates ?? []} rows={prices.data.items} />}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Model prices</CardTitle>
              <CardDescription>
                Provider prices per 1M tokens. Credits per call = cost × credits per $ (min 1).
                {prices.data && ` Changes reach AI requests within ${prices.data.appliesWithinSeconds} seconds.`}
                {prices.data?.salePerCreditInr &&
                  ` Packages sell a credit for ${inr(prices.data.salePerCreditInr.min, 3)}–${inr(prices.data.salePerCreditInr.max, 3)}; margin is shown at the cheapest.`}
              </CardDescription>
            </div>
            <Button onClick={() => setPricing("new")}>
              <Plus className="size-4" aria-hidden /> Price a model
            </Button>
          </CardHeader>
          <CardContent>
            {prices.isError ? (
              <LoadFailed error={prices.error} onRetry={() => void prices.refetch()} />
            ) : !prices.data ? (
              <TableLoading />
            ) : prices.data.items.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No model is priced: every AI call is charged at the fallback rate in Settings.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <BulkBar
                  selection={pickedPrices}
                  noun="model price"
                  name={(p) => `${p.model} (${p.provider})`}
                  actions={onOff<PricingRow>("these model prices", (id, status) => aiCreditsApi.updatePricing(id, { status }), [["ai-credits"]])}
                />
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <SelectAllCheckbox
                          selection={pickedPrices}
                          rows={prices.data.items.map((p) => ({ key: p.id, item: p }))}
                          label="Select all model prices"
                        />
                      </TableHead>
                      <TableHead>Model</TableHead>
                      <TableHead className="text-right">Input</TableHead>
                      <TableHead className="text-right">Output</TableHead>
                      <TableHead className="text-right">Embedding</TableHead>
                      <TableHead className="text-right">Credits per $</TableHead>
                      <TableHead className="text-right">1 credit costs us</TableHead>
                      <TableHead className="text-right">Margin</TableHead>
                      <TableHead className="w-12">
                        <span className="sr-only">Edit</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {prices.data.items.map((p) => (
                      <TableRow
                        key={p.id}
                        className={p.status === "inactive" ? "opacity-60" : undefined}
                        data-state={pickedPrices.has(p.id) ? "selected" : undefined}
                      >
                        <TableCell>
                          <RowCheckbox selection={pickedPrices} rowKey={p.id} item={p} label={p.model} />
                        </TableCell>
                        <TableCell>
                          <span className="font-medium">{p.model}</span>
                          <span className="ml-2 text-xs text-muted-foreground">{p.provider}</span>
                          {p.status === "inactive" && (
                            <Badge variant="outline" className="ml-2">
                              Off
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{p.inputPrice}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.outputPrice}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.embeddingPrice}</TableCell>
                        <TableCell className="text-right tabular-nums">{credits(p.creditConversionRate)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {p.costPerCreditInr !== null ? inr(p.costPerCreditInr, 4) : usd(p.costPerCreditUsd, 5)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{p.marginPct === null ? "—" : `${p.marginPct}%`}</TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" aria-label={`Edit ${p.model}`} onClick={() => setPricing(p)}>
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <p className="mt-2 text-xs text-muted-foreground">Prices in USD unless the row says otherwise. Set the USD→INR rate in Settings to see ₹ and margins.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Recharge packages</CardTitle>
              <CardDescription>
                What hotels can buy on their dashboard&apos;s AI wallet page (Razorpay). Price = what the AI company charges us × the
                margin{margin ? ` (× ${margin})` : ""}.
              </CardDescription>
            </div>
            <Button onClick={() => setPack("new")}>
              <Plus className="size-4" aria-hidden /> Add package
            </Button>
          </CardHeader>
          <CardContent>
            {packages.isError ? (
              <LoadFailed error={packages.error} onRetry={() => void packages.refetch()} />
            ) : !packages.data ? (
              <TableLoading />
            ) : packages.data.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">No packages: hotels have nothing to buy.</p>
            ) : (
              <div className="overflow-x-auto">
                <BulkBar
                  selection={pickedPacks}
                  noun="package"
                  name={(p) => p.name}
                  actions={onOff<CreditPackage>("these packages", (id, status) => aiCreditsApi.updatePackage(id, { status }), [["ai-credits"]])}
                />
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <SelectAllCheckbox
                          selection={pickedPacks}
                          rows={packages.data.map((p) => ({ key: p.id, item: p }))}
                          label="Select all packages"
                        />
                      </TableHead>
                      <TableHead>Package</TableHead>
                      <TableHead className="text-right">We pay</TableHead>
                      <TableHead className="text-right">Hotel pays (before GST)</TableHead>
                      <TableHead className="text-right">Our profit</TableHead>
                      <TableHead className="text-right">Credit balance added</TableHead>
                      <TableHead className="text-right">Hotels see</TableHead>
                      <TableHead className="text-right">Bonus</TableHead>
                      <TableHead className="w-12">
                        <span className="sr-only">Edit</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {packages.data.map((p) => (
                      <TableRow
                        key={p.id}
                        className={p.status === "inactive" ? "opacity-60" : undefined}
                        data-state={pickedPacks.has(p.id) ? "selected" : undefined}
                      >
                        <TableCell>
                          <RowCheckbox selection={pickedPacks} rowKey={p.id} item={p} label={p.name} />
                        </TableCell>
                        <TableCell>
                          <span className="font-medium">{p.name}</span>
                          {p.popular && <Badge className="ml-2 bg-brand-orange/10 text-brand-orange">Popular</Badge>}
                          {p.status === "inactive" && (
                            <Badge variant="outline" className="ml-2">
                              Off
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{packageCost(p.credits, margin) === null ? "—" : inr(packageCost(p.credits, margin), 2)}</TableCell>
                        <TableCell className="text-right tabular-nums">{p.currency === "INR" ? inr(p.price, 0) : `${p.price} ${p.currency}`}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          <ProfitText price={p.price} cost={packageCost(p.credits, margin)} />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{inr(p.credits, 0)}</TableCell>
                        <TableCell className="text-right tabular-nums">{tokensPerRupee ? `${tokensText(p.credits * tokensPerRupee)} tokens` : "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {bonusText(p.credits, p.price)}
                          {p.credits > p.price * 1.5 && (
                            <Badge className="ml-2 bg-amber-50 text-amber-800" title="The wallet gets far more than the hotel pays">
                              gives {Math.round(p.credits / p.price)}× its price
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <Button variant="ghost" size="icon" aria-label={`Edit ${p.name}`} onClick={() => setPack(p)}>
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {pricing && <PricingDialog row={pricing === "new" ? null : pricing} onClose={() => setPricing(null)} />}
      {pack && <PackageDialog pack={pack === "new" ? null : pack} onClose={() => setPack(null)} />}
    </>
  );
}

const EMPTY_PRICING: PricingInput = {
  provider: "openai",
  model: "",
  inputPrice: 0,
  outputPrice: 0,
  embeddingPrice: 0,
  requestPrice: 0,
  currency: "USD",
  creditConversionRate: 1000,
  status: "active",
};

const PRICE_FIELDS: { key: "inputPrice" | "outputPrice" | "embeddingPrice" | "requestPrice"; label: string }[] = [
  { key: "inputPrice", label: "Input / 1M tokens" },
  { key: "outputPrice", label: "Output / 1M tokens" },
  { key: "embeddingPrice", label: "Embedding / 1M tokens" },
  { key: "requestPrice", label: "Per call (speech-to-text)" },
];

function PricingDialog({ row, onClose }: { row: PricingRow | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PricingInput>(() => (row ? { ...EMPTY_PRICING, ...pick(row) } : EMPTY_PRICING));
  const set = <K extends keyof PricingInput>(key: K, value: PricingInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const save = useMutation({
    mutationFn: () => (row ? aiCreditsApi.updatePricing(row.id, form) : aiCreditsApi.createPricing(form)),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
      toast.success(`Saved ${saved.provider}/${saved.model}. AI requests use it within 30 seconds.`);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{row ? `Edit ${row.model}` : "Price a model"}</DialogTitle>
          <DialogDescription>Use the provider&apos;s list price. The margin comes from credits per $ and the package prices.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="price-provider">Provider</FieldLabel>
              <Input id="price-provider" value={form.provider} onChange={(e) => set("provider", e.target.value.toLowerCase())} required />
            </Field>
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="price-model">Model</FieldLabel>
              <Input id="price-model" value={form.model} onChange={(e) => set("model", e.target.value)} placeholder="gpt-5-mini" required />
              <FieldDescription>Exactly as gian sends it to the provider.</FieldDescription>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {PRICE_FIELDS.map(({ key, label }) => (
              <Field key={key}>
                <FieldLabel htmlFor={`price-${key}`} className="text-xs">
                  {label} ({form.currency})
                </FieldLabel>
                <Input id={`price-${key}`} type="number" min={0} step="any" value={form[key]} onChange={(e) => set(key, Number(e.target.value))} />
              </Field>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="price-rate">Credits per 1 {form.currency} of cost</FieldLabel>
              <Input id="price-rate" type="number" min={0.0001} step="any" value={form.creditConversionRate} onChange={(e) => set("creditConversionRate", Number(e.target.value))} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="price-currency">Currency</FieldLabel>
              <Input id="price-currency" value={form.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} required />
            </Field>
          </div>
          <Toggle label="Active" hint="Off = the model is charged at the fallback rate" checked={form.status === "active"} onChange={(v) => set("status", v ? "active" : "inactive")} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || !form.model.trim() || form.creditConversionRate <= 0}>
              {save.isPending && <LoaderCircle className="size-4 animate-spin" />} Save price
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function pick(row: PricingRow): PricingInput {
  const { provider, model, inputPrice, outputPrice, embeddingPrice, requestPrice, currency, creditConversionRate, status } = row;
  return { provider, model, inputPrice, outputPrice, embeddingPrice, requestPrice, currency, creditConversionRate, status };
}

const EMPTY_PACKAGE: PackageInput = { name: "", credits: 499, price: 499, currency: "INR", status: "active", popular: false, sortOrder: 0 };

/** "₹50.00 (33%)" of what the hotel pays; red when the package sells below its cost */
function ProfitText({ price, cost }: { price: number; cost: number | null }) {
  if (cost === null || !(price > 0)) return <>—</>;
  const profit = price - cost;
  return (
    <span className={profit < 0 ? "text-destructive" : undefined}>
      {inr(profit, 2)} ({Math.round((profit / price) * 100)}%)
    </span>
  );
}

function PackageDialog({ pack, onClose }: { pack: CreditPackage | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PackageInput>(() => {
    if (!pack) return EMPTY_PACKAGE;
    const { name, credits: c, price, currency, status, popular, sortOrder } = pack;
    return { name, credits: c, price, currency, status, popular, sortOrder };
  });
  const { tokensPerRupee, margin } = useBuying();
  const set = <K extends keyof PackageInput>(key: K, value: PackageInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  // the balance added follows the price while they are the same (no bonus)
  const setPrice = (price: number) => setForm((f) => ({ ...f, price, credits: f.credits === f.price ? price : f.credits }));
  // "we pay ₹100" → the hotel pays ₹100 × the margin (whole rupees)
  const [cost, setCostText] = useState(() => {
    const c = packageCost(form.credits, margin);
    return c === null ? "" : String(Math.round(c * 100) / 100);
  });
  const setCost = (text: string) => {
    setCostText(text);
    const value = Number(text);
    if (margin && value > 0) setPrice(Math.max(1, Math.round(value * margin)));
  };
  const costNow = packageCost(form.credits, margin);
  const save = useMutation({
    mutationFn: () => (pack ? aiCreditsApi.updatePackage(pack.id, form) : aiCreditsApi.createPackage(form)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
      toast.success(`Saved the ${form.name} package`);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{pack ? `Edit ${pack.name}` : "New package"}</DialogTitle>
          <DialogDescription>
            Hotels see active packages on their AI wallet page as AI tokens, and their wallet as a ₹ credit balance. Enter the price before
            GST: GST is added at checkout, as for plans.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <Field>
            <FieldLabel htmlFor="pack-name">Name</FieldLabel>
            <Input id="pack-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={60} required />
          </Field>
          <Field>
            <FieldLabel htmlFor="pack-cost">We pay the AI company (₹)</FieldLabel>
            <Input
              id="pack-cost"
              type="number"
              min={0.01}
              step="any"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
              disabled={!margin}
              placeholder="100"
            />
            <FieldDescription>
              {margin
                ? `The hotel's price is this × ${margin} (the margin above). You can still change the price yourself.`
                : "Set what the AI company charges and the margin in “What we pay and what hotels pay” first."}
            </FieldDescription>
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor="pack-price">Hotel pays, before GST (₹)</FieldLabel>
              <Input
                id="pack-price"
                type="number"
                min={1}
                step={1}
                value={form.price}
                onChange={(e) => {
                  const price = Number(e.target.value);
                  setPrice(price);
                  if (margin && price > 0) setCostText(String(Math.round((price / margin) * 100) / 100));
                }}
                required
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="pack-credits">Credit balance added (₹)</FieldLabel>
              <Input id="pack-credits" type="number" min={1} step={1} value={form.credits} onChange={(e) => set("credits", Number(e.target.value))} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="pack-order">Order</FieldLabel>
              <Input id="pack-order" type="number" min={0} step={1} value={form.sortOrder} onChange={(e) => set("sortOrder", Number(e.target.value))} />
            </Field>
          </div>
          {form.credits > 0 && form.price > 0 && (
            <p className="text-sm text-muted-foreground">
              The hotel pays {inr(form.price, 0)} + GST, sees{" "}
              <span className="font-medium text-foreground">
                {tokensPerRupee ? `${tokensText(form.credits * tokensPerRupee)} AI tokens` : "the tokens"}
              </span>{" "}
              on the package, and its credit balance goes up by {inr(form.credits, 0)} (1 credit = ₹1).{" "}
              {costNow !== null && (
                <>
                  We pay the AI company {inr(costNow, 2)}, so we keep{" "}
                  <span className={cn("font-medium", form.price - costNow < 0 ? "text-destructive" : "text-foreground")}>{inr(form.price - costNow, 2)}</span>.{" "}
                </>
              )}
              {form.credits > form.price ? `Bonus: ${bonusText(form.credits, form.price)}.` : form.credits < form.price ? "Less than the price: the hotel gets less than it pays." : "No bonus."}
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Toggle label="On sale" hint="Off = hidden from hotels" checked={form.status === "active"} onChange={(v) => set("status", v ? "active" : "inactive")} />
            <Toggle label="Most popular" hint="Highlighted; unmarks the others" checked={form.popular} onChange={(v) => set("popular", v)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending || !form.name.trim() || form.credits < 1 || form.price < 1}>
              {save.isPending && <LoaderCircle className="size-4 animate-spin" />} Save package
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
