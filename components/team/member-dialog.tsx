"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  Briefcase,
  Check,
  CircleAlert,
  Cpu,
  Landmark,
  LoaderCircle,
  ShieldCheck,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ADMIN_ROLES, ROLE_INFO } from "@/lib/admin-roles";
import type { AdminRole } from "@/lib/api/auth-api";
import {
  ADVANCED_PERMISSIONS,
  teamApi,
  type AdvancedPermission,
  type TeamMember,
} from "@/lib/api/team-api";
import { useAuthStore } from "@/stores/auth-store";

import { PropertyPicker } from "./property-picker";

const ROLE_ICONS: Record<AdminRole, LucideIcon> = {
  tech: Cpu,
  super_admin: ShieldCheck,
  accounts: Landmark,
  manager: Briefcase,
  account_manager: Users,
  admin: UserCog,
};

const ALL_ROLES = ADMIN_ROLES.map((value) => ({
  value,
  label: ROLE_INFO[value].label,
  // The tech card shows only its name: what the tech team can do isn't spelled out.
  hint: value === "tech" ? null : ROLE_INFO[value].description,
  icon: ROLE_ICONS[value],
}));

/** Permissions shown together, so the list reads in sections. */
const PERMISSION_GROUPS: { title: string; ids: AdvancedPermission[] }[] = [
  {
    title: "Clients",
    ids: [
      "clients.open_account",
      "clients.team",
      "clients.integrations",
      "clients.trash",
    ],
  },
  {
    title: "Billing and AI",
    ids: [
      "subscriptions.manage",
      "billing.view",
      "billing.manage",
      "credits.manage",
      "credits.pricing",
    ],
  },
  {
    title: "Marketing",
    ids: ["meta_pages.manage", "google_ads.manage", "email_checks.manage"],
  },
  {
    title: "Mobile app",
    ids: ["app_assets.manage"],
  },
];

const permissionById = new Map(ADVANCED_PERMISSIONS.map((p) => [p.id, p]));
// Anything added to ADVANCED_PERMISSIONS later still shows, under "Other".
const grouped = new Set(PERMISSION_GROUPS.flatMap((g) => g.ids));
const ungrouped = ADVANCED_PERMISSIONS.map((p) => p.id).filter(
  (id) => !grouped.has(id),
);
const SECTIONS = ungrouped.length
  ? [...PERMISSION_GROUPS, { title: "Other", ids: ungrouped }]
  : PERMISSION_GROUPS;

const propertyCode = z.string().trim().min(1, "Required").max(128);

const memberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address")),
  name: z.string().trim().max(120),
  role: z.enum(ADMIN_ROLES as [AdminRole, ...AdminRole[]]),
  advancedPermissions: z.array(
    z.enum(ADVANCED_PERMISSIONS.map(({ id }) => id)),
  ),
  assignedProperties: z.array(
    z.object({ ndid: propertyCode, hid: propertyCode }),
  ),
});

type MemberForm = z.infer<typeof memberSchema>;

function initials(name: string | null | undefined, email: string) {
  const source = name?.trim() || email.split("@")[0] || "?";
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  return (
    parts.length > 1 ? parts[0][0] + parts[1][0] : source.slice(0, 2)
  ).toUpperCase();
}

function SectionHeading({
  title,
  description,
  aside,
}: {
  title: string;
  description?: string;
  aside?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div className="space-y-0.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        {description && (
          <p className="text-xs text-muted-foreground">{description}</p>
        )}
      </div>
      {aside}
    </div>
  );
}

