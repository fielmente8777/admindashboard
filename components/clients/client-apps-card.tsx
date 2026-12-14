"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, Check, Copy, KeyRound, Link2, Loader2, PlugZap } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  clientIntegrationsApi,
  type DisconnectableApp,
  type ExotelKeys,
  type IntegrationApp,
  type IntegrationState,
  type MetaPropertyPage,
  type PropertyIntegrations,
} from "@/lib/api/client-integrations-api";
import { propertyLabel, type Client } from "@/lib/api/clients-api";

import { OpenAccountButton } from "./open-account-button";

type ClientInfo = Pick<Client, "ndid" | "hotelName" | "properties">;

/**
 * slug: the app's page in the hotel dashboard (/integration/<slug>).
 * card: the card further down this tab where staff link it themselves.
 * Apps without a card need the hotel's own Google / Meta / mail login: staff open the hotel's
 * dashboard on that app's page and connect it there with the hotel.
 */
const APPS: { app: IntegrationApp; name: string; slug: string; card?: { id: string; label: string } }[] = [
  { app: "whatsapp", name: "WhatsApp Business", slug: "whatsapp" },
  { app: "meta_leads", name: "Meta lead ads", slug: "meta-lead-ads", card: { id: "client-meta-pages", label: "Link a page" } },
  { app: "exotel", name: "Exotel calls", slug: "exotel" },
  { app: "gmail", name: "Gmail", slug: "gmail" },
  { app: "google_ads", name: "Google Ads", slug: "google-ads", card: { id: "client-google-ads", label: "Link an account" } },
  { app: "google_analytics", name: "Google Analytics", slug: "google-analytics" },
  { app: "google_business", name: "Google Business Profile", slug: "google-business-profile" },
  { app: "sender_email", name: "Send from own email", slug: "send-from-your-email" },
];

const scrollToCard = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

const DISCONNECTABLE: DisconnectableApp[] = ["whatsapp", "meta_leads", "exotel", "gmail", "google_analytics"];

/** What disconnecting really stops, said before it happens. */
function disconnectText(app: DisconnectableApp, state: IntegrationState): string {
  switch (app) {
    case "meta_leads": {
      const pages = ((state.details.pages as MetaPropertyPage[] | undefined) ?? []).map((p) => p.name ?? p.pageId);
      return `New leads from ${pages.length ? pages.join(", ") : "its Facebook pages"} stop reaching this property. Pages Eazotel holds for other clients keep their links. Leads already saved stay.`;
    }
    case "whatsapp":
      return "The number is taken off the WhatsApp Cloud API and Meta stops sending its messages to Eazotel (the same as the hotel's own Disconnect). A coexistence number must also be disconnected in the WhatsApp Business app.";
    case "exotel":
      return "Calls from the dashboard stop for this property. When no other property of the client uses Exotel, its keys are deleted too, and connecting again needs the API key, token and SID from my.exotel.com.";
    case "gmail":
      return "The mailbox stops syncing. Emails already synced stay.";
    case "google_analytics":
      return "The Analytics property is unlinked; website numbers stop on the dashboard.";
  }
}

/**
 * The client page's "Connected apps": every app of each property, read from the apps' own records
 * (exactly what the hotel's Integrations page shows), with Disconnect, Exotel keys and a Sign in
 * with Meta link. Reading needs clients.view; changes need clients.integrations.
 */
