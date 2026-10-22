import { formatQty, metresHint } from "@/lib/format";
import type { StockUnit } from "@/lib/products/units";
import { cn } from "@/lib/utils";

/** A stock figure with its unit, plus metres for edge bands stocked in mm. */
export function Quantity({
  value,
  unit,
  className,
  hintClassName,
}: {
  value: number;
  unit: StockUnit;
  className?: string;
  hintClassName?: string;
}) {
  const hint = metresHint(value, unit);
  return (
    <span className={cn("tabular-nums", className)}>
      {formatQty(value, unit)}
      {hint && <span className={cn("block text-xs font-normal text-muted-foreground", hintClassName)}>{hint}</span>}
    </span>
  );
}
