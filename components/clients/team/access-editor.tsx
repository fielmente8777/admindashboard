"use client";

import { cn } from "cn";
import { Building2, Check } from "lucide-react";

import { Checkbox } from "@/components/ui/checkbox";
import type { AccessArea, ClientProperty, LocationInput } from "@/lib/api/client-team-api";

/**
 * Which properties a team member may open, and what they may use in each. One block per
 * property: tick the property, then switch areas on as chips. Used by the single "Add member"
 * dialog, the bulk table's per-row access and its "same access for every row".
 */
export function AccessEditor({
  properties,
  areas,
  value,
  onChange,
  invalid,
}: {
  properties: ClientProperty[];
  areas: AccessArea[];
  value: LocationInput[];
  onChange: (next: LocationInput[]) => void;
  invalid?: boolean;
}) {
  const find = (hid: string) => value.find((l) => l.hid === hid);

  const toggleProperty = (hid: string, on: boolean) =>
    onChange(on ? [...value, { hid, areas: [] }] : value.filter((l) => l.hid !== hid));

  const setAreas = (hid: string, next: string[]) =>
    onChange(value.map((l) => (l.hid === hid ? { ...l, areas: next } : l)));

  if (properties.length === 0)
    return (
      <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
        This client has no properties you can give access to.
      </p>
    );

  return (
    <div className={cn("space-y-2", invalid && "rounded-lg ring-2 ring-destructive/40")}>
      {properties.map((property) => {
        const location = find(property.hid);
        const chosen = new Set(location?.areas ?? []);
        return (
          <div
            key={property.hid}
            className={cn(
              "rounded-lg border p-3 transition-colors",
              location ? "border-brand-orange/40 bg-brand-orange/3" : "bg-background",
            )}
          >
            <label className="flex cursor-pointer items-center gap-2.5">
              <Checkbox checked={Boolean(location)} onCheckedChange={(on) => toggleProperty(property.hid, Boolean(on))} />
              <Building2 className="size-4 text-muted-foreground" aria-hidden />
              <span className="font-medium">{property.name ?? "Unnamed property"}</span>
              <span className="font-mono text-xs text-muted-foreground">{property.hid}</span>
              {location && (
                <span className="ml-auto text-xs text-muted-foreground">
                  {chosen.size} of {areas.length} areas
                </span>
              )}
            </label>

            {location && (
              <div className="mt-3 space-y-2 pl-7">
                <div className="flex flex-wrap gap-1.5">
                  {areas.map((area) => {
                    const on = chosen.has(area.id);
                    return (
                      <button
                        key={area.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setAreas(property.hid, on ? location.areas.filter((a) => a !== area.id) : [...location.areas, area.id])
                        }
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                          on
                            ? "border-brand-navy bg-brand-navy text-white"
                            : "border-border bg-background text-foreground/70 hover:border-foreground/30 hover:text-foreground",
                        )}
                      >
                        {on && <Check className="size-3" aria-hidden />}
                        {area.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-3 text-xs">
                  <button
                    type="button"
                    className="text-brand-orange hover:underline"
                    onClick={() => setAreas(property.hid, areas.map((a) => a.id))}
                  >
                    Everything
                  </button>
                  <button type="button" className="text-muted-foreground hover:underline" onClick={() => setAreas(property.hid, [])}>
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
