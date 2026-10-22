import { ChevronRight, ClipboardList, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { WorkOrderStatusBadge } from "@/components/work-orders/status-badge";
import { requireMember } from "@/lib/auth/member";
import { formatDateTime } from "@/lib/format";
import { listWorkOrders } from "@/lib/work-orders/queries";
import { workOrderLabel } from "@/lib/work-orders/label";

export const metadata: Metadata = { title: "Work orders" };

export default async function WorkOrdersPage() {
  await requireMember();
  const workOrders = await listWorkOrders();
  const waiting = workOrders.filter((w) => w.status === "draft").length;

  return (
    <>
      <PageHeader
        title="Work orders"
        description="Upload a work order's materials list, check it, and confirm to deduct the stock."
        actions={
          <Link href="/work-orders/new" className={buttonVariants()}>
            <Upload aria-hidden /> Upload work order
          </Link>
        }
      />

      {waiting > 0 && (
        <p className="mb-4 rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
          <strong>{waiting}</strong> {waiting === 1 ? "work order is" : "work orders are"} waiting for review. Stock
          is only deducted once confirmed.
        </p>
      )}

      {workOrders.length === 0 ? (
        <Card className="items-center gap-3 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ClipboardList className="size-6" aria-hidden />
          </div>
          <h2 className="text-lg font-semibold">No work orders yet</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            Upload the Raw Materials List PDF from Infurnia, from Google Drive or this computer.
          </p>
          <Link href="/work-orders/new" className={buttonVariants({ className: "mt-2" })}>
            <Upload aria-hidden /> Upload work order
          </Link>
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Work order</TableHead>
                <TableHead className="hidden md:table-cell">Uploaded</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Items</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-8 pr-4">
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {workOrders.map((w) => (
                <TableRow key={w.id} className="group relative">
                  <TableCell className="max-w-0 pl-4 whitespace-normal">
                    <Link href={`/work-orders/${w.id}`} className="font-medium after:absolute after:inset-0">
                      {workOrderLabel(w.woNumber, w.name)}
                    </Link>
                    {w.clientName && <p className="text-xs text-muted-foreground">{w.clientName}</p>}
                  </TableCell>
                  <TableCell className="hidden align-top text-muted-foreground md:table-cell">
                    {formatDateTime(w.createdAt)}
                    <span className="block text-xs">by {w.createdBy}</span>
                  </TableCell>
                  <TableCell className="hidden text-right align-top tabular-nums sm:table-cell">{w.lineCount}</TableCell>
                  <TableCell className="align-top">
                    <WorkOrderStatusBadge status={w.status} />
                  </TableCell>
                  <TableCell className="pr-4 align-top">
                    <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}
