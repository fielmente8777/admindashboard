import { adminClient } from "./admin-client";
import type { ApiClient } from "./api-client";

/**
 * A category key ("travel_agent", "restaurant", or one staff / the import AI added). The list,
 * names, colours and icons come from the server (GET /admin/trade-directory/categories).
 */
export type Segment = string;

export interface Category {
  key: Segment;
  label: string;
  keywords: string[];
  nameKeywords: string[];
  color: string;
  icon: string;
  sortOrder: number;
  builtIn: boolean;
}

/** what a column can hold (the import AI and the server use the same names) */
export const COLUMN_FIELDS = [
  ["company", "Business / agency name"],
  ["person", "Contact person / owner"],
  ["designation", "Job title"],
  ["phones", "Phone"],
  ["otherPhones", "Other phones"],
  ["emails", "Email"],
  ["otherEmails", "Other emails"],
  ["city", "City"],
  ["state", "State"],
  ["pincode", "PIN code"],
  ["locality", "Area / locality"],
  ["address", "Address"],
  ["segment", "Category"],
  ["niche", "Type / cuisines"],
  ["grade", "Grade"],
  ["website", "Website"],
  ["instagram", "Instagram"],
  ["leadSource", "Lead source"],
  ["notes", "Notes"],
  ["rating", "Rating"],
  ["reviews", "Reviews"],
  ["ref", "Sheet id"],
  ["ignore", "Don't import"],
] as const;
export type ColumnField = (typeof COLUMN_FIELDS)[number][0];

/** what an imported sheet is, worked out by the import AI (or the header rules) */
export interface ImportAnalysis {
  category: Segment | null;
  newCategory: { label: string; keywords: string[]; nameKeywords: string[]; icon: string } | null;
  columns: ColumnField[];
  source: "ai" | "rules";
  note: string | null;
  /** the server has an AI key */
  ai: boolean;
}

export type PartnerStatus = "active" | "review" | "hidden";
/** shared = Eazotel's directory; clients = every client's own contacts; client = one client's (ndid) */
export type AdminPool = "shared" | "clients" | "client" | "all";

export interface Creator {
  kind: "admin" | "client";
  id: string;
  email: string;
  ndid: string | null;
  name: string | null;
}

/** who changed or hid a contact (a client: its hotel and the person) */
export interface ChangeMark {
  kind: "admin" | "client";
  id: string;
  email: string;
  ndid: string | null;
  name: string | null;
  hotelName: string | null;
  at: string;
}

/** a client hid (Eazotel's directory) or deleted (its own contact) a row: only for that client */
export interface HideMark extends ChangeMark {
  action: "hide" | "delete";
}

export interface PartnerEdit {
  by: ChangeMark;
  changes: Record<string, { from: unknown; to: unknown }>;
}

/** a contact in the same list sharing a phone, email or agency name (the review panel) */
export interface RelatedPartner {
  partner: Partner;
  sharedPhones: string[];
  sharedEmails: string[];
  sameName: boolean;
}

export interface RemovedEmail {
  email: string;
  why: string;
  /** bounce = a hotel's campaign bounced; import / send_check = the address check; directory_check = the background check */
  kind: "bounce" | "import" | "send_check" | "directory_check" | "manual";
  /** the hotel whose campaign or list found it (null: the background check) */
  ndid: string | null;
  at: string;
}

export interface Partner {
  id: string;
  ref: string | null;
  company: string | null;
  person: string | null;
  designation: string | null;
  phones: string[];
  emails: string[];
  city: string | null;
  state: string | null;
  segment: Segment;
  niche: string | null;
  grade: string | null;
  address: string | null;
  website: string | null;
  instagram: string | null;
  leadSource: string | null;
  notes: string | null;
  scope: "shared" | "private";
  ownerNdid: string | null;
  createdBy: Creator;
  status: PartnerStatus;
  reviewReasons: string[];
  reach: { email: boolean; whatsapp: boolean; phone: boolean };
  optOut: { email: boolean; whatsapp: boolean; call: boolean };
  inDirectory: boolean;
  contactCount: number;
  lastContactedAt: string | null;
  /** clients (ndid) that hid / deleted it for themselves */
  hiddenFor: string[];
  hiddenBy: HideMark[];
  /** the last change by hand, and the last 30 changes */
  updatedBy: ChangeMark | null;
  edits: PartnerEdit[];
  /** addresses gian took off because they can't receive email (newest last) */
  removedEmails?: RemovedEmail[];
  createdAt: string;
  updatedAt: string;
}

