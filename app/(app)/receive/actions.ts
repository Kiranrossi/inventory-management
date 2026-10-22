"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth/member";
import { friendlyDbError } from "@/lib/db/errors";
import { createClient } from "@/lib/supabase/server";

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string };

const receiptSchema = z.object({
  supplierName: z.string().trim().max(200).optional(),
  invoiceNo: z.string().trim().max(100).optional(),
  receivedOn: z.iso.date({ message: "Choose the date the goods arrived." }),
  notes: z.string().trim().max(500).optional(),
  lines: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        quantity: z.coerce.number({ message: "Enter a quantity for every item." }).finite().positive("Every quantity must be above 0."),
        unitCost: z
          .union([z.literal(""), z.coerce.number().finite().min(0, "Prices can't be negative.")])
          .transform((v) => (v === "" ? null : v))
          .nullable()
          .optional(),
      }),
    )
    .min(1, "Add at least one item."),
});

/** Records goods received from a supplier and adds them to stock in one go. */
export async function createReceipt(input: z.input<typeof receiptSchema>): Promise<ActionResult<{ id: number }>> {
  await requireMember();
  const parsed = receiptSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { supplierName, invoiceNo, receivedOn, notes, lines } = parsed.data;
  if (new Date(receivedOn) > new Date(Date.now() + 24 * 60 * 60 * 1000)) {
    return { ok: false, error: "The date can't be in the future." };
  }

  const supabase = await createClient();

  // A supplier typed for the first time is added to the list.
  let supplierId: number | null = null;
  if (supplierName) {
    const { data: existing } = await supabase.from("suppliers").select("id").ilike("name", supplierName).limit(1).maybeSingle();
    if (existing) supplierId = existing.id;
    else {
      const { data: created, error } = await supabase.from("suppliers").insert({ name: supplierName }).select("id").single();
      if (error) return { ok: false, error: friendlyDbError(error) };
      supplierId = created.id;
    }
  }

  const { data, error } = await supabase.rpc("receive_stock", {
    p_lines: lines.map((l) => ({ product_id: l.productId, quantity: l.quantity, unit_cost: l.unitCost ?? null })),
    p_supplier_id: supplierId,
    p_invoice_no: invoiceNo || null,
    p_received_on: receivedOn,
    p_notes: notes || null,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidatePath("/receive");
  revalidatePath("/stock", "layout");
  revalidatePath("/to-order");
  revalidatePath("/");
  return { ok: true, data: { id: Number(data) } };
}
