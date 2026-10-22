import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { requireMember } from "@/lib/auth/member";
import { UploadPanel } from "./upload-panel";

export const metadata: Metadata = { title: "Upload work order" };

export default async function NewWorkOrderPage() {
  await requireMember();
  return (
    <>
      <Link href="/work-orders" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Work orders
      </Link>
      <PageHeader
        title="Upload a work order"
        description="Upload the materials PDF: an Infurnia “Raw Materials List” is read exactly; other PDFs with a table of items and quantities are read as well. You check every item before any stock is deducted."
      />
      <UploadPanel />
    </>
  );
}
