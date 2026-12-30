"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { ArrowLeftRight, CalendarCheck2, IndianRupee, LoaderCircle, Pencil, Percent } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { aiCreditsApi, inr, usd, utcDay, type InsightRates } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

import { margin } from "./insight-parts";

/**
 * The three numbers every AI money screen is worked out with, in one strip: ₹ per US dollar
 * (OpenAI bills in dollars), the margin hotels pay over cost, and the day hotels started paying
 * (before it is the free trial). "Change" edits the rate and the day, with a $ ⇄ ₹ converter.
 */
export function RatesBar({ rates, canEdit = true }: { rates: InsightRates; canEdit?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-stretch gap-px overflow-hidden rounded-xl border bg-border text-sm">
      <Cell icon={IndianRupee} label="Dollar rate">
        <span className="font-semibold tabular-nums">₹{rates.usdInrRate.toLocaleString("en-IN", { maximumFractionDigits: 2 })} = $1</span>
        <span className={cn("text-xs", rates.rateAssumed ? "font-medium text-amber-700" : "text-muted-foreground")}>
          {rates.rateAssumed ? "Not set: a typical rate is used" : rates.rateUpdatedAt ? `set ${formatDateTime(rates.rateUpdatedAt)}` : "set"}
        </span>
      </Cell>
      <Cell icon={Percent} label="Hotels pay">
        <span className="font-semibold">
          {rates.pricingMode === "cost_plus" ? `AI cost ${margin(rates.marginMultiplier)}` : "A flat price per use"}
        </span>
        <span className="text-xs text-muted-foreground">
          {rates.pricingMode === "cost_plus"
            ? `AI costs us ₹100 → hotel pays ${inr(100 * rates.marginMultiplier, 0)}`
            : `cost + margin (${margin(rates.marginMultiplier)}) is off`}{" "}
          ·{" "}
          <Link href="/ai-credits/pricing" className="underline underline-offset-2">
            change
          </Link>
        </span>
      </Cell>
      <Cell icon={CalendarCheck2} label="Charging started">
        <span className="font-semibold">{rates.chargingFrom ? utcDay(rates.chargingFrom) : "Not yet: AI is free for hotels"}</span>
        <span className="text-xs text-muted-foreground">
          {rates.chargingFrom ? "before this day counts as the free trial" : "everything so far is the free trial"}
        </span>
      </Cell>
      {canEdit && (
        <div className="flex flex-1 items-center justify-end bg-card px-4 py-3">
          <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
            <Pencil className="size-3.5" /> Change rate or day
          </Button>
        </div>
      )}
      {open && <RatesDialog rates={rates} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Cell({ icon: Icon, label, children }: { icon: typeof IndianRupee; label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-52 flex-1 flex-col gap-0.5 bg-card px-4 py-3">
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <Icon className="size-3.5" aria-hidden /> {label}
      </span>
      {children}
    </div>
  );
}

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
const fmt = (n: number, digits = 2) => (Number.isFinite(n) ? String(Math.round(n * 10 ** digits) / 10 ** digits) : "");

function RatesDialog({ rates, onClose }: { rates: InsightRates; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [rate, setRate] = useState(rates.rateAssumed ? "" : String(rates.usdInrRate));
  const [day, setDay] = useState(rates.chargingFrom ?? "");
  const [dollars, setDollars] = useState("100");
  const [rupees, setRupees] = useState(() => fmt(100 * rates.usdInrRate));
  const rateNum = num(rate);
  const rateOk = rate === "" || (rateNum >= 1 && rateNum <= 1000);
  const useRate = rate === "" ? rates.usdInrRate : rateNum;
  const dayOk = day === "" || /^\d{4}-\d{2}-\d{2}$/.test(day);
  const dollarsNum = num(dollars);
  const cost = Number.isFinite(dollarsNum) ? dollarsNum * useRate : NaN;

  const save = useMutation({
    mutationFn: () =>
      aiCreditsApi.saveSettings({
        // cost + margin also charges hotels with this rate, so both copies stay the same
        ...(rate === "" ? {} : { credits: { usdInrRate: rateNum } }),
        pool: { ...(rate === "" ? {} : { usdInrRate: rateNum }), chargingFrom: day === "" ? null : day },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
      toast.success("Saved. Every AI money screen now uses it.");
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  // an empty rate box keeps the rate as it is
  const rateChanged = rate !== "" && (rates.rateAssumed || rateNum !== rates.usdInrRate);
  const changed = rateChanged || (day || null) !== rates.chargingFrom;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Dollar rate and the day charging started</DialogTitle>
          <DialogDescription>OpenAI bills Eazotel in US dollars. Hotels pay in rupees.</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <Field>
            <FieldLabel htmlFor="rate-inr">₹ per US dollar</FieldLabel>
            <Input
              id="rate-inr"
              type="number"
              inputMode="decimal"
              min={1}
              max={1000}
              step="any"
              value={rate}
              placeholder={String(rates.usdInrRate)}
              onChange={(e) => {
                setRate(e.target.value);
                const r = num(e.target.value);
                if (Number.isFinite(r) && Number.isFinite(dollarsNum)) setRupees(fmt(dollarsNum * r));
              }}
              aria-invalid={!rateOk}
            />
            <FieldDescription className={cn(!rateOk && "text-destructive")}>
              {rateOk
                ? "Use what your bank or card really charges for $1. In cost + margin it also sets what hotels pay."
                : "Use a rate between 1 and 1,000."}
            </FieldDescription>
          </Field>

          <div className="rounded-lg border bg-muted/40 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ArrowLeftRight className="size-3.5" aria-hidden /> Converter
            </p>
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <Input
                aria-label="US dollars"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                value={dollars}
                onChange={(e) => {
                  setDollars(e.target.value);
                  setRupees(fmt(num(e.target.value) * useRate));
                }}
              />
              <span className="text-sm text-muted-foreground">$ =</span>
              <div className="flex items-center gap-2">
                <Input
                  aria-label="Rupees"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  step="any"
                  value={rupees}
                  onChange={(e) => {
                    setRupees(e.target.value);
                    setDollars(fmt(num(e.target.value) / useRate, 4));
                  }}
                />
                <span className="text-sm text-muted-foreground">₹</span>
              </div>
            </div>
            {Number.isFinite(cost) && (
              <p className="mt-2 text-xs text-muted-foreground">
                If OpenAI bills <b className="text-foreground">{usd(dollarsNum)}</b>, we pay{" "}
                <b className="text-foreground">{inr(cost, 0)}</b>. At {margin(rates.marginMultiplier)} hotels pay{" "}
                <b className="text-foreground">{inr(cost * rates.marginMultiplier, 0)}</b>: {inr(cost * (rates.marginMultiplier - 1), 0)} profit.
              </p>
            )}
          </div>

          <Field>
            <FieldLabel>Hotels started paying for AI on</FieldLabel>
            <div className="flex items-center gap-2">
              <DatePicker value={day} onChange={setDay} placeholder="Not yet" aria-label="Charging started on" />
              {day && (
                <Button variant="ghost" size="sm" onClick={() => setDay("")}>
                  Still free
                </Button>
              )}
            </div>
            <FieldDescription className={cn(!dayOk && "text-destructive")}>
              AI use before this day is the free trial: its cost is shown apart, not as a loss on sales. Days are UTC. This
              changes only the reports, not what hotels pay.
            </FieldDescription>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} disabled={!changed || !rateOk || !dayOk || save.isPending}>
            {save.isPending && <LoaderCircle className="size-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
