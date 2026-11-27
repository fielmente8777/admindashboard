"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, Phone, Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { tradeDirectoryApi, type Partner, type PartnerInput, type Segment } from "@/lib/api/trade-directory-api";

import { useCategories } from "./use-categories";

type TextField = "company" | "person" | "designation" | "city" | "state" | "address";
type Draft = Record<TextField, string> & { phones: string[]; emails: string[]; segment: Segment };

const TEXT_FIELDS: { id: TextField; label: string; wide?: boolean }[] = [
  { id: "company", label: "Agency / company" },
  { id: "person", label: "Contact person" },
  { id: "designation", label: "Designation" },
  { id: "city", label: "City" },
  { id: "state", label: "State / region" },
  { id: "address", label: "Address", wide: true },
];

/**
 * The rules for taking a new contact out of saved ones: start from one of them, pick its phones and
 * emails, and (if asked) take the picked values off the contact they came from.
 */
export class ContactSplit {
  /** last 10 digits: "+91 85880 89776" and "8588089776" are the same number */
  static phoneKey(v: string): string {
    return v.replace(/\D/g, "").slice(-10);
  }

  static emailKey(v: string): string {
    return v.trim().toLowerCase();
  }

  static blank(segment: Segment): Draft {
    return { company: "", person: "", designation: "", city: "", state: "", address: "", phones: [], emails: [], segment };
  }

  /** the place, category and address of `p`; name, person, phones and emails left for staff to fill */
  static from(p: Partner): Draft {
    return { ...ContactSplit.blank(p.segment), city: p.city ?? "", state: p.state ?? "", address: p.address ?? "" };
  }

  static toInput(d: Draft): PartnerInput {
    const t = (v: string) => v.trim() || null;
    return {
      company: t(d.company),
      person: t(d.person),
      designation: t(d.designation),
      city: t(d.city),
      state: t(d.state),
      address: t(d.address),
      phones: d.phones,
      emails: d.emails,
      segment: d.segment,
    };
  }

  /** every detail of `p` as it is, minus the given phones and emails (edit replaces the whole contact) */
  static without(p: Partner, phones: string[], emails: string[]): PartnerInput {
    const phoneKeys = new Set(phones.map(ContactSplit.phoneKey));
    const emailKeys = new Set(emails.map(ContactSplit.emailKey));
    return {
      company: p.company,
      person: p.person,
      designation: p.designation,
      city: p.city,
      state: p.state,
      niche: p.niche,
      grade: p.grade,
      address: p.address,
      website: p.website,
      instagram: p.instagram,
      leadSource: p.leadSource,
      notes: p.notes,
      segment: p.segment,
      phones: p.phones.filter((v) => !phoneKeys.has(ContactSplit.phoneKey(v))),
      emails: p.emails.filter((v) => !emailKeys.has(ContactSplit.emailKey(v))),
    };
  }

  /** the source contacts that hold any of the new contact's phones / emails, with what to take off each */
  static owners(sources: Partner[], d: Draft): { partner: Partner; phones: string[]; emails: string[] }[] {
    const phoneKeys = new Set(d.phones.map(ContactSplit.phoneKey));
    const emailKeys = new Set(d.emails.map(ContactSplit.emailKey));
    return sources
      .map((partner) => ({
        partner,
        phones: partner.phones.filter((v) => phoneKeys.has(ContactSplit.phoneKey(v))),
        emails: partner.emails.filter((v) => emailKeys.has(ContactSplit.emailKey(v))),
      }))
      .filter((o) => o.phones.length || o.emails.length);
  }

  static split(v: string): string[] {
    return v.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
  }
}

const nameOf = (p: Partner) => p.company ?? p.person ?? "Unnamed";

/**
 * "+ New contact" under the contact being checked: makes a new contact out of this one or a match
 * (pick its phones / emails, type the new name), saved to the same list. After a save the button is
 * back, so several contacts can be taken out one after another.
 */
