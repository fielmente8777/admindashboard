import { tradeDirectoryApi, type AdminPool, type Partner, type Selection } from "@/lib/api/trade-directory-api";

export type ExportFormat = "xlsx" | "csv" | "pdf";

/** the most rows one export reads (the server refuses bigger selections too) */
export const EXPORT_MAX = 60_000;
/** a PDF table past this is unreadable and slow to build: export Excel / CSV instead */
export const PDF_MAX = 5_000;

const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";

const STATUS: Record<string, string> = { active: "Active", review: "To review", hidden: "Hidden" };

/**
 * Exports Trade Directory contacts (the ticked ones, or everything matching the filter) as an
 * Excel, CSV or PDF file, built in the browser. Rows are read 1,000 at a time from
 * POST /admin/trade-directory/partners/export, which logs who exported how many.
 */
export class TradeExporter {
  constructor(
    private readonly segmentLabel: (key: string) => string,
    private readonly onProgress: (read: number, total: number | null) => void = () => {},
  ) {}

  async run(format: ExportFormat, selection: Selection, pool: AdminPool, ndid?: string): Promise<number> {
    const rows = await this.read(selection, pool, ndid, format === "pdf" ? PDF_MAX : EXPORT_MAX);
    if (!rows.length) return 0;
    const name = `trade-directory-${new Date().toISOString().slice(0, 10)}`;
    if (format === "pdf") await this.pdf(rows, `${name}.pdf`);
    else await this.sheet(rows, format, `${name}.${format}`);
    return rows.length;
  }

  private async read(selection: Selection, pool: AdminPool, ndid: string | undefined, max: number): Promise<Partner[]> {
    const rows: Partner[] = [];
    let after: string | undefined;
    let total: number | null = null;
    do {
      const page = await tradeDirectoryApi.exportPage(selection, pool, ndid, after);
      if (page.total !== null) total = page.total;
      rows.push(...page.items);
      this.onProgress(rows.length, total);
      after = page.nextCursor ?? undefined;
    } while (after && rows.length < max);
    return rows.slice(0, max);
  }

  /** one row per contact, the columns staff read */
  private table(rows: Partner[]): Record<string, string>[] {
    return rows.map((p) => ({
      "Ref": p.ref ?? "",
      "Agency / company": p.company ?? "",
      "Contact person": p.person ?? "",
      "Designation": p.designation ?? "",
      "Category": this.segmentLabel(p.segment),
      "City": p.city ?? "",
      "State": p.state ?? "",
      "Phones": p.phones.join(", "),
      "Emails": p.emails.join(", "),
      "WhatsApp": p.reach.whatsapp ? "Yes" : "No",
      "Website": p.website ?? "",
      "Instagram": p.instagram ?? "",
      "Address": p.address ?? "",
      "Type / niche": p.niche ?? "",
      "Notes": p.notes ?? "",
      "Status": STATUS[p.status] ?? p.status,
      "Review reasons": p.reviewReasons.join(", ").replaceAll("_", " "),
      "List": p.scope === "shared" ? "Eazotel directory" : `Client ${p.ownerNdid ?? ""}`,
      "Added by": p.createdBy.kind === "admin" ? `Staff ${p.createdBy.name ?? p.createdBy.email}` : `Client ${p.createdBy.ndid ?? ""} (${p.createdBy.email})`,
      "Last edited by": p.updatedBy ? TradeExporter.who(p.updatedBy) : "",
      "Last edited": when(p.updatedBy?.at),
      "Hidden / deleted by clients": (p.hiddenBy ?? []).map((h) => `${h.hotelName ?? h.ndid} (${h.action})`).join("; "),
      "Opted out": [p.optOut.email && "email", p.optOut.whatsapp && "WhatsApp"].filter(Boolean).join(", "),
      "Times contacted": String(p.contactCount ?? 0),
      "Created": when(p.createdAt),
    }));
  }

  static who(m: { kind: string; name: string | null; email: string; hotelName: string | null; ndid: string | null }): string {
    if (m.kind === "admin") return `Staff ${m.name ?? m.email}`;
    return [m.hotelName ?? `Client ${m.ndid ?? ""}`, m.name ?? m.email].filter(Boolean).join(" · ");
  }

  private async sheet(rows: Partner[], format: "xlsx" | "csv", fileName: string) {
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.json_to_sheet(this.table(rows));
    if (format === "csv") {
      // the BOM makes Excel read ₹, é and Hindi names correctly
      this.download(new Blob(["﻿", XLSX.utils.sheet_to_csv(sheet)], { type: "text/csv;charset=utf-8" }), fileName);
      return;
    }
    sheet["!cols"] = Object.keys(this.table(rows.slice(0, 1))[0] ?? {}).map((h) => ({ wch: Math.min(Math.max(h.length + 2, 14), 40) }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "Contacts");
    XLSX.writeFile(book, fileName, { compression: true });
  }

  private async pdf(rows: Partner[], fileName: string) {
    const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
    doc.setFontSize(13);
    doc.text(`Trade Directory · ${rows.length.toLocaleString("en-IN")} contacts · ${when(new Date().toISOString())}`, 36, 32);
    autoTable(doc, {
      startY: 44,
      styles: { fontSize: 7, cellPadding: 3, overflow: "linebreak" },
      headStyles: { fillColor: [15, 23, 42] },
      head: [["Agency / company", "Person", "Category", "City", "State", "Phones", "Emails", "Status", "Added by", "Last edited by"]],
      body: rows.map((p) => [
        p.company ?? "",
        p.person ?? "",
        this.segmentLabel(p.segment),
        p.city ?? "",
        p.state ?? "",
        p.phones.join("\n"),
        p.emails.join("\n"),
        STATUS[p.status] ?? p.status,
        p.createdBy.kind === "admin" ? `Staff ${p.createdBy.name ?? ""}` : `Client ${p.createdBy.ndid ?? ""}`,
        p.updatedBy ? TradeExporter.who(p.updatedBy) : "",
      ]),
    });
    doc.save(fileName);
  }

  private download(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }
}