/** Adds someone when `member` is null, otherwise edits them. */
export function MemberDialog({
  member,
  onClose,
}: {
  member: TeamMember | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const currentUserId = useAuthStore((state) => state.user?.id);
  const iAmTech = useAuthStore((state) => state.user?.role) === "tech";
  // The tech role is only offered to (and seen by) the tech team.
  const roles = iAmTech ? ALL_ROLES : ALL_ROLES.filter((r) => r.value !== "tech");
  const updateName = useAuthStore((state) => state.updateName);
  const isSelf = member?.id === currentUserId;

  const form = useForm<MemberForm>({
    resolver: zodResolver(memberSchema),
    defaultValues: {
      email: member?.email ?? "",
      name: member?.name ?? "",
      role: member?.role ?? "admin",
      advancedPermissions: member?.advancedPermissions ?? [],
      assignedProperties: member?.assignedProperties ?? [],
    },
  });
  const { errors } = form.formState;
  const role = useWatch({ control: form.control, name: "role" });
  const roleInfo = ROLE_INFO[role];
  const watchedName = useWatch({ control: form.control, name: "name" });

  const save = useMutation({
    mutationFn: ({ email, name, ...access }: MemberForm) => {
      const fields = { ...access, name: name || null };
      return member
        ? teamApi.update(member.id, fields)
        : teamApi.add({ email, ...fields });
    },
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["team"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      if (isSelf) updateName(saved.name);
      if (member) toast.success(`Saved ${saved.email}`);
      else if ("inviteSent" in saved && saved.inviteSent === false)
        toast.warning(
          `${saved.email} was added, but the invite email didn't go out. Use "Resend invite" in their row.`,
        );
      else
        toast.success(
          `${saved.email} was added and emailed an invite with the sign-in link`,
        );
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="flex-row items-center gap-4 border-b px-6 py-5 pr-12">
          {member ? (
            <div
              aria-hidden
              className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-base font-semibold text-primary"
            >
              {initials(watchedName || member.name, member.email)}
            </div>
          ) : null}
          <div className="min-w-0 space-y-1">
            <DialogTitle className="truncate text-lg">
              {member
                ? `Edit ${member.name ?? member.email}`
                : "Add a staff member"}
            </DialogTitle>
            <DialogDescription className="truncate">
              {member
                ? member.email
                : "They sign in with this Google account, then a code sent to this email."}
            </DialogDescription>
          </div>
        </DialogHeader>

        <form
          onSubmit={form.handleSubmit((values) => save.mutate(values))}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
        >
          <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-6 py-6">
            <section className="space-y-4">
              <SectionHeading
                title="Details"
                description={
                  member
                    ? "Changes apply on their very next click. The email can't be changed."
                    : undefined
                }
              />
              <div
                className={cn(
                  "grid gap-4",
                  member ? "grid-cols-1" : "sm:grid-cols-2",
                )}
              >
                {!member && (
                  <Field data-invalid={Boolean(errors.email)}>
                    <FieldLabel htmlFor="member-email">Work email</FieldLabel>
                    <Input
                      id="member-email"
                      type="email"
                      autoComplete="off"
                      placeholder="name@eazotel.com"
                      aria-invalid={Boolean(errors.email)}
                      {...form.register("email")}
                    />
                    <FieldError errors={[errors.email]} />
                  </Field>
                )}
                <Field data-invalid={Boolean(errors.name)}>
                  <FieldLabel htmlFor="member-name">Name</FieldLabel>
                  <Input
                    id="member-name"
                    autoComplete="off"
                    placeholder="Their full name"
                    aria-invalid={Boolean(errors.name)}
                    {...form.register("name")}
                  />
                  <FieldError errors={[errors.name]} />
                </Field>
              </div>
            </section>

            <section className="space-y-3">
              <SectionHeading
                title="Role"
                description={
                  isSelf
                    ? "Someone else has to change your role."
                    : "Picking a role ticks its usual permissions. You can still change them."
                }
              />
              <Controller
                control={form.control}
                name="role"
                render={({ field }) => (
                  <div
                    role="radiogroup"
                    aria-label="Role"
                    className="grid gap-3 sm:grid-cols-2"
                  >
                    {roles.map(({ value, label, hint, icon: Icon }) => {
                      const selected = field.value === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          disabled={isSelf}
                          onClick={() => {
                            if (value === field.value) return;
                            field.onChange(value);
                            form.setValue(
                              "advancedPermissions",
                              [...ROLE_INFO[value].preset],
                              { shouldDirty: true },
                            );
                          }}
                          className={cn(
                            "relative flex items-start gap-3 rounded-xl border p-4 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60",
                            selected
                              ? "border-primary bg-primary/5"
                              : "hover:bg-muted/60",
                          )}
                        >
                          <span
                            className={cn(
                              "flex size-9 shrink-0 items-center justify-center rounded-lg",
                              selected
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            <Icon className="size-4.5" aria-hidden />
                          </span>
                          <span className="min-w-0 pr-5">
                            <span className="block text-sm font-medium">
                              {label}
                            </span>
                            {hint && (
                              <span className="mt-0.5 block text-xs text-muted-foreground">
                                {hint}
                              </span>
                            )}
                          </span>
                          {selected && (
                            <Check
                              className="absolute top-3 right-3 size-4 text-primary"
                              aria-hidden
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              />
            </section>

            {roleInfo.allPermissions ? (
              role === "tech" ? null : (
                <p className="flex items-start gap-2.5 rounded-xl border border-dashed bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {roleInfo.label} has every permission, sees every client and
                  can manage the team, so there&apos;s nothing else to choose.
                </p>
              )
            ) : (
              <>
                <Controller
                  control={form.control}
                  name="advancedPermissions"
                  render={({ field }) => {
                    const allIds = ADVANCED_PERMISSIONS.map(({ id }) => id);
                    const allOn = field.value.length === allIds.length;
                    return (
                      <section className="space-y-4">
                        <SectionHeading
                          title="Advanced permissions"
                          description="Viewing clients, editing profiles and viewing billing come automatically."
                          aside={
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                                {field.value.length}/{allIds.length}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  field.onChange(allOn ? [] : allIds)
                                }
                              >
                                {allOn ? "Clear all" : "Select all"}
                              </Button>
                            </div>
                          }
                        />
                        {SECTIONS.map((group) => (
                          <div key={group.title} className="space-y-2">
                            <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                              {group.title}
                            </p>
                            <div className="grid gap-2 sm:grid-cols-2">
                              {group.ids.map((id) => {
                                const permission = permissionById.get(id);
                                if (!permission) return null;
                                const checked = field.value.includes(id);
                                return (
                                  <label
                                    key={id}
                                    title={permission.hint}
                                    className={cn(
                                      "flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors",
                                      checked
                                        ? "border-primary/60 bg-primary/5"
                                        : "hover:bg-muted/60",
                                    )}
                                  >
                                    <Checkbox
                                      className="mt-0.5"
                                      checked={checked}
                                      onCheckedChange={(on) =>
                                        field.onChange(
                                          on
                                            ? [...field.value, id]
                                            : field.value.filter(
                                                (p) => p !== id,
                                              ),
                                        )
                                      }
                                    />
                                    <span className="min-w-0 text-sm">
                                      <span className="block leading-tight font-medium">
                                        {permission.label}
                                      </span>
                                      <span className="mt-1 line-clamp-2 block text-xs text-muted-foreground">
                                        {permission.hint}
                                      </span>
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </section>
                    );
                  }}
                />

                {roleInfo.allClients ? (
                  <p className="flex items-start gap-2.5 rounded-xl border border-dashed bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
                    <Users className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {roleInfo.label} sees every client, so no properties are
                    picked.
                  </p>
                ) : (
                  <section className="space-y-3">
                    <SectionHeading
                      title="Assigned properties"
                      description="They only see these hotels and properties. Several people can share one."
                    />
                    <Controller
                      control={form.control}
                      name="assignedProperties"
                      render={({ field }) => (
                        <PropertyPicker
                          value={field.value}
                          onChange={field.onChange}
                        />
                      )}
                    />
                  </section>
                )}
              </>
            )}

            {save.error && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                {save.error.message}
              </p>
            )}
          </div>

          <DialogFooter className="mx-0 mb-0 px-6 py-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && (
                <LoaderCircle
                  data-icon="inline-start"
                  className="animate-spin"
                  aria-hidden
                />
              )}
              {member ? "Save changes" : "Add to team"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
