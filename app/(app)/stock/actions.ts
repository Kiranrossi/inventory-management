"use server";

import { revalidatePath } from "next/cache";
import { requireMember, requireOwner } from "@/lib/auth/member";
import { friendlyDbError } from "@/lib/db/errors";
import { importSchema, type ImportRow, productSchema, type ProductInput, stockCountSchema } from "@/lib/products/schema";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

function refreshStockPages(productId?: number) {
  revalidatePath("/stock");
  revalidatePath("/");
  if (productId) revalidatePath(`/stock/${productId}`);
}

function toColumns(input: ReturnType<typeof productSchema.parse>) {
  return {
    name: input.name,
    category_id: input.categoryId,
    unit: input.unit,
    min_level: input.minLevel,
    reorder_qty: input.reorderQty ?? null,
    brand: input.brand ?? null,
    sheet_size: input.sheetSize ?? null,
    erp_code: input.erpCode ?? null,
    notes: input.notes ?? null,
  };
}

/** Anyone on the team may add a product (e.g. one found in a work order). */
export async function createProduct(input: ProductInput): Promise<ActionResult<{ id: number }>> {
  await requireMember();
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.from("products").insert(toColumns(parsed.data)).select("id").single();
  if (error) return { ok: false, error: friendlyDbError(error) };

  refreshStockPages();
  return { ok: true, data: { id: data.id } };
}

export async function updateProduct(
  productId: number,
  input: ProductInput & { isActive: boolean },
): Promise<ActionResult> {
  await requireOwner();
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error, count } = await supabase
    .from("products")
    .update({ ...toColumns(parsed.data), is_active: input.isActive }, { count: "exact" })
    .eq("id", productId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (count === 0) return { ok: false, error: "That product no longer exists." };

  refreshStockPages(productId);
  return { ok: true, data: undefined };
}

export async function setStockLevel(input: { productId: number; counted: number | string; reason?: string }): Promise<ActionResult> {
  await requireOwner();
  const parsed = stockCountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_stock_level", {
    p_product_id: parsed.data.productId,
    p_counted: parsed.data.counted,
    p_reason: parsed.data.reason || null,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };

  refreshStockPages(parsed.data.productId);
  return { ok: true, data: undefined };
}

export async function importProducts(rows: ImportRow[]): Promise<ActionResult<{ count: number }>> {
  await requireOwner();
  const parsed = importSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, error: "Some rows aren't valid. Check the preview and try again." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("import_products", { p_rows: parsed.data });
  if (error) return { ok: false, error: friendlyDbError(error) };

  refreshStockPages();
  return { ok: true, data: { count: Number(data) } };
}