export function SplitContact({ current, matches }: { current: Partner; matches: Partner[] }) {
  const queryClient = useQueryClient();
  const { categories } = useCategories();
  const sources = [current, ...matches];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [phoneText, setPhoneText] = useState("");
  const [emailText, setEmailText] = useState("");
  const [takeOff, setTakeOff] = useState(true);
  const [added, setAdded] = useState<{ id: string; name: string; result: string }[]>([]);

  const target = current.scope === "shared" ? { pool: "shared" as const } : { pool: "client" as const, ndid: current.ownerNdid ?? undefined };

  const open = (d: Draft) => {
    setDraft(d);
    setPhoneText("");
    setEmailText("");
  };
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const togglePhone = (v: string) => {
    if (!draft) return;
    const key = ContactSplit.phoneKey(v);
    const has = draft.phones.some((p) => ContactSplit.phoneKey(p) === key);
    set({ phones: has ? draft.phones.filter((p) => ContactSplit.phoneKey(p) !== key) : [...draft.phones, v] });
  };
  const toggleEmail = (v: string) => {
    if (!draft) return;
    const key = ContactSplit.emailKey(v);
    const has = draft.emails.some((e) => ContactSplit.emailKey(e) === key);
    set({ emails: has ? draft.emails.filter((e) => ContactSplit.emailKey(e) !== key) : [...draft.emails, v] });
  };

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const out = await tradeDirectoryApi.add(ContactSplit.toInput(d), target.pool, target.ndid);
      // only a real new contact takes the values away: on a merge they would be lost
      const removedFrom: string[] = [];
      if (takeOff && out.result === "inserted") {
        for (const o of ContactSplit.owners(sources, d)) {
          if (o.partner.id === out.partner.id) continue;
          await tradeDirectoryApi.edit(o.partner.id, ContactSplit.without(o.partner, o.phones, o.emails));
          removedFrom.push(nameOf(o.partner));
        }
      }
      return { ...out, removedFrom };
    },
    onSuccess: (out) => {
      queryClient.invalidateQueries({ queryKey: ["trade-directory"] });
      const name = nameOf(out.partner);
      if (out.result === "inserted") {
        toast.success(out.removedFrom.length ? `${name} added, and taken off ${out.removedFrom.join(", ")}` : `${name} added`);
      } else {
        toast.success(
          out.result === "merged"
            ? `Same as the saved ${name}: the new details were added to it, nothing was taken off`
            : `Already saved as ${name}, nothing new`,
        );
      }
      setAdded((a) => [...a, { id: out.partner.id, name, result: out.result }]);
      setDraft(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    // numbers / emails typed in the boxes join the picked ones
    const d: Draft = {
      ...draft,
      phones: [...draft.phones, ...ContactSplit.split(phoneText)],
      emails: [...draft.emails, ...ContactSplit.split(emailText)],
    };
    if (!d.company.trim() && !d.person.trim()) {
      toast.error("Give the new contact an agency or a person name");
      return;
    }
    save.mutate(d);
  }

  const addedList = added.length > 0 && (
    <ul className="space-y-0.5 text-xs text-muted-foreground">
      {added.map((a, i) => (
        <li key={`${a.id}-${i}`}>
          {a.result === "inserted" ? "Added" : a.result === "merged" ? "Added to the saved" : "Already saved:"} <b className="text-foreground">{a.name}</b>
        </li>
      ))}
    </ul>
  );

  if (!draft) {
    return (
      <div className="space-y-2">
        <Button variant="outline" className="w-full border-dashed" onClick={() => open(ContactSplit.from(current))}>
          <Plus /> New contact from these
        </Button>
        {addedList}
      </div>
    );
  }

  const pickedPhone = (v: string) => draft.phones.some((p) => ContactSplit.phoneKey(p) === ContactSplit.phoneKey(v));
  const pickedEmail = (v: string) => draft.emails.some((e) => ContactSplit.emailKey(e) === ContactSplit.emailKey(v));

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-dashed border-primary/50 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold">New contact</h4>
          <p className="text-xs text-muted-foreground">Pick the phones and emails that belong to it, then give it its own name.</p>
        </div>
        <Button type="button" size="icon-sm" variant="ghost" onClick={() => setDraft(null)} aria-label="Close the new contact form">
          <X />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="text-muted-foreground">Start from:</span>
        {sources.map((p) => (
          <button key={p.id} type="button" onClick={() => open(ContactSplit.from(p))} className="rounded-full border px-2.5 py-0.5 hover:bg-muted">
            {nameOf(p)}
          </button>
        ))}
      </div>

      <div className="space-y-2">
        {sources
          .filter((p) => p.phones.length || p.emails.length)
          .map((p) => (
            <div key={p.id}>
              <p className="mb-1 text-[11px] font-medium uppercase text-muted-foreground">From {nameOf(p)}</p>
              <div className="flex flex-wrap gap-1.5">
                {p.phones.map((v) => (
                  <button
                    key={`p-${v}`}
                    type="button"
                    onClick={() => togglePhone(v)}
                    aria-pressed={pickedPhone(v)}
                    className={`flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs tabular-nums ${pickedPhone(v) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                  >
                    <Phone className="size-3" aria-hidden /> {v}
                  </button>
                ))}
                {p.emails.map((v) => (
                  <button
                    key={`e-${v}`}
                    type="button"
                    onClick={() => toggleEmail(v)}
                    aria-pressed={pickedEmail(v)}
                    className={`flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs ${pickedEmail(v) ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
                  >
                    <Mail className="size-3 shrink-0" aria-hidden /> <span className="truncate">{v}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {TEXT_FIELDS.map((f) => (
          <div key={f.id} className={f.wide ? "sm:col-span-2" : undefined}>
            <Label htmlFor={`sc-${f.id}`} className="mb-1.5 block text-xs">
              {f.label}
            </Label>
            <Input id={`sc-${f.id}`} value={draft[f.id]} onChange={(e) => set({ [f.id]: e.target.value } as Partial<Draft>)} autoFocus={f.id === "company"} />
          </div>
        ))}
        <div>
          <Label htmlFor="sc-phones" className="mb-1.5 block text-xs">
            More phones (comma between)
          </Label>
          <Input id="sc-phones" value={phoneText} onChange={(e) => setPhoneText(e.target.value)} placeholder="98100 12345" />
        </div>
        <div>
          <Label htmlFor="sc-emails" className="mb-1.5 block text-xs">
            More emails (comma between)
          </Label>
          <Input id="sc-emails" value={emailText} onChange={(e) => setEmailText(e.target.value)} placeholder="info@agency.com" />
        </div>
        <div className="sm:col-span-2">
          <Label className="mb-1.5 block text-xs">Category</Label>
          <div className="flex flex-wrap gap-1.5">
            {categories.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => set({ segment: s.key })}
                aria-pressed={draft.segment === s.key}
                className={`flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${draft.segment === s.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                <span className="size-2 rounded-full" style={{ background: s.color }} aria-hidden />
                {s.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <label className="flex items-start gap-2 text-xs">
        <Checkbox checked={takeOff} onCheckedChange={(v) => setTakeOff(Boolean(v))} className="mt-0.5" />
        <span>
          Take the picked phones and emails off the contact they came from (only when the new contact is saved on its own, never on a
          merge).
        </span>
      </label>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Plus />} Save new contact
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </div>
      {addedList}
    </form>
  );
}
