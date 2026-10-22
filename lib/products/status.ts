export type StockStatus = "ok" | "low" | "out" | "negative";

export const STATUS_META: Record<StockStatus, { label: string; className: string }> = {
  ok: { label: "In stock", className: "bg-success/12 text-success" },
  low: { label: "Low", className: "bg-warning/15 text-warning" },
  out: { label: "Out of stock", className: "bg-destructive/10 text-destructive" },
  negative: { label: "Below zero", className: "bg-destructive/10 text-destructive" },
};
