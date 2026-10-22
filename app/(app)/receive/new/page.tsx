import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { requireMember } from "@/lib/auth/member";
import { listSupplierNames } from "@/lib/receipts/queries";
import { listPickerProducts } from "@/lib/work-orders/queries";
import { ReceiptForm } from "./receipt-form";

export const metadata: Metadata = { title: "Receive stock" };

/** "?items=12:25,14:100000" pre-fills products and quantities (from the To order list). */
function parseItems(value: string | string[] | undefined): { productId: number; quantity: number }[] {
  if (typeof value !== "string") return [];
  return value.split(",").flatMap((pair) => {
    const [id, qty] = pair.split(":").map(Number);
    return Number.isInteger(id) && id > 0 && qty > 0 ? [{ productId: id, quantity: qty }] : [];
  });
}

export default async function ReceiveStockPage({ searchParams }: PageProps<"/receive/new">) {
  await requireMember();
  const [products, suppliers, { items }] = await Promise.all([listPickerProducts(), listSupplierNames(), searchParams]);

  return (
    <>
      <Link href="/receive" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Receive stock
      </Link>
      <PageHeader
        title="Receive stock"
        description="Record goods that arrived from a supplier. Everything is added to stock when you save."
      />
      <ReceiptForm products={products} suppliers={suppliers} initialLines={parseItems(items)} />
    </>
  );
}
