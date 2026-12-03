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
  linkLabel,
  metaPagesApi,
  type MetaPage,
} from "@/lib/api/meta-pages-api";


/**
 * Choose the client property that gets a page's new leads. With several pages (the table's
 * bulk "Link to client"), every page goes to the same property, one call each; failures are
 * listed and the dialog stays open.
 */
export function LinkPageDialog({
  page,
  pages: many,
  onClose,
  onDone,
}: {
  page?: MetaPage;
  pages?: MetaPage[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const pages = many ?? (page ? [page] : []);
  const one = pages.length === 1 ? pages[0]! : null;
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [failed, setFailed] = useState<{ name: string; why: string }[]>([]);

  const save = useMutation({
    mutationFn: (c: Choice) => linkPages(pages, c),
    onSuccess: ({ errors, done }, c) => {
      void queryClient.invalidateQueries({ queryKey: ["meta-pages"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      if (errors.length) {
        setFailed(errors);
        if (done) toast.success(`${done} page${done === 1 ? "" : "s"} now send leads to ${c.label}`);
        return;
      }
      toast.success(`${one ? (one.name ?? "Page") : `${done} pages`}: new leads now go to ${c.label}`);
      onDone?.();
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const copies = one?.connections.length ?? 0;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {one ? `${one.link ? "Change" : "Link"} ${one.name ?? one.pageId}` : `Link ${pages.length} pages to one client`}
          </DialogTitle>
          <DialogDescription>
            New Facebook leads from {one ? "this page" : "these pages"} will go to the property you pick. Leads
            already saved stay where they are.
            {copies > 1 && ` The page is in ${copies} Meta sign-ins; all of them are updated.`}
          </DialogDescription>
        </DialogHeader>

        {one?.link && (
          <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm">
            Now: <span className="font-medium">{linkLabel(one.link)}</span>
          </p>
        )}
        {!one && (
          <ul className="max-h-28 overflow-y-auto rounded-lg border p-2 text-sm">
            {pages.map((p) => (
              <li key={p.pageId} className="py-0.5">
                {p.name ?? p.pageId}
                {p.link && <span className="text-xs text-muted-foreground"> · now {linkLabel(p.link)}</span>}
              </li>
            ))}
          </ul>
        )}

        <PropertyPicker
          initialSearch={pages[0]?.name ?? ""}
          choice={choice}
          onChoose={setChoice}
          current={one?.link}
        />

        <FailedList failed={failed} />

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {failed.length ? "Close" : "Cancel"}
          </Button>
          <Button disabled={!choice || save.isPending} onClick={() => choice && save.mutate(choice)}>
            {save.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden />}
            {choice ? `Send leads to ${choice.label}` : "Pick a property"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Links each page to the property, one call each; returns what failed. */
export async function linkPages(
  pages: MetaPage[],
  target: { ndid: string; hid: string },
): Promise<{ done: number; errors: { name: string; why: string }[] }> {
  const errors: { name: string; why: string }[] = [];
  for (const p of pages) {
    try {
      await metaPagesApi.link(p.pageId, target.ndid, target.hid);
    } catch (error) {
      errors.push({ name: p.name ?? p.pageId, why: error instanceof Error ? error.message : "Something went wrong" });
    }
  }
  return { done: pages.length - errors.length, errors };
}

export function FailedList({ failed }: { failed: { name: string; why: string }[] }) {
  if (failed.length === 0) return null;
  return (
    <ul className="max-h-32 overflow-y-auto rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-sm">
      {failed.map((f) => (
        <li key={f.name} className="py-0.5">
          <span className="font-medium">{f.name}</span>: {f.why}
        </li>
      ))}
    </ul>
  );
}
