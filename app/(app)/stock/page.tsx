import { FileUp, PackageOpen, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireMember } from "@/lib/auth/member";
import { listCategories, listProducts } from "@/lib/products/queries";
import { ProductFormDialog } from "./product-form-dialog";
import { StockList } from "./stock-list";

export const metadata: Metadata = { title: "Stock" };

export default async function StockPage() {
  const member = await requireMember();
  const [products, categories] = await Promise.all([listProducts(), listCategories()]);
  const isOwner = member.role === "owner";

  const addButton = (
    <ProductFormDialog
      categories={categories}
      trigger={
        <Button>
          <Plus aria-hidden /> Add product
        </Button>
      }
    />
  );

  return (
    <>
      <PageHeader
        title="Stock"
        description="Everything in the warehouse, grouped by category. Open a product to see its full history."
        actions={
          <>
            {isOwner && (
              <Link href="/stock/import" className={buttonVariants({ variant: "outline" })}>
                <FileUp aria-hidden /> Import list
              </Link>
            )}
            {addButton}
          </>
        }
      />

      {products.length === 0 ? (
        <Card className="items-center gap-3 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <PackageOpen className="size-6" aria-hidden />
          </div>
          <h2 className="text-lg font-semibold">No products yet</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {isOwner
              ? "Import your product list from Excel or CSV with the current quantities, or add products one at a time."
              : "Ask the owner to import the product list, or add a product yourself."}
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            {isOwner && (
              <Link href="/stock/import" className={buttonVariants()}>
                <FileUp aria-hidden /> Import list
              </Link>
            )}
          </div>
        </Card>
      ) : (
        <StockList products={products} />
      )}
    </>
  );
}
