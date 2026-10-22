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
import { formatQty, metresHint } from "@/lib/format";
import type { StockUnit } from "@/lib/products/units";
import { setStockLevel } from "./actions";

export function SetStockDialog({
  productId,
  productName,
  unit,
  onHand,
  isFirstCount,
  trigger,
}: {
  productId: number;
  productName: string;
  unit: StockUnit;
  onHand: number;
  /** The very first figure is recorded as opening stock and needs no reason. */
  isFirstCount: boolean;
  trigger: React.ReactElement;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [counted, setCounted] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const countedNumber = counted.trim() === "" ? null : Number(counted);
  const difference = countedNumber === null || Number.isNaN(countedNumber) ? null : countedNumber - onHand;
  const hint = countedNumber !== null && !Number.isNaN(countedNumber) ? metresHint(countedNumber, unit) : null;

  function submit(formData: FormData) {
    startTransition(async () => {
      setError(null);
      const result = await setStockLevel({
        productId,
        counted: String(formData.get("counted") ?? ""),
        reason: String(formData.get("reason") ?? ""),
      });
      if (!result.ok) return setError(result.error);
      toast.success(isFirstCount ? "Opening stock saved." : "Stock figure changed.");
      setOpen(false);
      setCounted("");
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isFirstCount ? "Set opening stock" : "Change the stock figure"}</DialogTitle>
          <DialogDescription>
            {productName}. Currently {formatQty(onHand, unit)}.
          </DialogDescription>
        </DialogHeader>

        <form action={submit} id="set-stock-form" className="grid gap-4">
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

          <Field
            label="Quantity in stock now"
            htmlFor="counted"
            hint={
              <>
                {hint && <span className="font-medium text-foreground">{hint}. </span>}
                {difference !== null && difference !== 0 && (
                  <span>
                    That is {difference > 0 ? "+" : "−"}
                    {formatQty(Math.abs(difference), unit)} compared with now.
                  </span>
                )}
                {unit === "mm" && !hint && "Enter millimetres (1 m = 1,000 mm)."}
              </>
            }
          >
            <Input
              id="counted"
              name="counted"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={counted}
              onChange={(event) => setCounted(event.target.value)}
              required
              autoFocus
            />
          </Field>

          {!isFirstCount && (
            <p className="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">
              Use this to correct the figure, e.g. after counting the shelf. If new goods arrived from a supplier, use{" "}
              <span className="font-medium text-foreground">Receive stock</span> instead, so the delivery is recorded.
            </p>
          )}

          {!isFirstCount && (
            <Field label="Reason" htmlFor="reason" hint="Kept in the stock history, e.g. “Recounted”, “Typed wrong earlier” or “Damaged sheets”.">
              <Input id="reason" name="reason" required maxLength={300} />
            </Field>
          )}
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="set-stock-form" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
