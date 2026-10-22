"use client";

import { CircleAlert, CircleCheck, Plus, TriangleAlert, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatNumber, formatQty, metresHint } from "@/lib/format";
import type { Category } from "@/lib/products/queries";
import type { PickerProduct, WorkOrderDetail, WorkOrderLine } from "@/lib/work-orders/queries";
import { cn } from "@/lib/utils";
import { ProductFormDialog } from "../../stock/product-form-dialog";
import { confirmWorkOrder, deleteDraft, removeLine, reverseWorkOrder, setLineProduct, type Shortage } from "../actions";
import { guessCategoryId, guessUnit } from "@/lib/work-orders/guess";
import { closeSuggestions, workOrderNumber } from "@/lib/work-orders/label";
import { BulkCreateDialog } from "./bulk-create-dialog";
import { AddItemDialog, ChooseProductDialog, ConfirmActionDialog } from "./line-dialogs";

const METHOD_LABEL: Record<NonNullable<WorkOrderLine["matchMethod"]>, string> = {
  exact: "Exact name",
  alias: "Recognised",
  manual: "Chosen",
  created: "New product",
};

function documentQuantity(line: WorkOrderLine): string {
  if (line.rawQuantity === null) return "Not readable";
  if (line.rawUnit === "mm") return `${formatNumber(line.rawQuantity)} mm`;
  if (line.rawUnit === "m") return `${formatNumber(line.rawQuantity)} m`;
  if (line.rawUnit === "ft") return `${formatNumber(line.rawQuantity)} ft`;
  return formatNumber(line.rawQuantity);
}

