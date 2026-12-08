"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Info, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  bookingEngineApi,
  bookingPageLink,
  type EngineExtra,
  type EnginePromoCode,
  type EngineSettings,
  type EngineSettingsPatch,
  type ExtraPricing,
} from "@/lib/api/booking-engine-api";
import type { ClientProperty } from "@/lib/api/clients-api";
import { useAuthStore } from "@/stores/auth-store";

/** Every setting the form edits; only the ones that changed are sent. */
const FIELDS = [
  "bookingsOpen", "enquiriesOpen", "checkInTime", "checkOutTime", "maxNights", "houseRules", "highlights", "nearby",
  "payFull", "payPart", "payAtHotel", "partPercent", "razorpayKeyId", "addTax", "taxRate",
  "logoUrl", "bannerUrl", "brandColor", "mapEmbedUrl",
  "cancellationPolicy", "privacyPolicy", "termsAndConditions", "promoCodes", "extras",
] as const satisfies readonly (keyof EngineSettings)[];

const PRICING: { value: ExtraPricing; label: string }[] = [
  { value: "per_stay", label: "Once per stay" },
  { value: "per_night", label: "Per night" },
  { value: "per_adult_per_night", label: "Per adult, per night" },
];

const textarea = "w-full rounded-lg border bg-transparent px-3 py-2 text-sm disabled:opacity-60";
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function patchOf(saved: EngineSettings, form: EngineSettings, secret: string): EngineSettingsPatch {
  const patch: Record<string, unknown> = {};
  for (const key of FIELDS) if (!same(saved[key], form[key])) patch[key] = form[key];
  if (patch.houseRules) patch.houseRules = form.houseRules.map((l) => l.trim()).filter(Boolean);
  if (patch.highlights) patch.highlights = form.highlights.map((l) => l.trim()).filter(Boolean);
  if (patch.nearby) patch.nearby = form.nearby.filter((n) => n.name.trim());
  if (patch.logoUrl === "") patch.logoUrl = null;
  if (patch.bannerUrl === "") patch.bannerUrl = null;
  if (secret.trim()) patch.razorpayKeySecret = secret.trim();
  return patch as EngineSettingsPatch;
}

/** What gian-new would refuse, said before saving. */
function problemOf(form: EngineSettings, patch: EngineSettingsPatch): string | null {
  if (patch.maxNights !== undefined && !(form.maxNights >= 1 && form.maxNights <= 90)) return "Longest stay: 1 to 90 nights.";
  if (patch.taxRate !== undefined && !(form.taxRate >= 0 && form.taxRate <= 28)) return "GST: 0 to 28%.";
  if (patch.partPercent !== undefined && !(form.partPercent >= 5 && form.partPercent <= 95)) return "Part payment: 5 to 95%.";
  if (patch.razorpayKeyId && !/^rzp_(live|test)_[A-Za-z0-9]+$/.test(form.razorpayKeyId)) return "A Razorpay Key ID starts with rzp_live_ or rzp_test_.";
  const badCode = (patch.promoCodes ?? []).find((p) => !/^[A-Z0-9_-]{3,20}$/.test(p.code));
  if (badCode) return `Promo code "${badCode.code || "(empty)"}": 3 to 20 letters or numbers.`;
  if ((patch.extras ?? []).some((e) => !e.name.trim())) return "Give every add-on a name.";
  for (const key of ["logoUrl", "bannerUrl"] as const) {
    const v = patch[key];
    if (v && !/^https:\/\/\S+$/.test(v)) return "Photo links must start with https://";
  }
  return null;
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Lines({
  value,
  onChange,
  placeholder,
  add,
  disabled,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  add: string;
  disabled: boolean;
}) {
  return (
    <div className="space-y-2">
      {value.map((line, i) => (
        <div key={i} className="flex gap-2">
          <Input value={line} placeholder={placeholder} maxLength={200} disabled={disabled} onChange={(e) => onChange(value.map((l, k) => (k === i ? e.target.value : l)))} />
          <Button variant="ghost" size="icon-sm" aria-label="Remove" disabled={disabled} onClick={() => onChange(value.filter((_, k) => k !== i))}>
            <Trash2 />
          </Button>
        </div>
      ))}
      {!disabled && (
        <Button variant="outline" size="sm" onClick={() => onChange([...value, ""])}>
          <Plus /> {add}
        </Button>
      )}
    </div>
  );
}

function PhotoLink({ label, value, fallback, onChange, disabled }: { label: string; value: string | null; fallback?: string | null; onChange: (v: string) => void; disabled: boolean }) {
  const shown = value || fallback;
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex h-24 items-center justify-center overflow-hidden rounded-lg border bg-muted/30">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- hotel photos come from the hotel's CDN at any size
          <img src={shown} alt="" className="h-full w-full object-contain p-2" />
        ) : (
          <span className="text-xs text-muted-foreground">None</span>
        )}
      </div>
      <Input value={value ?? ""} placeholder="https://media.eazotel.com/…" disabled={disabled} onChange={(e) => onChange(e.target.value.trim())} />
      <FieldDescription>
        Paste a photo link. The hotel can also upload one in its dashboard{fallback && !value ? " (now showing the website logo)" : ""}.
      </FieldDescription>
    </Field>
  );
}

