"use client";

import * as React from "react";
import { cn } from "cn";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type DropdownOption<V extends string = string> = {
  value: V;
  label: React.ReactNode;
  disabled?: boolean;
};

type DropdownProps<V extends string> = {
  value: V | "";
  onChange: (value: V | "") => void;
  options: ReadonlyArray<DropdownOption<V | "">>;
  /** shown when the value matches no option (for example "Pick one...") */
  placeholder?: React.ReactNode;
  "aria-label"?: string;
  id?: string;
  size?: "sm" | "default";
  disabled?: boolean;
  /** classes for the button that opens the list */
  className?: string;
  /** classes for the open list */
  contentClassName?: string;
};

/**
 * The console's one dropdown: a styled list instead of the browser's own select.
 * Takes a plain option list and gives back the chosen value; an option may use ""
 * (for "All ...") because the empty value is mapped to a private key for the list.
 */
export class DropdownKeys {
  static readonly EMPTY = "__dropdown_empty__";

  static toKey(value: string): string {
    return value === "" ? DropdownKeys.EMPTY : value;
  }

  static fromKey(key: string): string {
    return key === DropdownKeys.EMPTY ? "" : key;
  }
}

export function Dropdown<V extends string>({
  value,
  onChange,
  options,
  placeholder,
  id,
  size = "default",
  disabled,
  className,
  contentClassName,
  ...rest
}: DropdownProps<V>) {
  const items = React.useMemo(
    () => options.map((o) => ({ value: DropdownKeys.toKey(o.value), label: o.label })),
    [options],
  );
  const key = DropdownKeys.toKey(value);
  // a value that is not in the list (or "" with no "" option) shows the placeholder
  const selected = items.some((i) => i.value === key) ? key : null;

  return (
    <Select
      items={items}
      value={selected}
      disabled={disabled}
      onValueChange={(next) => {
        if (next == null) return;
        onChange(DropdownKeys.fromKey(String(next)) as V | "");
      }}
    >
      <SelectTrigger id={id} size={size} aria-label={rest["aria-label"]} className={cn("min-w-0", className)}>
        <SelectValue placeholder={placeholder} className="truncate" />
      </SelectTrigger>
      <SelectContent className={cn("max-h-72", contentClassName)}>
        {options.map((o) => (
          <SelectItem key={DropdownKeys.toKey(o.value)} value={DropdownKeys.toKey(o.value)} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
