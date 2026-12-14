"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { businessCategoriesApi, type AdminBusinessCategory } from "@/lib/api/business-categories-api";

import { BackLink } from "./back-link";

const ADDED_BY: Record<AdminBusinessCategory["addedBy"]["kind"], string> = {
  seed: "Default",
  staff: "Eazotel",
  client: "A client (Other)",
};

/**
 * Business categories: what kind of business each client is (hotel, resort, travel company ...).
 * Clients pick from the active ones; "Other" in the dashboard adds a new one, listed here.
 * Rename, reorder or hide them; the code stays, so clients keep theirs.
 */
export function BusinessCategoriesPage() {
  const canEdit = useCan("clients.edit");
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminBusinessCategory | "new" | null>(null);
  const list = useQuery({ queryKey: ["business-categories"], queryFn: () => businessCategoriesApi.list() });

  const toggle = useMutation({
    mutationFn: (c: AdminBusinessCategory) => businessCategoriesApi.update(c.code, { isActive: !c.isActive }),
    onSuccess: (c) => {
      void queryClient.invalidateQueries({ queryKey: ["business-categories"] });
      toast.success(c.isActive ? `${c.name} is offered again` : `${c.name} is hidden from the list`);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <>
      <BackLink />
      <PageHeader
        title="Business categories"
        description="What kind of business each client is. Clients pick one in their dashboard (Settings → Profile); a name typed under Other is added here. Hidden ones aren't offered, but clients that have one keep it."
        action={
          canEdit && (
            <Button onClick={() => setEditing("new")}>
              <Plus aria-hidden />
              Add category
            </Button>
          )
        }
      />

      {list.isPending && <TableLoading />}
      {list.error && <LoadFailed error={list.error} onRetry={() => void list.refetch()} />}
      {list.data && (
        <>
          <p className="mb-3 text-sm text-muted-foreground">
            {list.data.withoutCategory} client{list.data.withoutCategory === 1 ? " hasn't" : "s haven't"} chosen one yet.
          </p>
          <div className="rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Category</TableHead>
                  <TableHead>Clients</TableHead>
                  <TableHead>Added by</TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Offered</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.categories.map((c) => (
                  <TableRow key={c.code}>
                    <TableCell>
                      <span className="font-medium">{c.name}</span>
                      <div className="font-mono text-[11px] text-muted-foreground">{c.code}</div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {c.clients ? (
                        <Link href={`/clients?category=${encodeURIComponent(c.code)}`} className="hover:underline">
                          {c.clients}
                        </Link>
                      ) : (
                        0
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {ADDED_BY[c.addedBy.kind]}
                      {c.addedBy.email && <div className="text-xs text-muted-foreground">{c.addedBy.email}</div>}
                    </TableCell>
                    <TableCell className="text-sm">{c.sortOrder}</TableCell>
                    <TableCell>
                      {canEdit ? (
                        <Switch
                          checked={c.isActive}
                          disabled={toggle.isPending}
                          onCheckedChange={() => toggle.mutate(c)}
                          aria-label={`Offer ${c.name}`}
                        />
                      ) : c.isActive ? (
                        <Badge variant="secondary">Yes</Badge>
                      ) : (
                        <Badge variant="outline">Hidden</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {canEdit && (
                        <Button size="sm" variant="outline" onClick={() => setEditing(c)}>
                          <Pencil aria-hidden />
                          Edit
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {editing && <CategoryDialog category={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CategoryDialog({ category, onClose }: { category: AdminBusinessCategory | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(category?.name ?? "");
  const [order, setOrder] = useState(category ? String(category.sortOrder) : "");
  const sortOrder = order.trim() === "" ? undefined : Number(order);
  const valid = name.trim().length >= 2 && (sortOrder === undefined || (Number.isInteger(sortOrder) && sortOrder >= 0));

  const save = useMutation({
    mutationFn: () =>
      category
        ? businessCategoriesApi.update(category.code, {
            ...(name.trim() !== category.name ? { name: name.trim() } : {}),
            ...(sortOrder !== undefined && sortOrder !== category.sortOrder ? { sortOrder } : {}),
          })
        : businessCategoriesApi.create(name.trim(), sortOrder),
    onSuccess: (c) => {
      void queryClient.invalidateQueries({ queryKey: ["business-categories"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      toast.success(category ? `${c.name} saved` : `${c.name} added`);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });
  const unchanged = category !== null && name.trim() === category.name && (sortOrder ?? category.sortOrder) === category.sortOrder;

  return (
    <Dialog open onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? `Edit ${category.name}` : "Add a business category"}</DialogTitle>
          <DialogDescription>
            {category
              ? "Clients keep this category; they see the new name."
              : "Clients can pick it in their dashboard and at sign-up."}
          </DialogDescription>
        </DialogHeader>
        <form
          id="category-form"
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid && !unchanged) save.mutate();
          }}
        >
          <Field>
            <FieldLabel htmlFor="category-name">Name</FieldLabel>
            <Input id="category-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <Field>
            <FieldLabel htmlFor="category-order">Order</FieldLabel>
            <Input
              id="category-order"
              inputMode="numeric"
              value={order}
              onChange={(e) => setOrder(e.target.value.replace(/[^\d]/g, ""))}
              placeholder="e.g. 25"
            />
            <FieldDescription>Lower comes first. The defaults use 10, 20, 30 ...; new ones 1000.</FieldDescription>
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={save.isPending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="category-form" disabled={!valid || unchanged || save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
            {category ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
