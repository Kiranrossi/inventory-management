import "server-only";
import type { StockUnit } from "@/lib/products/units";
import { createClient } from "@/lib/supabase/server";
import { matchTexts, type Suggestion, WORK_ORDER_BUCKET } from "./intake";

export type WorkOrderStatus = "draft" | "confirmed" | "reversed";

export type WorkOrderSummary = {
  id: number;
  woNumber: string | null;
  name: string;
  clientName: string | null;
  status: WorkOrderStatus;
  createdAt: string;
  createdBy: string;
  confirmedAt: string | null;
  lineCount: number;
};

export type WorkOrderLine = {
  id: number;
  lineNo: number;
  section: string;
  rawText: string;
  rawQuantity: number | null;
  rawUnit: string | null;
  quantity: number | null;
  matchMethod: "exact" | "alias" | "manual" | "created" | null;
  product: { id: number; name: string; unit: StockUnit; onHand: number } | null;
  suggestions: Suggestion[];
};

export type WorkOrderDetail = WorkOrderSummary & {
  sourceTimestamp: string | null;
  confirmedBy: string | null;
  shortageOverride: boolean;
  reversedAt: string | null;
  reversedBy: string | null;
  reversalReason: string | null;
  fileName: string | null;
  fileUrl: string | null;
  /** How the PDF was read: "infurnia-v1", "generic-v1", "manual", or null without a PDF. */
  parser: string | null;
  warnings: string[];
  lines: WorkOrderLine[];
};

type Person = { full_name: string };
// Joined rows come back as an object or a one-item list depending on the relation.
const one = <T,>(value: unknown): T | null =>
  ((Array.isArray(value) ? value[0] : value) as T | undefined) ?? null;

export async function listWorkOrders(): Promise<WorkOrderSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_orders")
    .select(
      "id, wo_number, name, client_name, status, created_at, confirmed_at, creator:profiles!work_orders_created_by_fkey(full_name), work_order_lines(count)",
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load work orders: ${error.message}`);

  return data.map((row) => ({
    id: row.id,
    woNumber: row.wo_number,
    name: row.name,
    clientName: row.client_name,
    status: row.status,
    createdAt: row.created_at,
    createdBy: one<Person>(row.creator)?.full_name ?? "Unknown",
    confirmedAt: row.confirmed_at,
    lineCount: (row.work_order_lines as unknown as { count: number }[])[0]?.count ?? 0,
  }));
}

export async function getWorkOrder(id: number): Promise<WorkOrderDetail | null> {
  const supabase = await createClient();
  const { data: wo, error } = await supabase
    .from("work_orders")
    .select(
      `id, wo_number, name, client_name, status, created_at, confirmed_at, reversed_at, reversal_reason,
       source_timestamp, shortage_override,
       creator:profiles!work_orders_created_by_fkey(full_name),
       confirmer:profiles!work_orders_confirmed_by_fkey(full_name),
       reverser:profiles!work_orders_reversed_by_fkey(full_name),
       documents(file_name, storage_path, parser, parse_result),
       work_order_lines(id, line_no, section, raw_text, raw_quantity, raw_unit, quantity, match_method,
         products(id, name, unit, product_stock(on_hand)))`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the work order: ${error.message}`);
  if (!wo) return null;

  const document = one<{ file_name: string; storage_path: string; parser: string; parse_result: { warnings?: string[] } | null }>(wo.documents);
  type LineRow = {
    id: number; line_no: number; section: string; raw_text: string; raw_quantity: number | null; raw_unit: string | null;
    quantity: number | null; match_method: WorkOrderLine["matchMethod"];
    products: { id: number; name: string; unit: StockUnit; product_stock: { on_hand: number } | { on_hand: number }[] | null } | null;
  };
  const rows = (wo.work_order_lines as unknown as LineRow[]).sort(
    (a, b) => a.id - b.id,
  );

  // Fresh suggestions for lines still waiting for a product.
  const waiting = rows.filter((r) => !r.products);
  const suggestions = wo.status === "draft" ? await matchTexts(supabase, waiting.map((r) => r.raw_text)) : [];

  const fileUrl = document
    ? ((await supabase.storage.from(WORK_ORDER_BUCKET).createSignedUrl(document.storage_path, 60 * 30)).data?.signedUrl ?? null)
    : null;

  return {
    id: wo.id,
    woNumber: wo.wo_number,
    name: wo.name,
    clientName: wo.client_name,
    status: wo.status,
    createdAt: wo.created_at,
    createdBy: one<Person>(wo.creator)?.full_name ?? "Unknown",
    confirmedAt: wo.confirmed_at,
    confirmedBy: one<Person>(wo.confirmer)?.full_name ?? null,
    shortageOverride: wo.shortage_override,
    reversedAt: wo.reversed_at,
    reversedBy: one<Person>(wo.reverser)?.full_name ?? null,
    reversalReason: wo.reversal_reason,
    sourceTimestamp: wo.source_timestamp,
    fileName: document?.file_name ?? null,
    parser: document?.parser ?? null,
    fileUrl,
    warnings: document?.parse_result?.warnings ?? [],
    lineCount: rows.length,
    lines: rows.map((r) => {
      const stock = one<{ on_hand: number }>(r.products?.product_stock);
      const waitingIndex = waiting.indexOf(r);
      return {
        id: r.id,
        lineNo: r.line_no,
        section: r.section,
        rawText: r.raw_text,
        rawQuantity: r.raw_quantity === null ? null : Number(r.raw_quantity),
        rawUnit: r.raw_unit,
        quantity: r.quantity === null ? null : Number(r.quantity),
        matchMethod: r.match_method,
        product: r.products
          ? { id: r.products.id, name: r.products.name, unit: r.products.unit, onHand: Number(stock?.on_hand ?? 0) }
          : null,
        suggestions: waitingIndex >= 0 ? (suggestions[waitingIndex]?.candidates ?? []) : [],
      };
    }),
  };
}

export type { PickerProduct } from "@/components/products/product-picker-list";
import type { PickerProduct } from "@/components/products/product-picker-list";

/** Every active product, for the "choose product" search. */
export async function listPickerProducts(): Promise<PickerProduct[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("product_overview")
    .select("id, name, unit, category_name, on_hand")
    .eq("is_active", true)
    .order("name");
  if (error) throw new Error(`Could not load products: ${error.message}`);
  return data.map((p) => ({ id: p.id, name: p.name, unit: p.unit, categoryName: p.category_name, onHand: Number(p.on_hand) }));
}
