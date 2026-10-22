import "server-only";
import type { StockStatus } from "@/lib/products/status";
import type { StockUnit } from "@/lib/products/units";
import { createAdminClient } from "@/lib/supabase/admin";
import { type LowItem, renderDigest, shouldSendDigest } from "./digest";
import { sendEmail } from "./email";

export type DigestResult =
  | { status: "sent"; recipients: string[]; count: number }
  | { status: "skipped"; reason: string }
  | { status: "failed"; reason: string };

export const appUrl = () => process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

/**
 * The daily low-stock email to every active owner. `force` sends regardless
 * of the "only when something new ran low" rule (the owner's test button).
 */
export async function runLowStockDigest({ force = false }: { force?: boolean } = {}): Promise<DigestResult> {
  const admin = createAdminClient();
  if (!admin) return { status: "failed", reason: "SUPABASE_SECRET_KEY isn't set on the server." };

  const [products, owners, last] = await Promise.all([
    admin
      .from("product_overview")
      .select("id, name, category_name, unit, on_hand, min_level, stock_status, suggested_order_qty")
      .eq("is_active", true)
      .neq("stock_status", "ok")
      .order("category_sort_order")
      .order("name"),
    admin.from("profiles").select("email").eq("role", "owner").eq("is_active", true),
    admin
      .from("notification_log")
      .select("sent_at, product_ids")
      .eq("kind", "low_stock_digest")
      .is("error", null)
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (products.error || owners.error) return { status: "failed", reason: "Couldn't read stock levels." };

  const items: LowItem[] = (products.data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    categoryName: p.category_name,
    unit: p.unit as StockUnit,
    onHand: Number(p.on_hand),
    minLevel: Number(p.min_level),
    status: p.stock_status as StockStatus,
    suggestedQty: Number(p.suggested_order_qty ?? 0),
  }));
  const recipients = (owners.data ?? []).map((o) => o.email);
  if (recipients.length === 0) return { status: "skipped", reason: "There is no active owner to email." };

  const previous = last.data ? { sentAt: new Date(last.data.sent_at), productIds: (last.data.product_ids as number[]).map(Number) } : null;
  if (!force && !shouldSendDigest(items, previous, new Date())) {
    return { status: "skipped", reason: items.length === 0 ? "Nothing is low." : "Nothing new has run low since the last email." };
  }
  if (items.length === 0) return { status: "skipped", reason: "Nothing is low right now, so there is nothing to email." };

  const error = await sendEmail({ to: recipients, ...renderDigest(items, appUrl()) });
  await admin.from("notification_log").insert({
    kind: force ? "test" : "low_stock_digest",
    recipients,
    product_ids: items.map((i) => i.id),
    error,
  });
  return error ? { status: "failed", reason: error } : { status: "sent", recipients, count: items.length };
}