function PromoCodes({ value, onChange, disabled }: { value: EnginePromoCode[]; onChange: (v: EnginePromoCode[]) => void; disabled: boolean }) {
  const set = (i: number, patch: Partial<EnginePromoCode>) => onChange(value.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-3">
      {value.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No promo codes.</p>}
      {value.map((p, i) => (
        <div key={p.id || `new-${i}`} className="grid gap-3 rounded-lg border p-3 md:grid-cols-[1fr_6rem_6rem_9rem_9rem]">
          <Field>
            <FieldLabel>Code</FieldLabel>
            <Input value={p.code} className="font-mono uppercase" disabled={disabled} onChange={(e) => set(i, { code: e.target.value.toUpperCase().replace(/\s/g, "") })} />
          </Field>
          <Field>
            <FieldLabel>% off</FieldLabel>
            <Input type="number" min={1} max={90} value={p.percent} disabled={disabled} onChange={(e) => set(i, { percent: Number(e.target.value) })} />
          </Field>
          <Field>
            <FieldLabel>Min. nights</FieldLabel>
            <Input type="number" min={1} max={60} value={p.minNights} disabled={disabled} onChange={(e) => set(i, { minNights: Number(e.target.value) })} />
          </Field>
          <Field>
            <FieldLabel>Check-in from</FieldLabel>
            <Input type="date" value={p.validFrom ?? ""} disabled={disabled} onChange={(e) => set(i, { validFrom: e.target.value || null })} />
          </Field>
          <Field>
            <FieldLabel>Check-in until</FieldLabel>
            <Input type="date" value={p.validTo ?? ""} disabled={disabled} onChange={(e) => set(i, { validTo: e.target.value || null })} />
          </Field>
          <Field className="md:col-span-5">
            <FieldLabel>What the guest reads</FieldLabel>
            <Input value={p.description} maxLength={160} placeholder="10% off stays of 2 nights or more" disabled={disabled} onChange={(e) => set(i, { description: e.target.value })} />
          </Field>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm md:col-span-5">
            <label className="flex items-center gap-2">
              <Switch checked={p.active} disabled={disabled} onCheckedChange={(on) => set(i, { active: on })} /> Code works
            </label>
            <label className="flex items-center gap-2">
              <Switch checked={p.public} disabled={disabled} onCheckedChange={(on) => set(i, { public: on })} /> Show as an offer
            </label>
            {!disabled && (
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onChange(value.filter((_, k) => k !== i))}>
                <Trash2 /> Remove
              </Button>
            )}
          </div>
        </div>
      ))}
      {!disabled && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange([...value, { id: "", code: "", percent: 10, description: "", public: false, active: true, validFrom: null, validTo: null, minNights: 1 }])}
        >
          <Plus /> Add a promo code
        </Button>
      )}
    </div>
  );
}

