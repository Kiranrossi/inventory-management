import "server-only";
import type { StockStatus } from "@/lib/products/status";
import type { StockUnit } from "@/lib/products/units";
import { createClient } from "@/lib/supabase/server";
import { type Bucket, daysOfStockLeft, type PeriodKey, periodBuckets, periodDays, periodStart } from "./period";

export type ProductUsage = {
  id: number;
  name: string;
  categoryName: string;
  categorySort: number;
  unit: StockUnit;
  used: number;
  workOrders: number;
  onHand: number;
  minLevel: number;
  status: StockStatus;
  daysLeft: number | null;
};

export type UsageSeries = { name: string; values: number[] };

export type Report = {
  buckets: Bucket[];
  /** Sheets used per bucket, one series per category counted in sheets. */
  sheets: UsageSeries[];
  /** Lengths used per bucket in metres, one series per category counted in mm. */
  lengths: UsageSeries[];
  totals: { workOrders: number; deliveries: number; sheets: number; metres: number };
  products: ProductUsage[];
};

type SeriesRow = { bucket: string; category_name: string; unit: StockUnit; used: number };
type ProductRow = {
  product_id: number;
  name: string;
  category_name: string;
  category_sort: number;
  unit: StockUnit;
  used: number;
  work_orders: number;
  on_hand: number;
  min_level: number;
  stock_status: StockStatus;
  is_active: boolean;
};

/** Usage per product since a moment, with days of stock left at that rate. */
export async function usageByProduct(from: Date, days: number): Promise<ProductUsage[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_usage_by_product", { p_from: from.toISOString() });
  if (error) throw new Error(`Could not load usage: ${error.message}`);
  return (data as ProductRow[])
    .filter((r) => r.is_active)
    .map((r) => {
      const used = Number(r.used);
      const onHand = Number(r.on_hand);
      return {
        id: r.product_id,
        name: r.name,
        categoryName: r.category_name,
        categorySort: r.category_sort,
        unit: r.unit,
        used,
        workOrders: r.work_orders,
        onHand,
        minLevel: Number(r.min_level),
        status: r.stock_status,
        daysLeft: daysOfStockLeft(onHand, used, days),
      };
    });
}

function seriesFor(rows: SeriesRow[], unit: StockUnit, buckets: Bucket[], scale = 1): UsageSeries[] {
  const index = new Map(buckets.map((b, i) => [b.start, i]));
  const byCategory = new Map<string, number[]>();
  for (const row of rows) {
    if (row.unit !== unit) continue;
    const i = index.get(row.bucket);
    if (i === undefined) continue;
    const values = byCategory.get(row.category_name) ?? buckets.map(() => 0);
    values[i] += Number(row.used) * scale;
    byCategory.set(row.category_name, values);
  }
  return [...byCategory.entries()].map(([name, values]) => ({ name, values }));
}

export async function getReport(period: PeriodKey, now = new Date()): Promise<Report> {
  const supabase = await createClient();
  const from = periodStart(period, now);
  const buckets = periodBuckets(period, now);
  const days = periodDays(period, now);

  const [series, products, workOrders, deliveries] = await Promise.all([
    supabase.rpc("report_usage_series", {
      p_from: from.toISOString(),
      p_bucket: period === "12m" ? "month" : "week",
    }),
    usageByProduct(from, days),
    supabase
      .from("work_orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "confirmed")
      .gte("confirmed_at", from.toISOString()),
    supabase
      .from("receipts")
      .select("id", { count: "exact", head: true })
      .gte("received_on", new Date(from.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)),
  ]);
  if (series.error) throw new Error(`Could not load usage: ${series.error.message}`);

  const rows = series.data as SeriesRow[];
  const sheets = seriesFor(rows, "sheet", buckets);
  const lengths = seriesFor(rows, "mm", buckets, 1 / 1000);
  const sum = (list: UsageSeries[]) => list.reduce((total, s) => total + s.values.reduce((a, b) => a + b, 0), 0);

  return {
    buckets,
    sheets,
    lengths,
    totals: {
      workOrders: workOrders.count ?? 0,
      deliveries: deliveries.count ?? 0,
      sheets: sum(sheets),
      metres: Math.round(sum(lengths) * 10) / 10,
    },
    products,
  };
}
