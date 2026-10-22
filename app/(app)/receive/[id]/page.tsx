import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireMember } from "@/lib/auth/member";
import { formatDate, formatDateTime, formatQty, metresHint } from "@/lib/format";
import { getReceipt } from "@/lib/receipts/queries";

export const metadata: Metadata = { title: "Delivery" };

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export default async function ReceiptPage({ params }: PageProps<"/receive/[id]">) {
  await requireMember();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();
  const receipt = await getReceipt(id);
  if (!receipt) notFound();

  const total = receipt.lines.every((l) => l.unitCost !== null)
    ? receipt.lines.reduce((sum, l) => sum + l.quantity * (l.unitCost ?? 0), 0)
    : null;

  return (
    <>
      <Link href="/receive" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Receive stock
      </Link>
      <div className="mb-6 space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Delivery of {formatDate(receipt.receivedOn)}
          {receipt.supplier ? ` from ${receipt.supplier}` : ""}
        </h1>
        <ul className="space-y-0.5 text-sm text-muted-foreground">
          {receipt.invoiceNo && <li>Invoice {receipt.invoiceNo}</li>}
          <li>
            Recorded by {receipt.createdBy}, {formatDateTime(receipt.createdAt)}
          </li>
          {receipt.notes && <li>{receipt.notes}</li>}
        </ul>
      </div>

      <Card className="gap-0 py-0">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Product</TableHead>
              <TableHead className="text-right">Received</TableHead>
              <TableHead className="pr-4 text-right">Price per unit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {receipt.lines.map((line) => (
              <TableRow key={line.productId}>
                <TableCell className="max-w-0 pl-4 whitespace-normal">
                  <Link href={`/stock/${line.productId}`} className="font-medium hover:underline">
                    {line.name}
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  +{formatQty(line.quantity, line.unit)}
                  {metresHint(line.quantity, line.unit) && (
                    <span className="block text-xs text-muted-foreground">{metresHint(line.quantity, line.unit)}</span>
                  )}
                </TableCell>
                <TableCell className="pr-4 text-right tabular-nums text-muted-foreground">
                  {line.unitCost === null ? "-" : rupees.format(line.unitCost)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {total !== null && (
          <div className="flex justify-end gap-6 border-t px-4 py-3 text-sm">
            <span className="text-muted-foreground">Total</span>
            <span className="font-medium tabular-nums">{rupees.format(total)}</span>
          </div>
        )}
      </Card>
    </>
  );
}
