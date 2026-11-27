/**
 * Reads an Excel (.xlsx / .xls) or .csv file in the browser, so the server never parses big
 * files: the rows are sent to gian-new in small batches. The xlsx package is loaded only when a
 * file is picked.
 */

// header words gian-new understands (see trade-directory ColumnMapper); used to find the header row
const KNOWN = new Set([
  "id", "company", "companyagency", "companyname", "agency", "agencyname", "travelagency", "travelcompany",
  "travelcomapanys", "emcname", "name", "contactperson", "personname", "contactname", "designation",
  "destignation", "mobilephone", "mobile", "mobileno", "phone", "phonenumber", "number", "contactnumber",
  "whatsapp", "otherphones", "email", "emailid", "mailid", "otheremails", "city", "state", "stateregion",
  "segment", "category", "nichetype", "address", "website", "websiteinstagram", "instagram", "leadsourceevent",
  "notes", "remarks",
  // restaurant sheets (Zomato exports, POS outlet lists)
  "outletname", "outlet", "restaurant", "restaurantname", "accountname", "contactnumbers", "phone1", "pincode",
  "locality", "cuisines", "url", 
]);

const key = (h: unknown) => String(h ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

export interface SheetTable {
  name: string;
  headers: string[];
  rows: unknown[][];
  /** how many header names were recognised */
  recognised: number;
}

export class SheetReader {
  private constructor(
    private readonly sheets: Map<string, unknown[][]>,
  ) {}

  static async open(file: File): Promise<SheetReader> {
    const XLSX = await import("xlsx");
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer, { type: "array", cellDates: false, dense: true });
    const sheets = new Map<string, unknown[][]>();
    for (const name of wb.SheetNames) {
      // raw values: Excel shows long numbers (phones) as 9.18081E+11 in formatted text, which loses digits
      // (918080806267 became 91808111). Numbers are turned into plain digits when sent.
      const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name]!, { header: 1, defval: "", raw: true, blankrows: false });
      sheets.set(name, rows);
    }
    return new SheetReader(sheets);
  }

  /** sheet names with their row counts, most likely contact sheet first */
  get names(): { name: string; rows: number; recognised: number }[] {
    return [...this.sheets.keys()]
      .map((name) => {
        const t = this.table(name);
        return { name, rows: t.rows.length, recognised: t.recognised };
      })
      .sort((a, b) => b.recognised - a.recognised || b.rows - a.rows);
  }

  /** the sheet's rows under its header row (the first of the top 15 rows with 2+ known column names) */
  table(name: string): SheetTable {
    const all = this.sheets.get(name) ?? [];
    let at = 0;
    let best = 0;
    for (let i = 0; i < Math.min(all.length, 15); i++) {
      const hits = (all[i] ?? []).filter((c) => KNOWN.has(key(c))).length;
      if (hits > best) {
        best = hits;
        at = i;
      }
      if (hits >= 3) break;
    }
    const headers = (all[at] ?? []).map((h) => String(h ?? "").trim());
    const rows = all.slice(at + 1).filter((r) => r.some((c) => String(c ?? "").trim()));
    return { name, headers, rows, recognised: best };
  }
}

/** waits between tries of one batch when the server can't be reached (then it gives up) */
const RETRY_WAITS_MS = [2_000, 5_000, 10_000, 20_000, 30_000];

/** worth trying again: no answer at all, "too many", or the server / its proxy failing (5xx) */
export function isRetryable(err: unknown): boolean {
  const status = (err as { status?: number })?.status;
  return status === 0 || status === 429 || (typeof status === "number" && status >= 500);
}

/**
 * Sends a file import's rows in batches of `size`, one after the other (the server keeps one
 * import per list running, so batches must not overlap). Stops when `signal` aborts.
 *   from     the first row to send (a resumed import continues where it stopped)
 *   onWait   a batch failed and will be tried again in `ms` (network blip, server restart)
 * A batch is tried up to 6 times; sending one twice is harmless (the server merges duplicates).
 */
export async function uploadInBatches<T>(
  rows: unknown[][],
  size: number,
  send: (batch: unknown[][], last: boolean) => Promise<T>,
  onProgress: (sent: number, result: T) => void,
  signal?: AbortSignal,
  options: { from?: number; onWait?: (ms: number, attempt: number) => void } = {},
): Promise<T | null> {
  let result: T | null = null;
  if (!rows.length) return send([], true);
  for (let i = options.from ?? 0; i < rows.length; i += size) {
    if (signal?.aborted) return result;
    const batch = rows.slice(i, i + size).map((r) => r.map((c) => (c === "" ? null : typeof c === "number" ? String(c) : c)));
    const last = i + size >= rows.length;
    for (let attempt = 0; ; attempt++) {
      try {
        result = await send(batch, last);
        break;
      } catch (err) {
        if (!isRetryable(err) || attempt >= RETRY_WAITS_MS.length || signal?.aborted) throw err;
        const wait = RETRY_WAITS_MS[attempt]!;
        options.onWait?.(wait, attempt + 1);
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
    onProgress(Math.min(i + size, rows.length), result as T);
  }
  return result;
}
