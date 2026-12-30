"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { aiCreditsApi, type AiSettings, type CreditSettings } from "@/lib/api/ai-credits-api";
import { formatDateTime } from "@/lib/format";

import { AiCreditsNav, NoCreditsAccess } from "./ai-credits-nav";
import { ChargingSwitch } from "./charging-switch";

// how hotels are charged (mode, margin, ₹ per $) is set on Pricing & packages, not here
const PRICING_KEYS = ["pricingMode", "marginMultiplier", "usdInrRate"] as const;
type NumericSetting = Exclude<keyof CreditSettings, "enabled" | "servicePrices" | (typeof PRICING_KEYS)[number]>;

// gian's AI services and the price each costs when no price is set here. Every AI use is
// charged (owner, 2026-12-18): nothing is free. Keep `defaultPrice` in step with gian
// services/aiCredits/pricing.ts DEFAULT_SERVICE_PRICES, which is what gian charges.
export const AI_SERVICES: { key: string; label: string; hint: string; defaultPrice: string }[] = [
  { key: "whatsapp_ai", label: "WhatsApp AI reply", hint: "Per reply, whatever its length or how many messages it is split into.", defaultPrice: "0.50" },
  { key: "whatsapp_ai_agent", label: "WhatsApp AI agent reply", hint: "Per reply.", defaultPrice: "0.50" },
  { key: "whatsapp_voice", label: "WhatsApp voice note", hint: "Per voice note turned into text, on top of the reply.", defaultPrice: "0.25" },
  { key: "instagram_ai", label: "Instagram AI reply", hint: "Per reply.", defaultPrice: "0.50" },
  { key: "website_chatbot", label: "Website chatbot (Eazbot)", hint: "Per answer.", defaultPrice: "0.50" },
  { key: "chatbot", label: "Dashboard AI chat", hint: "Per answer.", defaultPrice: "0.50" },
  { key: "review_reply", label: "AI review reply", hint: "Per reply written.", defaultPrice: "0.50" },
  { key: "email_write_ai", label: "Help me write (email)", hint: "Per draft.", defaultPrice: "1" },
  { key: "email_template_ai", label: "AI email template", hint: "Per template.", defaultPrice: "2" },
  { key: "email_mobile_ai", label: "AI email mobile layout", hint: "Per rebuild.", defaultPrice: "2" },
  { key: "voice_input", label: "Voice input", hint: "Per recording turned into text.", defaultPrice: "0.25" },
  { key: "knowledge_base", label: "Knowledge base update", hint: "Per document or entry saved.", defaultPrice: "0.25" },
  { key: "knowledge_base_extraction", label: "Knowledge base generation", hint: "Per generation run.", defaultPrice: "5" },
  { key: "knowledge_base_media", label: "Knowledge base photos", hint: "Per photo or file read (an import of 10 = 10×).", defaultPrice: "0.50" },
  { key: "ai_agent_action_generate", label: "AI agent: create action", hint: "Per action created.", defaultPrice: "2" },
  { key: "ai_agent_skill_generate", label: "AI agent: create skill", hint: "Per skill created.", defaultPrice: "2" },
  { key: "ai_agent_website_setup", label: "AI agent: website training", hint: "Per training run.", defaultPrice: "5" },
  { key: "whatsapp_ai_test", label: "WhatsApp agent test chats", hint: "Per reply in a test chat.", defaultPrice: "0.50" },
  { key: "instagram_ai_test", label: "Instagram agent test chats", hint: "Per reply in a test chat.", defaultPrice: "0.50" },
  { key: "report_ai", label: "Report: AI summary", hint: "Per report with the summary and plan written by AI.", defaultPrice: "5" },
  { key: "report_translate", label: "Report: translation", hint: "Per report translated into another language (only new sentences; repeats are free).", defaultPrice: "3" },
];

const PRICE_PATTERN = /^\d{1,6}(\.\d{1,2})?$/;

/** the form's text per service → the saved map; blank = left out (the default price applies) */
function pricesFromText(text: Record<string, string>): { prices: Record<string, number>; bad: string[] } {
  const prices: Record<string, number> = {};
  const bad: string[] = [];
  for (const [key, raw] of Object.entries(text)) {
    const value = raw.trim();
    if (!value) continue;
    if (!PRICE_PATTERN.test(value) || Number(value) <= 0) bad.push(key);
    else prices[key] = Number(value);
  }
  return { prices, bad };
}

const sameMap = (a: Record<string, number>, b: Record<string, number>) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);

