import type { AccessArea, ClientProperty, ClientTeamPage, LocationInput } from "@/lib/api/client-team-api";

// no 0/O, 1/l/I: passwords are read out over the phone and typed from screenshots
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

/** A 10-character password from the browser's secure random source. */
export function generatePassword(length = 10): string {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => ALPHABET[n % ALPHABET.length]).join("");
}

export function propertyName(properties: ClientProperty[], hid: string): string {
  return properties.find((p) => p.hid === hid)?.name ?? `Property ${hid}`;
}

/** "Lake View: Leads, WhatsApp · Hill Top: SEO" */
export function accessSummary(locations: LocationInput[], properties: ClientProperty[], areas: AccessArea[]): string {
  if (locations.length === 0) return "No property yet";
  const label = new Map(areas.map((a) => [a.id, a.label]));
  return locations
    .map((l) => `${propertyName(properties, l.hid)}: ${l.areas.map((a) => label.get(a) ?? a).join(", ") || "nothing"}`)
    .join(" · ");
}

export function initials(name: string | null, email: string): string {
  const source = (name ?? email).trim();
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/** nexon stores createdAt as Python's str(datetime) in UTC: "2026-11-30 10:15:30.123456". */
export function parseNexonDate(text: string | null): Date | null {
  if (!text) return null;
  const date = new Date(`${text.replace(" ", "T").slice(0, 23)}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Rows pasted from Excel / Google Sheets (tabs) or a CSV line (commas): name, email, phone,
 * password (optional). A first line that looks like headers is skipped.
 */
export function parsePastedRows(text: string): { name: string; email: string; phone: string; password: string }[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows = lines.map((line) => (line.includes("\t") ? line.split("\t") : line.split(",")).map((c) => c.trim()));
  const looksLikeHeader = (cells: string[]) => cells.some((c) => /^(name|full name|e-?mail|phone|mobile|password)$/i.test(c));
  const body = rows.length && looksLikeHeader(rows[0]!) ? rows.slice(1) : rows;
  return body.map((cells) => {
    // find the email cell wherever it is; the rest keep their order
    const emailAt = cells.findIndex((c) => /@/.test(c));
    const email = emailAt >= 0 ? cells[emailAt]! : (cells[1] ?? "");
    const others = cells.filter((_, i) => i !== emailAt);
    const phoneAt = others.findIndex((c) => /^[+\d][\d\s\-().]{7,}$/.test(c));
    const phone = phoneAt >= 0 ? others[phoneAt]! : "";
    const rest = others.filter((_, i) => i !== phoneAt);
    return { name: rest[0] ?? "", email, phone, password: rest[1] ?? "" };
  });
}

/** Team members whose access can be copied (owners and admins have everything, so they are left out). */
export function accessSources(team: ClientTeamPage, exceptId?: string) {
  return team.members
    .filter((m) => !m.isAdmin && m.id !== exceptId && m.locations.length > 0)
    .map((m) => ({
      id: m.id,
      label: `${m.name ?? m.email} (${m.locations.length} ${m.locations.length === 1 ? "property" : "properties"})`,
      locations: m.locations.map((l) => ({ hid: l.hid, areas: l.areas })),
    }));
}
