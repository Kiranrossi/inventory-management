"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatQty, metresHint } from "@/lib/format";
import { UNIT_OPTIONS } from "@/lib/products/units";
import type { WorkOrderLine, PickerProduct } from "@/lib/work-orders/queries";
import { cn } from "@/lib/utils";
import { addManualLine, setLineProduct } from "../actions";

/** Searchable product list. Suggested products come first until the person types. */
function ProductPickerList({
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

/** Link a line to one of the products (suggestions first). */
export function ChooseProductDialog({
  line,
  products,
  trigger,
}: {
  line: WorkOrderLine;
  products: PickerProduct[];
  trigger: React.ReactElement;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const needsQuantity = line.rawQuantity === null;

  function choose(product: PickerProduct) {
    startTransition(async () => {
      setError(null);
      const result = await setLineProduct(line.id, product.id, needsQuantity ? quantity : undefined);
      if (!result.ok) return setError(result.error);
      toast.success(`Linked to ${product.name}. This wording will be recognised next time.`);
      setOpen(false);
      router.refresh();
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
      <DialogContent className="gap-3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Which product is this?</DialogTitle>
          <DialogDescription>
            The work order says <span className="font-medium text-foreground">“{line.rawText}”</span>.
          </DialogDescription>
        </DialogHeader>

        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        {needsQuantity && (
          <Field label="Quantity to deduct" htmlFor="line-qty" hint="The quantity in the document couldn't be read. Enter it in the product's unit.">
            <Input id="line-qty" type="number" min={0} step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
        )}

        <ProductPickerList products={products} suggestions={line.suggestions} disabled={pending} onPick={choose} />
      </DialogContent>
    </Dialog>
  );
}

/** Add an item by hand: pick the product, then the quantity in its unit. */
export function AddItemDialog({
  workOrderId,
  products,
  trigger,
}: {
  workOrderId: number;
  products: PickerProduct[];
  trigger: React.ReactElement;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [product, setProduct] = useState<PickerProduct | null>(null);
  const [quantity, setQuantity] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function reset() {
    setProduct(null);
    setQuantity("");
    setError(null);
  }

  function add() {
    if (!product) return;
    startTransition(async () => {
      setError(null);
      const result = await addManualLine(workOrderId, product.id, quantity);
      if (!result.ok) return setError(result.error);
      toast.success(`Added ${product.name}.`);
      reset();
      setOpen(false);
      router.refresh();
    });
  }

  const hint = product && quantity ? metresHint(Number(quantity), product.unit) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="gap-3 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add an item</DialogTitle>
          <DialogDescription>{product ? "How much will be used?" : "Which product is used?"}</DialogDescription>
        </DialogHeader>

        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

        {product ? (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              add();
            }}
          >
            <div className="flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-sm">
              <span>
                <span className="font-medium">{product.name}</span>
                <span className="block text-xs text-muted-foreground">{formatQty(product.onHand, product.unit)} in stock</span>
              </span>
              <button type="button" className="text-xs font-medium text-primary hover:underline" onClick={() => setProduct(null)}>
                Change
              </button>
            </div>
            <Field
              label={`Quantity (${UNIT_OPTIONS.find((u) => u.value === product.unit)?.label.toLowerCase()})`}
              htmlFor="manual-qty"
              hint={hint ?? (product.unit === "mm" ? "1 m = 1,000 mm" : undefined)}
            >
              <Input
                id="manual-qty"
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                autoFocus
                required
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending || !quantity}>
                {pending ? "Adding…" : "Add item"}
              </Button>
            </div>
          </form>
        ) : (
          <ProductPickerList products={products} onPick={setProduct} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Ask before a destructive or stock-changing action, with an optional reason. */
export function ConfirmActionDialog({
  title,
  description,
  confirmLabel,
  destructive,
  reasonLabel,
  onConfirm,
  trigger,
}: {
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  reasonLabel?: string;
  onConfirm: (reason: string) => Promise<string | null>;
  trigger: React.ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription render={<div />}>{description}</DialogDescription>
        </DialogHeader>
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        {reasonLabel && (
          <Field label={reasonLabel} htmlFor="action-reason">
            <Input id="action-reason" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            className={cn(destructive && "bg-destructive text-white hover:bg-destructive/90")}
            disabled={pending || (Boolean(reasonLabel) && reason.trim() === "")}
            onClick={() =>
              startTransition(async () => {
                const message = await onConfirm(reason.trim());
                if (message) setError(message);
                else setOpen(false);
              })
            }
          >
            {pending ? "Working…" : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