function Extras({ value, onChange, disabled }: { value: EngineExtra[]; onChange: (v: EngineExtra[]) => void; disabled: boolean }) {
  const set = (i: number, patch: Partial<EngineExtra>) => onChange(value.map((e, k) => (k === i ? { ...e, ...patch } : e)));
  return (
    <div className="space-y-3">
      {value.length === 0 && <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No add-ons.</p>}
      {value.map((e, i) => (
        <div key={e.id || `new-${i}`} className="grid gap-3 rounded-lg border p-3 md:grid-cols-[1fr_12rem_8rem]">
          <Field>
            <FieldLabel>Name</FieldLabel>
            <Input value={e.name} maxLength={80} placeholder="Airport pickup" disabled={disabled} onChange={(ev) => set(i, { name: ev.target.value })} />
          </Field>
          <Field>
            <FieldLabel>Charged</FieldLabel>
            <Select items={PRICING} value={e.pricing} disabled={disabled} onValueChange={(v) => v && set(i, { pricing: v as ExtraPricing })}>
              <SelectTrigger className="w-full" aria-label="Charged">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRICING.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Price (₹)</FieldLabel>
            <Input type="number" min={0} value={e.price} disabled={disabled} onChange={(ev) => set(i, { price: Number(ev.target.value) })} />
          </Field>
          <Field className="md:col-span-3">
            <FieldLabel>Description</FieldLabel>
            <Input value={e.description} maxLength={300} disabled={disabled} onChange={(ev) => set(i, { description: ev.target.value })} />
          </Field>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm md:col-span-3">
            <label className="flex items-center gap-2">
              <Switch checked={e.active} disabled={disabled} onCheckedChange={(on) => set(i, { active: on })} /> Offered
            </label>
            <label className="flex items-center gap-2">
              <Switch checked={e.needsFlightNumber} disabled={disabled} onCheckedChange={(on) => set(i, { needsFlightNumber: on })} /> Ask for a flight number
            </label>
            {!disabled && (
              <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onChange(value.filter((_, k) => k !== i))}>
                <Trash2 /> Remove
              </Button>
            )}
          </div>
        </div>
      ))}
      {!disabled && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onChange([...value, { id: "", name: "", description: "", pricing: "per_stay", price: 0, needsFlightNumber: false, active: true }])}
        >
          <Plus /> Add an add-on
        </Button>
      )}
    </div>
  );
}

