import "server-only";
import type { StockUnit } from "@/lib/products/units";
import { createClient } from "@/lib/supabase/server";

export type ReceiptSummary = {
  id: number;
  receivedOn: string;
  supplier: string | null;
  invoiceNo: string | null;
  itemCount: number;
  createdBy: string;
};

export type ReceiptDetail = ReceiptSummary & {
  notes: string | null;
  createdAt: string;
  lines: { productId: number; name: string; unit: StockUnit; quantity: number; unitCost: number | null }[];
};

const one = <T,>(value: unknown): T | null => ((Array.isArray(value) ? value[0] : value) as T | undefined) ?? null;

export async function listReceipts(): Promise<ReceiptSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("receipts")
    .select("id, received_on, invoice_no, suppliers(name), profiles(full_name), receipt_lines(count)")
    .order("received_on", { ascending: false })
    .order("id", { ascending: false })
    .limit(200);
  if (error) throw new Error(`Could not load receipts: ${error.message}`);
  return data.map((r) => ({
    id: r.id,
    receivedOn: r.received_on,
    supplier: one<{ name: string }>(r.suppliers)?.name ?? null,
    invoiceNo: r.invoice_no,
    itemCount: one<{ count: number }>(r.receipt_lines)?.count ?? 0,
    createdBy: one<{ full_name: string }>(r.profiles)?.full_name ?? "Unknown",
  }));
}

export async function getReceipt(id: number): Promise<ReceiptDetail | null> {
  const supabase = await createClient();
  const { data: r, error } = await supabase
    .from("receipts")
    .select(
      "id, received_on, invoice_no, notes, created_at, suppliers(name), profiles(full_name), receipt_lines(id, quantity, unit_cost, products(id, name, unit))",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`Could not load the receipt: ${error.message}`);
  if (!r) return null;

  type Line = { id: number; quantity: number; unit_cost: number | null; products: unknown };
  const lines = (r.receipt_lines as Line[]).sort((a, b) => a.id - b.id);
  return {
    id: r.id,
    receivedOn: r.received_on,
    supplier: one<{ name: string }>(r.suppliers)?.name ?? null,
    invoiceNo: r.invoice_no,
    notes: r.notes,
    createdAt: r.created_at,
    createdBy: one<{ full_name: string }>(r.profiles)?.full_name ?? "Unknown",
    itemCount: lines.length,
    lines: lines.map((l) => {
      const product = one<{ id: number; name: string; unit: StockUnit }>(l.products)!;
      return {
        productId: product.id,
        name: product.name,
        unit: product.unit,
        quantity: Number(l.quantity),
        unitCost: l.unit_cost === null ? null : Number(l.unit_cost),
      };
    }),
  };
}

export async function listSupplierNames(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("suppliers").select("name").order("name");
  if (error) throw new Error(`Could not load suppliers: ${error.message}`);
  return data.map((s) => s.name);
}