const CREDIT_FIELDS: { key: NumericSetting; label: string; hint: string; step?: string }[] = [
  { key: "tokensPerRupee", label: "AI tokens shown per ₹1", hint: "Recharge packages show this × the pack's ₹ as tokens. Display only: charging stays in ₹." },
  { key: "lowThreshold", label: "Low balance at", hint: "₹ left in the wallet (1 credit = ₹1). Dashboard banner and 'Low' here." },
  { key: "criticalThreshold", label: "Critical at", hint: "₹ left. Must be below the low level." },
  { key: "chatReserveCredits", label: "Held per chatbot message", hint: "₹ held while a token-priced reply runs, then settled." },
  { key: "reserveMultiplier", label: "Hold headroom", hint: "× the estimate for knowledge-base jobs.", step: "0.05" },
  { key: "reservationTtlMinutes", label: "Hold expires after", hint: "Minutes. Stuck holds are released." },
  { key: "fallbackCreditsPer1kTokens", label: "Unpriced models: per 1K tokens", hint: "₹, for models without a price row (token-priced services only).", step: "any" },
  { key: "fallbackCreditsPerRequest", label: "Unpriced models: per call", hint: "₹, for calls that report no tokens.", step: "any" },
];

export function AiSettingsPage() {
  const canPricing = useCan("credits.pricing");
  const settings = useQuery({ queryKey: ["ai-credits", "settings"], queryFn: () => aiCreditsApi.settings(), enabled: canPricing });
  if (!canPricing) return <NoCreditsAccess permission="credits.pricing" />;
  return (
    <>
      <PageHeader title="AI credits" description="How gian charges credits, and when the OpenAI pool alerts the team." />
      <AiCreditsNav />
      {settings.isError ? (
        <LoadFailed error={settings.error} onRetry={() => void settings.refetch()} />
      ) : !settings.data ? (
        <TableLoading />
      ) : (
        <div className="space-y-6">
          <ChargingSwitch enabled={settings.data.credits.enabled} />
          <SettingsForm initial={settings.data} />
        </div>
      )}
    </>
  );
}

