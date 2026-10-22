"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember, requireOwner } from "@/lib/auth/member";
import { dbErrorCode, friendlyDbError } from "@/lib/db/errors";
import { STOCK_UNITS, type StockUnit } from "@/lib/products/units";
import { createClient } from "@/lib/supabase/server";
import { IntakeError, matchParsedLines, parseWorkOrderPdf, sha256Hex, WORK_ORDER_BUCKET } from "@/lib/work-orders/intake";
import { toStockQuantity } from "@/lib/work-orders/units";
import { workOrderLabel } from "@/lib/work-orders/label";

type Fail = { ok: false; error: string };
export type ActionResult<T = undefined> = { ok: true; data: T } | Fail;

export type Shortage = { product_id: number; name: string; unit: StockUnit; needed: number; on_hand: number; short_by: number };
export type ConfirmResult = { ok: true } | (Fail & { shortages?: Shortage[]; canOverride?: boolean });

const STORAGE_PATH = /^\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/;
const id = z.coerce.number().int().positive();

function refresh(workOrderId?: number) {
  revalidatePath("/work-orders");
  revalidatePath("/stock", "layout");
  revalidatePath("/");
  if (workOrderId) revalidatePath(`/work-orders/${workOrderId}`);
}

/** Before uploading: has this exact file been uploaded already? */
export async function findUploadedFile(sha256: string): Promise<{ workOrderId: number; name: string } | null> {
  await requireMember();
  const supabase = await createClient();
  const { data } = await supabase
    .from("documents")
    .select("work_orders(id, name, wo_number)")
    .eq("sha256", sha256)
    .limit(1)
    .maybeSingle();
  const wo = (data?.work_orders as unknown as { id: number; name: string; wo_number: string | null }[] | undefined)?.[0];
  return wo ? { workOrderId: wo.id, name: workOrderLabel(wo.wo_number, wo.name) } : null;
}

/**
 * After the browser has put the PDF in storage: read it, match the materials
 * and create a draft work order for review. Nothing is deducted here.
 */
export async function processUpload(input: {
  storagePath: string;
  fileName: string;
  sha256: string;
}): Promise<ActionResult<{ id: number }> | (Fail & { existingId: number })> {
  await requireMember();
  if (!STORAGE_PATH.test(input.storagePath)) return { ok: false, error: "Upload failed. Please try again." };

  const supabase = await createClient();
  const discard = () => supabase.storage.from(WORK_ORDER_BUCKET).remove([input.storagePath]);

  const { data: blob, error: downloadError } = await supabase.storage.from(WORK_ORDER_BUCKET).download(input.storagePath);
  if (downloadError || !blob) return { ok: false, error: "The upload didn't arrive. Please try again." };
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const sha256 = sha256Hex(bytes);
  if (sha256 !== input.sha256) {
    await discard();
    return { ok: false, error: "The file changed during upload. Please try again." };
  }

  try {
    const result = await parseWorkOrderPdf(bytes);
    const parsed = result.parsed;
    const lines = parsed ? await matchParsedLines(supabase, parsed.lines) : [];
    const fileTitle = input.fileName.replace(/\.pdf$/i, "").slice(0, 200);
    const { data, error } = await supabase.rpc("create_work_order_draft", {
      p_document: {
        file_name: input.fileName.slice(0, 200),
        storage_path: input.storagePath,
        sha256,
        parser: parsed?.parser ?? "manual",
        parse_result: parsed
          ? {
              sections: parsed.sections.map((s) => ({ title: s.title, expectedRows: s.expectedRows, rows: s.lines.length })),
              warnings: parsed.warnings,
            }
          : { sections: [], warnings: [result.reason] },
      },
      p_work_order: {
        wo_number: parsed?.woNumber ?? null,
        name: parsed?.woName ?? fileTitle,
        client_name: parsed?.clientName ?? null,
        source_timestamp: parsed?.producedAt ?? null,
      },
      p_lines: lines,
    });
    if (error) {
      await discard();
      if (dbErrorCode(error) === "document_already_uploaded") {
        return { ok: false, error: "This file has already been uploaded.", existingId: Number(error.details) };
      }
      return { ok: false, error: friendlyDbError(error) };
    }
    refresh();
    return { ok: true, data: { id: Number(data) } };
  } catch (err) {
    await discard();
    if (err instanceof IntakeError) return { ok: false, error: err.message };
    console.error("Work order upload failed", err);
    return { ok: false, error: "Something went wrong while reading the file. Please try again." };
  }
}

