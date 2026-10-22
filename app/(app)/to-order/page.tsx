import { CircleCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card } from "@/components/ui/card";
import { requireMember } from "@/lib/auth/member";
import { listProducts } from "@/lib/products/queries";
import { type ReorderItem, suggestedOrderQty } from "@/lib/reorder/order-list";
import { ToOrderList } from "./to-order-list";

export const metadata: Metadata = { title: "To order" };

export default async function ToOrderPage() {
  const member = await requireMember();
  const products = await listProducts();

  const items: ReorderItem[] = products
    .filter((p) => p.isActive && p.status !== "ok")
    .map((p) => ({
      id: p.id,
      name: p.name,
      categoryName: p.categoryName,
      unit: p.unit,
      onHand: p.onHand,
      minLevel: p.minLevel,
      status: p.status,
      orderQty: suggestedOrderQty(p.onHand, p.minLevel, p.reorderQty),
    }));

  return (
    <>
      <PageHeader
        title="To order"
        description="Everything at or below its alert level. The suggested quantity brings it back above the alert level plus the usual order. Set a product's usual order quantity on its page."
      />

      {items.length === 0 ? (
        <Card className="items-center gap-3 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-success/12 text-success">
            <CircleCheck className="size-6" aria-hidden />
          </div>
          <h2 className="text-lg font-semibold">Nothing to order</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Every product is above its alert level. {member.role === "owner" && "You'll get an email when something runs low."}
          </p>
          <Link href="/stock" className="text-sm font-medium text-primary hover:underline">
            View stock
          </Link>
        </Card>
      ) : (
        <ToOrderList items={items} business="Modulr Homes" />
      )}
    </>
  );
}
