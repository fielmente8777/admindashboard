"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, CircleDashed, FileSpreadsheet, Link2, Loader2, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ROWS_PER_UPLOAD,
  tradeDirectoryApi,
  type ColumnField,
  type ImportAnalysis,
  type ImportCounts,
  type ImportJob,
} from "@/lib/api/trade-directory-api";
import { SheetReader, uploadInBatches, type SheetTable } from "@/lib/sheet-reader";

import { ImportCountsView } from "./import-counts";
import { AUTO, ImportPlan, NEW } from "./import-plan";
import { useCategories } from "./use-categories";

type Mode = "file" | "link";
type RunStatus = "waiting" | "running" | "done" | "stopped" | "failed";

/** One sheet of one picked file: imported as its own import, so its tab name can give the category. */
interface SheetItem {
  key: string;
  fileName: string;
  table: SheetTable;
  checked: boolean;
  status: RunStatus;
  sent: number;
  counts: ImportCounts | null;
  error: string | null;
  /** what the import AI (or the header rules) found; null until asked */
  analysis: ImportAnalysis | null;
  analyzing: boolean;
  /** the server import this sheet last ran in (freed before a resume) */
  jobId: string | null;
  /** counts of earlier runs of this sheet (a resume adds its own) */
  before: ImportCounts | null;
  /** set while a batch waits to be tried again ("trying again in 5 s") */
  waiting: string | null;
  /** another tab of the same file with the same columns and rows: a copy, not ticked */
  copyOf: string | null;
  /** the category to use: a key, NEW (the AI's new kind) or AUTO (each row decides) */
  choice: string;
  /** what each column holds (null: the server reads the header names) */
  columns: ColumnField[] | null;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 20;

/** A sheet worth importing: has rows and a header row we understand (not "Summary", "How to Use"). */
const looksLikeContacts = (t: SheetTable) => t.rows.length > 0 && t.recognised >= 2;

function addCounts(a: ImportCounts, b: ImportCounts | null): ImportCounts {
  if (!b) return a;
  const out = { ...a };
  for (const k of Object.keys(b) as (keyof ImportCounts)[]) out[k] = (out[k] ?? 0) + (b[k] ?? 0);
  return out;
}
const ZERO: ImportCounts = { rows: 0, inserted: 0, merged: 0, duplicates: 0, review: 0, empty: 0, inDirectory: 0, unsorted: 0 };

/**
 * Import into the shared list (or a client's list): several Excel / CSV files at once (read in the
 * browser, every useful sheet ticked, imported one after the other, 200 rows per call), or a
 * Google Sheets / CSV link read by the server. Shows live counts.
 */
export function ImportDialog({
  open,
  onOpenChange,
  target,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: { pool: "shared" | "client"; ndid?: string; label: string };
}) {
  const queryClient = useQueryClient();
  const { categories } = useCategories();
  const [mode, setMode] = useState<Mode>("file");
  const [items, setItems] = useState<SheetItem[]>([]);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [started, setStarted] = useState(false);
  const [url, setUrl] = useState("");
  const [job, setJob] = useState<ImportJob | null>(null);
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);

