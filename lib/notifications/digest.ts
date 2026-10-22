import { formatQty } from "@/lib/format";
import type { StockStatus } from "@/lib/products/status";
import type { StockUnit } from "@/lib/products/units";
import { orderAmount } from "@/lib/reorder/order-list";

export type LowItem = {
  id: number;
  name: string;
  categoryName: string;
  unit: StockUnit;
  onHand: number;
  minLevel: number;
  status: StockStatus;
  suggestedQty: number;
};

const REMINDER_DAYS = 7;

/**
 * Email only when something newly ran low since the last email, or as a
 * weekly reminder while anything is still low. Never for an empty list.
 */
export function shouldSendDigest(
  items: Pick<LowItem, "id">[],
  last: { sentAt: Date; productIds: number[] } | null,
  now: Date,
): boolean {
  if (items.length === 0) return false;
  if (!last) return true;
  const known = new Set(last.productIds);
  if (items.some((item) => !known.has(item.id))) return true;
  return now.getTime() - last.sentAt.getTime() >= REMINDER_DAYS * 24 * 60 * 60 * 1000;
}

const STATUS_WORD: Record<StockStatus, string> = { ok: "OK", low: "Low", out: "Out of stock", negative: "Below zero" };

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function renderDigest(items: LowItem[], appUrl: string): { subject: string; html: string; text: string } {
  const count = items.length;
  const subject = `${count} ${count === 1 ? "item needs" : "items need"} reordering – Modulr Stock`;
  const link = `${appUrl.replace(/\/$/, "")}/to-order`;

  const text = [
    `${subject}.`,
    "",
    ...items.map(
      (i) => `• ${i.name} (${i.categoryName}): ${formatQty(i.onHand, i.unit)} left, alert at ${formatQty(i.minLevel, i.unit)}. Suggested order: ${orderAmount(i.suggestedQty, i.unit)}.`,
    ),
    "",
    `Open the order list: ${link}`,
  ].join("\n");

  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb">${escape(i.name)}<br><span style="color:#6b7280;font-size:12px">${escape(i.categoryName)}</span></td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap;color:${i.status === "low" ? "#b45309" : "#b91c1c"}">${escape(formatQty(i.onHand, i.unit))}<br><span style="font-size:12px">${STATUS_WORD[i.status]}</span></td>
        <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right;white-space:nowrap">${escape(orderAmount(i.suggestedQty, i.unit))}</td>
      </tr>`,
    )
    .join("");

  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#111827;max-width:640px">
    <h2 style="font-size:18px;margin:0 0 4px">${escape(subject)}</h2>
    <p style="color:#4b5563;margin:0 0 16px">These products are at or below their alert level.</p>
    <table style="border-collapse:collapse;width:100%;font-size:14px">
      <thead><tr style="text-align:left;color:#6b7280;font-size:12px">
        <th style="padding:8px 12px;border-bottom:1px solid #e5e7eb">Product</th>
        <th style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right">In stock</th>
        <th style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right">Suggested order</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="margin:20px 0"><a href="${escape(link)}" style="background:#0f766e;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Open the order list</a></p>
    <p style="color:#9ca3af;font-size:12px">You get this email when a product newly runs low, and once a week while anything stays low.</p>
  </div>`;

  return { subject, html, text };
}
