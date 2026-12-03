"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, FileText, Loader2, Webhook } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { googleAdsApi, type LeadForm, type ManualWebhook } from "@/lib/api/google-ads-api";

const STATE: Record<LeadForm["webhook"]["state"], { label: string; className: string }> = {
  connected: { label: "Leads reach the dashboard", className: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  other: { label: "Sends leads elsewhere", className: "border-amber-200 bg-amber-50 text-amber-800" },
  none: { label: "No webhook", className: "border-orange-200 bg-orange-50 text-orange-800" },
  unknown: { label: "Webhook not readable", className: "border-slate-200 bg-slate-50 text-slate-700" },
};

function copy(text: string, what: string) {
  void navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Could not copy. Select the text and copy it."),
  );
}

/** The URL and key to paste into a lead form in Google Ads, with the steps. */
function ManualSteps({ manual }: { manual: ManualWebhook }) {
  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-sm">
      <p className="font-medium">Add it by hand in Google Ads</p>
      <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted-foreground">
        {manual.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {[
        { label: "Webhook URL", value: manual.url },
        { label: "Key", value: manual.key },
      ].map((f) => (
        <div key={f.label} className="mt-2 flex items-center gap-2">
          <span className="w-24 shrink-0 text-xs text-muted-foreground">{f.label}</span>
          <code className="min-w-0 flex-1 truncate rounded bg-background px-2 py-1 font-mono text-xs">{f.value}</code>
          <Button size="icon-xs" variant="ghost" aria-label={`Copy ${f.label}`} onClick={() => copy(f.value, f.label)}>
            <Copy aria-hidden />
          </Button>
        </div>
      ))}
    </div>
  );
}

/**
 * The account's Google lead forms and their webhook: leads go to gian's lead webhook, which saves
 * them in the client's Leads and sends the alerts. "Connect" writes the webhook into the form;
 * when Google doesn't allow that, the URL and key to paste by hand are shown.
 */
export function LeadFormsCard({ customerId }: { customerId: string }) {
  const queryClient = useQueryClient();
  const [manualFor, setManualFor] = useState<{ assetId: string; manual: ManualWebhook; reason: string | null } | null>(null);
  const forms = useQuery({ queryKey: ["google-ads", "lead-forms", customerId], queryFn: () => googleAdsApi.leadForms(customerId), retry: false });

  const connect = useMutation({
    mutationFn: (assetId: string) => googleAdsApi.connectLeadForm(customerId, assetId),
    onSuccess: (out, assetId) => {
      void queryClient.invalidateQueries({ queryKey: ["google-ads", "lead-forms", customerId] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      if (out.connected) {
        toast.success("Webhook added. Use \"Send test data\" in Google Ads to check it.");
        setManualFor(null);
      } else {
        toast.warning("Google didn't let us change this form. Add the webhook by hand: see the steps.");
        setManualFor({ assetId, manual: out.manual, reason: out.reason });
      }
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <section className="rounded-xl border bg-card shadow-xs" aria-labelledby="gads-leadforms">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <h2 id="gads-leadforms" className="flex items-center gap-2 font-semibold">
          <FileText className="size-4" aria-hidden /> Lead forms
        </h2>
        {forms.data && (
          <span className="text-xs text-muted-foreground">
            {forms.data.stats.last30Days ?? "?"} Google leads in 30 days
            {forms.data.stats.lastLeadAt && ` · last ${new Date(forms.data.stats.lastLeadAt).toLocaleDateString("en-IN", { dateStyle: "medium" })}`}
          </span>
        )}
      </div>
      <div className="space-y-3 p-4">
        {forms.isPending && <TableLoading />}
        {forms.error && <LoadFailed error={forms.error} onRetry={() => void forms.refetch()} />}
        {forms.data && forms.data.forms.length === 0 && (
          <p className="text-sm text-muted-foreground">This account has no lead forms. Create one in Google Ads (Assets → Lead forms), then add the webhook here.</p>
        )}
        {forms.data?.forms.map((f) => (
          <div key={f.assetId} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{f.name || f.headline || `Lead form ${f.assetId}`}</p>
                <p className="text-xs text-muted-foreground">
                  {f.businessName && `${f.businessName} · `}
                  {f.campaigns.length ? `used in ${f.campaigns.map((c) => c.name ?? c.campaignId).join(", ")}` : "not used in a campaign"}
                </p>
                {f.webhook.state === "other" && f.webhook.url && <p className="mt-0.5 truncate text-xs text-amber-800">now sends to {f.webhook.url}</p>}
              </div>
              <Badge variant="outline" className={STATE[f.webhook.state].className}>
                {STATE[f.webhook.state].label}
              </Badge>
              {f.webhook.state !== "connected" && (
                <Button size="sm" disabled={connect.isPending} onClick={() => connect.mutate(f.assetId)}>
                  {connect.isPending && connect.variables === f.assetId ? <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden /> : <Webhook data-icon="inline-start" aria-hidden />}
                  Send leads to the dashboard
                </Button>
              )}
            </div>
            {manualFor?.assetId === f.assetId && (
              <div className="mt-3 space-y-2">
                {manualFor.reason && <p className="text-xs text-muted-foreground">Google said: {manualFor.reason}</p>}
                <ManualSteps manual={manualFor.manual} />
              </div>
            )}
          </div>
        ))}
        {forms.data?.manual && !manualFor && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Webhook URL and key for this account</summary>
            <div className="mt-2">
              <ManualSteps manual={forms.data.manual} />
            </div>
          </details>
        )}
      </div>
    </section>
  );
}