function SettingsForm({ initial }: { initial: AiSettings }) {
  const queryClient = useQueryClient();
  const [creditsForm, setCredits] = useState(initial.credits);
  const [lowPoolUsd, setLowPool] = useState(initial.pool.lowPoolUsd);
  const [lowRunwayDays, setRunway] = useState(initial.pool.lowRunwayDays);
  const [maxReminders, setMaxReminders] = useState(initial.pool.alertMaxReminders ?? 3);
  const [rate, setRate] = useState(initial.pool.usdInrRate === null ? "" : String(initial.pool.usdInrRate));
  const [emails, setEmails] = useState(initial.pool.alertEmails.join("\n"));
  const [phones, setPhones] = useState((initial.pool.alertWhatsappNumbers ?? []).join("\n"));
  const [template, setTemplate] = useState(initial.pool.alertWhatsappTemplate ?? { name: "openai_balance_low", language: "en" });
  const phoneList = phones.split(/[\n,]+/).map((p) => p.trim()).filter(Boolean);
  const badPhones = phoneList.filter((p) => !/^\+?[\d\s-]{10,20}$/.test(p));
  const [testTo, setTestTo] = useState(initial.pool.alertWhatsappNumbers?.[0] ?? "");
  const testAlert = useMutation({
    mutationFn: () => aiCreditsApi.testAlert(testTo),
    onSuccess: ({ to }) => toast.success(`Test sent to +${to}. It should arrive within a minute.`),
    onError: (error) => toast.error(error.message),
  });
  const checkNow = useMutation({
    mutationFn: () => aiCreditsApi.checkAlerts(),
    onSuccess: ({ sent }) =>
      sent.length
        ? toast.success(`Alert sent: ${sent.map((k) => k.replaceAll("_", " ")).join(", ")}`)
        : toast.info("Nothing to send: OpenAI is fine, or the alert already went out recently."),
    onError: (error) => toast.error(error.message),
  });
  const thresholdsBad = creditsForm.criticalThreshold >= creditsForm.lowThreshold;
  const [priceText, setPriceText] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      [...AI_SERVICES.map((s) => s.key), ...Object.keys(initial.credits.servicePrices ?? {})].map((key) => {
        const price = initial.credits.servicePrices?.[key];
        return [key, price === undefined ? "" : String(price)];
      }),
    ),
  );
  const { prices, bad: badPrices } = pricesFromText(priceText);
  const unlisted = Object.keys(priceText).filter((k) => !AI_SERVICES.some((s) => s.key === k));

  const save = useMutation({
    mutationFn: () => {
      // the on/off switch saves on its own; never resend it from this form
      const changedCredits = Object.fromEntries(
        Object.entries(creditsForm).filter(
          ([k, v]) =>
            k !== "enabled" &&
            k !== "servicePrices" &&
            !(PRICING_KEYS as readonly string[]).includes(k) &&
            initial.credits[k as keyof CreditSettings] !== v,
        ),
      );
      // the whole list is sent when any price changed (the server replaces it)
      if (!sameMap(prices, initial.credits.servicePrices ?? {})) changedCredits.servicePrices = prices;
      // one ₹ per $ everywhere: the charging copy follows the one set here
      if (rate.trim() && Number(rate) !== initial.credits.usdInrRate) changedCredits.usdInrRate = Number(rate);
      return aiCreditsApi.saveSettings({
        ...(Object.keys(changedCredits).length ? { credits: changedCredits } : {}),
        pool: {
          lowPoolUsd,
          lowRunwayDays,
          alertMaxReminders: maxReminders,
          usdInrRate: rate.trim() ? Number(rate) : null,
          alertEmails: emails.split(/[\s,]+/).map((e) => e.trim()).filter(Boolean),
          alertWhatsappNumbers: phoneList,
          alertWhatsappTemplate: { name: template.name.trim(), language: template.language.trim() },
        },
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
      toast.success("Settings saved");
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Credit charging (gian)</CardTitle>
          <CardDescription>Used by every AI request. Saved to gian&apos;s settings and its audit log.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CREDIT_FIELDS.map(({ key, label, hint, step }) => (
            <Field key={key}>
              <FieldLabel htmlFor={`set-${key}`}>{label}</FieldLabel>
              <Input
                id={`set-${key}`}
                type="number"
                min={0}
                step={step ?? 1}
                value={creditsForm[key]}
                aria-invalid={(key === "criticalThreshold" || key === "lowThreshold") && thresholdsBad}
                onChange={(e) => setCredits((f) => ({ ...f, [key]: Number(e.target.value) }))}
              />
              <FieldDescription>{hint}</FieldDescription>
            </Field>
          ))}
          {thresholdsBad && <p className="text-sm text-destructive sm:col-span-2 lg:col-span-3">The critical level must be below the low level.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Price per AI use (₹)</CardTitle>
          <CardDescription>
            Taken from the hotel&apos;s AI wallet each time (1 credit = ₹1), however long the answer. Every AI use is
            charged: test chats and voice notes too. Leave a box empty to use the standard price shown in it. Only an
            answer that failed (nothing reached the guest) is not charged. Changes apply to the next use.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {initial.credits.pricingMode === "cost_plus" && (
            <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              Not used now: hotels are charged by cost + margin (Pricing &amp; packages). These prices apply again if you
              switch back to a flat price per use.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...AI_SERVICES, ...unlisted.map((key) => ({ key, label: key, hint: "Saved earlier; not a known service.", defaultPrice: "" }))].map(
              ({ key, label, hint, defaultPrice }) => (
                <Field key={key}>
                  <FieldLabel htmlFor={`price-${key}`}>{label}</FieldLabel>
                  <Input
                    id={`price-${key}`}
                    inputMode="decimal"
                    value={priceText[key] ?? ""}
                    placeholder={defaultPrice ? `${defaultPrice} (standard)` : "by tokens"}
                    aria-invalid={badPrices.includes(key)}
                    onChange={(e) => setPriceText((t) => ({ ...t, [key]: e.target.value }))}
                  />
                  <FieldDescription>
                    {hint} <span className="text-muted-foreground/70">{key}</span>
                  </FieldDescription>
                </Field>
              ),
            )}
          </div>
          {badPrices.length > 0 && (
            <p className="text-sm text-destructive">Use rupees above 0 with up to 2 decimals, for example 0.50 or 2. Nothing is free.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPriceText((t) => Object.fromEntries(Object.keys(t).map((k) => [k, ""])))}>
              Use standard prices everywhere
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>OpenAI alerts</CardTitle>
              <CardDescription>
                Checked every 15 minutes, for a <b>low balance</b> and for <b>out of credit</b> (OpenAI refusing calls, AI
                replies failing). At most one message a day, and none after the number set below until money is added. Emailed to Eazotel support (support@eazotel.com,
                always), every active super admin and the addresses below; sent on WhatsApp to the numbers below.
              </CardDescription>
            </div>
            <Button type="button" variant="outline" size="sm" disabled={checkNow.isPending} onClick={() => checkNow.mutate()}>
              {checkNow.isPending && <LoaderCircle className="size-4 animate-spin" />} Check and send now
            </Button>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="set-pool">Alert below (USD)</FieldLabel>
            <Input id="set-pool" type="number" min={0} step="any" value={lowPoolUsd} onChange={(e) => setLowPool(Number(e.target.value))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="set-runway">Alert when it lasts fewer than (days)</FieldLabel>
            <Input id="set-runway" type="number" min={0} step="any" value={lowRunwayDays} onChange={(e) => setRunway(Number(e.target.value))} />
          </Field>
          <Field>
            <FieldLabel htmlFor="set-max-reminders">Messages per problem, at most</FieldLabel>
            <Input
              id="set-max-reminders"
              type="number"
              min={1}
              max={30}
              step={1}
              required
              value={maxReminders}
              onChange={(e) => setMaxReminders(Number(e.target.value))}
            />
            <FieldDescription>One a day by email and WhatsApp, then quiet. Counts from 1 again once the problem is solved.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="set-rate">USD → INR rate</FieldLabel>
            <Input id="set-rate" type="number" min={0} step="any" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="not set" />
            <FieldDescription>
              One rate for every ₹ figure, and for what hotels pay in cost + margin. Never fetched live.
              {initial.pool.usdInrRateUpdatedAt && ` Set ${formatDateTime(initial.pool.usdInrRateUpdatedAt)}.`}
            </FieldDescription>
          </Field>
          <Field className="sm:col-span-2 lg:col-span-3">
            <FieldLabel htmlFor="set-emails">Also email (one per line)</FieldLabel>
            <textarea
              id="set-emails"
              rows={3}
              className="w-full rounded-lg border bg-transparent px-3 py-2 text-sm"
              value={emails}
              onChange={(e) => setEmails(e.target.value)}
              placeholder="finance@eazotel.com"
            />
          </Field>
          <Field className="sm:col-span-2 lg:col-span-1">
            <FieldLabel htmlFor="set-phones">WhatsApp alert numbers (one per line)</FieldLabel>
            <textarea
              id="set-phones"
              rows={3}
              className="w-full rounded-lg border bg-transparent px-3 py-2 text-sm"
              value={phones}
              onChange={(e) => setPhones(e.target.value)}
              placeholder="+91 98765 43210"
              aria-invalid={badPhones.length > 0}
            />
            <FieldDescription>
              {badPhones.length
                ? `Not a phone number: ${badPhones.join(", ")}. Use the country code, e.g. +91 98765 43210.`
                : "With the country code. Sent from Eazotel's own WhatsApp number."}
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="set-template">WhatsApp template</FieldLabel>
            <Input id="set-template" value={template.name} onChange={(e) => setTemplate((t) => ({ ...t, name: e.target.value }))} />
            <FieldDescription>
              Approved in Meta for Eazotel&apos;s number (openai_balance_low). Body with 2 values: {"{{1}}"} what happened, {"{{2}}"} what to do.
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="set-template-lang">Template language</FieldLabel>
            <Input id="set-template-lang" value={template.language} onChange={(e) => setTemplate((t) => ({ ...t, language: e.target.value }))} placeholder="en" />
          </Field>
          <Field className="sm:col-span-2 lg:col-span-3">
            <FieldLabel htmlFor="set-test-to">Send a test WhatsApp</FieldLabel>
            <div className="flex flex-wrap gap-2">
              <Input
                id="set-test-to"
                className="max-w-60"
                value={testTo}
                onChange={(e) => setTestTo(e.target.value)}
                placeholder="+91 98765 43210"
              />
              <Button
                type="button"
                variant="outline"
                disabled={testAlert.isPending || !/^\+?[\d\s-]{10,20}$/.test(testTo.trim())}
                onClick={() => testAlert.mutate()}
              >
                {testAlert.isPending && <LoaderCircle className="size-4 animate-spin" />} Send test
              </Button>
            </div>
            <FieldDescription>
              Sends the alert template now with how OpenAI looks at this moment, using the saved template (save first if you
              changed it).
            </FieldDescription>
          </Field>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={save.isPending || thresholdsBad || badPrices.length > 0 || badPhones.length > 0}>
          {save.isPending && <LoaderCircle className="size-4 animate-spin" />} Save settings
        </Button>
      </div>
    </form>
  );
}