export type PartnerInput = Partial<
  Pick<
    Partner,
    | "company"
    | "person"
    | "designation"
    | "city"
    | "state"
    | "niche"
    | "grade"
    | "address"
    | "website"
    | "instagram"
    | "leadSource"
    | "notes"
  >
> & { phones: string[]; emails: string[]; segment: Segment };

export interface PartnerFilter {
  segment?: Segment;
  state?: string;
  city?: string;
  reach?: "email" | "whatsapp" | "phone";
  status?: PartnerStatus;
  createdBy?: "admin" | "client";
  /** edited by a client / hidden or deleted by a client */
  clientAction?: "edited" | "hidden";
  search?: string;
}

/** ticked contacts, or everything matching a filter */
export type Selection = { ids: string[]; filter?: undefined } | { ids?: undefined; filter: PartnerFilter };

/** console bulk actions: approve (contacts under review), hide / show to clients, restore what clients hid, delete for good */
export type BulkAction = "approve" | "hide" | "show" | "restore" | "delete";

export interface PartnerPage {
  items: Partner[];
  nextCursor: string | null;
  total: number | null;
}

export interface Facets {
  total: number;
  segments: { segment: Segment; count: number }[];
  states: { state: string; count: number }[];
  cities: { city: string; state: string | null; count: number }[];
  reach: { email: number; whatsapp: number; phone: number };
}

export interface ImportCounts {
  rows: number;
  inserted: number;
  merged: number;
  duplicates: number;
  review: number;
  empty: number;
  inDirectory: number;
  /** new contacts the import couldn't put in a category */
  unsorted?: number;
}

