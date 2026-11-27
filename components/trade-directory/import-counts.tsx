import type { ImportCounts } from "@/lib/api/trade-directory-api";

const ITEMS: { id: keyof ImportCounts; label: string; hint: string; tone?: string }[] = [
  { id: "rows", label: "Rows read", hint: "rows received so far" },
  { id: "inserted", label: "New", hint: "new contacts saved", tone: "text-emerald-700" },
  { id: "merged", label: "Merged", hint: "added a phone, email or missing detail to a saved contact", tone: "text-sky-700" },
  { id: "duplicates", label: "Already saved", hint: "exact copies, nothing new" },
  { id: "review", label: "To review", hint: "same phone/email under another agency, or a broken email", tone: "text-amber-700" },
  { id: "empty", label: "Skipped", hint: "no name and no way to reach anyone" },
  { id: "unsorted", label: "Not sorted yet", hint: "new contacts without a category: set it later in Contacts" },
];

export function ImportCountsView({ counts, compact = false }: { counts: ImportCounts; compact?: boolean }) {
  if (compact)
    return (
      <span className="text-xs text-muted-foreground">
        {counts.inserted.toLocaleString("en-IN")} new · {counts.merged.toLocaleString("en-IN")} merged ·{" "}
        {counts.duplicates.toLocaleString("en-IN")} already saved · {counts.review.toLocaleString("en-IN")} to review
        {counts.unsorted ? ` · ${counts.unsorted.toLocaleString("en-IN")} not sorted` : ""}
      </span>
    );
  return (
    <dl className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-7">
      {ITEMS.map((item) => (
        <div key={item.id} className="rounded-lg border p-2" title={item.hint}>
          <dt className="text-[11px] text-muted-foreground">{item.label}</dt>
          <dd className={`text-lg font-semibold tabular-nums ${item.tone ?? ""}`}>{(counts[item.id] ?? 0).toLocaleString("en-IN")}</dd>
        </div>
      ))}
    </dl>
  );
}