export function ClientAppsCard({ client }: { client: ClientInfo }) {
  const canManage = useCan("clients.integrations");
  const canLinkPages = useCan("meta_pages.manage");
  const canLinkAds = useCan("google_ads.manage");
  const [hid, setHid] = useState(client.properties[0]?.hid ?? "");
  const [disconnecting, setDisconnecting] = useState<{ app: DisconnectableApp; state: IntegrationState } | null>(null);
  const [exotelOpen, setExotelOpen] = useState(false);
  const [metaLink, setMetaLink] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ["client-integrations", client.ndid],
    queryFn: () => clientIntegrationsApi.get(client.ndid),
  });
  const property: PropertyIntegrations | undefined =
    query.data?.properties.find((p) => p.hid === hid) ?? query.data?.properties[0];
  const caps = query.data?.capabilities;

  const link = useMutation({
    mutationFn: () => clientIntegrationsApi.metaSignInLink(client.ndid, property!.hid),
    onSuccess: (data) => setMetaLink(data.url),
    onError: (error) => toast.error(error.message),
  });

  const items = client.properties.map((p) => ({ value: p.hid, label: propertyLabel(p, client.hotelName) }));

  return (
    <Card className="mb-4">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Connected apps</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              The same status the hotel sees on its Integrations page, read from each app itself. Apps that need the
              hotel&apos;s own Google or Meta login are connected in the hotel&apos;s dashboard: <b>Connect</b> opens it
              on that app&apos;s page.
              {!canManage && " Disconnecting and Exotel keys need the \"Manage client integrations\" permission."}
            </p>
          </div>
          {items.length > 1 && (
            <Select items={items} value={property?.hid ?? hid} onValueChange={(v) => v && setHid(v)}>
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
        </div>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : query.error ? (
          <p className="text-sm text-destructive">{query.error.message}</p>
        ) : !property ? (
          <p className="text-sm text-muted-foreground">This client has no properties.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>App</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Connected to</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {APPS.map(({ app, name, slug, card }) => {
                  const state = property.apps[app];
                  if (!state) return null;
                  const disconnectable = (DISCONNECTABLE as string[]).includes(app);
                  const whatsappOff = app === "whatsapp" && !caps?.whatsappDisconnect;
                  return (
                    <TableRow key={app}>
                      <TableCell className="font-medium">
                        {name}
                        {state.level === "account" && (
                          <div className="text-[11px] font-normal text-muted-foreground">whole account</div>
                        )}
                      </TableCell>
                      <TableCell>
                        {state.connected ? (
                          <Badge variant="secondary" className="gap-1 text-emerald-700">
                            <Check className="size-3" aria-hidden /> Connected
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground">
                            Not connected
                          </Badge>
                        )}
                        {state.managedBy === "eazotel" && (
                          <Badge variant="outline" className="ml-1">
                            by Eazotel
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="max-w-md text-sm">
                        <div className="truncate">{state.summary ?? "—"}</div>
                        {state.warnings.map((w) => (
                          <p key={w.code} className="mt-1 flex items-start gap-1 text-xs text-amber-700">
                            <AlertTriangle className="mt-px size-3 shrink-0" aria-hidden />
                            {w.message}
                          </p>
                        ))}
                        {app === "exotel" && canManage && caps && !caps.exotelKeys && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Saving keys here needs EXOTEL_ENCRYPTION_SECRET on the backend; until then add them in the
                            hotel&apos;s dashboard.
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-2">
                          {canManage && app === "exotel" && caps?.exotelKeys && (
                            <Button size="sm" variant={state.connected ? "outline" : "default"} onClick={() => setExotelOpen(true)}>
                              <KeyRound aria-hidden />
                              {state.connected ? "Replace keys" : "Connect"}
                            </Button>
                          )}
                          {canManage && app === "meta_leads" && caps?.metaSignIn && (
                            <Button size="sm" variant="outline" disabled={link.isPending} onClick={() => link.mutate()}>
                              {link.isPending ? <Loader2 className="animate-spin" aria-hidden /> : <Link2 aria-hidden />}
                              Sign-in link
                            </Button>
                          )}
                          {card && ((app === "meta_leads" && canLinkPages) || (app === "google_ads" && canLinkAds)) && (
                            <Button size="sm" variant={state.connected ? "outline" : "default"} onClick={() => scrollToCard(card.id)}>
                              <ArrowDown aria-hidden />
                              {state.connected ? "Manage" : card.label}
                            </Button>
                          )}
                          {!state.connected && !card && !(app === "exotel" && canManage && caps?.exotelKeys) && (
                            <OpenAccountButton
                              ndid={client.ndid}
                              hotelName={client.hotelName}
                              hid={property.hid}
                              integration={slug}
                              label="Connect"
                              size="sm"
                            />
                          )}
                          {canManage && disconnectable && state.connected && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-destructive"
                              disabled={whatsappOff}
                              title={whatsappOff ? "Needs META_SYSTEM_USER_TOKEN on the backend" : undefined}
                              onClick={() => setDisconnecting({ app: app as DisconnectableApp, state })}
                            >
                              <PlugZap aria-hidden />
                              Disconnect
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        {caps && !caps.metaSignIn && (
          <p className="mt-3 text-xs text-muted-foreground">
            Sign in with Meta still runs on the old backend: the hotel connects Meta from its dashboard (or open their
            dashboard and do it with them).
          </p>
        )}
      </CardContent>

      {disconnecting && property && (
        <DisconnectDialog
          ndid={client.ndid}
          property={property}
          propertyName={property.name ?? `${client.hotelName ?? "Property"} (${property.hid})`}
          app={disconnecting.app}
          state={disconnecting.state}
          onClose={() => setDisconnecting(null)}
        />
      )}
      {exotelOpen && property && (
        <ExotelKeysDialog ndid={client.ndid} hid={property.hid} onClose={() => setExotelOpen(false)} />
      )}
      {metaLink && <MetaLinkDialog url={metaLink} onClose={() => setMetaLink(null)} />}
    </Card>
  );
}

function DisconnectDialog({
  ndid,
  property,
  propertyName,
  app,
  state,
  onClose,
}: {
  ndid: string;
  property: PropertyIntegrations;
  propertyName: string;
  app: DisconnectableApp;
  state: IntegrationState;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const name = APPS.find((a) => a.app === app)?.name ?? app;
  const run = useMutation({
    mutationFn: () => clientIntegrationsApi.disconnect(ndid, property.hid, app),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ["client-integrations", ndid] });
      void queryClient.invalidateQueries({ queryKey: ["meta-pages"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(result.message);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Disconnect {name} from {propertyName}?
          </DialogTitle>
          <DialogDescription>{disconnectText(app, state)}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={run.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Disconnect
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const EXOTEL_FIELDS: { key: keyof ExotelKeys; label: string; hint?: string }[] = [
  { key: "apiKey", label: "API key" },
  { key: "authToken", label: "API token" },
  { key: "accountSID", label: "Account SID" },
  { key: "subDomain", label: "Subdomain", hint: "api.exotel.com, or api.in.exotel.com for the Mumbai cluster" },
  { key: "virtualNumber", label: "Virtual number", hint: "the Exotel number calls go out from" },
];

function ExotelKeysDialog({ ndid, hid, onClose }: { ndid: string; hid: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [keys, setKeys] = useState<ExotelKeys>({ apiKey: "", authToken: "", accountSID: "", subDomain: "api.exotel.com", virtualNumber: "" });
  const complete = EXOTEL_FIELDS.every((f) => keys[f.key].trim());
  const save = useMutation({
    mutationFn: () => clientIntegrationsApi.saveExotelKeys(ndid, hid, keys),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["client-integrations", ndid] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success("Exotel keys saved. Calls work for this property.");
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Exotel keys</DialogTitle>
          <DialogDescription>
            From my.exotel.com → Settings → API. One set of keys per client; saving replaces the old ones for every
            property. They are never shown again.
          </DialogDescription>
        </DialogHeader>
        <form
          id="exotel-keys"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (complete) save.mutate();
          }}
        >
          {EXOTEL_FIELDS.map((f) => (
            <Field key={f.key}>
              <FieldLabel htmlFor={`exotel-${f.key}`}>{f.label}</FieldLabel>
              <Input
                id={`exotel-${f.key}`}
                autoComplete="off"
                value={keys[f.key]}
                onChange={(e) => setKeys((k) => ({ ...k, [f.key]: e.target.value }))}
                disabled={save.isPending}
              />
              {f.hint && <FieldDescription>{f.hint}</FieldDescription>}
            </Field>
          ))}
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="exotel-keys" disabled={!complete || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Save keys
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MetaLinkDialog({ url, onClose }: { url: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Sign in with Meta link</DialogTitle>
          <DialogDescription>
            Send it to the hotel. Whoever opens it signs in with Facebook, and the pages they tick send their leads to
            this property. It works for 3 days.
          </DialogDescription>
        </DialogHeader>
        <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Sign-in link" />
        <DialogFooter>
          <Button
            onClick={() => {
              void navigator.clipboard.writeText(url).then(() => {
                setCopied(true);
                toast.success("Link copied");
              });
            }}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            Copy link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
