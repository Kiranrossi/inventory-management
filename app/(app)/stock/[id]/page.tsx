import { ArrowLeft, ClipboardCheck, History, Pencil } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Quantity } from "@/components/stock/quantity";
import { StatusBadge } from "@/components/stock/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireMember } from "@/lib/auth/member";
import { formatDateTime, formatQty } from "@/lib/format";
import { getProduct, listCategories, listMovements, type Movement } from "@/lib/products/queries";
import { cn } from "@/lib/utils";
import { ProductFormDialog } from "../product-form-dialog";
import { SetStockDialog } from "../set-stock-dialog";

export const metadata: Metadata = { title: "Product" };

const KIND_LABEL: Record<Movement["kind"], string> = {
  opening: "Opening stock",
  receipt: "Received",
  consumption: "Used in work order",
  reversal: "Work order reversed",
  adjustment: "Stock count",
};

export default async function ProductPage({ params }: PageProps<"/stock/[id]">) {
  const member = await requireMember();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const [product, movements, categories] = await Promise.all([getProduct(id), listMovements(id), listCategories()]);
  if (!product) notFound();
  const isOwner = member.role === "owner";

  const details = [
    { label: "Category", value: product.categoryName },
    { label: "Brand", value: product.brand },
    { label: "Sheet size", value: product.sheetSize },
    { label: "ERP code", value: product.erpCode },
    { label: "Notes", value: product.notes },
  ].filter((d) => d.value);

  return (
    <>
      <Link href="/stock" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Stock
      </Link>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{product.name}</h1>
            {!product.isActive && <Badge variant="outline">Retired</Badge>}
          </div>
          {details.length > 0 && (
            <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {details.map((d) => (
                <div key={d.label} className="flex gap-1.5">
                  <dt className="text-muted-foreground">{d.label}</dt>
                  <dd>{d.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {isOwner && (
          <div className="flex shrink-0 gap-2">
            <ProductFormDialog
              categories={categories}
              product={product}
              unitLocked={movements.length > 0}
              trigger={
                <Button variant="outline">
                  <Pencil aria-hidden /> Edit
                </Button>
              }
            />
            <SetStockDialog
              productId={product.id}
              productName={product.name}
              unit={product.unit}
              onHand={product.onHand}
              isFirstCount={movements.length === 0}
              trigger={
                <Button>
                  <ClipboardCheck aria-hidden /> {movements.length === 0 ? "Set opening stock" : "Update after count"}
                </Button>
              }
            />
          </div>
        )}
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card size="sm">
          <CardContent className="space-y-1.5">
            <p className="text-sm text-muted-foreground">In stock</p>
            <Quantity value={product.onHand} unit={product.unit} className="text-2xl font-semibold" hintClassName="text-sm" />
            <StatusBadge status={product.status} />
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="space-y-1.5">
            <p className="text-sm text-muted-foreground">Alert when at or below</p>
            <Quantity value={product.minLevel} unit={product.unit} className="text-2xl font-semibold" hintClassName="text-sm" />
          </CardContent>
        </Card>
        <Card size="sm">
          <CardContent className="space-y-1.5">
            <p className="text-sm text-muted-foreground">Usual order quantity</p>
            {product.reorderQty ? (
              <Quantity value={product.reorderQty} unit={product.unit} className="text-2xl font-semibold" hintClassName="text-sm" />
            ) : (
              <p className="text-sm text-muted-foreground">Not set{isOwner ? " (Edit to add one)" : ""}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="gap-0 py-0">
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <History className="size-4 text-muted-foreground" aria-hidden />
          <h2 className="text-sm font-semibold">Stock history</h2>
        </div>
        {movements.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">
            No stock recorded yet.{isOwner ? " Use “Set opening stock” to enter what's in the warehouse." : ""}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">When</TableHead>
                <TableHead>What happened</TableHead>
                <TableHead className="text-right">Change</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Stock after</TableHead>
                <TableHead className="hidden pr-4 md:table-cell">By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="pl-4 align-top whitespace-nowrap text-muted-foreground">
                    {formatDateTime(m.createdAt)}
                  </TableCell>
                  <TableCell className="align-top whitespace-normal">
                    <p className="font-medium">{KIND_LABEL[m.kind]}</p>
                    {m.workOrder && <p className="text-xs text-muted-foreground">{m.workOrder.label}</p>}
                    {m.receiptLabel && <p className="text-xs text-muted-foreground">{m.receiptLabel}</p>}
                    {m.reason && m.kind !== "opening" && <p className="text-xs text-muted-foreground">{m.reason}</p>}
                    <p className="text-xs text-muted-foreground md:hidden">by {m.createdBy}</p>
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right align-top font-medium tabular-nums",
                      m.quantity > 0 ? "text-success" : "text-destructive",
                    )}
                  >
                    {m.quantity > 0 ? "+" : "−"}
                    {formatQty(Math.abs(m.quantity), product.unit)}
                  </TableCell>
                  <TableCell className="hidden text-right align-top tabular-nums sm:table-cell">
                    {formatQty(m.balanceAfter, product.unit)}
                  </TableCell>
                  <TableCell className="hidden pr-4 align-top md:table-cell">{m.createdBy}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  );
}