function SettingsForm({ ndid, saved, canEdit }: { ndid: string; saved: EngineSettings; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EngineSettings>(saved);
  const [secret, setSecret] = useState("");
  const patch = useMemo(() => patchOf(saved, form, secret), [saved, form, secret]);
  const dirty = Object.keys(patch).length > 0;
  const problem = problemOf(form, patch);
  const disabled = !canEdit;
  const set = <K extends keyof EngineSettings>(key: K, value: EngineSettings[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = useMutation({
    mutationFn: () => bookingEngineApi.update(ndid, saved.hid, patch),
    onSuccess: (next) => {
      queryClient.setQueryData(["clients", "booking-engine", ndid, saved.hid], next);
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(`Booking engine settings saved for ${saved.name}. Guests see them within a minute.`);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="space-y-4">
      <Tabs defaultValue="stay" className="gap-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="stay">Bookings & stay</TabsTrigger>
          <TabsTrigger value="payments">Payments & tax</TabsTrigger>
          <TabsTrigger value="look">Look & map</TabsTrigger>
          <TabsTrigger value="policies">Policies</TabsTrigger>
          <TabsTrigger value="promos">Promo codes {form.promoCodes.length ? <Badge variant="secondary">{form.promoCodes.length}</Badge> : null}</TabsTrigger>
          <TabsTrigger value="extras">Add-ons {form.extras.length ? <Badge variant="secondary">{form.extras.length}</Badge> : null}</TabsTrigger>
        </TabsList>

        <TabsContent value="stay" className="grid gap-6 lg:grid-cols-2">
          <div>
            <div className="divide-y">
              <Row title="Take bookings online" hint="Off: the booking page says bookings are paused.">
                <Switch checked={form.bookingsOpen} disabled={disabled} onCheckedChange={(on) => set("bookingsOpen", on)} />
              </Row>
              <Row title="Take group enquiries" hint="The “Travelling as a group?” form.">
                <Switch checked={form.enquiriesOpen} disabled={disabled} onCheckedChange={(on) => set("enquiriesOpen", on)} />
              </Row>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <Field>
                <FieldLabel>Check-in from</FieldLabel>
                <Input type="time" value={form.checkInTime} disabled={disabled} onChange={(e) => set("checkInTime", e.target.value)} />
              </Field>
              <Field>
                <FieldLabel>Check-out by</FieldLabel>
                <Input type="time" value={form.checkOutTime} disabled={disabled} onChange={(e) => set("checkOutTime", e.target.value)} />
              </Field>
              <Field>
                <FieldLabel>Longest stay</FieldLabel>
                <Input type="number" min={1} max={90} value={form.maxNights} disabled={disabled} onChange={(e) => set("maxNights", Number(e.target.value))} />
              </Field>
            </div>
          </div>
          <div className="space-y-4">
            <Field>
              <FieldLabel>House rules</FieldLabel>
              <Lines value={form.houseRules} onChange={(v) => set("houseRules", v)} placeholder="Valid government photo ID required at check-in." add="Add a rule" disabled={disabled} />
            </Field>
            <Field>
              <FieldLabel>Highlights (up to 8)</FieldLabel>
              <Lines value={form.highlights} onChange={(v) => set("highlights", v.slice(0, 8))} placeholder="Beach access" add="Add a highlight" disabled={disabled} />
            </Field>
          </div>
        </TabsContent>

        <TabsContent value="payments" className="grid gap-6 lg:grid-cols-2">
          <div>
            <div className="divide-y">
              <Row title="Pay in full online" hint="Through the hotel's own Razorpay account.">
                <Switch checked={form.payFull} disabled={disabled} onCheckedChange={(on) => setForm((f) => ({ ...f, payFull: on, payPart: on ? f.payPart : false }))} />
              </Row>
              <Row title="Pay part now, rest at the hotel" hint={`${form.partPercent}% online when booking.`}>
                <Switch checked={form.payPart} disabled={disabled || !form.payFull} onCheckedChange={(on) => set("payPart", on)} />
              </Row>
              <Row title="Pay at the hotel">
                <Switch checked={form.payAtHotel} disabled={disabled} onCheckedChange={(on) => set("payAtHotel", on)} />
              </Row>
              <Row title="Add GST" hint="On rooms and add-ons.">
                <Switch checked={form.addTax} disabled={disabled} onCheckedChange={(on) => set("addTax", on)} />
              </Row>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>Paid now (%)</FieldLabel>
                <Input type="number" min={5} max={95} value={form.partPercent} disabled={disabled || !form.payPart} onChange={(e) => set("partPercent", Number(e.target.value))} />
              </Field>
              <Field>
                <FieldLabel>GST rate (%)</FieldLabel>
                <Input type="number" min={0} max={28} step="0.5" value={form.taxRate} disabled={disabled || !form.addTax} onChange={(e) => set("taxRate", Number(e.target.value))} />
              </Field>
            </div>
            {!form.payFull && !form.payAtHotel && <p className="mt-3 text-sm text-destructive">Guests can&apos;t book until one way of paying is on.</p>}
          </div>
          <div className="space-y-3">
            <Field>
              <FieldLabel>Razorpay Key ID</FieldLabel>
              <Input value={form.razorpayKeyId} className="font-mono" placeholder="rzp_live_…" disabled={disabled} onChange={(e) => set("razorpayKeyId", e.target.value.trim())} />
            </Field>
            <Field>
              <FieldLabel>Razorpay Key Secret</FieldLabel>
              <Input type="password" autoComplete="new-password" value={secret} placeholder={saved.hasRazorpaySecret ? "•••••••• (saved)" : ""} disabled={disabled} onChange={(e) => setSecret(e.target.value)} />
              <FieldDescription>{saved.hasRazorpaySecret ? "Saved, never shown. Type a new one only to replace it." : "Not saved yet."}</FieldDescription>
            </Field>
            <p className="text-sm">
              Online payment:{" "}
              {saved.razorpayReady ? <Badge className="bg-emerald-600 text-white">Ready</Badge> : <Badge variant="destructive">Not set up</Badge>}
            </p>
          </div>
        </TabsContent>

        <TabsContent value="look" className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4">
            <PhotoLink label="Logo" value={form.logoUrl} fallback={saved.websiteLogoUrl} disabled={disabled} onChange={(v) => set("logoUrl", v || null)} />
            <PhotoLink label="Banner photo" value={form.bannerUrl} disabled={disabled} onChange={(v) => set("bannerUrl", v || null)} />
            <Field>
              <FieldLabel>Brand colour</FieldLabel>
              <div className="flex items-center gap-2">
                <input type="color" aria-label="Brand colour" value={form.brandColor ?? "#0a3a75"} disabled={disabled} onChange={(e) => set("brandColor", e.target.value)} className="h-8 w-12 cursor-pointer rounded border" />
                <span className="font-mono text-sm">{form.brandColor ?? "Default"}</span>
                {form.brandColor && !disabled && (
                  <Button variant="ghost" size="sm" onClick={() => set("brandColor", null)}>
                    Reset
                  </Button>
                )}
              </div>
            </Field>
          </div>
          <div className="space-y-4">
            <Field>
              <FieldLabel>Google map</FieldLabel>
              <textarea rows={3} className={textarea} value={form.mapEmbedUrl ?? ""} disabled={disabled} placeholder="Paste Google Maps → Share → Embed a map, or type the address" onChange={(e) => set("mapEmbedUrl", e.target.value)} />
              <FieldDescription>Empty: no map on the booking page.</FieldDescription>
            </Field>
            {saved.mapEmbedUrl && same(form.mapEmbedUrl, saved.mapEmbedUrl) && (
              <iframe title="Map preview" src={saved.mapEmbedUrl} className="h-44 w-full rounded-lg border" loading="lazy" />
            )}
            <Field>
              <FieldLabel>Nearby places</FieldLabel>
              <div className="space-y-2">
                {form.nearby.map((n, i) => (
                  <div key={i} className="grid grid-cols-[1fr_8rem_auto] gap-2">
                    <Input value={n.name} placeholder="Mandrem Beach" disabled={disabled} onChange={(e) => set("nearby", form.nearby.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} />
                    <Input value={n.time} placeholder="5 min walk" disabled={disabled} onChange={(e) => set("nearby", form.nearby.map((x, k) => (k === i ? { ...x, time: e.target.value } : x)))} />
                    <Button variant="ghost" size="icon-sm" aria-label="Remove place" disabled={disabled} onClick={() => set("nearby", form.nearby.filter((_, k) => k !== i))}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
                {!disabled && form.nearby.length < 12 && (
                  <Button variant="outline" size="sm" onClick={() => set("nearby", [...form.nearby, { name: "", time: "" }])}>
                    <Plus /> Add a place
                  </Button>
                )}
              </div>
            </Field>
          </div>
        </TabsContent>

        <TabsContent value="policies" className="grid gap-4 lg:grid-cols-3">
          {(
            [
              ["cancellationPolicy", "Cancellation and refund"],
              ["privacyPolicy", "Privacy"],
              ["termsAndConditions", "Terms and conditions"],
            ] as const
          ).map(([key, label]) => (
            <Field key={key}>
              <FieldLabel>{label}</FieldLabel>
              <textarea rows={12} className={textarea} value={form[key]} disabled={disabled} onChange={(e) => set(key, e.target.value)} />
            </Field>
          ))}
          <p className="text-xs text-muted-foreground lg:col-span-3">A blank line starts a new paragraph.</p>
        </TabsContent>

        <TabsContent value="promos">
          <PromoCodes value={form.promoCodes} onChange={(v) => set("promoCodes", v)} disabled={disabled} />
        </TabsContent>

        <TabsContent value="extras">
          <Extras value={form.extras} onChange={(v) => set("extras", v)} disabled={disabled} />
        </TabsContent>
      </Tabs>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        <p className="mr-auto text-xs text-muted-foreground">
          {problem ? (
            <span className="text-destructive">{problem}</span>
          ) : saved.updatedAt ? (
            `Last changed ${new Date(saved.updatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}${saved.updatedBy ? ` by ${saved.updatedBy}` : ""}.`
          ) : (
            "Never changed: the hotel's original booking engine settings."
          )}
        </p>
        {canEdit && (
          <>
            <Button
              variant="outline"
              disabled={!dirty || save.isPending}
              onClick={() => {
                setForm(saved);
                setSecret("");
              }}
            >
              Undo changes
            </Button>
            <Button disabled={!dirty || Boolean(problem) || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * A client's booking engine, property by property: payments, tax, times, rules, look, map,
 * policies, promo codes and add-ons. The hotel edits the same settings in its dashboard
 * (Booking engine → Engine settings). Changes are logged.
 */
export function BookingEngineCard({ ndid, hotelName, properties }: { ndid: string; hotelName: string | null; properties: ClientProperty[] }) {
  const canEdit = useAuthStore((state) => state.user?.permissions.includes("clients.edit")) ?? false;
  const [chosen, setChosen] = useState<string | null>(null);
  const hid = (properties.find((p) => p.hid === chosen) ?? properties[0])?.hid ?? null;
  const settings = useQuery({
    queryKey: ["clients", "booking-engine", ndid, hid],
    queryFn: () => bookingEngineApi.get(ndid, hid!),
    enabled: !!hid,
  });
  const items = properties.map((p) => ({ value: p.hid, label: p.name ?? `${hotelName ?? "Property"} (${p.hid})` }));

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <CardTitle>Booking engine</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          {properties.length > 1 && hid && (
            <Select items={items} value={hid} onValueChange={(v) => v && setChosen(v)}>
              <SelectTrigger className="w-64" aria-label="Property">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((p) => (
                  <SelectItem key={p.value} value={p.value}>
                    {p.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {hid && (
            <Button variant="outline" size="sm" onClick={() => window.open(bookingPageLink(ndid, hid), "_blank", "noopener")}>
              <ExternalLink /> Booking page
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {properties.length === 0 && <p className="text-sm text-muted-foreground">This client has no properties.</p>}
        {settings.isPending && hid && <Skeleton className="h-72 w-full" />}
        {settings.error && (
          <p className="text-sm text-destructive">
            {settings.error.message}
            {" "}
            <Button variant="link" size="sm" onClick={() => void settings.refetch()}>
              Try again
            </Button>
          </p>
        )}
        {settings.data && (
          <SettingsForm
            // a fresh form per property, and after every save
            key={`${settings.data.hid}:${settings.data.updatedAt ?? ""}`}
            ndid={ndid}
            saved={settings.data}
            canEdit={canEdit}
          />
        )}
        <p className="flex items-start gap-2 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          The hotel sees and can change these same settings in its dashboard (Booking engine → Engine settings).
          {!canEdit && " Only staff who can edit clients can change them."}
        </p>
      </CardContent>
    </Card>
  );
}
