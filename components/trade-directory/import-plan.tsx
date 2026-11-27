"use client";

import { ChevronDown, Loader2, Sparkles } from "lucide-react";
import { useState } from "react";

import { COLUMN_FIELDS, type Category, type ColumnField, type ImportAnalysis } from "@/lib/api/trade-directory-api";

/** "auto" = each row decides (its category column, the file name, the name); "__new__" = the AI's new kind */
export const AUTO = "auto";
export const NEW = "__new__";

const fieldLabel = (f: string) => COLUMN_FIELDS.find(([k]) => k === f)?.[1] ?? f;

/**
 * Under each sheet in the import dialog: what the import AI (or the header rules) found. The
 * category (an existing one, the AI's new kind, or "each row decides") and what each column
 * holds; staff can change both before importing.
 */
export function ImportPlan({
  headers,
  analysis,
  analyzing,
  categories,
  choice,
  onChoice,
  columns,
  onColumns,
}: {
  headers: string[];
  analysis: ImportAnalysis | null;
  analyzing: boolean;
  categories: Category[];
  choice: string;
  onChoice: (value: string) => void;
  columns: ColumnField[] | null;
  onColumns: (columns: ColumnField[]) => void;
}) {
  const [open, setOpen] = useState(false);
  if (analyzing)
    return (
      <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" aria-hidden /> Working out the category and columns…
      </p>
    );
  if (!analysis || !columns) return null;

  const used = headers.map((h, i) => [h, columns[i] ?? "ignore"] as const).filter(([, f]) => f !== "ignore");
  return (
    <div className="mt-2 min-w-0 space-y-2 rounded-lg bg-muted/50 p-2.5" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 font-medium">
          {analysis.source === "ai" ? <Sparkles className="size-3.5 text-violet-600" aria-hidden /> : null}
          {analysis.source === "ai" ? "AI:" : "Detected:"}
        </span>
        <label className="sr-only" htmlFor={`cat-${headers.join("|")}`}>
          Category
        </label>
        <select
          id={`cat-${headers.join("|")}`}
          value={choice}
          onChange={(e) => onChoice(e.target.value)}
          className="h-7 rounded-md border bg-background px-2 text-xs"
        >
          {analysis.newCategory && <option value={NEW}>New category: {analysis.newCategory.label}</option>}
          {categories.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
          <option value={AUTO}>Each row decides (category column, name)</option>
        </select>
        {analysis.note && <span className="min-w-0 flex-1 text-muted-foreground">{analysis.note}</span>}
      </div>

      <div className="text-xs">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex w-full min-w-0 items-start gap-1.5 text-left text-muted-foreground hover:text-foreground"
        >
          <ChevronDown className={`mt-0.5 size-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
          <span className="shrink-0 whitespace-nowrap">
            {used.length} of {headers.filter(Boolean).length} columns used:
          </span>
          <span className="min-w-0 flex-1 truncate text-foreground" title={used.map(([h, f]) => `${h} → ${fieldLabel(f)}`).join(" · ")}>
            {used.map(([h, f]) => `${h} → ${fieldLabel(f)}`).join(" · ")}
          </span>
          <span className="shrink-0 underline underline-offset-2">{open ? "Hide" : "Change"}</span>
        </button>
        {open && (
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {headers.map((h, i) =>
              h ? (
                <label key={`${h}-${i}`} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate" title={h}>
                    {h}
                  </span>
                  <select
                    value={columns[i] ?? "ignore"}
                    onChange={(e) => {
                      const next = [...columns];
                      next[i] = e.target.value as ColumnField;
                      onColumns(next);
                    }}
                    className="h-7 w-40 rounded-md border bg-background px-1.5 text-xs"
                  >
                    {COLUMN_FIELDS.map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null,
            )}
          </div>
        )}
      </div>
    </div>
  );
}
