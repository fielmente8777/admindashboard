"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { useCan } from "@/components/billing/billing-nav";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { businessCategoriesApi } from "@/lib/api/business-categories-api";
import type { Client } from "@/lib/api/clients-api";

const NONE = "__none";
const OTHER = "__other";

/**
 * A client's business category (hotel, resort, travel company ...), on the client's Profile tab.
 * "Other" adds the typed name to the list for every client. Needs clients.edit.
 */
export function BusinessCategoryCard({ client }: { client: Pick<Client, "ndid" | "businessCategory"> }) {
  const canEdit = useCan("clients.edit");
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["business-categories"], queryFn: () => businessCategoriesApi.list() });
  const current = client.businessCategory ?? NONE;
  const [choice, setChoice] = useState(current);
  const [other, setOther] = useState("");

  const categories = list.data?.categories ?? [];
  // hidden categories are listed only when the client already has one
  const items = [
    { value: NONE, label: "Not chosen" },
    ...categories
      .filter((c) => c.isActive || c.code === client.businessCategory)
      .map((c) => ({ value: c.code, label: c.isActive ? c.name : `${c.name} (hidden)` })),
    { value: OTHER, label: "Other (type it)" },
  ];
  const name = other.trim().replace(/\s+/g, " ");
  const changed = choice === OTHER ? name.length >= 2 : choice !== current;

  const save = useMutation({
    mutationFn: () =>
      businessCategoriesApi.setClient(
        client.ndid,
        choice === NONE ? null : choice === OTHER ? { name } : { code: choice },
      ),
    onSuccess: (result) => {
      queryClient.setQueryData(["clients", "one", client.ndid], (old: Client | undefined) =>
        old ? { ...old, businessCategory: result.businessCategory?.code ?? null } : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["clients", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["business-categories"] });
      void queryClient.invalidateQueries({ queryKey: ["activity"] });
      setChoice(result.businessCategory?.code ?? NONE);
      setOther("");
      toast.success(result.businessCategory ? `Category: ${result.businessCategory.name}` : "Category cleared");
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Business category</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (changed) save.mutate();
          }}
        >
          <Field className="w-64">
            <FieldLabel>Category</FieldLabel>
            <Select
              items={items}
              value={choice}
              disabled={!canEdit || list.isPending || save.isPending}
              onValueChange={(v) => v && setChoice(String(v))}
            >
              <SelectTrigger className="w-64" aria-label="Business category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {choice === OTHER && (
            <Field className="w-64">
              <FieldLabel htmlFor="category-other">New category</FieldLabel>
              <Input
                id="category-other"
                maxLength={60}
                value={other}
                onChange={(e) => setOther(e.target.value)}
                placeholder="e.g. Adventure camp"
                autoFocus
              />
            </Field>
          )}
          {canEdit && (
            <Button type="submit" disabled={!changed || save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Save
            </Button>
          )}
        </form>
        <FieldDescription className="mt-2">
          {choice === OTHER
            ? "Added to the list for every client (an existing one of the same name is reused)."
            : "The client can also change it in their dashboard (Settings → Profile)."}{" "}
          <Link href="/clients/categories" className="underline">
            Manage categories
          </Link>
        </FieldDescription>
      </CardContent>
    </Card>
  );
}
