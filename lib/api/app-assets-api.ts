import { env } from "@/lib/env";

import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export type AppAssetKind = "icon" | "image";

export interface AppAsset {
  /** what the app's code asks for; never changes */
  key: string;
  name: string;
  kind: AppAssetKind;
  /** changes when the file is replaced */
  url: string;
  type: string;
  /** bytes */
  size: number;
  addedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppAssetsPage {
  assets: AppAsset[];
  /** largest file accepted, in bytes */
  maxBytes: number;
}

/** gian-new /api/v1/admin/app-assets (permission app_assets.manage). */
export class AppAssetsApi {
  constructor(private readonly client: ApiClient) {}

  /** The open link the mobile app reads the list from. */
  readonly publicUrl = `${env.apiUrl}/api/v1/public/app-assets`;

  list(): Promise<AppAssetsPage> {
    return this.client.get<AppAssetsPage>("/admin/app-assets");
  }

  add(file: File, name: string, kind: AppAssetKind): Promise<AppAsset> {
    const query = new URLSearchParams({ name, kind });
    return this.client.upload<AppAsset>("POST", `/admin/app-assets?${query}`, file);
  }

  replaceFile(key: string, file: File): Promise<AppAsset> {
    return this.client.upload<AppAsset>("PUT", `/admin/app-assets/${encodeURIComponent(key)}/file`, file);
  }

  update(key: string, changes: Partial<Pick<AppAsset, "name" | "kind">>): Promise<AppAsset> {
    return this.client.patch<AppAsset>(`/admin/app-assets/${encodeURIComponent(key)}`, changes);
  }

  remove(key: string): Promise<void> {
    return this.client.delete<void>(`/admin/app-assets/${encodeURIComponent(key)}`);
  }
}

export const appAssetsApi = new AppAssetsApi(adminClient);
