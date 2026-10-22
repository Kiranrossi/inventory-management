import { Badge } from "@/components/ui/badge";
import type { WorkOrderStatus } from "@/lib/work-orders/queries";
import { cn } from "@/lib/utils";

const META: Record<WorkOrderStatus, { label: string; className: string }> = {
  draft: { label: "Waiting for review", className: "bg-warning/15 text-warning" },
  confirmed: { label: "Stock deducted", className: "bg-success/12 text-success" },
  reversed: { label: "Reversed", className: "bg-muted text-muted-foreground" },
};

export function WorkOrderStatusBadge({ status, className }: { status: WorkOrderStatus; className?: string }) {
  return (
    <Badge variant="secondary" className={cn(META[status].className, className)}>
      {META[status].label}
    </Badge>
  );
}