async function lineContext(lineId: number) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("work_order_lines")
    .select("id, work_order_id, raw_quantity, raw_unit, quantity, products(unit), work_orders(status)")
    .eq("id", lineId)
    .maybeSingle();
  if (error || !data) return null;
  return { supabase, line: data as unknown as {
    id: number; work_order_id: number; raw_quantity: number | null; raw_unit: string | null; quantity: number | null;
    products: { unit: StockUnit } | null; work_orders: { status: string };
  } };
}

/**
 * Link a line to a product (chosen by a person), converting the document's
 * quantity. If the document's quantity couldn't be read, the reviewer types
 * it (`manualQuantity`, in the product's unit).
 */
export async function setLineProduct(lineId: number, productId: number, manualQuantity?: number | string): Promise<ActionResult> {
  await requireMember();
  const result = await linkLine(lineId, productId, "manual", manualQuantity);
  if (result.ok) refresh(result.data.workOrderId);
  return result.ok ? { ok: true, data: undefined } : result;
}

async function linkLine(
  lineId: number,
  productId: number,
  method: "manual" | "created",
  manualQuantity?: number | string,
): Promise<ActionResult<{ workOrderId: number }>> {
  const ctx = await lineContext(id.parse(lineId));
  if (!ctx || ctx.line.work_orders.status !== "draft") return { ok: false, error: "This work order can no longer be changed." };

  const { data: product } = await ctx.supabase.from("products").select("unit, is_active").eq("id", id.parse(productId)).maybeSingle();
  if (!product?.is_active) return { ok: false, error: "That product no longer exists or has been retired." };

  let quantity: number | null;
  if (ctx.line.raw_quantity === null) {
    const typed = z.coerce.number().finite().positive().safeParse(manualQuantity);
    if (!typed.success) return { ok: false, error: "The document's quantity couldn't be read. Enter the quantity to deduct." };
    quantity = typed.data;
  } else {
    quantity = toStockQuantity(Number(ctx.line.raw_quantity), ctx.line.raw_unit, product.unit);
    if (quantity === null) {
      const measured = ctx.line.raw_unit === "count" ? "a count" : ctx.line.raw_unit;
      return {
        ok: false,
        error: `This line is measured in ${measured}, but that product is counted in ${product.unit === "mm" ? "mm" : `${product.unit}s`}. Choose a matching product.`,
      };
    }
  }

  const { error } = await ctx.supabase
    .from("work_order_lines")
    .update({ product_id: productId, quantity, match_method: method })
    .eq("id", lineId);
  if (error) return { ok: false, error: friendlyDbError(error) };
  return { ok: true, data: { workOrderId: ctx.line.work_order_id } };
}

/** Leave a line out of the deduction (e.g. a material you don't track). */
export async function removeLine(lineId: number): Promise<ActionResult> {
  await requireMember();
  const ctx = await lineContext(id.parse(lineId));
  if (!ctx || ctx.line.work_orders.status !== "draft") return { ok: false, error: "This work order can no longer be changed." };
  const { error, count } = await ctx.supabase.from("work_order_lines").delete({ count: "exact" }).eq("id", lineId);
  if (error || count === 0) return { ok: false, error: "Couldn't remove that line." };
  refresh(ctx.line.work_order_id);
  return { ok: true, data: undefined };
}

export async function confirmWorkOrder(workOrderId: number, allowShortage = false): Promise<ConfirmResult> {
  const member = await requireMember();
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_work_order", {
    p_work_order_id: id.parse(workOrderId),
    p_allow_shortage: allowShortage,
  });
  if (error) {
    const code = dbErrorCode(error);
    if (code === "insufficient_stock" || code === "shortage_needs_owner") {
      return {
        ok: false,
        error: friendlyDbError(error),
        shortages: JSON.parse(error.details ?? "[]") as Shortage[],
        canOverride: member.role === "owner",
      };
    }
    return { ok: false, error: friendlyDbError(error) };
  }
  refresh(workOrderId);
  return { ok: true };
}

export async function deleteDraft(workOrderId: number): Promise<ActionResult> {
  await requireMember();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_work_order_draft", { p_work_order_id: id.parse(workOrderId) });
  if (error) return { ok: false, error: friendlyDbError(error) };
  if (data) await supabase.storage.from(WORK_ORDER_BUCKET).remove([data as string]);
  refresh();
  return { ok: true, data: undefined };
}

export async function reverseWorkOrder(workOrderId: number, reason: string): Promise<ActionResult> {
  await requireOwner();
  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_work_order", { p_work_order_id: id.parse(workOrderId), p_reason: reason });
  if (error) return { ok: false, error: friendlyDbError(error) };
  refresh(workOrderId);
  return { ok: true, data: undefined };
}

