import { toast } from "sonner";

import type { AppAssetKind } from "@/lib/api/app-assets-api";

export const ASSETS_KEY = ["app-assets"];
export const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.svg";

export const KINDS: { id: AppAssetKind; label: string }[] = [
  { id: "icon", label: "Icon" },
  { id: "image", label: "Image" },
];

/** "home-banner_2.png" → "home banner 2" */
export function nameFromFile(file: File): string {
  return file.name
    .replace(/\.[^.]+$/, "")
    .replace(/[-_\s]+/g, " ")
    .trim()
    .slice(0, 60);
}

/** The key gian-new makes from a name (AppAssetsService.keyFor), to show it before uploading. */
export function keyFor(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60)
    .replace(/_+$/, "");
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_048_576) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1_048_576).toFixed(1)} MB`;
}

export async function copyText(text: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error("Could not copy. Select the text and copy it yourself.");
  }
}
