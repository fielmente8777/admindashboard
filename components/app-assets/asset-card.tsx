"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Link2, Loader2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { appAssetsApi, type AppAsset } from "@/lib/api/app-assets-api";
import { formatDateTime } from "@/lib/format";

import { ACCEPT, ASSETS_KEY, copyText, formatSize } from "./asset-helpers";
import { KindPicker } from "./upload-dialog";

/** a soft checkerboard, so white and see-through icons can be seen */
const CHECKER = {
  backgroundImage:
    "repeating-conic-gradient(rgb(148 163 184 / 0.35) 0% 25%, rgb(241 245 249) 0% 50%)",
  backgroundSize: "16px 16px",
};

export function AssetCard({ asset, maxBytes }: { asset: AppAsset; maxBytes: number }) {
  const queryClient = useQueryClient();
  const picker = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState<"edit" | "delete" | null>(null);

  const replace = useMutation({
    mutationFn: (file: File) => appAssetsApi.replaceFile(asset.key, file),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ASSETS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(`${asset.name}: new file saved`);
    },
    onError: (error) => toast.error(error.message),
  });

  const choose = (file: File | undefined) => {
    if (!file) return;
    if (file.size > maxBytes) toast.error(`The file is larger than ${formatSize(maxBytes)}`);
    else replace.mutate(file);
  };

  return (
    <li className="flex flex-col overflow-hidden rounded-xl border bg-card">
      <div className="relative flex h-36 items-center justify-center p-4" style={CHECKER}>
        {/* eslint-disable-next-line @next/next/no-img-element -- any size, served by our own CDN */}
        <img src={asset.url} alt={asset.name} loading="lazy" className="max-h-full max-w-full object-contain" />
        <Badge variant="secondary" className="absolute top-2 right-2">
          {asset.kind === "icon" ? "Icon" : "Image"}
        </Badge>
      </div>
      <div className="flex flex-1 flex-col gap-2 border-t p-3">
        <div className="min-w-0">
          <p className="truncate font-medium" title={asset.name}>
            {asset.name}
          </p>
          <button
            type="button"
            className="flex max-w-full items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground"
            title="Copy the key"
            onClick={() => void copyText(asset.key, "Key")}
          >
            <span className="truncate">{asset.key}</span>
            <Copy className="size-3 shrink-0" aria-hidden />
          </button>
        </div>
        <p className="text-xs text-muted-foreground" title={asset.addedBy ? `Added by ${asset.addedBy}` : undefined}>
          {asset.type.replace("image/", "").replace("svg+xml", "svg").toUpperCase()} · {formatSize(asset.size)} ·{" "}
          {formatDateTime(asset.updatedAt)}
        </p>
        <div className="mt-auto flex items-center gap-1">
          <Button size="sm" variant="outline" className="flex-1" onClick={() => void copyText(asset.url, "Link")}>
            <Link2 aria-hidden />
            Copy link
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            title="Replace the file"
            aria-label={`Replace the file of ${asset.name}`}
            disabled={replace.isPending}
            onClick={() => picker.current?.click()}
          >
            {replace.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <RefreshCw aria-hidden />}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            title="Rename"
            aria-label={`Rename ${asset.name}`}
            onClick={() => setOpen("edit")}
          >
            <Pencil aria-hidden />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            title="Delete"
            aria-label={`Delete ${asset.name}`}
            onClick={() => setOpen("delete")}
          >
            <Trash2 className="text-destructive" aria-hidden />
          </Button>
        </div>
      </div>
      <input
        ref={picker}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {open === "edit" && <EditDialog asset={asset} onClose={() => setOpen(null)} />}
      {open === "delete" && <DeleteDialog asset={asset} onClose={() => setOpen(null)} />}
    </li>
  );
}

function EditDialog({ asset, onClose }: { asset: AppAsset; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(asset.name);
  const [kind, setKind] = useState(asset.kind);
  const valid = name.trim().length >= 2 && /[a-z0-9]/i.test(name);
  const unchanged = name.trim() === asset.name && kind === asset.kind;

  const save = useMutation({
    mutationFn: () => appAssetsApi.update(asset.key, { name: name.trim(), kind }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ASSETS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success("Saved");
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {asset.name}</DialogTitle>
          <DialogDescription>
            The key stays <span className="font-mono">{asset.key}</span>, so the app keeps finding it.
          </DialogDescription>
        </DialogHeader>
        <form
          id="asset-form"
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && !unchanged) save.mutate();
          }}
        >
          <Field>
            <FieldLabel htmlFor="asset-name">Name</FieldLabel>
            <Input id="asset-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <FieldDescription>Only for finding it here.</FieldDescription>
          </Field>
          <KindPicker value={kind} disabled={save.isPending} onChange={setKind} />
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="asset-form" disabled={!valid || unchanged || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ asset, onClose }: { asset: AppAsset; onClose: () => void }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => appAssetsApi.remove(asset.key),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ASSETS_KEY });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(`${asset.name} deleted`);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !remove.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {asset.name}?</DialogTitle>
          <DialogDescription>
            The app no longer gets <span className="font-mono">{asset.key}</span>. If a screen uses it, that picture
            goes missing. To change the picture, replace its file instead.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={remove.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