export function WorkOrderReview({
  workOrder,
  products,
  categories,
  isOwner,
}: {
  workOrder: WorkOrderDetail;
  products: PickerProduct[];
  categories: Category[];
  isOwner: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shortages, setShortages] = useState<{ list: Shortage[]; canOverride: boolean } | null>(null);
  const isDraft = workOrder.status === "draft";

  const sections = useMemo(() => {
    const map = new Map<string, WorkOrderLine[]>();
    for (const line of workOrder.lines) map.set(line.section, [...(map.get(line.section) ?? []), line]);
    return [...map.entries()];
  }, [workOrder.lines]);

  // Stock left after this work order, per product (several lines can share one).
  const after = useMemo(() => {
    const needed = new Map<number, number>();
    for (const l of workOrder.lines) if (l.product && l.quantity) needed.set(l.product.id, (needed.get(l.product.id) ?? 0) + l.quantity);
    return (line: WorkOrderLine) => (line.product ? line.product.onHand - (needed.get(line.product.id) ?? 0) : null);
  }, [workOrder.lines]);

  const unmatched = workOrder.lines.filter((l) => !l.product).length;
  const short = new Set(workOrder.lines.filter((l) => (after(l) ?? 0) < 0).map((l) => l.product!.id)).size;

  function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error);
      else {
        toast.success(success);
        router.refresh();
      }
    });
  }

  async function confirm(allowShortage: boolean): Promise<string | null> {
    const result = await confirmWorkOrder(workOrder.id, allowShortage);
    if (result.ok) {
      setShortages(null);
      toast.success("Stock deducted.");
      router.refresh();
      return null;
    }
    if (result.shortages?.length) {
      setShortages({ list: result.shortages, canOverride: Boolean(result.canOverride) });
      return null;
    }
    return result.error;
  }

  return (
    <div className="flex flex-col gap-4 pb-24">
      {isDraft && (
        <Card className="gap-2 px-4 py-3">
          {(workOrder.fileName || workOrder.warnings.length > 0) && (
            <Check ok={workOrder.warnings.length === 0}>
              {workOrder.warnings.length === 0
                ? "Every section was read completely (row counts match the document)."
                : "Please check:"}
            </Check>
          )}
          {workOrder.warnings.map((w) => (
            <p key={w} className="pl-7 text-sm text-muted-foreground">
              {w}
            </p>
          ))}
          <Check ok={workOrder.lines.length > 0 && unmatched === 0}>
            {workOrder.lines.length === 0
              ? "No items yet. Use “Add item” below to add what this work order uses."
              : unmatched === 0
              ? `All ${workOrder.lines.length} items are linked to products.`
              : `${unmatched} of ${workOrder.lines.length} items need a product. Choose one, create it, or remove the line.`}
          </Check>
          {unmatched > 1 && (
            <div className="pl-7">
              <BulkCreateDialog
                workOrderId={workOrder.id}
                lines={workOrder.lines.filter((l) => !l.product)}
                categories={categories}
                isOwner={isOwner}
              />
            </div>
          )}
          <Check ok={short === 0} warn>
            {short === 0
              ? "There is enough stock for everything."
              : `${short} ${short === 1 ? "product goes" : "products go"} below zero. ${isOwner ? "You can still confirm." : "Only the owner can confirm this."}`}
          </Check>
        </Card>
      )}

      {sections.map(([section, lines]) => (
        <Card key={section} className="gap-0 py-0">
          <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2.5">
            <h2 className="text-sm font-semibold">{section}</h2>
            <span className="text-xs text-muted-foreground">{lines.length}</span>
          </div>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">In the work order</TableHead>
                <TableHead>Product</TableHead>
                <TableHead className="text-right">{isDraft ? "Will deduct" : "Deducted"}</TableHead>
                {isDraft && <TableHead className="hidden text-right lg:table-cell">Stock after</TableHead>}
                {isDraft && (
                  <TableHead className="w-10 pr-4">
                    <span className="sr-only">Remove</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line) => {
                const left = after(line);
                return (
                  <TableRow key={line.id} className={cn(isDraft && !line.product && "bg-warning/5")}>
                    <TableCell className="max-w-0 pl-4 align-top whitespace-normal">
                      <p className="text-sm">
                        <span className="mr-1.5 text-muted-foreground tabular-nums">{line.lineNo}.</span>
                        {line.rawText}
                      </p>
                      <p className="text-xs text-muted-foreground">{documentQuantity(line)}</p>
                    </TableCell>

                    <TableCell className="max-w-0 align-top whitespace-normal">
                      {line.product ? (
                        <div className="space-y-1">
                          <p className="font-medium">{line.product.name}</p>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {line.matchMethod && (
                              <Badge variant="secondary" className="text-[11px]">
                                {METHOD_LABEL[line.matchMethod]}
                              </Badge>
                            )}
                            {isDraft && (
                              <ChooseProductDialog
                                line={line}
                                products={products}
                                trigger={
                                  <button type="button" className="text-xs font-medium text-primary hover:underline">
                                    Change
                                  </button>
                                }
                              />
                            )}
                          </div>
                        </div>
                      ) : isDraft ? (
                        <div className="space-y-2">
                          <div className="flex flex-wrap gap-1.5">
                            <ChooseProductDialog
                              line={line}
                              products={products}
                              trigger={
                                <Button size="sm" variant="outline">
                                  Choose product
                                </Button>
                              }
                            />
                            <ProductFormDialog
                              categories={categories}
                              initial={{
                                name: line.rawText,
                                unit: guessUnit(line),
                                categoryId: guessCategoryId(line, categories),
                              }}
                              onCreated={(productId) =>
                                run(() => setLineProduct(line.id, productId), "Linked to the new product. Set its stock on the product page.")
                              }
                              trigger={
                                <Button size="sm" variant="ghost">
                                  <Plus aria-hidden /> New product
                                </Button>
                              }
                            />
                          </div>
                          {closeSuggestions(line.suggestions).length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="text-muted-foreground">Did you mean</span>
                              {closeSuggestions(line.suggestions).map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  disabled={pending}
                                  onClick={() => run(() => setLineProduct(line.id, s.id), `Linked to ${s.name}.`)}
                                  className="rounded-full border px-2 py-0.5 hover:border-primary hover:text-primary disabled:opacity-50"
                                >
                                  {s.name}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Not linked</span>
                      )}
                    </TableCell>

                    <TableCell className="text-right align-top font-medium tabular-nums">
                      {line.product && line.quantity !== null ? (
                        <>
                          {formatQty(line.quantity, line.product.unit)}
                          {metresHint(line.quantity, line.product.unit) && (
                            <span className="block text-xs font-normal text-muted-foreground">
                              {metresHint(line.quantity, line.product.unit)}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>

                    {isDraft && (
                      <TableCell className="hidden text-right align-top tabular-nums lg:table-cell">
                        {line.product && left !== null ? (
                          <span className={cn(left < 0 ? "font-medium text-destructive" : "text-muted-foreground")}>
                            {formatQty(left, line.product.unit)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TableCell>
                    )}

                    {isDraft && (
                      <TableCell className="pr-4 align-top">
                        <ConfirmActionDialog
                          title="Leave this item out?"
                          description={`“${line.rawText}” won't be deducted. Use this for materials you don't keep in stock.`}
                          confirmLabel="Leave out"
                          onConfirm={async () => {
                            const result = await removeLine(line.id);
                            if (!result.ok) return result.error;
                            router.refresh();
                            return null;
                          }}
                          trigger={
                            <Button variant="ghost" size="icon-sm" aria-label={`Leave out ${line.rawText}`}>
                              <X />
                            </Button>
                          }
                        />
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      ))}

      {isDraft && (
        <div>
          <AddItemDialog
            workOrderId={workOrder.id}
            products={products}
            trigger={
              <Button variant="outline">
                <Plus aria-hidden /> Add item
              </Button>
            }
          />
        </div>
      )}

      {isDraft && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-background/95 backdrop-blur md:left-(--sidebar-width)">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-8">
            <p className="text-sm text-muted-foreground">
              {unmatched > 0
                ? `Link or leave out ${unmatched} more ${unmatched === 1 ? "item" : "items"} to continue.`
                : workOrder.lines.length === 0
                  ? "Add at least one item to continue."
                  : `${workOrder.lines.length} items ready to deduct.`}
            </p>
            <div className="flex gap-2">
              <ConfirmActionDialog
                title="Delete this draft?"
                description="The uploaded file and this review are removed. No stock has been deducted."
                confirmLabel="Delete draft"
                destructive
                onConfirm={async () => {
                  const result = await deleteDraft(workOrder.id);
                  if (!result.ok) return result.error;
                  toast.success("Draft deleted.");
                  router.push("/work-orders");
                  return null;
                }}
                trigger={<Button variant="ghost">Delete draft</Button>}
              />
              <ConfirmActionDialog
                title="Deduct the stock now?"
                description={`${workOrder.lines.length} items will be taken out of stock for ${workOrderNumber(workOrder.woNumber) ?? workOrder.name}.`}
                confirmLabel="Deduct stock"
                onConfirm={() => confirm(false)}
                trigger={<Button disabled={unmatched > 0 || workOrder.lines.length === 0 || pending}>Confirm and deduct stock</Button>}
              />
            </div>
          </div>
        </div>
      )}

      {workOrder.status === "confirmed" && isOwner && (
        <div className="flex justify-end">
          <ConfirmActionDialog
            title="Reverse this work order?"
            description="Everything it deducted is put back into stock. The work order stays in the list as reversed."
            confirmLabel="Reverse"
            destructive
            reasonLabel="Reason"
            onConfirm={async (reason) => {
              const result = await reverseWorkOrder(workOrder.id, reason);
              if (!result.ok) return result.error;
              toast.success("Work order reversed. Stock has been put back.");
              router.refresh();
              return null;
            }}
            trigger={<Button variant="outline">Reverse work order</Button>}
          />
        </div>
      )}

      <Dialog open={shortages !== null} onOpenChange={(open) => !open && setShortages(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Not enough stock</DialogTitle>
            <DialogDescription>
              {shortages?.canOverride
                ? "If the material was used anyway, you can confirm. These products will show as below zero until you receive or recount them."
                : "Only the owner can confirm a work order that takes stock below zero. Ask them, or receive the missing stock first."}
            </DialogDescription>
          </DialogHeader>
          <ul className="divide-y rounded-lg border text-sm">
            {shortages?.list.map((s) => (
              <li key={s.product_id} className="flex items-start justify-between gap-3 px-3 py-2">
                <span className="font-medium">{s.name}</span>
                <span className="shrink-0 text-right text-muted-foreground tabular-nums">
                  needs {formatQty(Number(s.needed), s.unit)}, has {formatQty(Number(s.on_hand), s.unit)}
                  <span className="block text-destructive">short by {formatQty(Number(s.short_by), s.unit)}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShortages(null)}>
              Go back
            </Button>
            {shortages?.canOverride && (
              <Button
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const message = await confirm(true);
                    if (message) toast.error(message);
                  })
                }
              >
                Confirm anyway
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Check({ ok, warn, children }: { ok: boolean; warn?: boolean; children: React.ReactNode }) {
  const Icon = ok ? CircleCheck : warn ? TriangleAlert : CircleAlert;
  return (
    <p className="flex items-start gap-2.5 text-sm">
      <Icon className={cn("mt-0.5 size-4.5 shrink-0", ok ? "text-success" : "text-warning")} aria-hidden />
      <span>{children}</span>
    </p>
  );
}
