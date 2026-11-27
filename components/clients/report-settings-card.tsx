"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileBarChart, Info, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  clientsApi,
  type ClientContacts,
  type ClientReportSettings,
  type PropertyReportSettings,
} from "@/lib/api/clients-api";
import { useAuthStore } from "@/stores/auth-store";

import { ContactInput } from "./contact-input";

function PropertyReportForm({
  ndid,
  label,
  data,
  property,
  contacts,
  canEdit,
}: {
  ndid: string;
  label: string;
  data: ClientReportSettings;
  property: PropertyReportSettings;
  contacts: ClientContacts | undefined;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [monthly, setMonthly] = useState(property.monthly);
  const [emails, setEmails] = useState<string[]>(property.emails ?? []);
  const dirty =
    monthly !== property.monthly || JSON.stringify(emails) !== JSON.stringify(property.emails ?? []);

  const save = useMutation({
    mutationFn: () => clientsApi.saveReportSettings(ndid, property.hid, { monthly, emails }),
    onSuccess: (view) => {
      queryClient.setQueryData(["clients", "report-settings", ndid], view);
      void queryClient.invalidateQueries({ queryKey: ["clients", "contacts", ndid] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(`Monthly report saved for ${label}.`);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {label}
          {!property.saved && (
            <Badge variant="outline" className="ml-2">
              Not set up
            </Badge>
          )}
        </p>
        <label className="flex items-center gap-2 text-sm">
          Send every month
          <Switch checked={monthly} onCheckedChange={setMonthly} disabled={!canEdit} aria-label={`${label}: monthly report`} />
        </label>
      </div>

      <Field>
        <FieldLabel htmlFor={`${property.hid}-report-emails`}>Send it to</FieldLabel>
        <ContactInput
          id={`${property.hid}-report-emails`}
          kind="email"
          value={emails}
          onChange={setEmails}
          suggestions={contacts?.emails ?? []}
          placeholder={
            data.defaultEmails.length ? `Default: ${data.defaultEmails.join(", ")}` : "Click to pick, or type an email"
          }
          disabled={!canEdit || !monthly}
        />
        <FieldDescription>
          {emails.length
            ? "Only these addresses get it (up to 10)."
            : `No one chosen: it goes to ${data.defaultEmails.join(" and ") || "the hotel email and the account holder"}.`}
          {property.updatedBy && (
            <>
              {" "}
              Last saved by {property.updatedBy.replace(/^admin:/, "")}
              {property.updatedAt ? ` on ${new Date(property.updatedAt).toLocaleDateString("en-IN")}` : ""}.
            </>
          )}
        </FieldDescription>
      </Field>

      {canEdit && (
        <div className="flex justify-end gap-2">
          <Button
            variant="outline"
            disabled={!dirty || save.isPending}
            onClick={() => {
              setMonthly(property.monthly);
              setEmails(property.emails ?? []);
            }}
          >
            Undo changes
          </Button>
          <Button disabled={(!dirty && property.saved) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <LoaderCircle data-icon="inline-start" className="animate-spin" aria-hidden />}
            Save report email
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * The monthly dashboard report (whole-dashboard PDF on the 1st of each month), per property:
 * on or off, and who gets it. The same settings the hotel sees under Reports → Monthly email.
 */
export function ReportSettingsCard({ ndid, hotelName }: { ndid: string; hotelName: string | null }) {
  const canEdit = useAuthStore((state) => state.user?.permissions.includes("clients.edit")) ?? false;
  const settings = useQuery({
    queryKey: ["clients", "report-settings", ndid],
    queryFn: () => clientsApi.getReportSettings(ndid),
  });
  const contacts = useQuery({
    queryKey: ["clients", "contacts", ndid],
    queryFn: () => clientsApi.getContacts(ndid),
    staleTime: 60_000,
  });

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <FileBarChart className="size-4 text-brand-orange" aria-hidden />
          Monthly report email
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          On the 1st of every month the hotel gets its whole-dashboard report as a PDF (leads, calls, Meta, Google).
          Properties with no leads last month are skipped. The hotel sees these settings under Reports.
        </p>
        {settings.isPending && <Skeleton className="h-32 w-full" />}
        {settings.error && <p className="text-sm text-destructive">{settings.error.message}</p>}
        {settings.data?.properties.length === 0 && (
          <p className="text-sm text-muted-foreground">This client has no properties.</p>
        )}
        {settings.data?.properties.map((property) => (
          <PropertyReportForm
            // a fresh form after every save
            key={`${property.hid}:${property.updatedAt}:${property.saved}`}
            ndid={ndid}
            label={property.name ?? `${hotelName ?? "Property"} (${property.hid})`}
            data={settings.data}
            property={property}
            contacts={contacts.data}
            canEdit={canEdit}
          />
        ))}
        {!canEdit && settings.data && (
          <p className="text-xs text-muted-foreground">Only staff who can edit clients can change these.</p>
        )}
      </CardContent>
    </Card>
  );
}