  // a link import runs on the server: poll its counts
  useEffect(() => {
    if (!job || job.kind !== "link" || job.status !== "running") return;
    const timer = setInterval(async () => {
      try {
        const next = await tradeDirectoryApi.getImport(job.id);
        setJob(next);
        if (next.status !== "running") queryClient.invalidateQueries({ queryKey: ["trade-directory"] });
      } catch {
        /* keep polling */
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [job, queryClient]);

  function reset() {
    abort.current?.abort();
    setItems([]);
    setStarted(false);
    setImporting(false);
    setUrl("");
    setJob(null);
    setBusy(false);
  }

  const patch = (key: string, change: Partial<SheetItem>) =>
    setItems((list) => list.map((i) => (i.key === key ? { ...i, ...change } : i)));

  async function pickFiles(list: FileList | null) {
    const files = [...(list ?? [])].slice(0, MAX_FILES);
    if (!files.length) return;
    setReading(true);
    const added: SheetItem[] = [];
    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`${file.name} is bigger than 25 MB. Split it and import the parts.`);
        continue;
      }
      try {
        const reader = await SheetReader.open(file);
        const seen: SheetTable[] = [];
        for (const { name } of reader.names) {
          const table = reader.table(name);
          if (!table.rows.length) continue;
          // "Sheet1" next to "Query result": same columns, same number of rows = a copy (often a worse one)
          const copy = seen.find((t) => t.rows.length === table.rows.length && t.headers.join("|") === table.headers.join("|"));
          seen.push(table);
          added.push({
            key: `${file.name}|${file.lastModified}|${name}`,
            fileName: file.name,
            table,
            checked: looksLikeContacts(table) && !copy,
            copyOf: copy?.name ?? null,
            jobId: null,
            before: null,
            waiting: null,
            status: "waiting",
            sent: 0,
            counts: null,
            error: null,
            analysis: null,
            analyzing: looksLikeContacts(table) && !copy,
            choice: AUTO,
            columns: null,
          });
        }
      } catch {
        toast.error(`Could not read ${file.name}. Use .xlsx, .xls or .csv.`);
      }
    }
    setItems((current) => {
      const known = new Set(current.map((i) => i.key));
      return [...current, ...added.filter((i) => !known.has(i.key))];
    });
    setReading(false);
    void analyzeAll(added.filter((i) => i.analyzing));
  }

  /**
   * Asks the server what each sheet is (category, columns): the import AI on the header and 8
   * rows, phones and emails masked there. One sheet at a time, so a big file doesn't flood it.
   */
  async function analyzeAll(list: SheetItem[]) {
    for (const item of list) {
      try {
        const analysis = await tradeDirectoryApi.analyzeImport({
          fileName: item.fileName,
          sheetName: item.table.name,
          headers: item.table.headers,
          rows: item.table.rows.slice(0, 8).map((r) => r.map((c) => (typeof c === "number" ? String(c) : c === "" ? null : c))),
        });
        patch(item.key, {
          analysis,
          analyzing: false,
          choice: analysis.newCategory ? NEW : analysis.category && analysis.category !== "unsorted" ? analysis.category : AUTO,
          columns: analysis.columns,
        });
      } catch {
        // no analysis: the server reads the header names, as before
        patch(item.key, { analyzing: false });
      }
    }
  }

  /** The category key for a sheet; makes the AI's new category first (once per name). */
  async function categoryFor(item: SheetItem, made: Map<string, string>): Promise<string | undefined> {
    if (item.choice === AUTO) return undefined;
    if (item.choice !== NEW) return item.choice;
    const suggestion = item.analysis?.newCategory;
    if (!suggestion) return undefined;
    const known = made.get(suggestion.label.toLowerCase());
    if (known) return known;
    const created = await tradeDirectoryApi.createCategory(suggestion);
    made.set(suggestion.label.toLowerCase(), created.key);
    queryClient.invalidateQueries({ queryKey: ["trade-directory", "categories"] });
    return created.key;
  }

  /** Imports the ticked sheets one after the other (the server runs one import per list at a time). */
  /** Imports the ticked sheets one after the other (the server runs one import per list at a time). */
  async function startFiles() {
    await runSheets(items.filter((i) => i.checked));
  }

  /**
   * Carries on with the sheets that stopped or failed (server restart, lost connection), from the
   * row each stopped at; rows already sent are not sent again.
   */
  async function resumeFiles() {
    await runSheets(items.filter((i) => i.checked && i.status !== "done"));
  }

  async function runSheets(queue: SheetItem[]) {
    if (!queue.length) return;
    setStarted(true);
    setImporting(true);
    abort.current = new AbortController();
    const signal = abort.current.signal;
    let total = ZERO;
    const made = new Map<string, string>();
    for (const item of queue) {
      if (signal.aborted) break;
      const from = item.sent >= item.table.rows.length ? 0 : item.sent;
      const before = from > 0 ? addCounts(item.before ?? ZERO, item.counts) : null;
      patch(item.key, { status: "running", error: null, waiting: null, before });
      // a resume: the earlier server import may still hold this list's lock; free it first
      if (item.jobId) await tradeDirectoryApi.cancelImport(item.jobId).catch(() => undefined);
      let jobId: string | null = null;
      try {
        const segment = await categoryFor(item, made);
        const begin = () =>
          tradeDirectoryApi.startImport(
            {
              kind: "file",
              fileName: `${item.fileName} › ${item.table.name}`,
              expectedRows: item.table.rows.length - from,
              ...(segment ? { segment } : {}),
              ...(item.columns ? { columns: item.columns } : {}),
            },
            target.pool,
            target.ndid,
          );
        let job: ImportJob;
        try {
          job = await begin();
        } catch (err) {
          // the earlier run of this import (lost connection) still holds the list: the server lets
          // your own stuck import go after a minute without progress, so wait that out once
          if ((err as { code?: string }).code !== "IMPORT_BUSY" || signal.aborted) throw err;
          patch(item.key, { waiting: "The earlier run of this import is still letting go of the list. Trying again in a minute…" });
          await new Promise((resolve) => setTimeout(resolve, 65_000));
          if (signal.aborted) throw err;
          job = await begin();
        }
        jobId = job.id;
        patch(item.key, { jobId: job.id });
        const last = await uploadInBatches(
          item.table.rows,
          ROWS_PER_UPLOAD,
          (batch, isLast) => tradeDirectoryApi.sendRows(job.id, item.table.headers, batch, isLast),
          (n, result) => patch(item.key, { sent: n, counts: result.counts, waiting: null }),
          signal,
          {
            from,
            onWait: (ms, attempt) =>
              patch(item.key, { waiting: `Server not answering, trying again in ${Math.round(ms / 1000)} s (${attempt} of 5)…` }),
          },
        );
        if (signal.aborted) {
          await tradeDirectoryApi.cancelImport(job.id).catch(() => undefined);
          patch(item.key, { status: "stopped", waiting: null });
        } else {
          patch(item.key, { status: "done", counts: last?.counts ?? null, waiting: null });
          total = addCounts(total, addCounts(before ?? ZERO, last?.counts ?? null));
        }
      } catch (err) {
        if (jobId) await tradeDirectoryApi.cancelImport(jobId).catch(() => undefined);
        patch(item.key, { status: "failed", error: (err as Error).message, waiting: null });
      }
      queryClient.invalidateQueries({ queryKey: ["trade-directory"] });
    }
    setImporting(false);
    if (signal.aborted) toast("Import stopped. What was sent so far is saved; Resume carries on from there.");
    else toast.success(`Imported: ${total.inserted.toLocaleString("en-IN")} new, ${total.merged.toLocaleString("en-IN")} merged`);
  }

  async function startLink() {
    setBusy(true);
    try {
      setJob(await tradeDirectoryApi.startImport({ kind: "link", url: url.trim() }, target.pool, target.ndid));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const checked = items.filter((i) => i.checked);
  const checkedRows = checked.reduce((n, i) => n + i.table.rows.length, 0);
  const sentRows = checked.reduce((n, i) => n + i.sent, 0);
  // earlier runs of a resumed sheet count too
  const totals = checked.reduce((acc, i) => addCounts(addCounts(acc, i.before), i.counts), ZERO);
  const unfinished = checked.filter((i) => i.status === "failed" || i.status === "stopped");
  const linkRunning = job?.status === "running";

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && importing) return; // finish or stop first
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      {/* grid-cols-1: a long column summary must not stretch the dialog past its edge */}
      <DialogContent className="max-h-[92vh] grid-cols-1 overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import contacts into {target.label}</DialogTitle>
          <DialogDescription>
            Duplicates are merged on the way in: same email, same phone, or the same agency and person in the same city.
          </DialogDescription>
        </DialogHeader>

        {!started && !job && (
          <div className="space-y-4">
            <div role="tablist" aria-label="Import from" className="flex rounded-lg bg-muted p-0.5 text-sm">
              {(
                [
                  ["file", "Excel or CSV files", FileSpreadsheet],
                  ["link", "Google Sheet link", Link2],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={mode === id}
                  onClick={() => setMode(id)}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-1.5 font-medium ${mode === id ? "bg-background shadow-sm" : "text-muted-foreground"}`}
                >
                  <Icon className="size-4" aria-hidden />
                  {label}
                </button>
              ))}
            </div>

            <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
              <b className="text-foreground">Each sheet is checked when you pick it:</b> the AI reads its header and a few rows
              (phone numbers and emails hidden) and says what kind of contacts it holds (travel agents, restaurants, or a new
              kind, which becomes a new category) and what each column is. Change either below each sheet before importing.
              Rows that still can&apos;t be placed are saved as <b>Not sorted yet</b>.
            </p>

            {mode === "file" ? (
              <div className="space-y-3">
                <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed p-5 text-center hover:bg-muted/50">
                  {reading ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Upload className="size-6" aria-hidden />}
                  <span className="text-sm font-medium">
                    {items.length ? "Add more files" : "Choose one or more .xlsx, .xls or .csv files"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Hold Ctrl (or ⌘) to pick several. Every sheet with contacts is ticked for you.
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".xlsx,.xls,.csv"
                    className="sr-only"
                    disabled={reading}
                    onChange={(e) => {
                      void pickFiles(e.target.files);
                      e.target.value = ""; // picking the same file again still fires
                    }}
                  />
                </label>

                {items.length > 0 && (
                  <ul className="max-h-[45vh] divide-y overflow-y-auto rounded-lg border text-sm">
                    {items.map((item) => {
                      const ok = looksLikeContacts(item.table);
                      return (
                        <li key={item.key} className="flex items-start gap-3 p-2.5">
                          <Checkbox
                            className="mt-0.5"
                            checked={item.checked}
                            onCheckedChange={(c) => {
                              patch(item.key, { checked: Boolean(c) });
                              // ticked by hand and never checked (a copy, or no known header): ask now
                              if (c && !item.analysis && !item.analyzing) {
                                patch(item.key, { analyzing: true });
                                void analyzeAll([item]);
                              }
                            }}
                            aria-label={`Import ${item.table.name}`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate">
                              <span className="font-medium">{item.table.name}</span>{" "}
                              <span className="text-muted-foreground">· {item.fileName}</span>
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {item.table.rows.length.toLocaleString("en-IN")} rows ·{" "}
                              {item.table.headers.filter(Boolean).slice(0, 8).join(" · ") || "no header row"}
                            </p>
                            {item.copyOf && (
                              <p className="text-xs text-amber-700">
                                Same columns and rows as &quot;{item.copyOf}&quot; in this file: looks like a copy, so not ticked.
                              </p>
                            )}
                            {!ok && (
                              <p className="text-xs text-amber-700">
                                No header row we recognise (Company, Contact Person, Mobile, Email, City…). Not ticked.
                              </p>
                            )}
                            {item.checked && (
                              <ImportPlan
                                headers={item.table.headers}
                                analysis={item.analysis}
                                analyzing={item.analyzing}
                                categories={categories}
                                choice={item.choice}
                                onChoice={(choice) => patch(item.key, { choice })}
                                columns={item.columns}
                                onColumns={(columns) => patch(item.key, { columns })}
                              />
                            )}
                          </div>
                          <button
                            type="button"
                            aria-label={`Remove ${item.table.name}`}
                            className="rounded p-1 text-muted-foreground hover:bg-muted"
                            onClick={() => setItems((list) => list.filter((i) => i.key !== item.key))}
                          >
                            <X className="size-4" aria-hidden />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <Label htmlFor="sheet-url" className="text-xs">
                  Google Sheet (shared as &quot;Anyone with the link can view&quot;) or a .csv link
                </Label>
                <Input
                  id="sheet-url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/d/…/edit#gid=0"
                />
                <p className="text-xs text-muted-foreground">
                  The tab in the link (gid) is the one read. The server reads up to 50,000 rows.
                </p>
              </div>
            )}
          </div>
        )}

        {started && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              {importing && <Loader2 className="size-4 animate-spin" aria-hidden />}
              <span className="font-medium">{importing ? "Importing…" : "Finished"}</span>
              <span className="text-muted-foreground">
                {sentRows.toLocaleString("en-IN")} of {checkedRows.toLocaleString("en-IN")} rows sent ·{" "}
                {checked.length} {checked.length === 1 ? "sheet" : "sheets"}
              </span>
            </div>
            {checkedRows > 0 && (
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full bg-primary transition-all" style={{ width: `${Math.round((sentRows / checkedRows) * 100)}%` }} />
              </div>
            )}
            <ImportCountsView counts={totals} />
            <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border text-sm">
              {checked.map((item) => (
                <li key={item.key} className="flex items-center gap-2 p-2">
                  <SheetStatus status={item.status} />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{item.table.name}</span>{" "}
                    <span className="text-muted-foreground">· {item.fileName}</span>
                  </span>
                  {item.waiting ? (
                    <span className="max-w-72 truncate text-xs text-amber-700" title={item.waiting}>
                      {item.waiting}
                    </span>
                  ) : item.error ? (
                    <span className="max-w-72 truncate text-xs text-destructive" title={item.error}>
                      {item.sent > 0 ? `Stopped at row ${item.sent.toLocaleString("en-IN")}: ` : ""}
                      {item.error}
                    </span>
                  ) : item.counts ? (
                    <ImportCountsView counts={item.counts} compact />
                  ) : (
                    <span className="text-xs text-muted-foreground">{item.table.rows.length.toLocaleString("en-IN")} rows</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {job && (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              {linkRunning && <Loader2 className="size-4 animate-spin" aria-hidden />}
              <span className="font-medium">{linkRunning ? "Importing…" : job.status === "done" ? "Finished" : "Stopped"}</span>
            </div>
            <ImportCountsView counts={job.counts} />
            {job.error && <p className="text-sm text-destructive">{job.error}</p>}
          </div>
        )}

        <DialogFooter>
          {!started && !job && (
            <Button
              disabled={reading || busy || (mode === "file" ? !checked.length || checked.some((i) => i.analyzing) : !url.trim())}
              onClick={mode === "file" ? startFiles : startLink}
            >
              {(busy || reading) && <Loader2 className="animate-spin" aria-hidden />}
              {mode === "file"
                ? `Import ${checkedRows.toLocaleString("en-IN")} rows${checked.length > 1 ? ` from ${checked.length} sheets` : ""}`
                : "Import"}
            </Button>
          )}
          {!importing && started && unfinished.length > 0 && (
            <Button variant="outline" onClick={() => void resumeFiles()}>
              Retry {unfinished.length === 1 ? "1 sheet" : `${unfinished.length} sheets`} (continues where they stopped)
            </Button>
          )}
          {importing && (
            <Button variant="outline" onClick={() => abort.current?.abort()}>
              Stop
            </Button>
          )}
          {((started && !importing) || (job && !linkRunning)) && (
            <Button
              onClick={() => {
                reset();
                onOpenChange(false);
              }}
            >
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SheetStatus({ status }: { status: RunStatus }) {
  if (status === "running") return <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-label="Importing" />;
  if (status === "done") return <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-label="Done" />;
  if (status === "failed" || status === "stopped")
    return <CircleAlert className="size-4 shrink-0 text-amber-600" aria-label={status === "failed" ? "Failed" : "Stopped"} />;
  return <CircleDashed className="size-4 shrink-0 text-muted-foreground" aria-label="Waiting" />;
}
