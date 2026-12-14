import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

export interface BusinessCategory {
  /** stored on the client; never changes */
  code: string;
  name: string;
  /** false: hidden from the lists to pick from; clients that have it keep it */
  isActive: boolean;
  sortOrder: number;
  /** seed: a default; staff: added here; client: typed under "Other" in the dashboard */
  addedBy: { kind: "seed" | "staff" | "client"; email: string | null; ndid: string | null };
  createdAt: string | null;
}

export interface AdminBusinessCategory extends BusinessCategory {
  /** clients with this category */
  clients: number;
}

export interface BusinessCategoriesPage {
  categories: AdminBusinessCategory[];
  withoutCategory: number;
}

/** { code } from the list, or { name } for "Other" (added when new) */
export type CategoryChoice = { code: string } | { name: string };

/** gian-new /api/v1/admin/business-categories. Reading: clients.view; changing: clients.edit. */
export class BusinessCategoriesApi {
  constructor(private readonly client: ApiClient) {}

  list(): Promise<BusinessCategoriesPage> {
    return this.client.get<BusinessCategoriesPage>("/admin/business-categories");
  }

  create(name: string, sortOrder?: number): Promise<BusinessCategory> {
    return this.client.post<BusinessCategory>("/admin/business-categories", {
      name,
      ...(sortOrder === undefined ? {} : { sortOrder }),
    });
  }

  update(code: string, changes: Partial<Pick<BusinessCategory, "name" | "isActive" | "sortOrder">>): Promise<BusinessCategory> {
    return this.client.patch<BusinessCategory>(`/admin/business-categories/${encodeURIComponent(code)}`, changes);
  }

  /** null clears it */
  setClient(ndid: string, category: CategoryChoice | null): Promise<{ ndid: string; businessCategory: BusinessCategory | null }> {
    return this.client.put(`/admin/clients/${encodeURIComponent(ndid)}/business-category`, { category });
  }
}

export const businessCategoriesApi = new BusinessCategoriesApi(adminClient);
