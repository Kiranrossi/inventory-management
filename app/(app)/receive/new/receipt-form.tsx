"use client";

import { PackagePlus, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { type PickerProduct, ProductPickerList } from "@/components/products/product-picker-list";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatQty, metresHint } from "@/lib/format";
import { UNIT_OPTIONS } from "@/lib/products/units";
import { createReceipt } from "../actions";

type Line = { product: PickerProduct; quantity: string; unitCost: string };

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const unitLabel = (product: PickerProduct) => UNIT_OPTIONS.find((u) => u.value === product.unit)?.label.toLowerCase() ?? product.unit;

export function ReceiptForm({
  products,
  suppliers,
  initialLines,
}: {
  products: PickerProduct[];
  suppliers: string[];
  /** From the To order list: products and quantities already chosen. */
  initialLines: { productId: number; quantity: number }[];
}) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>(() =>
    initialLines.flatMap(({ productId, quantity }) => {
      const product = products.find((p) => p.id === productId);
      return product ? [{ product, quantity: String(quantity), unitCost: "" }] : [];
    }),
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function addProduct(product: PickerProduct) {
    if (lines.some((l) => l.product.id === product.id)) {
      toast.info(`${product.name} is already in the list.`);
    } else {
      setLines((current) => [...current, { product, quantity: "", unitCost: "" }]);
    }
    setPickerOpen(false);
  }

  const update = (id: number, patch: Partial<Line>) =>
    setLines((current) => current.map((l) => (l.product.id === id ? { ...l, ...patch } : l)));

  function submit(formData: FormData) {
    startTransition(async () => {
      setError(null);
      const result = await createReceipt({
        supplierName: String(formData.get("supplier") ?? ""),
        invoiceNo: String(formData.get("invoiceNo") ?? ""),
        receivedOn: String(formData.get("receivedOn") ?? ""),
        notes: String(formData.get("notes") ?? ""),
        lines: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity, unitCost: l.unitCost })),
      });
      if (!result.ok) return setError(result.error);
      toast.success("Stock received and added.");
      router.push(`/receive/${result.data.id}`);
    });
  }

  return (
    <form action={submit} className="flex flex-col gap-4">
      {error && <p className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</p>}

      <Card className="grid gap-4 px-4 py-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Supplier" htmlFor="supplier" hint="Pick one or type a new name.">
          <Input id="supplier" name="supplier" list="supplier-list" autoComplete="off" placeholder="e.g. Sri Laxmi Plywoods" />
          <datalist id="supplier-list">
            {suppliers.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <Field label="Invoice / bill number" htmlFor="invoiceNo" hint="Optional">
          <Input id="invoiceNo" name="invoiceNo" />
        </Field>
        <Field label="Date received" htmlFor="receivedOn">
          <Input id="receivedOn" name="receivedOn" type="date" defaultValue={today()} max={today()} required />
        </Field>
        <Field label="Notes" htmlFor="notes" hint="Optional">
          <Input id="notes" name="notes" />
        </Field>
      </Card>

      <Card className="gap-0 py-0">
        <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2.5">
          <h2 className="text-sm font-semibold">Items received</h2>
          <span className="text-xs text-muted-foreground">{lines.length}</span>
        </div>

        {lines.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">Add the items that arrived.</p>
        ) : (
          <ul className="divide-y">
            {lines.map((line) => {
              const hint = line.quantity ? metresHint(Number(line.quantity), line.product.unit) : null;
              return (
                <li key={line.product.id} className="grid gap-3 px-4 py-3 sm:grid-cols-[1fr_11rem_9rem_auto] sm:items-start">
                  <div className="min-w-0">
                    <p className="font-medium">{line.product.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {line.product.categoryName} · {formatQty(line.product.onHand, line.product.unit)} in stock now
                    </p>
                  </div>
                  <div className="grid gap-1">
                    <Input
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={line.quantity}
                      onChange={(e) => update(line.product.id, { quantity: e.target.value })}
                      aria-label={`Quantity of ${line.product.name}`}
                      placeholder="Quantity"
                      required
                    />
                    <span className="text-xs text-muted-foreground">{hint ? `${unitLabel(line.product)} · ${hint}` : unitLabel(line.product)}</span>
                  </div>
                  <div className="grid gap-1">
                    <Input
                      type="number"
                      min={0}
                      step="any"
                      inputMode="decimal"
                      value={line.unitCost}
                      onChange={(e) => update(line.product.id, { unitCost: e.target.value })}
                      aria-label={`Price per unit of ${line.product.name}`}
                      placeholder="₹ per unit"
                    />
                    <span className="text-xs text-muted-foreground">Price, optional</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="justify-self-end"
                    onClick={() => setLines((current) => current.filter((l) => l.product.id !== line.product.id))}
                    aria-label={`Remove ${line.product.name}`}
                  >
                    <X />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="border-t px-4 py-3">
          <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
            <DialogTrigger
              render={
                <Button type="button" variant="outline">
                  <Plus aria-hidden /> Add item
                </Button>
              }
            />
            <DialogContent className="gap-3 sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Which product arrived?</DialogTitle>
                <DialogDescription>Search your product list.</DialogDescription>
              </DialogHeader>
              <ProductPickerList products={products} onPick={addProduct} />
            </DialogContent>
          </Dialog>
        </div>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" size="lg" disabled={pending || lines.length === 0}>
          <PackagePlus aria-hidden /> {pending ? "Saving…" : "Add to stock"}
        </Button>
      </div>
    </form>
  );
}
