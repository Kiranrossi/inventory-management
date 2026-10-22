"use client";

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
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { Category, ProductOverview } from "@/lib/products/queries";
import type { ProductInput } from "@/lib/products/schema";
import { type StockUnit, UNIT_OPTIONS } from "@/lib/products/units";
import { createProduct, updateProduct } from "./actions";

type EditableProduct = ProductOverview & { notes: string | null };

export function ProductFormDialog({
  categories,
  product,
  initial,
  onCreated,
  unitLocked = false,
  trigger,
}: {
  categories: Category[];
  /** Omit to add a new product. */
  product?: EditableProduct;
  /** Pre-filled values for a new product (e.g. from a work order line). */
  initial?: { name?: string; unit?: StockUnit; categoryId?: number };
  /** Called with the new product's id instead of opening its page. */
  onCreated?: (productId: number) => void;
  /** A product with stock history keeps its unit, so old figures stay meaningful. */
  unitLocked?: boolean;
  trigger: React.ReactElement;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const editing = Boolean(product);

  function submit(formData: FormData) {
    // The server validates and converts these; a disabled unit field isn't
    // posted, so fall back to the product's current unit.
    const input: ProductInput = {
      name: String(formData.get("name") ?? ""),
      categoryId: formData.get("categoryId"),
      unit: (formData.get("unit") ?? product?.unit) as ProductInput["unit"],
      minLevel: formData.get("minLevel"),
      reorderQty: formData.get("reorderQty"),
      brand: String(formData.get("brand") ?? ""),
      sheetSize: String(formData.get("sheetSize") ?? ""),
      erpCode: String(formData.get("erpCode") ?? ""),
      notes: String(formData.get("notes") ?? ""),
    };

    startTransition(async () => {
      setError(null);
      if (product) {
        const result = await updateProduct(product.id, { ...input, isActive: formData.get("isActive") === "on" });
        if (!result.ok) return setError(result.error);
        toast.success("Product updated.");
        setOpen(false);
        router.refresh();
      } else {
        const result = await createProduct(input);
        if (!result.ok) return setError(result.error);
        setOpen(false);
        if (onCreated) {
          toast.success("Product added.");
          onCreated(result.data.id);
        } else {
          toast.success("Product added. Set its opening stock next.");
          router.push(`/stock/${result.data.id}`);
        }
      }
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit product" : "Add a product"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Changes apply from now on. Stock history is not affected."
              : "Use the name exactly as it appears in Infurnia work orders, so they match automatically."}
          </DialogDescription>
        </DialogHeader>

        <form action={submit} className="grid gap-4" id="product-form">
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

          <Field label="Product name" htmlFor="name">
            <Input id="name" name="name" defaultValue={product?.name ?? initial?.name} placeholder="e.g. 18mm BWP Ply - Century Club Prime" required />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="categoryId">
              <NativeSelect id="categoryId" name="categoryId" defaultValue={product?.categoryId ?? initial?.categoryId ?? ""} required>
                <option value="" disabled>
                  Choose…
                </option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field
              label="Counted in"
              htmlFor="unit"
              hint={unitLocked ? "Can't change once the product has stock history." : undefined}
            >
              <NativeSelect id="unit" name="unit" defaultValue={product?.unit ?? initial?.unit ?? ""} disabled={unitLocked} required>
                <option value="" disabled>
                  Choose…
                </option>
                {UNIT_OPTIONS.map((unit) => (
                  <option key={unit.value} value={unit.value}>
                    {unit.label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Alert when stock is at or below" htmlFor="minLevel" hint="Edge bands are counted in mm (1 m = 1,000 mm).">
              <Input id="minLevel" name="minLevel" type="number" min={0} step="any" defaultValue={product?.minLevel ?? 0} required />
            </Field>
            <Field label="Usual order quantity" htmlFor="reorderQty" hint="Optional. Used for the To order list.">
              <Input id="reorderQty" name="reorderQty" type="number" min={0} step="any" defaultValue={product?.reorderQty ?? ""} />
            </Field>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Brand" htmlFor="brand">
              <Input id="brand" name="brand" defaultValue={product?.brand ?? ""} placeholder="Optional" />
            </Field>
            <Field label="Sheet size" htmlFor="sheetSize">
              <Input id="sheetSize" name="sheetSize" defaultValue={product?.sheetSize ?? ""} placeholder="e.g. 1220x2440" />
            </Field>
            <Field label="ERP code" htmlFor="erpCode">
              <Input id="erpCode" name="erpCode" defaultValue={product?.erpCode ?? ""} placeholder="Optional" />
            </Field>
          </div>

          <Field label="Notes" htmlFor="notes">
            <Input id="notes" name="notes" defaultValue={product?.notes ?? ""} placeholder="Optional" />
          </Field>

          {product && (
            <label className="flex items-start gap-2.5 rounded-lg border p-3 text-sm">
              <input
                type="checkbox"
                name="isActive"
                defaultChecked={product.isActive}
                className="mt-0.5 size-4 accent-[var(--primary)]"
              />
              <span>
                <span className="font-medium">Active</span>
                <span className="block text-muted-foreground">
                  Untick to retire a product you no longer use. It disappears from lists but keeps its history.
                </span>
              </span>
            </label>
          )}
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="product-form" disabled={pending}>
            {pending ? "Saving…" : editing ? "Save changes" : "Add product"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
