"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { useForm, type FieldNamesMarkedBoolean } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { LoadFailed, TableLoading } from "@/components/layout/page-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api/api-client";
import {
  clientBulkApi,
  clientsApi,
  type Client,
  type ClientChanges,
  type TrashInfo,
} from "@/lib/api/clients-api";
import { formatDay } from "@/lib/api/subscriptions-api";
import { useAuthStore } from "@/stores/auth-store";

import { BackLink } from "./back-link";
import { DeleteClientCard } from "./delete-client-card";
import { PaymentsTable } from "@/components/billing/billing-overview-page";
import { useCan } from "@/components/billing/billing-nav";
import { AppsCard } from "@/components/subscriptions/apps-card";
import { SubscriptionCard } from "@/components/subscriptions/subscription-card";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BookingEngineCard } from "@/components/clients/booking-engine-card";
import { GuestRequestsCard } from "@/components/clients/guest-requests-card";

import { ClientActivity } from "./client-activity";
import { BusinessCategoryCard } from "./business-category-card";
import { ClientAppsCard } from "./client-apps-card";
import { ClientIntegrations } from "./client-integrations";
import { ClientTradeAccess } from "./client-trade-access";
import { AccountCard, ClientHeader, ClientKpis, PropertiesGrid } from "./client-summary";
import { LeadAlertsCard } from "./lead-alerts-card";
import { ClientTeamCard } from "./team/client-team-card";
import { ClientViewersCard } from "./team/client-viewers-card";
import { ReportSettingsCard } from "./report-settings-card";
import { TeamPhonesCard } from "./team-phones-card";
import { WhatsappWalletCard } from "./whatsapp-wallet-card";
import { ServicesCard } from "./services-card";

const email = z
  .string()
  .trim()
  .max(254)
  .refine(
    (value) => value === "" || z.email().safeParse(value).success,
    "Enter a valid email address",
  );

const propertySchema = z.object({
  name: z.string().trim().max(120),
  city: z.string().trim().max(80),
  state: z.string().trim().max(80),
  country: z.string().trim().max(80),
  pinCode: z.string().trim().max(20),
});

const clientSchema = z.object({
  hotelDescription: z.string().trim().max(2000),
  hotelEmail: email,
  hotelPhone: z.string().trim().max(30),
  marketingEmail: email,
  properties: z.record(z.string(), propertySchema),
});

type ClientForm = z.infer<typeof clientSchema>;

// Property ids are digits, and react-hook-form reads a digit path segment as an array index.
const formKey = (hid: string) => `h${hid}`;
const hidOf = (key: string) => key.slice(1);
type PropertyKey = keyof z.infer<typeof propertySchema>;

const PROPERTY_FIELDS: { key: PropertyKey; label: string }[] = [
  { key: "name", label: "Property name" },
  { key: "city", label: "City" },
  { key: "state", label: "State" },
  { key: "country", label: "Country" },
  { key: "pinCode", label: "PIN code" },
];

function toForm(client: Client): ClientForm {
  return {
    hotelDescription: client.hotelDescription ?? "",
    hotelEmail: client.hotelEmail ?? "",
    hotelPhone: client.hotelPhone ?? "",
    marketingEmail: client.marketingEmail ?? "",
    properties: Object.fromEntries(
      client.properties.map((p) => [
        formKey(p.hid),
        {
          name: p.name ?? "",
          city: p.city ?? "",
          state: p.state ?? "",
          country: p.country ?? "",
          pinCode: p.pinCode ?? "",
        },
      ]),
    ),
  };
}

/** Only what the person touched, so two staff editing different fields don't overwrite each other. */
function changedFields(
  values: ClientForm,
  dirty: Partial<FieldNamesMarkedBoolean<ClientForm>>,
): ClientChanges {
  const changes: ClientChanges = {};
  for (const key of [
    "hotelDescription",
    "hotelEmail",
    "hotelPhone",
    "marketingEmail",
  ] as const) {
    if (dirty[key]) changes[key] = values[key];
  }
  for (const [property, fields] of Object.entries(dirty.properties ?? {})) {
    for (const [key, isDirty] of Object.entries(fields ?? {})) {
      if (!isDirty) continue;
      changes.properties ??= {};
      (changes.properties[hidOf(property)] ??= {})[key as PropertyKey] =
        values.properties[property]?.[key as PropertyKey];
    }
  }
  return changes;
}

