import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

/** What a login may see. null = all (also properties and areas added later). */
export interface ViewerAccess {
  hids: string[] | null;
  areas: string[] | null;
}

/** A client's view-only login (gian-new viewers module). There is no mailbox behind it. */
export interface ClientViewer {
  id: string;
  /** its Zucks_users row: the actor id of its lines in the activity log */
  userId: string;
  /** what the person types to sign in, e.g. spectra.northwellness */
  loginId: string;
  name: string;
  enabled: boolean;
  access: ViewerAccess;
  createdAt: string;
  createdBy: { kind: "staff" | "member"; id: string | null; email: string | null; name: string | null };
  lastLoginAt: string | null;
  passwordChangedAt: string;
}

/** Making a login or changing its password: `password` is the one the server made (null when typed). */
export interface ClientViewerWithPassword {
  viewer: ClientViewer;
  password: string | null;
}

export interface ClientViewersPage {
  hotelName: string | null;
  properties: { hid: string; name: string | null }[];
  areas: { id: string; label: string }[];
  viewers: ClientViewer[];
}

/** "All properties" / "Lake View, Hill Top" and "All areas" / "Leads, Calls" */
export function describeAccess(access: ViewerAccess, page: Pick<ClientViewersPage, "properties" | "areas">) {
  const names = new Map(page.properties.map((p) => [p.hid, p.name ?? p.hid]));
  const labels = new Map(page.areas.map((a) => [a.id, a.label]));
  return {
    where: access.hids ? access.hids.map((h) => names.get(h) ?? h).join(", ") : "All properties",
    what: access.areas ? access.areas.map((a) => labels.get(a) ?? a).join(", ") : "All areas",
  };
}

/** /admin/clients/:ndid/viewers: read-only sign-ins for people outside the hotel (an agency, an auditor). */
class ClientViewersApi {
  constructor(private readonly client: ApiClient) {}

  private base(ndid: string) {
    return `/admin/clients/${encodeURIComponent(ndid)}/viewers`;
  }

  page(ndid: string): Promise<ClientViewersPage> {
    return this.client.get(this.base(ndid));
  }

  async suggest(ndid: string, name: string): Promise<string> {
    const { loginId } = await this.client.get<{ loginId: string }>(`${this.base(ndid)}/suggest?${new URLSearchParams({ name })}`);
    return loginId;
  }

  create(ndid: string, input: { name: string; loginId?: string; password?: string; access?: ViewerAccess }): Promise<ClientViewerWithPassword> {
    return this.client.post(this.base(ndid), input);
  }

  /** `password` typed (8+ characters), or left out for one made by the server */
  resetPassword(ndid: string, id: string, password?: string): Promise<ClientViewerWithPassword> {
    return this.client.post(`${this.base(ndid)}/${id}/reset-password`, password ? { password } : {});
  }

  update(ndid: string, id: string, changes: { enabled?: boolean; access?: ViewerAccess }): Promise<ClientViewer> {
    return this.client.patch(`${this.base(ndid)}/${id}`, changes);
  }

  remove(ndid: string, id: string): Promise<ClientViewer> {
    return this.client.delete(`${this.base(ndid)}/${id}`);
  }
}

export const clientViewersApi = new ClientViewersApi(adminClient);
