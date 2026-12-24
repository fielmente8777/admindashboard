"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { AccessCategoriesDialog } from "@/components/trade-directory/access-categories-dialog";
import { tradeDirectoryApi, type AccessRecord, type Segment } from "@/lib/api/trade-directory-api";

/** at most this many clients are given access at the same time (one request each) */
const AT_ONCE = 3;

/**
 * Who of the picked clients gets Trade Directory access: everyone not approved yet. Clients that
 * already have it are left alone (their categories stay as they are).
 */
class TradeAccessPlan {
  readonly toGive: string[];
  readonly already: string[];
  /** staff turned access off for these before; they get it again */
  readonly turnedOff: string[];

  constructor(ndids: string[], records: AccessRecord[]) {
    const status = new Map(records.map((r) => [r.ndid, r.status]));
    this.already = ndids.filter((n) => status.get(n) === "approved");
    this.toGive = ndids.filter((n) => status.get(n) !== "approved");
    this.turnedOff = this.toGive.filter((n) => status.get(n) === "revoked");
  }

  /** runs `give` for every client to give, AT_ONCE at a time; the ones that failed, with why */
  static async giveAll(ndids: string[], give: (ndid: string) => Promise<unknown>) {
    const failed: { ndid: string; message: string }[] = [];
    for (let i = 0; i < ndids.length; i += AT_ONCE) {
      await Promise.all(
        ndids.slice(i, i + AT_ONCE).map((ndid) =>
          give(ndid).catch((error: Error) => failed.push({ ndid, message: error.message })),
        ),
      );
    }
    return failed;
  }
}

const plural = (n: number) => `${n} client${n === 1 ? "" : "s"}`;

/**
 * Clients list › "Give trade data": gives the picked clients access to Eazotel's Trade Directory
 * (the categories picked here), the same as "Give access" on one client's Trade data tab. Each
 * client is logged in the activity log. The data then shows in their dashboard's Trade Directory.
 */
export function BulkTradeAccess({
  ndids,
  names,
  onClose,
  onDone,
}: {
  ndids: string[];
  names: Map<string, string | null>;
  onClose: () => void;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  // every client on the access list (approved, pending, rejected, revoked)
  const access = useQuery({
    queryKey: ["trade-directory", "access", "all"],
    queryFn: () => tradeDirectoryApi.access(),
  });
  const plan = access.data ? new TradeAccessPlan(ndids, access.data.items) : null;

  const give = useMutation({
    mutationFn: async (segments: Segment[] | null) => {
      const toGive = plan?.toGive ?? [];
      const failed = await TradeAccessPlan.giveAll(toGive, (ndid) =>
        tradeDirectoryApi.decide(ndid, "approved", segments, "Given from the Clients list (bulk)"),
      );
      return { given: toGive.length - failed.length, failed };
    },
    onSuccess: ({ given, failed }) => {
      void queryClient.invalidateQueries({ queryKey: ["trade-directory", "access"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      const skipped = plan?.already.length ?? 0;
      const tail = skipped ? `; ${plural(skipped)} already had it` : "";
      if (failed.length === 0) {
        toast.success(`${plural(given)} can use the Trade Directory now${tail}`);
        onDone();
        onClose();
        return;
      }
      toast.error(`${plural(given)} given access, ${failed.length} not done${tail}`, {
        description: failed
          .map((f) => `${names.get(f.ndid) ?? f.ndid}: ${f.message}`)
          .join("\n"),
        duration: 15_000,
      });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const summary = (
    <div className="rounded-lg border bg-muted/40 p-3 text-sm">
      {access.isLoading && <p className="text-muted-foreground">Checking who already has access…</p>}
      {access.isError && <p className="text-destructive">Couldn&apos;t check who already has access: {access.error.message}</p>}
      {plan && (
        <>
          <p>
            <span className="font-medium">{plural(plan.toGive.length)}</span> will get access
            {plan.already.length > 0 && (
              <>
                ; <span className="font-medium">{plural(plan.already.length)}</span> already have it and stay as they are
              </>
            )}
            .
          </p>
          {plan.turnedOff.length > 0 && (
            <p className="mt-1 text-xs text-muted-foreground">
              Access was turned off before for{" "}
              {plan.turnedOff.map((n) => names.get(n) ?? n).join(", ")}: they get it again.
            </p>
          )}
          {plan.toGive.length > 0 && (
            <ul className="mt-2 max-h-28 overflow-y-auto text-xs text-muted-foreground">
              {plan.toGive.map((n) => (
                <li key={n}>{names.get(n) ?? "Unnamed hotel"}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );

  return (
    <AccessCategoriesDialog
      hotel={plural(plan?.toGive.length ?? ndids.length)}
      initial={null}
      mode="approve"
      busy={give.isPending}
      disabled={!plan || plan.toGive.length === 0}
      summary={summary}
      onSave={(segments) => give.mutate(segments)}
      onClose={onClose}
    />
  );
}
