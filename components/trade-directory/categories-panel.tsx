"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus, Sparkles } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { tradeDirectoryApi, type Category } from "@/lib/api/trade-directory-api";

import { useCategories } from "./use-categories";

const words = (text: string) =>
  text
    .split(/[,\n]/)
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 2);

/**
 * The categories partners are sorted into, from the server: the built-in ones, ones staff add
 * here, and ones the import AI made for a new kind of sheet. Staff rename them and change the
 * words that put a row or a file in them.
 */
export function CategoriesPanel() {
  const { categories, loading } = useCategories();
  const [editing, setEditing] = useState<Category | "new" | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Imports use each category&apos;s words to place rows: a Category column, a file or tab name, a business name. New kinds
          found by the import AI appear here too.
        </p>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus aria-hidden /> Add category
        </Button>
      </div>
      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading…
        </p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {categories.map((c) => (
            <li key={c.key} className="flex flex-wrap items-start gap-3 p-3">
              <span className="mt-1 size-3 shrink-0 rounded-full" style={{ background: c.color }} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {c.label}
                  <span className="text-xs font-normal text-muted-foreground">{c.key}</span>
                  {!c.builtIn && (
                    <Badge variant="outline" className="gap-1">
                      <Sparkles className="size-3" aria-hidden /> Added
                    </Badge>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {c.keywords.length ? `Words: ${c.keywords.join(", ")}` : "No words: rows reach it only by hand"}
                  {c.nameKeywords.length ? ` · In names: ${c.nameKeywords.join(", ")}` : ""}
                </p>
              </div>
              {c.key !== "unsorted" && (
                <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                  <Pencil aria-hidden /> Edit
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && <CategoryDialog category={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function CategoryDialog({ category, onClose }: { category: Category | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (body: { label: string; keywords: string[]; nameKeywords: string[]; color: string }) =>
      category ? tradeDirectoryApi.updateCategory(category.key, body) : tradeDirectoryApi.createCategory(body),
    onSuccess: () => {
      toast.success(category ? "Category saved" : "Category added");
      queryClient.invalidateQueries({ queryKey: ["trade-directory", "categories"] });
      onClose();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save.mutate({
      label: String(data.get("label") ?? "").trim(),
      keywords: words(String(data.get("keywords") ?? "")),
      nameKeywords: words(String(data.get("nameKeywords") ?? "")),
      color: String(data.get("color") ?? "#64748b"),
    });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? `Edit ${category.label}` : "Add a category"}</DialogTitle>
          <DialogDescription>
            Words up to 4 letters match a whole word (&quot;food&quot;), longer ones anywhere (&quot;restaurant&quot;), and a word
            ending in * matches the start of a word (&quot;blog*&quot; → Bloggers).
          </DialogDescription>
        </DialogHeader>
        <form id="category-form" onSubmit={submit} className="space-y-3">
          <div>
            <Label htmlFor="cat-label" className="mb-1.5 block text-xs">
              Name
            </Label>
            <Input id="cat-label" name="label" required minLength={2} maxLength={60} defaultValue={category?.label ?? ""} placeholder="e.g. Spa Resorts" />
          </div>
          <div>
            <Label htmlFor="cat-words" className="mb-1.5 block text-xs">
              Words in a Category column or a file name (comma separated)
            </Label>
            <Input id="cat-words" name="keywords" defaultValue={category?.keywords.join(", ") ?? ""} placeholder="spa resort, spa*" />
          </div>
          <div>
            <Label htmlFor="cat-names" className="mb-1.5 block text-xs">
              Words in business names (comma separated)
            </Label>
            <Input id="cat-names" name="nameKeywords" defaultValue={category?.nameKeywords.join(", ") ?? ""} placeholder="spa, resort" />
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="cat-color" className="text-xs">
              Colour
            </Label>
            <input id="cat-color" name="color" type="color" defaultValue={category?.color ?? "#0ea5e9"} className="h-8 w-12 rounded border" />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="category-form" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
