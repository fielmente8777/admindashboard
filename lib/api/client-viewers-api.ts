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
  /** what the person types to sign in: an email (name@company.com) or e.g. spectra.northwellness */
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

/** A row of "Make several". Give a Login ID; the name is made from it when left out. */
export interface NewClientViewer {
  name?: string;
  loginId?: string;
  password?: string;
  access?: ViewerAccess;
}

/** "Make several": rows count from 0, in the order sent. Nothing is made when `rejected`. */
export interface AddClientViewersResult {
  rejected: boolean;
  problems: { row: number; field: "name" | "loginId" | "password" | "access"; message: string }[];
  created: (ClientViewerWithPassword & { row: number })[];
  failed: { row: number; loginId: string | null; code: string; message: string }[];
}

/** gian-new: at most 10 view-only logins per client (and per "Make several"). */
export const MAX_VIEWERS = 10;
export const LOGIN_ID_MAX = 100;
const SHORT_ID = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;
const EMAIL_ID = /^[a-z0-9_%+'-]+(?:\.[a-z0-9_%+'-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

/** Same rule as gian-new: an email (name@company.com) or two words joined by a dot. null = fine. */
export function loginIdProblem(value: string): string | null {
  const text = value.trim();
  if (!text) return "Type a login ID";
  if (text.length < 5 || text.length > LOGIN_ID_MAX) return `5 to ${LOGIN_ID_MAX} characters`;
  if (text.includes("@")) return EMAIL_ID.test(text) ? null : "Not a valid email address";
  return SHORT_ID.test(text) ? null : "Use an email, or two words joined by a dot (spectra.hotel)";
}

/** The name gian-new gives a login made without one: "ashoo.bhatnaggar@x.com" -> "Ashoo Bhatnaggar". */
export function nameForLoginId(loginId: string): string {
  const text = loginId.trim().toLowerCase();
  const head = (text.includes("@") ? text.split("@")[0] : text.split(".")[0]) ?? "";
  const name = head
    .split(/[._+%'-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ")
    .slice(0, 60)
    .trim();
  return name.length >= 2 ? name : text.slice(0, 60);
}

/**
 * Pasted lines, one login each (tab, comma or semicolon between cells): the cell that looks like a
 * Login ID is the ID, of the others the first is the name and the second the password. A line of
 * only emails split by spaces is one row each.
 */
export function parseViewerRows(text: string): { loginId: string; name: string; password: string }[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const words = line.split(/[\s,;]+/).filter(Boolean);
      if (words.length > 1 && words.every((w) => w.includes("@"))) return words.map((w) => [w]);
      return [line.split(/\t|,|;/).map((c) => c.trim()).filter(Boolean)];
    })
    .filter((cells) => !cells.some((c) => /^(name|login ?id|e-?mail|password)$/i.test(c)))
    .map((cells) => {
      const at = cells.findIndex((c) => c.includes("@") || SHORT_ID.test(c));
      const rest = cells.filter((_, i) => i !== at);
      return { loginId: at >= 0 ? cells[at]!.toLowerCase() : "", name: rest[0] ?? "", password: rest[1] ?? "" };
    })
    .filter((row) => row.loginId || row.name);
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

  create(ndid: string, input: NewClientViewer): Promise<ClientViewerWithPassword> {
    return this.client.post(this.base(ndid), input);
  }

  /** "Make several": every row is checked first; when any has a problem nothing is made. */
  addMany(ndid: string, body: { viewers: NewClientViewer[]; access?: ViewerAccess; checkOnly?: boolean }): Promise<AddClientViewersResult> {
    return this.client.post(`${this.base(ndid)}/bulk`, body);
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
