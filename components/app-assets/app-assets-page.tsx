"use client";

import { useQuery } from "@tanstack/react-query";
import { Copy, ExternalLink, ImageUp, Upload } from "lucide-react";
import { useMemo, useRef, useState, type DragEvent } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, NoAccess, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { appAssetsApi, type AppAssetKind } from "@/lib/api/app-assets-api";
import { cn } from "@/lib/utils";

import { AssetCard } from "./asset-card";
import { ACCEPT, ASSETS_KEY, copyText, formatSize } from "./asset-helpers";
import { UploadDialog } from "./upload-dialog";

const MAX_FILES = 50;
const TABS: { id: AppAssetKind | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "icon", label: "Icons" },
  { id: "image", label: "Images" },
];

/**
 * The mobile app's pictures and icons. Staff upload them here; the app reads the list (key and
 * link) from one open API, so a picture changes without a new app release.
 */
export function AppAssetsPage() {
  const can = useCan("app_assets.manage");
  return can ? <Assets /> : <NoAccess />;
}

function Assets() {
  const picker = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("all");
  const [search, setSearch] = useState("");
  const page = useQuery({ queryKey: ASSETS_KEY, queryFn: () => appAssetsApi.list() });

  const assets = useMemo(() => page.data?.assets ?? [], [page.data]);
  const takenKeys = useMemo(() => new Set(assets.map((a) => a.key)), [assets]);
  const wanted = search.trim().toLowerCase();
  const shown = assets.filter(
    (a) => (tab === "all" || a.kind === tab) && (!wanted || `${a.name} ${a.key}`.toLowerCase().includes(wanted)),
  );

  const choose = (list: FileList | null) => {
    const all = [...(list ?? [])];
    const pictures = all.filter((f) => f.type.startsWith("image/"));
    if (pictures.length < all.length) toast.error("Only PNG, JPEG, WebP, GIF or SVG files can be uploaded");
    if (pictures.length > MAX_FILES) toast.error(`Up to ${MAX_FILES} files at a time. The first ${MAX_FILES} were taken.`);
    if (pictures.length) setFiles(pictures.slice(0, MAX_FILES));
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (page.data) choose(e.dataTransfer.files);
  };

  return (
    <>
      <PageHeader
        title="App assets"
        description="Images and icons of the Eazotel mobile app. A change here reaches the app without a new release."
        action={
          <Button disabled={!page.data} onClick={() => picker.current?.click()}>
            <Upload aria-hidden />
            Upload
          </Button>
        }
      />
      <input
        ref={picker}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => {
          choose(e.target.files);
          e.target.value = "";
        }}
      />

      <ApiLink />

      {page.isPending && <TableLoading />}
      {page.error && <LoadFailed error={page.error} onRetry={() => void page.refetch()} />}
      {page.data && (
        <>
          <button
            type="button"
            onClick={() => picker.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "mb-6 flex w-full flex-col items-center gap-1 rounded-xl border-2 border-dashed p-6 text-center transition-colors hover:bg-muted/50",
              dragging && "border-primary bg-muted",
            )}
          >
            <ImageUp className="size-6 text-muted-foreground" aria-hidden />
            <span className="font-medium">Drop files here, or click to choose</span>
            <span className="text-sm text-muted-foreground">
              PNG, JPEG, WebP, GIF or SVG, up to {formatSize(page.data.maxBytes)} each
            </span>
          </button>

          {assets.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Show" className="flex gap-1">
                {TABS.map(({ id, label }) => (
                  <Button
                    key={id}
                    size="sm"
                    variant={tab === id ? "default" : "outline"}
                    aria-pressed={tab === id}
                    onClick={() => setTab(id)}
                  >
                    {label} ({id === "all" ? assets.length : assets.filter((a) => a.kind === id).length})
                  </Button>
                ))}
              </div>
              <Input
                type="search"
                className="w-full sm:ml-auto sm:w-64"
                placeholder="Search name or key"
                aria-label="Search assets"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          )}

          {shown.length > 0 ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
              {shown.map((asset) => (
                <AssetCard key={asset.key} asset={asset} maxBytes={page.data.maxBytes} />
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              {assets.length ? "Nothing matches." : "No assets yet. Upload the first one."}
            </p>
          )}

          {files && (
            <UploadDialog
              files={files}
              takenKeys={takenKeys}
              maxBytes={page.data.maxBytes}
              onClose={() => setFiles(null)}
            />
          )}
        </>
      )}
    </>
  );
}

/** The link the app's developers need. */
function ApiLink() {
  const url = appAssetsApi.publicUrl;
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 p-3 text-sm">
      <span className="font-medium">API for the app</span>
      <code className="min-w-0 flex-1 truncate font-mono text-xs" title={url}>
        GET {url}
      </code>
      <Button size="sm" variant="outline" onClick={() => void copyText(url, "API link")}>
        <Copy aria-hidden />
        Copy
      </Button>
      <Button size="sm" variant="outline" render={<a href={url} target="_blank" rel="noreferrer" />}>
        <ExternalLink aria-hidden />
        See the JSON
      </Button>
    </div>
  );
}
