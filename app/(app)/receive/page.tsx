import { ChevronRight, PackagePlus, Truck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/app-shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireMember } from "@/lib/auth/member";
import { formatDate } from "@/lib/format";
import { listReceipts } from "@/lib/receipts/queries";

export const metadata: Metadata = { title: "Receive stock" };

export default async function ReceiptsPage() {
  await requireMember();
  const receipts = await listReceipts();

  return (
    <>
      <PageHeader
        title="Receive stock"
        description="Goods that arrived from suppliers. Each delivery is added to stock and kept in every product's history."
        actions={
          <Link href="/receive/new" className={buttonVariants()}>
            <PackagePlus aria-hidden /> Receive stock
          </Link>
        }
      />

      {receipts.length === 0 ? (
        <Card className="items-center gap-3 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Truck className="size-6" aria-hidden />
          </div>
          <h2 className="text-lg font-semibold">No deliveries recorded yet</h2>
          <p className="max-w-md text-sm text-muted-foreground">When material arrives, record it here so the stock goes up.</p>
          <Link href="/receive/new" className={buttonVariants({ className: "mt-2" })}>
            <PackagePlus aria-hidden /> Receive stock
          </Link>
        </Card>
      ) : (
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Received</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead className="hidden sm:table-cell">Invoice</TableHead>
                <TableHead className="text-right">Items</TableHead>
                <TableHead className="hidden md:table-cell">By</TableHead>
                <TableHead className="w-8 pr-4">
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receipts.map((r) => (
                <TableRow key={r.id} className="group relative">
                  <TableCell className="pl-4">
                    <Link href={`/receive/${r.id}`} className="font-medium after:absolute after:inset-0">
                      {formatDate(r.receivedOn)}
                    </Link>
                  </TableCell>
                  <TableCell>{r.supplier ?? <span className="text-muted-foreground">Not given</span>}</TableCell>
                  <TableCell className="hidden text-muted-foreground sm:table-cell">{r.invoiceNo ?? "-"}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.itemCount}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{r.createdBy}</TableCell>
                  <TableCell className="pr-4">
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
