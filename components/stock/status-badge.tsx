import { Badge } from "@/components/ui/badge";
import { STATUS_META, type StockStatus } from "@/lib/products/status";
import { cn } from "@/lib/utils";

export function StatusBadge({ status, className }: { status: StockStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <Badge variant="secondary" className={cn(meta.className, className)}>
      {meta.label}
    </Badge>
  );
}
