"use client";

import { ChevronRight, PackageSearch, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Quantity } from "@/components/stock/quantity";
import { StatusBadge } from "@/components/stock/status-badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatQty } from "@/lib/format";
import type { ProductOverview } from "@/lib/products/queries";
import { cn } from "@/lib/utils";

type Filter = "all" | "attention" | "low" | "out" | "retired";

const byName = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

const FILTERS: { value: Filter; label: string; match: (p: ProductOverview) => boolean }[] = [
  { value: "all", label: "All", match: (p) => p.isActive },
  { value: "attention", label: "Needs attention", match: (p) => p.isActive && p.status !== "ok" },
  { value: "low", label: "Low", match: (p) => p.isActive && p.status === "low" },
  { value: "out", label: "Out or below zero", match: (p) => p.isActive && (p.status === "out" || p.status === "negative") },
  { value: "retired", label: "Retired", match: (p) => !p.isActive },
];

export function StockList({ products }: { products: ProductOverview[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const counts = useMemo(
    () => Object.fromEntries(FILTERS.map((f) => [f.value, products.filter(f.match).length])) as Record<Filter, number>,
    [products],
  );

  const groups = useMemo(() => {
    const match = FILTERS.find((f) => f.value === filter)!.match;
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const visible = products.filter(
      (p) =>
        match(p) &&
        words.every((word) => `${p.name} ${p.categoryName} ${p.brand ?? ""} ${p.erpCode ?? ""}`.toLowerCase().includes(word)),
    );
    const byCategory = new Map<string, ProductOverview[]>();
    for (const product of visible) {
      byCategory.set(product.categoryName, [...(byCategory.get(product.categoryName) ?? []), product]);
    }
    // Categories keep their set order; names sort the way people read them (8mm, 9mm, 16mm, 19mm).
    return [...byCategory.entries()].map(([category, items]) => [category, items.sort((a, b) => byName.compare(a.name, b.name))] as const);
  }, [products, filter, query]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name, brand or code"
            className="h-9 pl-8"
            aria-label="Search products"
          />
        </div>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filter products">
          {FILTERS.filter((f) => f.value !== "retired" || counts.retired > 0).map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
                filter === f.value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {f.label}
              <span className={cn("tabular-nums text-xs", filter === f.value ? "opacity-80" : "opacity-70")}>
                {counts[f.value]}
              </span>
            </button>
          ))}
        </div>
      </div>

      {groups.length === 0 ? (
        <Card className="items-center gap-2 py-14 text-center">
          <PackageSearch className="size-8 text-muted-foreground" aria-hidden />
          <p className="font-medium">No products match</p>
          <p className="text-sm text-muted-foreground">Try a different search or filter.</p>
        </Card>
      ) : (
        groups.map(([category, items]) => (
          <Card key={category} className="gap-0 py-0">
            <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
              <h2 className="text-sm font-semibold">{category}</h2>
              <span className="text-xs text-muted-foreground">{items.length}</span>
            </div>
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Product</TableHead>
                  <TableHead className="text-right">In stock</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Alert at</TableHead>
                  <TableHead className="hidden sm:table-cell">Status</TableHead>
                  <TableHead className="w-8 pr-4">
                    <span className="sr-only">Open</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((product) => (
                  <TableRow key={product.id} className="group relative">
                    <TableCell className="max-w-0 pl-4 whitespace-normal">
                      <Link
                        href={`/stock/${product.id}`}
                        className="font-medium after:absolute after:inset-0 focus-visible:outline-none"
                      >
                        {product.name}
                      </Link>
                      {product.brand && <p className="text-xs text-muted-foreground">{product.brand}</p>}
                      <StatusBadge status={product.status} className="mt-1 sm:hidden" />
                    </TableCell>
                    <TableCell className="text-right align-top font-medium">
                      <Quantity
                        value={product.onHand}
                        unit={product.unit}
                        className={cn(product.status === "out" || product.status === "negative" ? "text-destructive" : "")}
                      />
                    </TableCell>
                    <TableCell className="hidden text-right align-top text-muted-foreground md:table-cell">
                      {formatQty(product.minLevel, product.unit)}
                    </TableCell>
                    <TableCell className="hidden align-top sm:table-cell">
                      <StatusBadge status={product.status} />
                    </TableCell>
                    <TableCell className="pr-4 align-top">
                      <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        ))
      )}
    </div>
  );
}