const newProductsSchema = z
  .array(
    z.object({
      lineId: id,
      name: z.string().trim().min(2, "Every product needs a name."),
      categoryId: id,
      unit: z.enum(STOCK_UNITS),
      openingQty: z.coerce.number().finite().min(0).nullable(),
    }),
  )
  .min(1)
  .max(200);

/**
 * Creates products for several unlinked lines at once and links them. The
 * owner may also enter what's in stock now, so the work order doesn't take
 * a brand-new product below zero.
 */
export async function createProductsForLines(
  workOrderId: number,
  items: z.input<typeof newProductsSchema>,
): Promise<ActionResult<{ created: number; problems: string[] }>> {
  const member = await requireMember();
  const parsed = newProductsSchema.safeParse(items);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const rows = parsed.data;
  const withStock = rows.some((r) => (r.openingQty ?? 0) > 0);
  if (withStock && member.role !== "owner") return { ok: false, error: "Only the owner can enter stock figures." };

  const supabase = await createClient();
  const { data: categories } = await supabase.from("categories").select("id, name");
  const categoryName = new Map((categories ?? []).map((c) => [c.id, c.name]));
  if (rows.some((r) => !categoryName.has(r.categoryId))) return { ok: false, error: "Choose a category for every product." };

  // One all-or-nothing step: the owner's path also records opening stock.
  const { error } =
    member.role === "owner"
      ? await supabase.rpc("import_products", {
          p_rows: rows.map((r) => ({
            name: r.name,
            category: categoryName.get(r.categoryId),
            unit: r.unit,
            min_level: 0,
            reorder_qty: null,
            opening_qty: r.openingQty ?? 0,
            brand: null,
            sheet_size: null,
            erp_code: null,
          })),
        })
      : await supabase.from("products").insert(rows.map((r) => ({ name: r.name, category_id: r.categoryId, unit: r.unit })));
  if (error) return { ok: false, error: friendlyDbError(error) };

  const { data: created } = await supabase.from("products").select("id, name").in("name", rows.map((r) => r.name));
  const idByName = new Map((created ?? []).map((p) => [p.name, p.id]));
  const problems: string[] = [];
  for (const row of rows) {
    const productId = idByName.get(row.name);
    const result = productId ? await linkLine(row.lineId, productId, "created") : { ok: false as const, error: "not found after creating" };
    if (!result.ok) problems.push(`${row.name}: ${result.error}`);
  }

  refresh(workOrderId);
  return { ok: true, data: { created: rows.length, problems } };
}

const manualSchema = z.object({
  name: z.string().trim().min(2, "Give the work order a name.").max(200),
  woNumber: z.string().trim().max(50).optional(),
  clientName: z.string().trim().max(200).optional(),
});

/** A work order with no PDF: the items are added by hand on the next screen. */
export async function createManualWorkOrder(input: z.input<typeof manualSchema>): Promise<ActionResult<{ id: number }>> {
  await requireMember();
  const parsed = manualSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_work_order_draft", {
    p_document: null,
    p_work_order: { name: parsed.data.name, wo_number: parsed.data.woNumber || null, client_name: parsed.data.clientName || null },
    p_lines: [],
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  refresh();
  return { ok: true, data: { id: Number(data) } };
}

/** Add an item by hand to a draft, in the product's own unit. */
export async function addManualLine(workOrderId: number, productId: number, quantity: number | string): Promise<ActionResult> {
  await requireMember();
  const qty = z.coerce.number().finite().positive("Enter a quantity above 0.").safeParse(quantity);
  if (!qty.success) return { ok: false, error: qty.error.issues[0].message };

  const supabase = await createClient();
  const [{ data: wo }, { data: product }, { data: last }] = await Promise.all([
    supabase.from("work_orders").select("status").eq("id", id.parse(workOrderId)).maybeSingle(),
    supabase.from("products").select("name, unit, is_active").eq("id", id.parse(productId)).maybeSingle(),
    supabase.from("work_order_lines").select("line_no").eq("work_order_id", workOrderId).order("line_no", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (wo?.status !== "draft") return { ok: false, error: "This work order can no longer be changed." };
  if (!product?.is_active) return { ok: false, error: "That product no longer exists or has been retired." };

  const { error } = await supabase.from("work_order_lines").insert({
    work_order_id: workOrderId,
    line_no: (last?.line_no ?? 0) + 1,
    section: "Added by hand",
    raw_text: product.name,
    raw_quantity: qty.data,
    raw_unit: product.unit,
    product_id: productId,
    quantity: qty.data,
    match_method: "manual",
  });
  if (error) return { ok: false, error: friendlyDbError(error) };
  refresh(workOrderId);
  return { ok: true, data: undefined };
}