export interface ImportJob {
  id: string;
  pool: { scope: "shared" | "private"; ownerNdid: string | null };
  kind: "file" | "link" | "manual";
  createdBy: Creator;
  fileName: string | null;
  url: string | null;
  status: "running" | "done" | "failed";
  counts: ImportCounts;
  expectedRows: number | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export type AccessStatus = "none" | "pending" | "approved" | "rejected" | "revoked";
export interface AccessRecord {
  ndid: string;
  status: AccessStatus;
  hotelName: string | null;
  requestedBy: string | null;
  requestedAt: string | null;
  note: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  /** the directory categories this client may use; null = every category */
  segments: Segment[] | null;
  /** staff's note when they gave access without a request (requestedBy is null then) */
  staffNote: string | null;
}

export type AccessDecision = "approved" | "rejected" | "revoked";

export interface Campaign {
  id: string;
  ndid: string;
  channel: "email" | "whatsapp" | "call";
  createdBy: Creator;
  subject: string | null;
  template: string | null;
  recipients: number;
  status: "queued" | "running" | "paused" | "done" | "cancelled" | "failed";
  sent: number;
  failed: number;
  skipped: number;
  creditsCharged: number;
  creditsRefunded: number;
  lastError: string | null;
  createdAt: string;
  finishedAt: string | null;
}

/** rows per upload call: small enough for the API's 100 kb body limit */
export const ROWS_PER_UPLOAD = 200;

function qs(params: Record<string, string | number | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** gian-new's /api/v1/admin/trade-directory endpoints. All need trade_directory.manage. */
export class TradeDirectoryApi {
  constructor(private readonly client: ApiClient) {}

  list(pool: AdminPool, ndid: string | undefined, filter: PartnerFilter, after?: string, limit = 50): Promise<PartnerPage> {
    return this.client.get(`/admin/trade-directory/partners${qs({ pool, ndid, ...filter, after, limit })}`);
  }

  facets(pool: AdminPool, ndid?: string): Promise<Facets> {
    return this.client.get(`/admin/trade-directory/facets${qs({ pool, ndid })}`);
  }

  add(input: PartnerInput, pool: "shared" | "client" = "shared", ndid?: string) {
    return this.client.post<{ result: "inserted" | "merged" | "duplicate"; partner: Partner }>(
      `/admin/trade-directory/partners${qs({ pool, ndid })}`,
      input,
    );
  }

  edit(id: string, input: PartnerInput): Promise<Partner> {
    return this.client.patch(`/admin/trade-directory/partners/${id}`, input);
  }

  related(id: string): Promise<{ partner: Partner; related: RelatedPartner[] }> {
    return this.client.get(`/admin/trade-directory/partners/${id}/related`);
  }

  /** folds `id` into `intoId` (gaps filled, phones / emails added) and deletes `id` */
  merge(id: string, intoId: string): Promise<Partner> {
    return this.client.post(`/admin/trade-directory/partners/${id}/merge`, { intoId });
  }

  setStatus(id: string, status: PartnerStatus): Promise<Partner> {
    return this.client.put(`/admin/trade-directory/partners/${id}/status`, { status });
  }

  remove(id: string): Promise<void> {
    return this.client.delete(`/admin/trade-directory/partners/${id}`);
  }

  removeMany(ids: string[], pool: AdminPool, ndid?: string): Promise<{ deleted: number }> {
    return this.client.post(`/admin/trade-directory/partners/bulk-delete${qs({ pool, ndid })}`, { ids });
  }

  /** a bulk action on the ticked contacts or on everything matching (≤ 60,000) */
  bulk(action: BulkAction, selection: Selection, pool: AdminPool, ndid?: string): Promise<{ action: BulkAction; count: number }> {
    return this.client.post(`/admin/trade-directory/partners/bulk${qs({ pool, ndid })}`, { action, ...selection });
  }

  /** one page (≤ 1,000) of contacts in full, for an export; logged on the first page */
  exportPage(selection: Selection, pool: AdminPool, ndid?: string, after?: string): Promise<PartnerPage> {
    return this.client.post(`/admin/trade-directory/partners/export${qs({ pool, ndid })}`, { ...selection, after, limit: 1000 });
  }

  categories(): Promise<Category[]> {
    return this.client.get("/admin/trade-directory/categories");
  }

  createCategory(body: { label: string; keywords?: string[]; nameKeywords?: string[]; color?: string; icon?: string }): Promise<Category> {
    return this.client.post("/admin/trade-directory/categories", body);
  }

  updateCategory(key: string, body: Partial<{ label: string; keywords: string[]; nameKeywords: string[]; color: string; icon: string }>): Promise<Category> {
    return this.client.patch(`/admin/trade-directory/categories/${key}`, body);
  }

  /** the sheet's header and up to 8 rows → its category and what each column holds */
  analyzeImport(body: { fileName: string; sheetName: string; headers: string[]; rows: unknown[][] }): Promise<ImportAnalysis> {
    return this.client.post("/admin/trade-directory/imports/analyze", body);
  }

  startImport(
    body: { kind: "file" | "link"; fileName?: string; url?: string; expectedRows?: number; segment?: Segment; columns?: ColumnField[] },
    pool: "shared" | "client" = "shared",
    ndid?: string,
  ): Promise<ImportJob> {
    return this.client.post(`/admin/trade-directory/imports${qs({ pool, ndid })}`, body);
  }

  sendRows(importId: string, headers: string[], rows: unknown[][], last: boolean): Promise<ImportJob> {
    return this.client.post(`/admin/trade-directory/imports/${importId}/rows`, { headers, rows, last });
  }

  getImport(importId: string): Promise<ImportJob> {
    return this.client.get(`/admin/trade-directory/imports/${importId}`);
  }

  cancelImport(importId: string): Promise<ImportJob> {
    return this.client.post(`/admin/trade-directory/imports/${importId}/cancel`);
  }

  imports(): Promise<ImportJob[]> {
    return this.client.get("/admin/trade-directory/imports");
  }

  access(status?: AccessStatus): Promise<{ items: AccessRecord[]; pending: number }> {
    return this.client.get(`/admin/trade-directory/access${qs({ status })}`);
  }

  /** `segments` only with approved: the categories they may use (null = all; left out = keep as before) */
  decide(ndid: string, status: AccessDecision, segments?: Segment[] | null, note?: string): Promise<AccessRecord> {
    return this.client.put(`/admin/trade-directory/access/${encodeURIComponent(ndid)}`, {
      status,
      ...(segments !== undefined ? { segments } : {}),
      ...(note ? { note } : {}),
    });
  }

  /** one client's access; status "none" when it never asked */
  accessOf(ndid: string): Promise<AccessRecord> {
    return this.client.get(`/admin/trade-directory/access/${encodeURIComponent(ndid)}`);
  }

  /** the same decision for many clients at once (≤500); ones already in that state are skipped */
  decideMany(ndids: string[], status: AccessDecision): Promise<{ changed: number; skipped: number }> {
    return this.client.post("/admin/trade-directory/access/bulk", { ndids, status });
  }

  /** which categories an approved client may use; null = every category */
  setAccessCategories(ndid: string, segments: Segment[] | null): Promise<AccessRecord> {
    return this.client.put(`/admin/trade-directory/access/${encodeURIComponent(ndid)}/categories`, { segments });
  }

  outreach(ndid?: string): Promise<Campaign[]> {
    return this.client.get(`/admin/trade-directory/outreach${qs({ ndid })}`);
  }

  cancelOutreach(id: string): Promise<Campaign> {
    return this.client.post(`/admin/trade-directory/outreach/${id}/cancel`);
  }
}

export const tradeDirectoryApi = new TradeDirectoryApi(adminClient);
