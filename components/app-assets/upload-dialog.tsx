"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CircleCheck, Loader2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { Input } from "@/components/ui/input";
import { appAssetsApi, type AppAssetKind } from "@/lib/api/app-assets-api";

import { ASSETS_KEY, formatSize, keyFor, KINDS, nameFromFile } from "./asset-helpers";

interface Row {
  id: number;
  file: File;
  name: string;
  kind: AppAssetKind;
  state: "waiting" | "uploading" | "done";
  error: string | null;
}

/** Name the chosen files, then upload them one after the other. One bad file doesn't stop the rest. */
export function UploadDialog({
  files,
  takenKeys,
  maxBytes,
  onClose,
}: {
  files: File[];
  takenKeys: ReadonlySet<string>;
  maxBytes: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<Row[]>(() =>
    files.map((file, id) => ({
      id,
      file,
      name: nameFromFile(file),
      kind: file.type === "image/svg+xml" || file.size < 20_000 ? "icon" : "image",
      state: "waiting",
      error: null,
    })),
  );
  const [busy, setBusy] = useState(false);

  const set = (id: number, changes: Partial<Row>) =>
    setRows((all) => all.map((r) => (r.id === id ? { ...r, ...changes } : r)));

  const waiting = rows.filter((r) => r.state !== "done");
  const problem = (row: Row): string | null => {
    if (row.state !== "waiting") return null;
    const key = keyFor(row.name);
    if (row.name.trim().length < 2 || !key) return "Type a name in English letters";
    if (row.file.size > maxBytes) return `Larger than ${formatSize(maxBytes)}`;
    if (takenKeys.has(key)) return `"${key}" already exists. Use another name, or replace that asset's file.`;
    if (rows.some((r) => r.id !== row.id && keyFor(r.name) === key)) return "Two files have this name";
    return null;
  };
  const ready = waiting.length > 0 && waiting.every((r) => !problem(r));

  const upload = async () => {
    setBusy(true);
    let failed = 0;
    for (const row of waiting) {
      set(row.id, { state: "uploading", error: null });
      try {
        await appAssetsApi.add(row.file, row.name.trim(), row.kind);
        set(row.id, { state: "done" });
      } catch (error) {
        failed += 1;
        set(row.id, { state: "waiting", error: error instanceof Error ? error.message : "Upload failed" });
      }
    }
    await queryClient.invalidateQueries({ queryKey: ASSETS_KEY });
    void queryClient.invalidateQueries({ queryKey: ["activity"] });
    setBusy(false);
    const added = waiting.length - failed;
    if (added) toast.success(added === 1 ? "1 asset uploaded" : `${added} assets uploaded`);
    if (!failed) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{rows.length === 1 ? "Upload an asset" : `Upload ${rows.length} assets`}</DialogTitle>
          <DialogDescription>
            The app finds each one by its key, made from the name. The key can&apos;t be changed later.
          </DialogDescription>
        </DialogHeader>

        <ul className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
          {rows.map((row) => {
            // a key this upload just added is in takenKeys too, so finished rows show no problem
            const issue = row.error ?? problem(row);
            const locked = busy || row.state === "done";
            return (
              <li key={row.id} className="flex gap-3 rounded-lg border p-3">
                <div className="flex size-16 shrink-0 items-center justify-center rounded-md bg-muted">
                  <FilePreview file={row.file} />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap gap-2">
                    <Input
                      className="min-w-40 flex-1"
                      value={row.name}
                      maxLength={60}
                      disabled={locked}
                      aria-label={`Name of ${row.file.name}`}
                      onChange={(e) => set(row.id, { name: e.target.value, error: null })}
                    />
                    <KindPicker value={row.kind} disabled={locked} onChange={(kind) => set(row.id, { kind })} />
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    Key: <span className="font-mono">{keyFor(row.name) || "-"}</span> · {formatSize(row.file.size)}
                  </p>
                  {issue && (
                    <p role="alert" className="text-xs text-destructive">
                      {issue}
                    </p>
                  )}
                </div>
                <div className="flex size-8 shrink-0 items-center justify-center">
                  {row.state === "uploading" && <Loader2 className="size-4 animate-spin" aria-label="Uploading" />}
                  {row.state === "done" && <CircleCheck className="size-5 text-emerald-600" aria-label="Uploaded" />}
                  {row.state === "waiting" && rows.length > 1 && (
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={`Leave out ${row.file.name}`}
                      onClick={() => setRows((all) => all.filter((r) => r.id !== row.id))}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ready || busy} onClick={() => void upload()}>
            {busy && <Loader2 className="animate-spin" aria-hidden />}
            Upload
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The picture as it is on this computer, before it is uploaded. */
function FilePreview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (image.current) image.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- a file on this computer
  return <img ref={image} alt="" className="max-h-14 max-w-14 object-contain" />;
}

export function KindPicker({
  value,
  disabled,
  onChange,
}: {
  value: AppAssetKind;
  disabled?: boolean;
  onChange: (kind: AppAssetKind) => void;
}) {
  return (
    <div role="group" aria-label="Kind" className="flex gap-1">
      {KINDS.map((kind) => (
        <Button
          key={kind.id}
          type="button"
          size="sm"
          variant={value === kind.id ? "default" : "outline"}
          aria-pressed={value === kind.id}
          disabled={disabled}
          onClick={() => onChange(kind.id)}
        >
          {kind.label}
        </Button>
      ))}
    </div>
  );
}