function ClientEditor({ client }: { client: Client }) {
  const queryClient = useQueryClient();
  const canEdit =
    useAuthStore((state) => state.user?.permissions.includes("clients.edit")) ??
    false;
  const form = useForm<ClientForm>({
    resolver: zodResolver(clientSchema),
    defaultValues: toForm(client),
  });
  const { errors, isDirty } = form.formState;

  const save = useMutation({
    mutationFn: (values: ClientForm) =>
      clientsApi.update(
        client.ndid,
        changedFields(values, form.formState.dirtyFields),
      ),
    onSuccess: (saved) => {
      queryClient.setQueryData(["clients", "one", client.ndid], saved);
      void queryClient.invalidateQueries({ queryKey: ["clients", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      form.reset(toForm(saved));
      toast.success("Saved");
    },
  });

  const text = (
    name: Parameters<typeof form.register>[0],
    label: string,
    error?: { message?: string },
    type = "text",
  ) => (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <Input
        id={name}
        type={type}
        disabled={!canEdit}
        aria-invalid={Boolean(error)}
        {...form.register(name)}
      />
      <FieldError errors={[error]} />
    </Field>
  );

  return (
    <form
      onSubmit={form.handleSubmit((values) => save.mutate(values))}
      noValidate
      className="space-y-4"
    >
      <Card>
        <CardHeader>
          <CardTitle>Hotel profile</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {text("hotelEmail", "Hotel email", errors.hotelEmail, "email")}
          {text("hotelPhone", "Hotel phone", errors.hotelPhone, "tel")}
          {text(
            "marketingEmail",
            "Marketing email",
            errors.marketingEmail,
            "email",
          )}
          <Field
            className="sm:col-span-2"
            data-invalid={Boolean(errors.hotelDescription)}
          >
            <FieldLabel htmlFor="hotelDescription">Description</FieldLabel>
            <textarea
              id="hotelDescription"
              rows={4}
              disabled={!canEdit}
              className="w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50"
              {...form.register("hotelDescription")}
            />
            <FieldError errors={[errors.hotelDescription]} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Properties</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {client.properties.length === 0 && (
            <p className="text-sm text-muted-foreground">
              This client has no properties.
            </p>
          )}
          {client.properties.map((property) => (
            <fieldset key={property.hid} className="space-y-3">
              <legend className="mb-2 text-sm font-medium">
                {property.name ?? "Unnamed property"}{" "}
                <span className="font-mono text-xs text-muted-foreground">
                  hid {property.hid}
                </span>
              </legend>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {PROPERTY_FIELDS.map(({ key, label }) => (
                  <Field key={key}>
                    <FieldLabel htmlFor={`p-${property.hid}-${key}`}>
                      {label}
                    </FieldLabel>
                    <Input
                      id={`p-${property.hid}-${key}`}
                      disabled={!canEdit}
                      {...form.register(
                        `properties.${formKey(property.hid)}.${key}`,
                      )}
                    />
                    {key === "name" && (
                      <FieldDescription>
                        What the dashboards show for this property, not its
                        street address.
                      </FieldDescription>
                    )}
                  </Field>
                ))}
              </div>
            </fieldset>
          ))}
        </CardContent>
      </Card>

      {save.error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {save.error.message}
        </p>
      )}

      {canEdit && (
        <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
          <Button
            type="button"
            variant="outline"
            disabled={!isDirty || save.isPending}
            onClick={() => form.reset()}
          >
            Undo changes
          </Button>
          <Button type="submit" disabled={!isDirty || save.isPending}>
            {save.isPending && (
              <LoaderCircle
                data-icon="inline-start"
                className="animate-spin"
                aria-hidden
              />
            )}
            Save changes
          </Button>
        </div>
      )}
    </form>
  );
}

/** Shown on a client in the trash: who moved it, why, and a way back. */
function TrashBanner({ ndid, trash }: { ndid: string; trash: TrashInfo }) {
  const canTrash = useAuthStore((state) => state.user?.permissions.includes("clients.trash")) ?? false;
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () => clientBulkApi.run("restore", [ndid]),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["clients"] });
      void queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
      const [row] = result.results;
      if (row?.ok) toast.success(row.note ? `Restored. ${row.note}` : "Restored: back in the lists, subscription resumed");
      else toast.error(row?.message ?? "Could not restore this client");
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <p>
        <span className="font-semibold">In the trash</span> since {formatDay(trash.trashedAt)}, moved by {trash.by}
        {trash.reason ? ` (${trash.reason})` : ""}. Hidden from every list
        {trash.pausedSubscription ? ", subscription paused" : ""}; nothing is deleted.
      </p>
      {canTrash && (
        <Button size="sm" variant="outline" disabled={restore.isPending} onClick={() => restore.mutate()}>
          Restore
        </Button>
      )}
    </div>
  );
}

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "team", label: "Team" },
  { id: "billing", label: "Plan & billing" },
  { id: "alerts", label: "Alerts & reports" },
  { id: "engine", label: "Booking engine" },
  { id: "grm", label: "Guest requests" },
  { id: "integrations", label: "Integrations" },
  { id: "trade", label: "Trade data" },
  { id: "profile", label: "Profile" },
  { id: "activity", label: "Activity" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/**
 * One client, top to bottom in the order staff need it: who it is and its state (header and
 * five numbers), then one tab per job. The tab lives in the URL (?tab=team), so a link opens
 * the right place and Back works.
 */
export function ClientPage() {
  const { ndid } = useParams<{ ndid: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const tab: TabId = TABS.some((t) => t.id === requested) ? (requested as TabId) : "overview";
  const canSeeServices = useAuthStore((state) =>
    state.user?.permissions.includes("subscriptions.view"),
  );
  const client = useQuery({
    queryKey: ["clients", "one", ndid],
    queryFn: () => clientsApi.get(ndid),
  });

  const openTab = (next: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "overview") params.delete("tab");
    else params.set("tab", next);
    const query = params.toString();
    router.replace(`${pathname}${query ? `?${query}` : ""}`, { scroll: false });
  };

  const back = <BackLink />;

  if (client.isPending) return <TableLoading />;
  if (client.error) {
    const missing =
      client.error instanceof ApiError &&
      client.error.code === "CLIENT_NOT_FOUND";
    return (
      <>
        {back}
        {missing ? (
          <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
            This client doesn&apos;t exist, or none of its properties are
            assigned to you.
          </p>
        ) : (
          <LoadFailed
            error={client.error}
            onRetry={() => void client.refetch()}
          />
        )}
      </>
    );
  }

  const data = client.data;
  return (
    <>
      {back}
      {data.trash && <TrashBanner ndid={data.ndid} trash={data.trash} />}
      <ClientHeader client={data} />
      <ClientKpis client={data} onOpen={openTab} />

      <Tabs value={tab} onValueChange={(value) => openTab(String(value))} className="gap-5">
        <div className="-mx-4 overflow-x-auto border-b px-4 md:-mx-6 md:px-6">
          <TabsList variant="line" className="h-10">
            {TABS.filter((t) => t.id !== "billing" || canSeeServices).map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="px-3">
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="overview">
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div>
              <AccountCard client={data} />
              <PropertiesGrid client={data} />
            </div>
            <div>
              {canSeeServices && <ServicesCard ndid={data.ndid} hotelName={data.hotelName} />}
              <WhatsappWalletCard ndid={data.ndid} />
              <ClientActivity ndid={data.ndid} compact />
            </div>
          </div>
        </TabsContent>

        <TabsContent value="team">
          <ClientTeamCard ndid={data.ndid} />
          <ClientViewersCard ndid={data.ndid} />
          <TeamPhonesCard ndid={data.ndid} />
        </TabsContent>

        {canSeeServices && (
          <TabsContent value="billing">
            <SubscriptionCard ndid={data.ndid} />
            <AppsCard ndid={data.ndid} />
            <ClientPayments ndid={data.ndid} />
          </TabsContent>
        )}

        <TabsContent value="alerts">
          <LeadAlertsCard ndid={data.ndid} hotelName={data.hotelName} />
          <ReportSettingsCard ndid={data.ndid} hotelName={data.hotelName} />
        </TabsContent>

        <TabsContent value="engine">
          <BookingEngineCard ndid={data.ndid} hotelName={data.hotelName} properties={data.properties} />
        </TabsContent>

        <TabsContent value="grm">
          <GuestRequestsCard ndid={data.ndid} hotelName={data.hotelName} properties={data.properties} />
        </TabsContent>

        <TabsContent value="integrations">
          <ClientAppsCard client={data} />
          <ClientIntegrations client={data} />
        </TabsContent>

        <TabsContent value="trade">
          <ClientTradeAccess client={data} />
        </TabsContent>

        <TabsContent value="profile">
          <p className="mb-4 text-xs text-muted-foreground">
            The hotel name, domain and login email can&apos;t be changed here yet. Currency: {data.currency ?? "not set"}.
          </p>
          <BusinessCategoryCard key={`category-${data.ndid}`} client={data} />
          <ClientEditor key={data.ndid} client={data} />
          <div className="mt-8">
            <h2 className="mb-3 text-sm font-semibold text-destructive">Danger zone</h2>
            <DeleteClientCard ndid={data.ndid} hotelName={data.hotelName} />
          </div>
        </TabsContent>

        <TabsContent value="activity">
          <ClientActivity ndid={data.ndid} />
        </TabsContent>
      </Tabs>
    </>
  );
}

/** The hotel's payments, for staff with billing.view. */
function ClientPayments({ ndid }: { ndid: string }) {
  const canSeeBilling = useCan("billing.view");
  return canSeeBilling ? <PaymentsTable ndid={ndid} title="Plan payments" /> : null;
}
