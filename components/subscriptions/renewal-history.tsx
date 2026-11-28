"use client";

import { useQuery } from "@tanstack/react-query";
import { History, RefreshCw } from "lucide-react";
import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatDay,
  subscriptionsApi,
  type SubscriptionRenewal,
} from "@/lib/api/subscriptions-api";
import { formatDateTime } from "@/lib/format";

/** Rows shown before "Show all". */
const FIRST = 5;

const PAYMENT_KIND: Record<string, string> = {
  new: "First purchase",
  renew: "Paid renewal",
  change: "Plan change (paid)",
  auto_renew: "Auto-renew",
};

function how(r: SubscriptionRenewal): string {
  if (r.source === "staff") return "Renewed in the console";
  return (r.kind && PAYMENT_KIND[r.kind]) || "Payment";
}

function who(r: SubscriptionRenewal): string {
  if (r.by) return r.by;
  return r.source === "payment" ? "The hotel (paid online)" : "-";
}

function period(r: SubscriptionRenewal): string {
  if (!r.periodStart && !r.periodEnd) return "-";
  return `${r.periodStart ? formatDay(r.periodStart) : "?"} → ${r.periodEnd ? formatDay(r.periodEnd) : "?"}`;
}

/**
 * When the subscription was renewed and for which period, newest first: renewals made with the
 * console's Renew button and paid purchases / renewals. The latest one is summed up on top.
 */
export function RenewalHistory({ ndid, startDate }: { ndid: string; startDate: string }) {
  const [all, setAll] = useState(false);
  const renewals = useQuery({
    queryKey: ["subscriptions", "renewals", ndid],
    queryFn: () => subscriptionsApi.renewals(ndid),
  });

  if (renewals.isPending) return <Skeleton className="mt-5 h-24 w-full" />;
  if (renewals.error)
    return (
      <p className="mt-5 text-sm text-muted-foreground">
        Couldn&apos;t load the renewal history: {renewals.error.message}
      </p>
    );

  const items = renewals.data.items;
  const latest = items[0];
  const shown = all ? items : items.slice(0, FIRST);

  return (
    <section className="mt-5 space-y-3 border-t pt-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <History className="size-4 text-muted-foreground" aria-hidden />
        Renewals
        <Badge variant="secondary">{items.length}</Badge>
      </h3>

      {latest ? (
        <p className="flex items-start gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
          <RefreshCw className="mt-0.5 size-4 shrink-0 text-brand-orange" aria-hidden />
          <span>
            <strong className="font-semibold">Last renewed {formatDateTime(latest.at)}</strong>{" "}
            by {who(latest)}
            {latest.periodStart || latest.periodEnd ? (
              <>
                {" "}
                for <strong className="font-semibold">{period(latest)}</strong>
              </>
            ) : null}
            {latest.months ? ` (${latest.months} month${latest.months === 1 ? "" : "s"})` : ""}.
          </span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Not renewed yet: the subscription started on {formatDay(startDate)}.
        </p>
      )}

      {items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Renewed on</th>
                <th className="px-3 py-2 font-medium">How</th>
                <th className="px-3 py-2 font-medium">By</th>
                <th className="px-3 py-2 font-medium">Period (start → end)</th>
                <th className="px-3 py-2 font-medium">Plan</th>
                <th className="px-3 py-2 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={`${r.source}-${r.at}-${r.orderId ?? ""}`} className="border-t align-top">
                  <td className="px-3 py-2 whitespace-nowrap">{formatDateTime(r.at)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{how(r)}</td>
                  <td className="px-3 py-2">{who(r)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {period(r)}
                    {r.months ? (
                      <span className="block text-xs text-muted-foreground">
                        {r.months} month{r.months === 1 ? "" : "s"}
                        {r.previousEnd ? `, was ending ${formatDay(r.previousEnd)}` : ""}
                      </span>
                    ) : r.previousEnd ? (
                      <span className="block text-xs text-muted-foreground">
                        was ending {formatDay(r.previousEnd)}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">{r.plan ?? "Same plan"}</td>
                  <td className="px-3 py-2">
                    {r.note ?? "-"}
                    {r.orderId && (
                      <span className="block font-mono text-xs text-muted-foreground">{r.orderId}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {items.length > FIRST && (
        <Button variant="ghost" size="sm" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${items.length}`}
        </Button>
      )}
    </section>
  );
}
