"use client";

import { Copy, MessageCircle, PackagePlus, Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/stock/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatQty } from "@/lib/format";
import { orderMessage, type ReorderItem } from "@/lib/reorder/order-list";
import { cn } from "@/lib/utils";

type Row = ReorderItem & { include: boolean; entered: string };

/** Edge bands are ordered in metres; everything else in its stock unit. */
const toDisplay = (qty: number, unit: ReorderItem["unit"]) => (unit === "mm" ? Math.round((qty / 1000) * 100) / 100 : qty);
const fromDisplay = (value: number, unit: ReorderItem["unit"]) => (unit === "mm" ? value * 1000 : value);
const displayUnit = (unit: ReorderItem["unit"]) =>
  ({ mm: "m", sheet: "sheets", piece: "pcs", set: "sets", kg: "kg", litre: "litres" })[unit];

export function ToOrderList({ items, business }: { items: ReorderItem[]; business: string }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() =>
    items.map((item) => ({ ...item, include: true, entered: String(toDisplay(item.orderQty, item.unit)) })),
  );

  const chosen = useMemo(
    () =>
      rows
        .filter((r) => r.include && Number(r.entered) > 0)
        .map((r) => ({ ...r, orderQty: fromDisplay(Number(r.entered), r.unit) })),
    [rows],
  );
  const message = orderMessage(chosen, { business, date: new Date() });

  const update = (id: number, patch: Partial<Row>) => setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Order list copied. Paste it into WhatsApp or an email.");
    } catch {
      toast.error("Couldn't copy. Use the WhatsApp button instead.");
    }
  }

  const groups = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const row of rows) map.set(row.categoryName, [...(map.get(row.categoryName) ?? []), row]);
    return [...map.entries()];
  }, [rows]);

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <p className="text-sm text-muted-foreground">
          {chosen.length} of {rows.length} items ticked. Change any quantity before sharing.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={chosen.length === 0}
            onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, "_blank", "noopener")}
          >
            <MessageCircle aria-hidden /> WhatsApp
          </Button>
          <Button variant="outline" disabled={chosen.length === 0} onClick={() => void copy()}>
            <Copy aria-hidden /> Copy
          </Button>
          <Button variant="outline" disabled={chosen.length === 0} onClick={() => window.print()}>
            <Printer aria-hidden /> Print / PDF
          </Button>
          <Button
            disabled={chosen.length === 0}
            onClick={() => router.push(`/receive/new?items=${chosen.map((r) => `${r.id}:${r.orderQty}`).join(",")}`)}
          >
            <PackagePlus aria-hidden /> Goods arrived
          </Button>
        </div>
      </Card>

      {groups.map(([category, group]) => (
        <Card key={category} className="gap-0 py-0 print:ring-0">
          <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
            <h2 className="text-sm font-semibold">{category}</h2>
          </div>
          <ul className="divide-y">
            {group.map((row) => (
              <li
                key={row.id}
                className={cn(
                  "grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[auto_1fr_10rem] sm:items-center",
                  !row.include && "opacity-50 print:hidden",
                )}
              >
                <input
                  type="checkbox"
                  checked={row.include}
                  onChange={(e) => update(row.id, { include: e.target.checked })}
                  className="mt-1 size-4 accent-[var(--primary)] sm:mt-0 print:hidden"
                  aria-label={`Order ${row.name}`}
                />
                <div className="min-w-0">
                  <p className="font-medium">{row.name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <StatusBadge status={row.status} className="print:hidden" />
                    <span>
                      {formatQty(row.onHand, row.unit)} in stock · alert at {formatQty(row.minLevel, row.unit)}
                    </span>
                  </div>
                </div>
                <label className="col-start-2 flex items-center gap-2 sm:col-start-3">
                  <Input
                    type="number"
                    min={0}
                    step="any"
                    inputMode="decimal"
                    value={row.entered}
                    onChange={(e) => update(row.id, { entered: e.target.value })}
                    disabled={!row.include}
                    className="text-right"
                    aria-label={`Quantity to order of ${row.name}`}
                  />
                  <span className="w-10 shrink-0 text-sm text-muted-foreground">{displayUnit(row.unit)}</span>
                </label>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
