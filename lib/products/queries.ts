import "server-only";
import { createClient } from "@/lib/supabase/server";
import { workOrderLabel } from "@/lib/work-orders/label";
import type { StockStatus } from "./status";
import type { StockUnit } from "./units";

export type ProductOverview = {
  id: number;
  name: string;
  categoryId: number;
  categoryName: string;
  unit: StockUnit;
  onHand: number;
  minLevel: number;
  reorderQty: number | null;
  brand: string | null;
  erpCode: string | null;
  sheetSize: string | null;
  isActive: boolean;
  status: StockStatus;
  suggestedOrderQty: number | null;
};

export type Category = { id: number; name: string };

export type Movement = {
  id: number;
  kind: "opening" | "receipt" | "consumption" | "reversal" | "adjustment";
  quantity: number;
  balanceAfter: number;
  reason: string | null;
  createdAt: string;
  createdBy: string;
  workOrder: { id: number; label: string } | null;
  receiptLabel: string | null;
};

type OverviewRow = {
  id: number;
  name: string;
  category_id: number;
  category_name: string;
  unit: StockUnit;
  on_hand: number;
  min_level: number;
  reorder_qty: number | null;
  brand: string | null;
  erp_code: string | null;
  sheet_size: string | null;
  is_active: boolean;
  stock_status: StockStatus;
  suggested_order_qty: number | null;
};

const toNumber = (value: unknown) => Number(value);

function mapOverview(row: OverviewRow): ProductOverview {
  return {
    id: row.id,
    name: row.name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    unit: row.unit,
    onHand: toNumber(row.on_hand),
    minLevel: toNumber(row.min_level),
    reorderQty: row.reorder_qty === null ? null : toNumber(row.reorder_qty),
    brand: row.brand,
    erpCode: row.erp_code,
    sheetSize: row.sheet_size,
    isActive: row.is_active,
    status: row.stock_status,
    suggestedOrderQty: row.suggested_order_qty === null ? null : toNumber(row.suggested_order_qty),
  };
}

const OVERVIEW_COLUMNS =
  "id, name, category_id, category_name, unit, on_hand, min_level, reorder_qty, brand, erp_code, sheet_size, is_active, stock_status, suggested_order_qty";

export async function listProducts(): Promise<ProductOverview[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_overview")
    .select(OVERVIEW_COLUMNS)
    .order("category_sort_order")
    .order("category_name")
    .order("name");
  if (error) throw new Error(`Could not load products: ${error.message}`);
  return (data as OverviewRow[]).map(mapOverview);
}

export async function getProduct(id: number): Promise<(ProductOverview & { notes: string | null }) | null> {
  const supabase = await createClient();
  const [overview, details] = await Promise.all([
    supabase.from("product_overview").select(OVERVIEW_COLUMNS).eq("id", id).maybeSingle(),
    supabase.from("products").select("notes").eq("id", id).maybeSingle(),
  ]);
  if (overview.error) throw new Error(`Could not load the product: ${overview.error.message}`);
  if (!overview.data) return null;
  return { ...mapOverview(overview.data as OverviewRow), notes: details.data?.notes ?? null };
}

export async function listCategories(): Promise<Category[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("categories").select("id, name").order("sort_order").order("name");
  if (error) throw new Error(`Could not load categories: ${error.message}`);
  return data as Category[];
}

type MovementRow = {
  id: number;
  kind: Movement["kind"];
  quantity: number;
  balance_after: number;
  reason: string | null;
  created_at: string;
  profiles: { full_name: string } | null;
  work_orders: { id: number; wo_number: string | null; name: string } | null;
  receipts: { invoice_no: string | null; received_on: string } | null;
};

export async function listMovements(productId: number, limit = 200): Promise<Movement[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_movements")
    .select(
      "id, kind, quantity, balance_after, reason, created_at, profiles(full_name), work_orders(id, wo_number, name), receipts(invoice_no, received_on)",
    )
    .eq("product_id", productId)
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Could not load the stock history: ${error.message}`);

  return (data as unknown as MovementRow[]).map((row) => ({
    id: row.id,
    kind: row.kind,
    quantity: toNumber(row.quantity),
    balanceAfter: toNumber(row.balance_after),
    reason: row.reason,
    createdAt: row.created_at,
    createdBy: row.profiles?.full_name ?? "Unknown",
    workOrder: row.work_orders
      ? {
          id: row.work_orders.id,
          label: workOrderLabel(row.work_orders.wo_number, row.work_orders.name),
        }
      : null,
    receiptLabel: row.receipts ? (row.receipts.invoice_no ? `Invoice ${row.receipts.invoice_no}` : "Goods received") : null,
  }));
}
