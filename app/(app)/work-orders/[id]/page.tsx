import { ArrowLeft, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { WorkOrderStatusBadge } from "@/components/work-orders/status-badge";
import { requireMember } from "@/lib/auth/member";
import { formatDate, formatDateTime } from "@/lib/format";
import { listCategories } from "@/lib/products/queries";
import { getWorkOrder, listPickerProducts } from "@/lib/work-orders/queries";
import { workOrderLabel } from "@/lib/work-orders/label";
import { WorkOrderReview } from "./review";

export const metadata: Metadata = { title: "Work order" };

export default async function WorkOrderPage({ params }: PageProps<"/work-orders/[id]">) {
  const member = await requireMember();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const [workOrder, products, categories] = await Promise.all([getWorkOrder(id), listPickerProducts(), listCategories()]);
  if (!workOrder) notFound();

  const facts = [
    workOrder.clientName && `Client: ${workOrder.clientName}`,
    workOrder.sourceTimestamp &&
      (workOrder.parser === "infurnia-v1"
        ? `Exported from Infurnia ${formatDateTime(workOrder.sourceTimestamp)}`
        : `Document dated ${formatDate(workOrder.sourceTimestamp)}`),
    `${workOrder.fileName ? "Uploaded" : "Created"} by ${workOrder.createdBy}, ${formatDateTime(workOrder.createdAt)}`,
    workOrder.confirmedAt &&
      `Deducted by ${workOrder.confirmedBy}, ${formatDateTime(workOrder.confirmedAt)}${workOrder.shortageOverride ? " (confirmed despite a shortage)" : ""}`,
    workOrder.reversedAt && `Reversed by ${workOrder.reversedBy}, ${formatDateTime(workOrder.reversedAt)}: ${workOrder.reversalReason}`,
  ].filter(Boolean) as string[];

  return (
    <>
      <Link href="/work-orders" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Work orders
      </Link>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {workOrderLabel(workOrder.woNumber, workOrder.name)}
            </h1>
            <WorkOrderStatusBadge status={workOrder.status} />
          </div>
          <ul className="space-y-0.5 text-sm text-muted-foreground">
            {facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
        </div>
        {workOrder.fileUrl && (
          <a href={workOrder.fileUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
            <FileText aria-hidden /> Open PDF
          </a>
        )}
      </div>

      <WorkOrderReview workOrder={workOrder} products={products} categories={categories} isOwner={member.role === "owner"} />
    </>
  );
}
