"use client";

import { PackagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { Category } from "@/lib/products/queries";
import { type StockUnit, UNIT_OPTIONS } from "@/lib/products/units";
import { guessCategoryId, guessUnit } from "@/lib/work-orders/guess";
import type { WorkOrderLine } from "@/lib/work-orders/queries";
import { cn } from "@/lib/utils";
import { createProductsForLines } from "../actions";

type Draft = { lineId: number; include: boolean; name: string; categoryId: string; unit: StockUnit; openingQty: string };

export function BulkCreateDialog({
  workOrderId,
  lines,
  categories,
  isOwner,
}: {
  workOrderId: number;
  /** Lines without a product. */
  lines: WorkOrderLine[];
  categories: Category[];
  isOwner: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Draft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const chosen = rows.filter((r) => r.include);

  function start(next: boolean) {
    setOpen(next);
    setError(null);
    if (next) {
      setRows(
        lines.map((line) => ({
          lineId: line.id,
          include: true,
          name: line.rawText,
          categoryId: String(guessCategoryId(line, categories) ?? ""),
          unit: guessUnit(line),
          openingQty: "",
        })),
      );
    }
  }

  const update = (lineId: number, patch: Partial<Draft>) =>
    setRows((current) => current.map((r) => (r.lineId === lineId ? { ...r, ...patch } : r)));

  function submit() {
    if (chosen.some((r) => !r.categoryId)) return setError("Choose a category for every ticked product.");
    startTransition(async () => {
      setError(null);
      const result = await createProductsForLines(
        workOrderId,
        chosen.map((r) => ({
          lineId: r.lineId,
          name: r.name,
          categoryId: r.categoryId,
          unit: r.unit,
          openingQty: r.openingQty.trim() === "" ? null : r.openingQty,
        })),
      );
      if (!result.ok) return setError(result.error);
      if (result.data.problems.length > 0) {
        toast.warning(`Created ${result.data.created} products, but some lines need a look: ${result.data.problems.join("; ")}`);
      } else {
        toast.success(`${result.data.created} products added and linked.`);
      }
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={start}>
      <DialogTrigger
        render={
          <Button size="sm" variant="outline">
            <PackagePlus aria-hidden /> Add {lines.length} missing products
          </Button>
        }
      />
      <DialogContent className="max-h-[90svh] grid-rows-[auto_auto_1fr_auto] sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Add missing products</DialogTitle>
          <DialogDescription>
            These items aren&apos;t in your product list yet. Untick any that are really an existing product under a
            different name, and link those with “Choose product” instead.
          </DialogDescription>
        </DialogHeader>

        {error ? <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : <span />}

        <div className="-mx-4 overflow-y-auto border-y">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-popover text-left text-xs text-muted-foreground">
              <tr className="border-b">
                <th className="w-10 py-2 pl-4 font-medium">
                  <span className="sr-only">Add</span>
                </th>
                <th className="py-2 pr-2 font-medium">Product name</th>
                <th className="w-40 py-2 pr-2 font-medium">Category</th>
                <th className="w-36 py-2 pr-2 font-medium">Counted in</th>
                {isOwner && <th className="w-28 py-2 pr-4 font-medium">In stock now</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.lineId} className={cn("border-b last:border-0", !row.include && "opacity-50")}>
                  <td className="py-2 pl-4 align-top">
                    <input
                      type="checkbox"
                      checked={row.include}
                      onChange={(e) => update(row.lineId, { include: e.target.checked })}
                      className="mt-2 size-4 accent-[var(--primary)]"
                      aria-label={`Add ${row.name}`}
                    />
                  </td>
                  <td className="py-2 pr-2 align-top">
                    <Input value={row.name} onChange={(e) => update(row.lineId, { name: e.target.value })} disabled={!row.include} />
                  </td>
                  <td className="py-2 pr-2 align-top">
                    <NativeSelect
                      value={row.categoryId}
                      onChange={(e) => update(row.lineId, { categoryId: e.target.value })}
                      disabled={!row.include}
                      aria-label="Category"
                    >
                      <option value="" disabled>
                        Choose…
                      </option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  <td className="py-2 pr-2 align-top">
                    <NativeSelect
                      value={row.unit}
                      onChange={(e) => update(row.lineId, { unit: e.target.value as StockUnit })}
                      disabled={!row.include}
                      aria-label="Counted in"
                    >
                      {UNIT_OPTIONS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </NativeSelect>
                  </td>
                  {isOwner && (
                    <td className="py-2 pr-4 align-top">
                      <Input
                        type="number"
                        min={0}
                        step="any"
                        placeholder="0"
                        value={row.openingQty}
                        onChange={(e) => update(row.lineId, { openingQty: e.target.value })}
                        disabled={!row.include}
                        aria-label={`Stock now for ${row.name}`}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <DialogFooter className="items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            {isOwner ? "Lengths go in mm (1 ft = 304.8 mm). Leave stock empty if unsure; you can set it later." : "The owner can set their stock later."}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={submit} disabled={pending || chosen.length === 0}>
              {pending ? "Adding…" : `Add ${chosen.length} products`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
