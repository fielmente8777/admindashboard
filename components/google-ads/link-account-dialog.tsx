"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useState } from "react";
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
import { PropertyPicker, type PropertyChoice as Choice } from "@/components/clients/property-picker";
import {
  formatCustomerId,
  googleAdsApi,
  targetLabel,
  type GoogleAdsAccountRow,
} from "@/lib/api/google-ads-api";


type LinkableAccount = Pick<GoogleAdsAccountRow, "customerId" | "name" | "link">;

/**
 * Choose the client property a Google Ads account belongs to. With several accounts (the
 * table's bulk "Link to client"), every one goes to the same property, one call each; the
 * dialog stays open and lists any that failed.
 */
export function LinkAccountDialog({
  account,
  accounts: many,
  onClose,
  onDone,
}: {
  account?: LinkableAccount;
  accounts?: LinkableAccount[];
  onClose: () => void;
  /** after every account was linked */
  onDone?: () => void;
}) {
  const accounts = many ?? (account ? [account] : []);
  const one = accounts.length === 1 ? accounts[0] : null;
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [failed, setFailed] = useState<{ name: string; why: string }[]>([]);

  const save = useMutation({
    mutationFn: async (c: Choice) => {
      const errors: { name: string; why: string }[] = [];
      let moved = 0;
      for (const a of accounts) {
        try {
          const out = await googleAdsApi.link(a.customerId, c.ndid, c.hid);
          if (out.movedFrom) moved++;
        } catch (error) {
          errors.push({
            name: a.name ?? formatCustomerId(a.customerId),
            why: error instanceof Error ? error.message : "Something went wrong",
          });
        }
      }
      return { errors, moved, done: accounts.length - errors.length };
    },
    onSuccess: ({ errors, moved, done }, c) => {
      void queryClient.invalidateQueries({ queryKey: ["google-ads"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      if (errors.length) {
        setFailed(errors);
        if (done) toast.success(`${done} linked to ${c.label}.`);
        return;
      }
      toast.success(
        `${one ? (one.name ?? "Account") : `${done} accounts`} now ${one ? "belongs" : "belong"} to ${c.label}.${moved ? " The old client no longer sees it." : ""} The first sync is running.`,
      );
      onDone?.();
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const anyLinked = accounts.some((a) => a.link);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {one
              ? `${one.link ? "Move" : "Link"} ${one.name ?? formatCustomerId(one.customerId)}`
              : `Link ${accounts.length} accounts to one client`}
          </DialogTitle>
          <DialogDescription>
            The client sees {one ? "this account's" : "these accounts'"} campaigns and numbers on its Google Ads page.
            One account belongs to one client.
            {anyLinked && " Moving a linked account deletes the current client's copy of its data at once."}
          </DialogDescription>
        </DialogHeader>

        {one?.link && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
            Now: <span className="font-medium">{targetLabel(one.link.target)}</span>
          </p>
        )}
        {!one && (
          <ul className="max-h-28 overflow-y-auto rounded-lg border p-2 text-sm">
            {accounts.map((a) => (
              <li key={a.customerId} className="py-0.5">
                {a.name ?? "Unnamed account"}{" "}
                <span className="font-mono text-[11px] text-muted-foreground">{formatCustomerId(a.customerId)}</span>
                {a.link && <span className="text-xs text-muted-foreground"> · now {targetLabel(a.link.target)}</span>}
              </li>
            ))}
          </ul>
        )}

        <PropertyPicker
          initialSearch={accounts[0]?.name ?? ""}
          choice={choice}
          onChoose={setChoice}
          current={one?.link}
        />

        {failed.length > 0 && (
          <ul className="max-h-32 overflow-y-auto rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-sm">
            {failed.map((f) => (
              <li key={f.name} className="py-0.5">
                <span className="font-medium">{f.name}</span>: {f.why}
              </li>
            ))}
          </ul>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {failed.length ? "Close" : "Cancel"}
          </Button>
          <Button disabled={!choice || save.isPending} onClick={() => choice && save.mutate(choice)}>
            {save.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            {choice ? `Link to ${choice.label}` : "Pick a property"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
