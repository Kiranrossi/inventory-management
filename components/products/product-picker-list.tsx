"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { formatQty } from "@/lib/format";
import type { StockUnit } from "@/lib/products/units";

export type PickerProduct = { id: number; name: string; unit: StockUnit; categoryName: string; onHand: number };

/** Searchable product list. Suggested products come first until the person types. */
export function ProductPickerList({
  products,
  suggestions = [],
  disabled,
  onPick,
}: {
  products: PickerProduct[];
  suggestions?: { id: number }[];
  disabled?: boolean;
  onPick: (product: PickerProduct) => void;
}) {
  const [query, setQuery] = useState("");
  const results = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const suggested = new Set(suggestions.map((s) => s.id));
    const matches = products.filter((p) => words.every((w) => `${p.name} ${p.categoryName}`.toLowerCase().includes(w)));
    if (words.length > 0) return matches.slice(0, 50);
    return [
      ...suggestions.flatMap((s) => products.filter((p) => p.id === s.id)),
      ...matches.filter((p) => !suggested.has(p.id)),
    ].slice(0, 50);
  }, [query, products, suggestions]);

  return (
    <>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search products"
          className="h-9 pl-8"
          aria-label="Search products"
          autoFocus
        />
      </div>
      <ul className="-mx-1 max-h-80 overflow-y-auto" role="listbox" aria-label="Products">
        {results.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">No products match.</li>}
        {results.map((product, index) => (
          <li key={product.id}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onPick(product)}
              className="flex w-full items-start justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:opacity-50"
            >
              <span>
                <span className="font-medium">{product.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {product.categoryName} · {formatQty(product.onHand, product.unit)} in stock
                </span>
              </span>
              {!query && index < suggestions.length && (
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">Suggested</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

