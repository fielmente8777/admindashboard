import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

/** What is left of a deleted client, checked across the whole database. */
export interface DeletionLeftovers {
  deletionId: string;
  ndid: string;
  hotelName: string | null;
  /** records still in the live collections under its ndid (should be none) */
  live: { collections: { collection: string; count: number }[]; total: number };
  /** copies kept in the archive (deleted_client_records) */
  archived: number;
}

/** One collection of a deletion: records removed then, copies still kept now. */
export interface ArchivedCollection {
  collection: string;
  atDeletion: number;
  archived: number;
}

/** A deleted client on the Archive page. */
export interface ArchivedDeletion {
  deletionId: string | null;
  ndid: string;
  hotelName: string | null;
  hotelEmail: string | null;
  by: string | null;
  reason: string | null;
  deletedAt: string | null;
  /** records removed from the live collections */
  total: number;
  /** copies still kept in the archive (deleted_client_records) */
  archived: number;
  archivePurgedAt: string | null;
  archivePurgedBy: string | null;
  properties: { hid: string; name: string | null; city: string | null; state: string | null; country: string | null }[];
  collections: ArchivedCollection[];
}

export type ArchiveFilter = "stored" | "purged" | "all";

export interface ArchiveList {
  items: ArchivedDeletion[];
  /** over every deletion, whatever the filter */
  totals: { deletions: number; stored: number; purged: number; archivedRecords: number };
}

/** gian-new's /api/v1/admin/client-deletions endpoints. Super admins only (clients.delete). */
export class ClientDeletionsApi {
  constructor(private readonly client: ApiClient) {}

  /** Every deletion, newest first; stored = copies still in the archive. */
  list(status: ArchiveFilter): Promise<ArchiveList> {
    return this.client.get<ArchiveList>(`/admin/client-deletions?status=${status}`);
  }

  /** Searches every collection, so it can take a few seconds. */
  leftovers(deletionId: string): Promise<DeletionLeftovers> {
    return this.client.get<DeletionLeftovers>(
      `/admin/client-deletions/${encodeURIComponent(deletionId)}/leftovers`,
    );
  }

  /** Deletes the archived copies for good. `confirmName` = the hotel's name (or the ndid). */
  purgeArchive(deletionId: string, confirmName: string): Promise<{ removed: number }> {
    return this.client.delete<{ removed: number }>(
      `/admin/client-deletions/${encodeURIComponent(deletionId)}/archive`,
      { confirmName },
    );
  }
}

export const clientDeletionsApi = new ClientDeletionsApi(adminClient);
