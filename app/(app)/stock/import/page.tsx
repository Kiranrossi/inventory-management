import { ArrowLeft, Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { requireOwner } from "@/lib/auth/member";
import { normalizeItemName } from "@/lib/matching/normalize";
import { listProducts } from "@/lib/products/queries";
import { ImportWizard } from "./import-wizard";

export const metadata: Metadata = { title: "Import products" };

export default async function ImportPage() {
  await requireOwner();
  const products = await listProducts();

  return (
    <>
      <Link href="/stock" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Stock
      </Link>
      <PageHeader
        title="Import product list"
        description="Add many products at once with their current quantities. Products already in your list are skipped, so it's safe to import the same file twice."
        actions={
          <a href="/templates/product-list-template.csv" download className={buttonVariants({ variant: "outline" })}>
            <Download aria-hidden /> Download template
          </a>
        }
      />
      <div className="mb-6 rounded-xl border bg-card px-4 py-3 text-sm text-muted-foreground">
        <p>
          Needed columns: <strong className="text-foreground">Name</strong>, <strong className="text-foreground">Category</strong>{" "}
          and <strong className="text-foreground">Unit</strong> (sheets, mm, pcs, sets…). Optional:{" "}
          <strong className="text-foreground">Quantity</strong>, <strong className="text-foreground">Min level</strong>, Reorder
          qty, Brand, Sheet size, ERP code. Edge bands can be given in metres (unit “m”); they&apos;re converted to mm.
        </p>
      </div>
      <ImportWizard existingKeys={products.map((p) => normalizeItemName(p.name))} />
    </>
  );
}
