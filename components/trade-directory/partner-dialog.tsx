"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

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
import {
  tradeDirectoryApi,
  type Partner,
  type PartnerInput,
  type Segment,
} from "@/lib/api/trade-directory-api";

import { useCategories } from "./use-categories";

const FIELDS: { id: keyof PartnerInput; label: string; placeholder?: string; wide?: boolean }[] = [
  { id: "company", label: "Agency / company", placeholder: "Sarva Tours & Travels" },
  { id: "person", label: "Contact person", placeholder: "Ravi Sharma" },
  { id: "designation", label: "Designation" },
  { id: "phones", label: "Phones (comma between)", placeholder: "98100 12345, 011 2345 6789" },
  { id: "emails", label: "Emails (comma between)", placeholder: "info@agency.com" },
  { id: "city", label: "City" },
  { id: "state", label: "State / region" },
  { id: "website", label: "Website" },
  { id: "instagram", label: "Instagram" },
  { id: "leadSource", label: "Source / event", placeholder: "TTF Mumbai 2026" },
  { id: "address", label: "Address", wide: true },
  { id: "notes", label: "Notes", wide: true },
];

const split = (v: string) => v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);

/** Add one contact (shared list or a client's list) or edit one. */
export function PartnerDialog({
  open,
  onOpenChange,
  partner,
  target,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** editing this one; absent = add */
  partner?: Partner | null;
  /** where a new contact goes */
  target: { pool: "shared" | "client"; ndid?: string };
}) {
  const queryClient = useQueryClient();
  const { categories } = useCategories();
  const [segment, setSegment] = useState<Segment>(partner?.segment ?? "travel_agent");

  const save = useMutation({
    mutationFn: (input: PartnerInput): Promise<Partner | { result: string; partner: Partner }> =>
      partner ? tradeDirectoryApi.edit(partner.id, input) : tradeDirectoryApi.add(input, target.pool, target.ndid),
    onSuccess: (out) => {
      queryClient.invalidateQueries({ queryKey: ["trade-directory"] });
      if (!("result" in out)) toast.success("Contact saved");
      else {
        const r = out.result;
        toast.success(
          r === "inserted" ? "Contact added" : r === "merged" ? "Already saved: the new details were added to it" : "Already saved, nothing new",
        );
      }
      onOpenChange(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (k: string) => String(data.get(k) ?? "").trim() || null;
    save.mutate({
      company: text("company"),
      person: text("person"),
      designation: text("designation"),
      phones: split(String(data.get("phones") ?? "")),
      emails: split(String(data.get("emails") ?? "")),
      city: text("city"),
      state: text("state"),
      website: text("website"),
      instagram: text("instagram"),
      leadSource: text("leadSource"),
      address: text("address"),
      notes: text("notes"),
      segment,
    });
  }

  const initial = (id: keyof PartnerInput) => {
    const v = partner?.[id as keyof Partner];
    return Array.isArray(v) ? v.join(", ") : ((v as string | null | undefined) ?? "");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{partner ? "Edit contact" : "Add a contact"}</DialogTitle>
          <DialogDescription>
            {partner
              ? "Changes apply everywhere this contact is used."
              : "If it is already saved (same email, phone, or agency and city), the new details are added to it instead of making a copy."}
          </DialogDescription>
        </DialogHeader>
        <form id="partner-form" onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label className="mb-1.5 block text-xs">Category</Label>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setSegment(s.key)}
                  aria-pressed={segment === s.key}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${segment === s.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                >
                  <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden />
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {FIELDS.map((f) => (
            <div key={f.id} className={f.wide ? "sm:col-span-2" : undefined}>
              <Label htmlFor={`pf-${f.id}`} className="mb-1.5 block text-xs">
                {f.label}
              </Label>
              <Input id={`pf-${f.id}`} name={f.id} defaultValue={initial(f.id)} placeholder={f.placeholder} />
            </div>
          ))}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="partner-form" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            {partner ? "Save" : "Add contact"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
