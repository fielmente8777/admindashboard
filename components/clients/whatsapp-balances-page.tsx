"use client";

import { useQuery } from "@tanstack/react-query";
import { PlusCircle } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { useCan } from "@/components/billing/billing-nav";
import { LoadFailed, PageHeader, TableLoading } from "@/components/layout/page-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SearchBox } from "@/components/ui/search-box";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { rupees, whatsappWalletApi, type WalletAccount } from "@/lib/api/whatsapp-wallet-api";

import { AdjustDialog } from "./whatsapp-wallet-card";

type Show = "all" | "low" | "empty";

/** Every client's WhatsApp number with its balance, lowest first, so the team tops up before sends stop. */
export function WhatsappBalancesPage() {
  const canChange = useCan("whatsapp.wallet");
  const list = useQuery({ queryKey: ["whatsapp-wallet", "accounts"], queryFn: () => whatsappWalletApi.accounts() });
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [adding, setAdding] = useState<WalletAccount | null>(null);

  const counts = useMemo(() => {
    const items = list.data ?? [];
    return {
      all: items.length,
      low: items.filter((a) => a.low && a.wallet.balance > 0).length,
      empty: items.filter((a) => a.wallet.balance <= 0).length,
    };
  }, [list.data]);

  const rows = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return (list.data ?? []).filter((a) => {
      if (show === "low" && !(a.low && a.wallet.balance > 0)) return false;
      if (show === "empty" && a.wallet.balance > 0) return false;
      const text = [a.hotelName, a.propertyName, a.phone, a.ndid, a.hid].join(" ").toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [list.data, search, show]);

  const filters: { id: Show; label: string }[] = [
    { id: "all", label: `All (${counts.all})` },
    { id: "low", label: `Low (${counts.low})` },
    { id: "empty", label: `Empty (${counts.empty})` },
  ];

  return (
    <>
      <PageHeader
        title="WhatsApp balance"
        description="Each WhatsApp number's balance, lowest first. When it reaches ₹0, templates and campaigns stop sending."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchBox onSearch={setSearch} placeholder="Hotel, property or number" className="w-full sm:w-72" />
        {filters.map((f) => (
          <Button key={f.id} size="sm" variant={show === f.id ? "default" : "outline"} onClick={() => setShow(f.id)}>
            {f.label}
          </Button>
        ))}
      </div>

      {list.isPending ? (
        <TableLoading />
      ) : list.error ? (
        <LoadFailed error={list.error} onRetry={() => void list.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Hotel</TableHead>
                <TableHead>Number</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead className="text-right">Used</TableHead>
                <TableHead>Last top-up</TableHead>
                {canChange && <TableHead />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={canChange ? 6 : 5} className="py-10 text-center text-muted-foreground">
                    No numbers match.
                  </TableCell>
                </TableRow>
              )}
              {rows.map((a) => (
                <TableRow key={a.accountId}>
                  <TableCell>
                    <Link href={`/clients/${encodeURIComponent(a.ndid)}`} className="font-medium hover:underline">
                      {a.hotelName ?? a.ndid}
                    </Link>
                    {a.propertyName && a.propertyName !== a.hotelName && (
                      <p className="text-xs text-muted-foreground">{a.propertyName}</p>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {a.phone ?? "—"}
                    {!a.connected && (
                      <Badge variant="outline" className="ml-2">
                        Disconnected
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <span className="font-semibold tabular-nums">{rupees(a.wallet.balance)}</span>
                    {a.wallet.balance <= 0 ? (
                      <Badge variant="destructive" className="ml-2">
                        Empty
                      </Badge>
                    ) : a.low ? (
                      <Badge variant="destructive" className="ml-2">
                        Low
                      </Badge>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{rupees(a.wallet.totalUsed)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {a.wallet.lastRechargeAt ? formatDateTime(a.wallet.lastRechargeAt) : "—"}
                  </TableCell>
                  {canChange && (
                    <TableCell className="text-right">
                      <Button size="sm" variant="outline" onClick={() => setAdding(a)}>
                        <PlusCircle className="size-4" /> Add
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {adding && <AdjustDialog ndid={adding.ndid} account={adding} direction="add" onClose={() => setAdding(null)} />}
    </>
  );
}
