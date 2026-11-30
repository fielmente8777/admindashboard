"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Eye, EyeOff, LoaderCircle, Wand2 } from "lucide-react";
import { useState, type FormEvent } from "react";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  clientTeamApi,
  WELCOME_OUTCOME_TEXT,
  type ClientTeamPage,
  type HotelTeamMember,
  type LocationInput,
  type RowField,
} from "@/lib/api/client-team-api";

import { AccessEditor } from "./access-editor";
import { accessSources, generatePassword } from "./team-helpers";

/** Add one person, or edit one (`member` given). The password is never shown again after saving. */
export function MemberDialog({
  ndid,
  team,
  member,
  onClose,
}: {
  ndid: string;
  team: ClientTeamPage;
  member: HotelTeamMember | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const editing = Boolean(member);
  const [name, setName] = useState(member?.name ?? "");
  const [email, setEmail] = useState(member?.email ?? "");
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(!editing);
  const [sendWelcome, setSendWelcome] = useState(true);
  // only the properties this staff member can give; others stay as they are on the server
  const [locations, setLocations] = useState<LocationInput[]>(
    (member?.locations ?? [])
      .filter((l) => team.properties.some((p) => p.hid === l.hid))
      .map((l) => ({ hid: l.hid, areas: l.areas })),
  );
  const [problems, setProblems] = useState<Partial<Record<RowField, string>>>({});

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["clients", "hotel-team", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["clients", "team-phones", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["clients", "contacts", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["clients", "activity", ndid] });
    void queryClient.invalidateQueries({ queryKey: ["activity"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      if (member) {
        await clientTeamApi.update(ndid, member.id, {
          name,
          phone,
          locations,
          ...(password ? { password } : {}),
        });
        return null;
      }
      return clientTeamApi.add(ndid, [{ name, email, phone, password, locations }], { sendWelcome });
    },
    onSuccess: (result) => {
      if (result?.rejected) {
        setProblems(Object.fromEntries(result.problems.map((p) => [p.field, p.message])));
        return;
      }
      if (result?.failed.length) {
        toast.error(result.failed[0]!.message);
        return;
      }
      refresh();
      const created = result?.created[0];
      toast.success(
        member
          ? `Saved ${name || member.email}`
          : `Added ${name}. ${created && created.welcomeEmail !== "off" ? WELCOME_OUTCOME_TEXT[created.welcomeEmail] : "No email sent."}`,
      );
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    setProblems({});
    save.mutate();
  }

  const ready =
    name.trim() &&
    phone.trim() &&
    (editing || (email.trim() && password.length >= 8)) &&
    locations.length > 0 &&
    locations.every((l) => l.areas.length > 0);

  const field = (key: RowField, label: string, input: React.ReactNode, hint?: string) => (
    <Field data-invalid={Boolean(problems[key])}>
      <FieldLabel>{label}</FieldLabel>
      {input}
      {hint && !problems[key] && <FieldDescription>{hint}</FieldDescription>}
      <FieldError errors={problems[key] ? [{ message: problems[key] }] : []} />
    </Field>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${member?.name ?? member?.email}` : "Add a team member"}</DialogTitle>
            <DialogDescription>
              {editing
                ? "Changes apply the next time they sign in to the hotel dashboard."
                : `A login for ${team.hotelName ?? "this hotel"}'s dashboard. Choose the properties they work on and what they can use in each.`}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            {field(
              "name",
              "Full name",
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!editing} placeholder="Riya Sharma" />,
            )}
            {field(
              "phone",
              "Phone (WhatsApp)",
              <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" />,
              "A 10-digit number is saved as Indian (+91).",
            )}
            {field(
              "email",
              "Login email",
              <Input
                type="email"
                value={email}
                disabled={editing}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="riya@hotel.com"
              />,
              editing ? "The login email can't be changed." : undefined,
            )}
            {field(
              "password",
              editing ? "New password" : "Password",
              <div className="flex gap-1.5">
                <Input
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={editing ? "Leave empty to keep it" : "At least 8 characters"}
                  className="font-mono"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((s) => !s)}
                >
                  {showPassword ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Make a password"
                  title="Make a password"
                  onClick={() => {
                    setPassword(generatePassword());
                    setShowPassword(true);
                  }}
                >
                  <Wand2 aria-hidden />
                </Button>
              </div>,
              editing ? undefined : "Share it with them yourself: the email never contains it.",
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h3 className="text-sm font-semibold">Properties and access</h3>
              <span className="text-xs text-muted-foreground">Pick at least one area in each property</span>
            </div>
            <AccessEditor
              copyFrom={accessSources(team, member?.id)}
              properties={team.properties}
              areas={team.areas}
              value={locations}
              onChange={setLocations}
              invalid={Boolean(problems.locations)}
            />
            {problems.locations && (
              <p className="flex items-center gap-1.5 text-sm text-destructive">
                <CircleAlert className="size-4" aria-hidden />
                {problems.locations}
              </p>
            )}
          </div>

          {!editing && (
            <label className="flex items-start gap-2.5 rounded-lg border bg-muted/40 p-3 text-sm">
              <Checkbox checked={sendWelcome} onCheckedChange={(on) => setSendWelcome(Boolean(on))} />
              <span>
                Email them that their account is ready
                <span className="block text-xs text-muted-foreground">
                  The sign-in link (dashboard.eazotel.com) and their login email. Never the password.
                </span>
              </span>
            </label>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready || save.isPending}>
              {save.isPending && <LoaderCircle className="animate-spin" aria-hidden />}
              {editing ? "Save changes" : "Add member"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
