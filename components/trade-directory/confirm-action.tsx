"use client";

import { useCallback, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export interface ConfirmOptions {
  title: string;
  /** what will happen, in plain words (who sees it, can it be undone) */
  description: React.ReactNode;
  confirmText: string;
  /** red button: deleting, hiding from every client… */
  destructive?: boolean;
  /** the word to type before the button works (risky bulk actions: "DELETE") */
  typeToConfirm?: string;
}

/**
 * "Are you sure?" before an action: `if (!(await confirm({ … }))) return;`. Render `dialog` once
 * in the component. Cancel, Escape or clicking outside answer no.
 */
export function useConfirmAction() {
  const [open, setOpen] = useState<ConfirmOptions | null>(null);
  const [typed, setTyped] = useState("");
  const answer = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    answer.current?.(false);
    setTyped("");
    setOpen(options);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
    });
  }, []);

  const close = (ok: boolean) => {
    answer.current?.(ok);
    answer.current = null;
    setOpen(null);
  };

  const blocked = Boolean(open?.typeToConfirm) && typed.trim().toUpperCase() !== open?.typeToConfirm?.toUpperCase();

  const dialog = (
    <Dialog open={Boolean(open)} onOpenChange={(o) => !o && close(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{open?.title}</DialogTitle>
          <DialogDescription>{open?.description}</DialogDescription>
        </DialogHeader>
        {open?.typeToConfirm && (
          <label className="space-y-1.5 text-sm">
            <span>
              Type <b>{open.typeToConfirm}</b> to confirm
            </span>
            <Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} aria-label={`Type ${open.typeToConfirm} to confirm`} />
          </label>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button variant={open?.destructive ? "destructive" : "default"} disabled={blocked} onClick={() => close(true)}>
            {open?.confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { confirm, dialog };
}
